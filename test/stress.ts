// Heavy and hostile use, through the built server. Needs OrcaSlicer; run `npm run build` first, then `npm run stress`.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fromSolid, flatten, geometry, toStl } from "../src/solid.ts";
import { call, CORE, MODEL, P1S, setup, TWO } from "./setup.ts";

const { client, plain, start, close, home } = await setup(), dir = mkdtempSync(join(tmpdir(), "stress-"));
const only = process.argv[2]?.split(","); // run some groups only
let failed = 0;
const group = async (name: string, run: () => Promise<unknown>) => {
  if (only && !only.includes(name.split(" ")[0])) return;
  const t = performance.now();
  try { const r = await run(); console.log(`ok    ${name} (${((performance.now() - t) / 1000).toFixed(1)} s)${r ? `: ${r}` : ""}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}: ${(e as Error).message.slice(0, 600)}`); }
};
const slice = (o: object, c = client) => call(c, "slice_model", { model: MODEL, printer: P1S, ...o });
/** Waits for a job or a cut however long it takes. */
async function settled(r: Awaited<ReturnType<typeof call>>, c = client) {
  for (let i = 0; ; i++) {
    assert.ok(!r.error, r.text);
    const m = /(?:slicing: job|job|cutting: cut|cut) (\w{8})[^]*still|[Ss]till (?:slicing|cutting)\D*?(?:job|cut) (\w{8})/.exec(r.text), id = m?.[1] ?? m?.[2];
    if (!id || i > 60) return r.text;
    r = /cut/i.test(r.text.slice(0, 30)) ? await call(c, "cut_status", { cut_id: id }) : await call(c, "slice_status", { job_id: id });
  }
}
/** The whole of what a panel endpoint pages out, in bytes. */
async function pages(name: string, args: object) {
  let from: number | null = 0, size = 0, n = 0;
  while (from !== null) { const r: any = await call(client, name, { ...args, from }); assert.ok(!r.error, r.text); size += Buffer.from(r.data.data, "base64").length; from = r.data.next; assert.ok(++n < 500); }
  return size;
}
const g = await geometry(), dense = join(dir, "dense.stl"), big = join(dir, "big.stl");
const ball = (radius: number, segments: number) => { const s = g.Manifold.sphere(radius, segments), m = flatten(fromSolid(s)); s.delete(); return m; };

