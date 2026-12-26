// Reading model files: damaged STLs, 3MFs with several objects, painted 3MFs, and names in any script.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadMesh, objectsOf, painted, parseStl, together, viewOf } from "../src/mesh.ts";
import { plainName } from "../src/model.ts";
import { cancelJob, inTurn, orcaPath, track, wait } from "../src/orca.ts";
import { flatten, fromSolid, geometry, toStl, type Indexed } from "../src/solid.ts";

const g = await geometry(), dir = mkdtempSync(join(tmpdir(), "models-"));
const box = (size: [number, number, number], at: [number, number, number] = [0, 0, 0]): Indexed => fromSolid(g.Manifold.cube(size).translate(at));
/** A zip with one uncompressed file is all a 3MF needs to be, apart from two small ones that say so. */
function threeMf(name: string, objects: { b: Indexed; paint?: string }[]) {
  const xml = `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects.map(({ b, paint }, i) => `<object id="${i + 1}" type="model"><mesh><vertices>${Array.from({ length: b.points.length / 3 }, (_, v) => `<vertex x="${b.points[v * 3]}" y="${b.points[v * 3 + 1]}" z="${b.points[v * 3 + 2]}"/>`).join("")}</vertices><triangles>${Array.from({ length: b.triangles.length / 3 }, (_, t) => `<triangle v1="${b.triangles[t * 3]}" v2="${b.triangles[t * 3 + 1]}" v3="${b.triangles[t * 3 + 2]}"${paint ? ` paint_color="${paint}"` : ""}/>`).join("")}</triangles></mesh></object>`).join("")}</resources><build>${objects.map((_, i) => `<item objectid="${i + 1}"/>`).join("")}</build></model>`;
  const files = { "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`, "_rels/.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`, "3D/3dmodel.model": xml };
  const crc = (d: Buffer) => { let c = ~0; for (const x of d) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
  const body: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [n, text] of Object.entries(files)) {
    const d = Buffer.from(text), f = Buffer.from(n), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4); h.writeUInt32LE(crc(d), 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(f.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(at, 42);
    body.push(h, f, d); list.push(c, f); at += 30 + f.length + d.length;
  }
  const end = Buffer.alloc(22), l = Buffer.concat(list);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(3, 8); end.writeUInt16LE(3, 10); end.writeUInt32LE(l.length, 12); end.writeUInt32LE(at, 16);
  const path = join(dir, name);
  writeFileSync(path, Buffer.concat([...body, l, end]));
  return path;
}

test("a binary STL with a wrong count is read, and one that is cut short says so", () => {
  const good = toStl(flatten(box([20, 30, 40]))), count = (n: number, b = Buffer.from(good)) => { b.writeUInt32LE(n, 80); return b; };
  for (const [what, b] of Object.entries({ low: count(5), zero: count(0), full: count(0xffffffff), padded: Buffer.concat([good, Buffer.alloc(100)]) })) assert.equal(parseStl(b).length, 12 * 9, what);
  for (const b of [good.subarray(0, 434), good.subarray(0, 440)]) assert.throws(() => parseStl(b), /cut short: it says it has 12 triangles, and only 7/);
  assert.throws(() => parseStl(Buffer.alloc(84)), /damaged or empty/);
  const text = `solid my vertex a b c\n${"facet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\n"}endsolid`;
  assert.equal(parseStl(Buffer.from(text)).length, 9);
});

test("several objects keep their places, without the gap between plates", () => {
  const m = together([[box([20, 30, 40])], [box([10, 10, 60], [25, 0, 5])], [box([10, 10, 10], [300, 0, 0])]]);
  assert.deepEqual(m.size, [55, 30, 60]); // 20, 5 apart, 10, then 10 instead of 265
  assert.deepEqual(m.objects, [1, 1, 1]);
  assert.equal(objectsOf(m).length, 3);
  assert.equal(together([[box([20, 20, 10])], [box([10, 10, 10], [5, 5, 10])]]).size[2], 20, "a lid lying on a box stays on it");
});

test("every object of a 3MF is read, and paint is noticed", { skip: !orcaPath() }, async () => {
  const two = threeMf("two.3mf", [{ b: box([20, 30, 40]) }, { b: box([10, 10, 60], [30, 0, 0]) }]), m = await loadMesh(two);
  assert.deepEqual([m.size.map(Math.round), m.bodies.length, m.objects], [[40, 30, 60], 2, [1, 1]]);
  assert.equal(painted(two), false);
  assert.equal(painted(threeMf("paint.3mf", [{ b: box([5, 5, 5]), paint: "8" }])), true);
});

test("names stay readable in any script", () => {
  assert.deepEqual(["杯子", "काठमाडौं घर", "a b/c:d", "🚀", "..", "é".normalize("NFD")].map((n) => plainName(n)), ["杯子", "काठमाडौं_घर", "a_b_c_d", "model", "model", "é"]);
  assert.equal(plainName("x".repeat(200)).length, 60);
});

test("a waiting job can be cancelled, and the next one still runs", async () => {
  let go = () => {}, ran = false;
  const first = track(() => inTurn(() => new Promise<never>((r) => { go = r as () => void; }))), second = track(() => inTurn(async () => { ran = true; return {} as never; })), third = track(() => inTurn(async () => ({ id: "third" }) as never));
  assert.equal(cancelJob(second), true);
  await new Promise((r) => setImmediate(r));
  go();
  await wait(first, 1000);
  await assert.rejects(wait(second, 1000), /was cancelled/);
  assert.equal((await wait(third, 1000))?.id, "third");
  assert.equal(ran, false);
  assert.equal(cancelJob(third), false);
  assert.throws(() => cancelJob("aaaaaaaa"), /No sliced job/);
});

test("our own models all have a category and colours, and their pictures take the colours of real parts", async () => {
  const dir2 = join(import.meta.dirname, "..", "models"), ready = join(dir2, "ready"), files = readdirSync(ready), wrong: string[] = [];
  const { dressOf, partFile, partsOf } = await import("../src/palette.ts"), { KINDS, namedColour } = await import("../src/library.ts");
  for (const f of files.filter((x) => x.endsWith(".json"))) { const l = JSON.parse(readFileSync(join(ready, f), "utf8")); const id = f.slice(0, -5), kind = l.category ?? KINDS[id] ?? (/-case-/.test(id) ? "Cases" : undefined); if (!kind || kind === "New models") wrong.push(`${f}: no category`); }
  // A part may say its colour in its name: "Knob (orange)".
  const said = new Set(files.filter((x) => x.endsWith(".json")).flatMap((f) => (JSON.parse(readFileSync(join(ready, f), "utf8")).parts ?? []).filter((q: { name: string }) => namedColour(q.name)).map((q: { file: string }) => q.file)));
  for (const f of files.filter((x) => x.endsWith(".stl"))) if (!dressOf(f)?.looks.length && !said.has(f)) wrong.push(`${f}: no colour`);
  for (const f of readdirSync(join(dir2, "whole")).filter((x) => x.endsWith(".stl"))) {
    const m = await loadMesh(join(dir2, "whole", f)), v = viewOf({ ...m }, 60_000), at = v.positions.map((q, i) => q - m.min[i % 3]);
    for (const n of partsOf(f, at, v.counts)?.names ?? []) if (!files.includes(`${partFile(f, n)}.stl`) && !files.some((x) => /-case\.stl$/.test(f) && x.startsWith(f.slice(0, -4)) && x.endsWith(`-${n}.stl`))) wrong.push(`${f}: its picture has a part "${n}", and there is no such file`);
  }
  assert.deepEqual(wrong, []);
});
