// The built server, the real OrcaSlicer, and stand-in printers. Needs OrcaSlicer; run `npm run build` first.
import assert from "node:assert/strict";
import { readFileSync, statSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { call, CORE, MODEL, P1S, root, SERIAL, setup, TWO } from "./setup.ts";

const { home, prusa, bambu, person, start, client, plain, close } = await setup();
after(close);

test("slicing, by tool", async (t) => {
  let id = "";
  await t.test("overrides and the right plate reach the G-code", async () => {
    const r = await call(client, "slice_model", { model: MODEL, printer: P1S, overrides: { sparse_infill_density: 40, wall_loops: 4 }, copies: 2 });
    assert.ok(!r.error, r.text);
    id = r.data.job.id;
    const g = readFileSync(r.data.job.gcode, "utf8");
    assert.match(g, /^; sparse_infill_density = 40%$/m);
    assert.match(g, /^; wall_loops = 4$/m);
    assert.match(g, /^; curr_bed_type = Textured PEI Plate$/m);
    assert.match(g, /^M190 S55\b/m);
    assert.deepEqual(r.data.job.warnings, []);
  });
  await t.test("mistakes give a clear reason", async () => {
    for (const [args, want] of [
      [{ model: join(root, "package.json"), printer: P1S }, /Unsupported/], [{ model: "/nope.stl", printer: P1S }, /No file/], [{ model: MODEL, printer: "Bambu P1S" }, /Did you mean/],
      [{ model: MODEL, printer: P1S, overrides: { post_process: "/bin/sh" } }, /can't be overridden/], [{ model: MODEL, printer: CORE, process: "0.20mm SPEED @CORE One 0.4" }, /not a process preset/],
      [{ model: MODEL, printer: P1S, bed_type: "Engineering Plate" }, /isn't meant for it/], [{ model: MODEL, printer: P1S, scale: 9 }, /doesn't fit.*cut_model/], [{ model: MODEL, printer: "Prusa MK4S 0.4 nozzle", filaments: [{}, {}] }, /can't change filament/],
      [{ model: MODEL, printer: P1S, filaments: [{}, {}], color_bands: [{ from: 20, filament: 3 }] }, /Filament 3 isn't/], [{ model: MODEL, printer: P1S, filaments: [{ color: "red" }] }, /isn't a colour/], [{ model: MODEL, printer: P1S, nozzle: 0.7 }, /Sizes: 0.2, 0.4, 0.6, 0.8/],
    ] as const) { const r = await call(client, "slice_model", args); assert.ok(r.error && want.test(r.text), `${JSON.stringify(args)} gave: ${r.text}`); }
  });
  await t.test("comparison across printers", async () => {
    const r = await call(client, "compare_slices", { base: { model: MODEL, printer: P1S }, variants: [{ label: "P1S" }, { label: "CORE One", printer: CORE }] });
    assert.match(r.text, /^P1S: \d.*\nCORE One: \d/);
  });
  await t.test("a slow slice is handed back as a job, then finished", async () => {
    const c = await start({}, { SLICEBRIDGE_WAIT_MS: "1" });
    try {
      const r = await call(c, "slice_model", { model: MODEL, printer: P1S });
      const job_id = /job (\w{8})/.exec(r.text)?.[1];
      assert.ok(r.data.view === "pending" && job_id, r.text);
      for (let i = 0; ; i++) {
        const s = await call(c, "slice_status", { job_id });
        if (/^Job \w+: nema17/.test(s.text)) break;
        assert.ok(!s.error && i < 200, s.text);
        await new Promise((done) => setTimeout(done, 50));
      }
    } finally { await c.close(); }
  });
  await t.test("an overhang is reported", async () => {
    const r = await call(client, "slice_model", { model: join(root, "test/fixtures/overhang.stl"), printer: P1S });
    assert.match(r.text, /Warning: .*enable support/);
  });
  await t.test("what quietly does nothing is said", async () => {
    const say = async (args: object, want: RegExp) => { const r = await call(client, "slice_model", { model: join(root, "test/fixtures/overhang.stl"), printer: P1S, ...args }); assert.match(r.text, want); return r; };
    await say({ overrides: { enable_support: true, support_type: "tree(manual)" } }, /No supports were printed: this support type/);
    await say({ overrides: { enable_support: true, support_type: "normal(auto)", support_base_pattern: "hollow" } }, /Rectilinear will be used instead/);
    await say({ printer: "Anycubic Kobra 3 0.4 nozzle", overrides: { activate_chamber_temp_control: true, chamber_temperature: 60 } }, /has no chamber heater, so that setting was left out/);
    await say({ overrides: { outer_wall_acceleration: 90000 } }, /outer_wall_acceleration is 90000, but this printer's profile stops at/);
    const { data } = await say({ filaments: [{ preset: "Overture ABS Basic @System" }] }, /ABS Basic/);
    assert.ok(!readFileSync(data.job.gcode, "utf8").includes(join(root, "test")), "the file names the person's folders");
    await say({ printer: "Prusa MK4S 0.4 nozzle", process: "0.20mm SOLUBLE FULL @MK4S 0.4" }, /supports with filament 5, and there is 1/);
    await say({ overrides: { layer_height: 0.6 } }, /thicker than the 0.4 mm nozzle is wide/);
    await say({ printer: "Prusa XL 0.25 nozzle", process: "0.12mm Structural @Prusa XL 0.25", model: MODEL }, /Prusa XL/);
  });
  await t.test("prices are only saved for what exists, once for a filament on every printer", async () => {
    const name = "Bambu PLA Basic @BBL";
    assert.ok((await call(client, "set_costs", { electricity: 5 })).error); assert.match((await call(client, "set_costs", { filamentPerKg: { Nothing: 5 } })).text, /no filament or resin called/);
    await call(client, "set_costs", { filamentPerKg: { [`${name} P1S 0.4 nozzle`]: 40 } });
    assert.match((await call(client, "set_costs", { filamentPerKg: { [`${name} A1`]: 25 } })).text, /"filamentPerKg":\{"Bambu PLA Basic @BBL A1":25\}/);
    assert.match((await call(client, "set_costs", { filamentPerKg: { [`${name} P1S 0.4 nozzle`]: null } })).text, /"filamentPerKg":\{\}/);
  });
  await t.test("a STEP file slices like its STL, and can be turned", async () => {
    const r = await call(client, "slice_model", { model: MODEL.replace(".stl", ".step"), printer: P1S, rotate: [90, 0, 0] });
    assert.ok(!r.error, r.text);
    assert.ok(Math.abs(r.data.job.layers - 225) <= 1, `45 mm tall on its back, but ${r.data.job.layers} layers`);
  });
  await t.test("a scaled part is whole", async () => {
    for (const [scale, layers] of [[2, 520], [0.5, 130]]) assert.equal((await call(client, "slice_model", { model: MODEL, printer: P1S, scale })).data.job.layers, layers);
  });
  await t.test("a part in the wrong units says so", async () => {
    const r = await call(client, "slice_model", { model: MODEL, printer: P1S, scale: 0.03937 });
    assert.match(r.text, /drawn in inches/);
  });
  await t.test("panel tools refuse a client with no panel", async () => {
    assert.match((await call(plain, "panel_print", { job_id: id, printer_id: "x" })).text, /Only the slicer panel/);
  });
});

test("printers", async (t) => {
  const add = (o: object) => call(client, "panel_save_printer", o as never);
  const sliced = async (printer: string) => (await call(client, "slice_model", { model: MODEL, printer })).data.job.id as string;

  await t.test("a wrong password or serial is refused and not saved", async () => {
    assert.match((await add({ id: "core", preset: CORE, connection: "prusalink", host: prusa.host, secret: "wrong" })).text, /refused the username or password/);
    assert.match((await add({ id: "p1s", preset: P1S, connection: "bambu-lan", host: "127.0.0.1", secret: "12345678", serial: "01P00A000000002" })).text, /not serial/);
    assert.equal(bambu.logins.length, 0, "the access code must not reach a printer with the wrong certificate");
    assert.match((await call(client, "list_printers", { query: "MINI" })).text, /Configured:\nnone/);
  });
  await t.test("added printers keep their secrets private", async () => {
    const a = await add({ id: "core", preset: CORE, connection: "prusalink", host: prusa.host, secret: "prusa-pass" });
    const b = await add({ id: "p1s", preset: P1S, connection: "bambu-lan", host: "127.0.0.1", secret: "12345678", serial: SERIAL });
    assert.ok(!a.error && !b.error, a.text + b.text);
    const seen = JSON.stringify([b.raw, (await call(client, "list_printers", {})).raw, (await call(client, "open_slicer", {})).raw]);
    assert.ok(!seen.includes("prusa-pass") && !seen.includes("12345678"));
    if (process.platform !== "win32") assert.equal(statSync(join(home, "config.json")).mode & 0o777, 0o600);
  });
  for (const [id, preset, state, running] of [["core", CORE, () => prusa.printer.state, "PRINTING"], ["p1s", P1S, () => bambu.printer.gcode_state, "RUNNING"]] as const) {
    await t.test(`${id}: only a person can start a print`, async () => {
      const job = await sliced(preset), before = state();
      assert.match((await call(client, "send_to_printer", { job_id: job, printer_id: id })).text, /has not started/);
      assert.equal(state(), before);
      person.answer = "decline"; person.asked = [];
      assert.match((await call(client, "start_print", { job_id: job, printer_id: id })).text, /did not confirm/);
      assert.equal(person.asked.length, 1);
      assert.match((await call(plain, "start_print", { job_id: job, printer_id: id })).text, /can't ask/);
      assert.equal(state(), before);
      person.answer = "accept";
      assert.match((await call(client, "start_print", { job_id: job, printer_id: id })).text, /accepted/);
      assert.equal(state(), running);
      assert.match((await call(client, "start_print", { job_id: job, printer_id: id })).text, /nothing was started/, "a busy printer is left alone");
      for (const action of ["pause", "resume", "stop"]) assert.match((await call(client, "control_print", { printer_id: id, action })).text, /accepted/);
      assert.notEqual(state(), running);
    });
  }
  await t.test("the loaded filament and nozzle must match the job", async () => {
    const start = async (preset: string, printer_id: string, o = {}) => (await call(client, "start_print", { job_id: await sliced(preset), printer_id, ...o })).text;
    const count = bambu.commands.length;
    bambu.printer.gcode_state = "IDLE"; prusa.printer.state = "IDLE";
    assert.match(await start(P1S, "p1s", { ams_slots: [2] }), /reports PETG in AMS A, slot 3/);
    assert.match(await start(P1S, "p1s", { ams_slots: [0] }), /empty or unknown/);
    assert.equal(bambu.commands.length, count);
    assert.match(await start(P1S, "p1s", { ams_slots: [1] }), /accepted/);
    assert.deepEqual(bambu.commands.at(-1)!.ams_mapping, [1]);
    assert.deepEqual(bambu.commands.at(-1)!.ams_mapping2, [{ ams_id: 0, slot_id: 1 }]);
    prusa.nozzle.size = 0.6;
    const c = await start(CORE, "core");
    prusa.nozzle.size = 0.4;
    assert.match(c, /0.6 mm nozzle/);
  });
  await t.test("a saved password isn't sent to a new address", async () => {
    assert.match((await add({ id: "core", preset: CORE, connection: "prusalink", host: "127.0.0.1:9" })).text, /password, access code or API key is needed/);
  });
  await t.test("a job for another printer is refused", async () => {
    const r = await call(client, "start_print", { job_id: await sliced(P1S), printer_id: "core" });
    assert.ok(r.error); assert.match(r.text, /sliced for/);
  });
  await t.test("files arrive whole", () => {
    assert.match([...prusa.files.values()][0].toString("utf8"), /; printer_model = /);
    assert.equal([...bambu.files.values()][0].subarray(0, 2).toString(), "PK");
    assert.equal(bambu.commands[0].use_ams, true);
  });
});

test("colours, nozzles and mixed plates", async (t) => {
  const two = [{ color: "#FF0000" }, { color: "#0000FF" }], slice = (o: object) => call(client, "slice_model", { model: MODEL, printer: P1S, ...o });
  /** Filament grams, how many changes, and which T commands are in the G-code. */
  const tools = (gcode: string) => [...new Set([...readFileSync(gcode, "utf8").matchAll(/^\s*T(\d+)\b/gm)].map((m) => +m[1]).filter((n) => n < 16))].sort();
  let id = "";
  await t.test("by height, beside something taller", async () => {
    const r = await slice({ model: TWO, filaments: two, color_bands: [{ from: 5, filament: 2 }], extra_models: [{ model: MODEL, filament: 1 }] });
    assert.ok(!r.error, r.text);
    assert.deepEqual(tools(r.data.job.gcode), [0, 1]);
    assert.ok(r.data.job.filaments[1].grams > 1, r.text);
  });
  await t.test("on Creality's Hi, and lying as asked on a printer with a moving plate", async () => {
    const hi = await slice({ model: TWO, printer: "Creality Hi 0.4 nozzle", filaments: two, body_filaments: [1, 2] });
    assert.ok(!hi.error, hi.text);
    const a1 = await slice({ model: TWO, printer: "Bambu Lab A1 0.4 nozzle", filaments: two, body_filaments: [1, 2] }), at = { X: [Infinity, -Infinity], Y: [Infinity, -Infinity] };
    let wall = false;
    for (const l of readFileSync(a1.data.job.gcode, "utf8").split("\n")) { if (l.startsWith("; FEATURE:")) wall = l.includes("Outer wall"); if (wall && /^G1 X.*E\.?\d/.test(l)) for (const k of ["X", "Y"] as const) { const v = Number(new RegExp(`${k}([\\d.]+)`).exec(l)?.[1]); if (v) at[k] = [Math.min(at[k][0], v), Math.max(at[k][1], v)]; } }
    assert.ok(at.X[1] - at.X[0] > at.Y[1] - at.Y[0], JSON.stringify(at));
  });
  await t.test("filament numbers that don't exist, and solids left in the air, are named", async () => {
    assert.match((await slice({ filaments: two, overrides: { sparse_infill_filament: 9 } })).text, /sparse_infill_filament is filament 9, and there are 2/);
    assert.match((await slice({ model: TWO, rotate: [0, 90, 0] })).text, /nothing between 20\.0 and 21\.0 mm/);
  });
  await t.test("by height", async () => {
    const r = await slice({ filaments: two, color_bands: [{ from: 20, filament: 2 }] }), j = r.data.job;
    id = j.id;
    assert.ok(j.changes === 1 && j.filaments.every((f: any) => f.grams > 2), r.text);
    assert.deepEqual(tools(j.gcode), [0, 1]);
    assert.ok(j.wasteGrams > 0 && /purged/.test(r.text));
    // The change happens at the height asked for
    const g = readFileSync(j.gcode, "utf8"), at = [...g.matchAll(/^\s*T1\b/gm)][0].index, z = [...g.slice(0, at).matchAll(/^; Z_HEIGHT: ([\d.]+)/gm)].at(-1)![1];
    assert.ok(Math.abs(+z - 20) <= 0.4, `changed at ${z}`);
  });
  await t.test("by solid, with several copies", async () => {
    const j = (await slice({ model: TWO, filaments: two, body_filaments: [1, 2], copies: 2 })).data.job;
    assert.ok(j.filaments.every((f: any) => f.grams > 1) && j.changes > 10);
  });
  await t.test("by height, on a file with several solids", async () => {
    const j = (await slice({ model: TWO, filaments: two, color_bands: [{ from: 4, filament: 2 }] })).data.job;
    assert.ok(j.filaments.every((f: any) => f.grams > 1) && j.changes === 1, JSON.stringify(j.filaments));
  });
  await t.test("several models on one plate", async () => {
    const one = (await slice({})).data.job, j = (await slice({ filaments: two, extra_models: [{ model: TWO, copies: 2, filament: 2 }] })).data.job;
    assert.ok(j.grams > one.grams + 10 && j.filaments[1].grams > 5);
  });
  await t.test("on printers with several tools", async () => {
    const r = await Promise.all(["Bambu Lab H2D 0.4 nozzle", "Prusa XL 5T 0.4 nozzle", "Prusa MK4S MMU3 0.4 nozzle"].map((printer) => slice({ printer, filaments: two, color_bands: [{ from: 20, filament: 2 }] })));
    for (const x of r) assert.ok(!x.error && x.data.job.filaments.every((f: any) => f.grams > 2), x.text);
  });
  await t.test("another nozzle size changes the lines", async () => {
    const j = (await slice({ nozzle: 0.6 })).data.job;
    assert.equal(j.nozzle, 0.6);
    assert.match(readFileSync(j.gcode, "utf8"), /^; nozzle_diameter = 0.6$/m);
  });
  await t.test("settings for one filament only", async () => {
    const j = (await slice({ filaments: [{ ...two[0], overrides: { nozzle_temperature: 205 } }, two[1]], color_bands: [{ from: 20, filament: 2 }] })).data.job;
    assert.match(readFileSync(j.gcode, "utf8"), /^; nozzle_temperature = 205,220$/m);
  });
  await t.test("each colour is printed from the nearest slot, and the person sees which", async () => {
    await call(client, "panel_save_printer", { id: "p1s", preset: P1S, connection: "bambu-lan", host: "127.0.0.1", secret: "12345678", serial: SERIAL });
    bambu.printer.gcode_state = "IDLE"; person.answer = "accept"; person.asked = [];
    assert.match((await call(client, "start_print", { job_id: id, printer_id: "p1s" })).text, /accepted/);
    assert.deepEqual(bambu.commands.at(-1)!.ams_mapping, [1, 3]);
    assert.match(person.asked[0], /#FF0000 from AMS slot 2.*#0000FF from AMS slot 4/);
    bambu.printer.gcode_state = "IDLE"; bambu.printer.nozzle_diameter = "0.6";
    assert.match((await call(client, "start_print", { job_id: id, printer_id: "p1s" })).text, /0.6 mm nozzle/);
    const wide = (await slice({ nozzle: 0.6 })).data.job.id;
    assert.match((await call(client, "start_print", { job_id: wide, printer_id: "p1s" })).text, /accepted/, "a fitted 0.6 nozzle takes a 0.6 job");
    bambu.printer.gcode_state = "IDLE"; bambu.printer.nozzle_diameter = "0.4";
  });
  await t.test("heating needs a person, and an idle printer", async () => {
    const heat = (o: object, c = client) => call(c, "set_temperature", { printer_id: "p1s", ...o }), count = bambu.commands.length;
    person.answer = "decline";
    assert.match((await heat({ nozzle: 220 })).text, /did not confirm/);
    assert.match((await heat({ nozzle: 220 }, plain)).text, /can't ask/);
    assert.ok((await heat({ nozzle: 400 })).error);
    assert.equal(bambu.commands.length, count);
    person.answer = "accept";
    assert.match((await heat({ nozzle: 220, bed: 55 })).text, /heating to 220/);
    assert.equal(bambu.commands.at(-1)!.param, "M104 S220\nM140 S55\n");
    person.answer = "decline";
    assert.match((await heat({ nozzle: 0 })).text, /heater off/, "turning it off needs no question");
    bambu.printer.gcode_state = "RUNNING";
    assert.match((await heat({ nozzle: 0 })).text, /only be set while nothing is printing/);
    bambu.printer.gcode_state = "IDLE";
  });
});

test("objects print where they are put", async (t) => {
  const slice = (o: object) => call(client, "slice_model", { model: MODEL, printer: P1S, ...o });
  /** Each part's outer walls, as [left, right, front, back] from the middle of a 256 mm plate. A part is any run of walls near the place it should be. */
  const walls = (gcode: string, at: number[][]) => {
    const boxes = at.map(() => [Infinity, -Infinity, Infinity, -Infinity]);
    let x = 0, y = 0, on = false;
    for (const l of readFileSync(gcode, "utf8").split("\n")) {
      if (l.startsWith("; FEATURE:")) on = l.includes("Outer wall");
      else if (/^G[0-3] /.test(l)) {
        x = +(/ X([-\d.]+)/.exec(l)?.[1] ?? x); y = +(/ Y([-\d.]+)/.exec(l)?.[1] ?? y);
        if (!on || !/ E\.?\d/.test(l)) continue;
        const [u, v] = [x - 128, y - 128], k = at.map((p, i) => [Math.hypot(u - p[0], v - p[1]), i]).sort((a, b) => a[0] - b[0])[0][1], b = boxes[k];
        b[0] = Math.min(b[0], u); b[1] = Math.max(b[1], u); b[2] = Math.min(b[2], v); b[3] = Math.max(b[3], v);
      }
    }
    return boxes;
  };
  const near = (b: number[], [x, y]: number[], w: number, d: number) => assert.ok([b[0] - (x - w / 2), b[1] - (x + w / 2), b[2] - (y - d / 2), b[3] - (y + d / 2)].every((v) => Math.abs(v) < 2.8), `${b.map((v) => v.toFixed(1))} should be ${w} × ${d} around ${x}, ${y}`);
  await t.test("each with its own turn and size", async () => {
    const at = [[-60, 40], [70, -60]], r = await slice({ places: [{ at: at[0] }, { at: at[1], rotate: [0, 0, 90], scale: 0.5 }] });
    assert.ok(!r.error, r.text);
    const b = walls(r.data.job.gcode, at);
    near(b[0], at[0], 50, 45); near(b[1], at[1], 22.5, 25);
    assert.deepEqual(r.data.job.warnings, []);
  });
  await t.test("several solids, models and filaments", async () => {
    const at = [[-70, 60], [70, 60], [0, -50]], r = await slice({ model: TWO, filaments: [{ color: "#FF0000" }, { color: "#0000FF" }], body_filaments: [1, 2], places: [{ at: at[0] }, { at: at[1] }], extra_models: [{ model: MODEL, filament: 2, places: [{ at: at[2], rotate: [0, 0, 90] }] }] });
    assert.ok(!r.error, r.text);
    near(walls(r.data.job.gcode, at)[2], at[2], 45, 50);
    assert.ok(r.data.job.filaments.every((f: any) => f.grams > 1), r.text);
  });
  await t.test("overlaps are pointed out, and the edge is refused", async () => {
    const [joined, over] = await Promise.all([slice({ places: [{ at: [0, 0] }, { at: [20, 0] }] }), slice({ places: [{ at: [0, 0] }, { at: [115, 0] }] })]);
    assert.ok(joined.error); assert.match(joined.text, /Two objects overlap.*Move them apart/);
    assert.ok(over.error); assert.match(over.text, /hangs over the edge/);
  });
  await t.test("without places, unlike copies are arranged", async () => {
    const r = await slice({ places: [{}, { scale: 0.5 }, { rotate: [0, 0, 45] }] });
    assert.ok(!r.error, r.text); assert.deepEqual(r.data.job.warnings, []);
  });
});

test("uploads, cancelling and misspelled settings", async () => {
  const send = async (name: string, data: string) => (await call(client, "panel_upload", { name, data: Buffer.from(data).toString("base64"), first: true, last: true })).data.path as string;
  const a = await send("杯子.stl", "one"), b = await send("钥匙.stl", "two"), c = await send("杯子.stl", "three");
  assert.deepEqual([a, b, c].map((p) => p.split(/[\\/]/).pop()), ["杯子.stl", "钥匙.stl", "杯子 (2).stl"]);
  assert.equal(await send("杯子.stl", "one"), a, "the same file again is only opened");
  assert.equal(readFileSync(a, "utf8"), "one");
  // However many there are and however old, a model stays until the person deletes it.
  utimesSync(a, 1, 1);
  for (let i = 0; i < 32; i++) await send(`m${i}.stl`, String(i));
  const { models } = (await call(client, "panel_library", {})).data;
  assert.ok(statSync(a).size && models.some((m: { path: string }) => m.path === a));
  const quick = await start({}, { SLICEBRIDGE_WAIT_MS: "1" });
  try {
    const ids = await Promise.all([1, 2].map(async () => /job (\w{8})/.exec((await call(quick, "slice_model", { model: MODEL, printer: P1S, copies: 4 })).text)![1]));
    for (const job_id of ids.reverse()) assert.match((await call(quick, "cancel_job", { job_id })).text, /was cancelled/);
    for (const job_id of ids) { const r = await call(quick, "slice_status", { job_id }); assert.ok(r.error && /was cancelled/.test(r.text), r.text); }
  } finally { await quick.close(); }
  const wrong = await call(client, "slice_model", { model: MODEL, printer: P1S, bedType: "x" }).catch((e) => ({ error: true, text: String(e.message) }));
  assert.ok(wrong.error && /bedType/.test(wrong.text), wrong.text);
});

test("cutting, by tool", async (t) => {
  let id = "", pieces = 0;
  await t.test("an oversize part becomes pieces that fit", async () => {
    const r = await call(client, "cut_model", { model: MODEL, printer: P1S, scale: 6 });
    assert.ok(!r.error, r.text);
    ({ id } = r.data.cut); pieces = r.data.cut.pieces.length;
    assert.ok(pieces >= 2 && r.data.cut.joints.every((j: any) => j.count >= 1 && j.pieces.length === 2 && j.why), r.text);
    assert.match(r.text, /^Suggested joints: /m);
    assert.match(readFileSync(r.data.cut.guide, "utf8"), /## Assemble/);
    assert.equal((await call(client, "cut_status", { cut_id: id })).text, r.text);
  });
  await t.test("the panel hears how far it is, and gets a suggestion", async () => {
    const tip = (await call(client, "panel_cut_suggest", { model: MODEL, printer: P1S, scale: 6 })).data;
    assert.ok(tip.connector && /^[A-Z].*\.$/.test(tip.why), JSON.stringify(tip));
    const { id: other } = (await call(client, "panel_cut", { model: MODEL, printer: P1S, scale: 6, connector: "dovetail" })).data, parts: number[] = [];
    for (;;) {
      const { cut, progress } = (await call(client, "panel_cut_wait", { id: other })).data;
      parts.push(progress.part); assert.ok(progress.step);
      if (cut) { assert.ok(cut.extras.length && cut.steps.length); break; }
    }
    assert.ok(parts.at(-1) === 1 && parts.every((p, i) => p >= (parts[i - 1] ?? 0)), parts.join());
  });
  await t.test("printers with a closed border can cut too", async () => {
    for (const printer of ["Anycubic Kobra 3 0.4 nozzle", "Anycubic Kobra 3 Max 0.4 nozzle"]) { const r = await call(client, "cut_model", { model: MODEL, printer, scale: 10, connector: "none" }); assert.ok(!r.error && r.data.cut.pieces.length >= 2, r.text); }
  });
  await t.test("every piece and the dowels slice", async () => {
    const r = await call(client, "slice_pieces", { cut_id: id, overrides: { layer_height: 0.28, sparse_infill_density: 5 } });
    // On a busy computer some are still going when the tool has to answer.
    for (const [, job] of r.text.matchAll(/still slicing, job (\w+)/g)) { let text = ""; for (let i = 0; i < 12 && !text.startsWith("Job " + job + ":"); i++) ({ text } = await call(client, "slice_status", { job_id: job })); assert.match(text, /^Estimated /m); }
    assert.equal(r.text.match(/^Piece \d+: (job|still slicing)/gm)?.length, pieces, r.text);
    assert.match(r.text, /^Dowels, [\d.]+ mm.*: (job|still slicing)/m);
    assert.match(r.text, /^(All together|Without the \d+ not finished): /m);
  });
  await t.test("mistakes give a clear reason", async () => {
    assert.match((await call(client, "cut_model", { model: MODEL, printer: P1S })).text, /already fits/);
    assert.match((await call(client, "cut_status", { cut_id: "../../etc" })).text, /No cut/);
    assert.match((await call(client, "slice_pieces", { cut_id: id, pieces: [99] })).text, /No such pieces/);
  });
});