await group("dense model of two million triangles", async () => {
  writeFileSync(dense, toStl(ball(30, 2000)));
  const triangles = readFileSync(dense).readUInt32LE(80);
  assert.ok(triangles >= 1_990_000, `${triangles}`);
  const open = await call(client, "open_slicer", { model: dense, printer: P1S });
  assert.match(open.text, /triangles/);
  const view = await pages("panel_mesh", { model: dense });
  assert.ok(view / 18 < 300_000, "the view is simplified");
  return `${triangles} triangles, ${Math.round(view / 18)} in the view. ${(await settled(await slice({ model: dense, overrides: { enable_support: true } }))).split("\n")[0]}`;
});
await group("cut a dense, oversize model", async () => {
  writeFileSync(big, toStl(ball(170, 1000)));
  const t = await settled(await call(client, "cut_model", { model: big, printer: P1S }));
  const pieces = t.match(/^ {2}Piece/gm)?.length ?? 0;
  assert.ok(pieces >= 8, t);
  const id = /^Cut (\w{8})/m.exec(t)![1];
  for (let piece = 1; piece <= pieces; piece++) assert.ok(await pages("panel_piece", { id, piece }) > 1000);
  return t.split("\n")[0];
});
await group("concurrent calls", async () => {
  const jobs = await Promise.all(Array.from({ length: 12 }, (_, i) => slice({ copies: 1 + i % 3, printer: i % 2 ? P1S : CORE, overrides: { wall_loops: 2 + i % 4 } }, i % 3 ? client : plain).then((r) => settled(r, i % 3 ? client : plain))));
  const ids = jobs.map((t) => /^Job (\w{8})/.exec(t)?.[1]);
  assert.equal(new Set(ids).size, 12);
  for (const [i, id] of ids.entries()) assert.match(readFileSync(JSON.parse(readFileSync(join(home, "jobs", id!, "slicebridge.json"), "utf8")).gcode, "utf8"), new RegExp(`^; wall_loops = ${2 + i % 4}$`, "m"), "each job keeps its own settings");
});
await group("answers while it is busy", async () => {
  const c = await start({}, { SLICEBRIDGE_WAIT_MS: "50" });
  try {
    writeFileSync(join(dir, "busy.stl"), toStl(ball(150, 700)));
    const cut = await call(c, "cut_model", { model: join(dir, "busy.stl"), printer: P1S }), waits: number[] = [];
    for (let i = 0; i < 20; i++) { const t = performance.now(); await call(c, "list_printers", { query: "MK4" }); waits.push(performance.now() - t); }
    await settled(cut, c);
    const worst = Math.max(...waits);
    assert.ok(worst < 5000, `${worst} ms`);
    return `slowest answer ${worst.toFixed(0)} ms`;
  } finally { await c.close(); }
});
await group("limits: 100 copies, 16 filaments, 40 colour changes, 20 extra models", async () => {
  const many = await slice({ scale: 0.2, copies: 100 });
  assert.ok(!many.error, many.text);
  const filaments = Array.from({ length: 16 }, (_, i) => ({ color: `#${(i * 1048573 % 0xffffff).toString(16).padStart(6, "0")}` }));
  const all = await slice({ filaments, color_bands: Array.from({ length: 40 }, (_, i) => ({ from: 1 + i * 1.2, filament: (i + 1) % 16 + 1 })) });
  assert.ok(!all.error, all.text);
  assert.equal(all.data.job.changes, 40);
  assert.ok(all.data.job.filaments.every((f: any) => f.grams > 0));
  const plate = await slice({ scale: 0.4, extra_models: Array.from({ length: 20 }, () => ({ model: TWO, scale: 0.3 })) });
  assert.ok(!plate.error, plate.text);
  const over = await slice({ copies: 30 });
  assert.ok(over.error && /plate|fit/i.test(over.text), over.text);
  return over.text.slice(0, 100).replace(/\n/g, " ");
});
await group("broken files", async () => {
  const good = readFileSync(MODEL), cube = flatten(fromSolid(g.Manifold.cube([20, 20, 20]))), at = (name: string, data: string | Buffer | Uint8Array) => { const p = join(dir, name); writeFileSync(p, data); return p; };
  const nan = Buffer.from(good); nan.writeFloatLE(NaN, 84 + 12);
  const bad = { empty: at("empty.stl", ""), cut: at("cut.stl", good.subarray(0, good.length >> 1)), noise: at("noise.stl", createHash("sha512").update("x").digest()), nan: at("nan.stl", nan), text: at("text.stl", "solid x\nendsolid x"), step: at("bad.step", "ISO-10303-21;\nnope"), zip: at("bad.3mf", "PK\x03\x04nope"), obj: at("bad.obj", "f 1 2 3\n") };
  for (const [k, model] of Object.entries(bad)) for (const tool of ["open_slicer", "slice_model", "cut_model"]) { const r = await call(client, tool, { model, printer: P1S }); assert.ok(r.error && r.text.length > 10 && !/undefined|Cannot read|TypeError/.test(r.text), `${tool} ${k}: ${r.text}`); }
  const open = await slice({ model: at("open.stl", toStl(cube.slice(0, cube.length - 9))) });
  assert.ok(open.error ? /holes in its surface/.test(open.text) : /isn't watertight/.test(open.text), open.text);
  return `${Object.keys(bad).length} kinds, 3 tools each`;
});
await group("nonsense arguments", async () => {
  const wrong: [string, object][] = [
    ["slice_model", { copies: 0 }], ["slice_model", { copies: 1e9 }], ["slice_model", { scale: -1 }], ["slice_model", { rotate: [1, 2] }], ["slice_model", { filaments: [] }], ["slice_model", { body_filaments: [3] }],
    ["slice_model", { color_bands: [{ from: -5, filament: 1 }] }], ["slice_model", { filaments: [{}, {}], color_bands: [{ from: 5, filament: 2 }], body_filaments: [1] }], ["slice_model", { overrides: { "../x": 1 } }], ["slice_model", { overrides: { machine_start_gcode: "M104 S999" } }],
    ["slice_model", { extra_models: [{ model: "/etc/passwd" }] }], ["cut_model", { grid: [0, 1, 1] }], ["cut_model", { grid: [25, 25, 25] }], ["cut_model", { cuts: { z: [-4] } }], ["cut_model", { cuts: { z: [NaN] } }], ["cut_model", { dowel: 500 }],
    ["slice_status", { job_id: "../../../etc" }], ["cut_status", { cut_id: "zzzzzzzz" }], ["slice_pieces", { cut_id: "" }], ["start_print", { job_id: "00000000", printer_id: "x" }], ["set_temperature", { printer_id: "x", nozzle: 9999 }], ["set_temperature", { printer_id: "x" }],
  ];
  for (const [tool, args] of wrong) { const r = await call(client, tool, { model: MODEL, printer: P1S, ...args }).catch((e) => ({ error: true, text: String(e.message) })); assert.ok(r.error && !/Cannot read|TypeError/.test(r.text), `${tool} ${JSON.stringify(args)}: ${r.text}`); }
  return `${wrong.length} refused`;
});
await group("repeated use doesn't pile up", async () => {
  const jobs = join(home, "jobs"), old = Date.now() / 1000 - 7200;
  for (let i = 0; i < 65; i += 5) await Promise.all(Array.from({ length: 5 }, () => slice({ scale: 0.15, overrides: { layer_height: 0.28 } })));
  assert.ok(readdirSync(jobs).length >= 65, "recent jobs may be in use, so they stay");
  for (const j of readdirSync(jobs)) utimesSync(join(jobs, j), old, old);
  await Promise.all([slice({}), slice({}, plain)]);
  const kept = readdirSync(jobs).length;
  assert.ok(kept <= 60, `${kept} jobs kept`);
  return `${kept} jobs kept`;
});
await close();
process.exitCode = failed ? 1 : 0;
