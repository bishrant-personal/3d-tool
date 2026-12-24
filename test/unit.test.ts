import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bambuConnectUrl } from "../src/bambu.ts";
import { addToFile } from "../src/cli.ts";
import { evaluate } from "../src/condition.ts";
import { defaultCosts } from "../src/config.ts";
import { cost } from "../src/cost.ts";
import { packLayers, parseGcode } from "../src/gcode.ts";
import { Profiles } from "../src/profiles.ts";
import { applyOverrides } from "../src/settings.ts";
import { readUserPresets } from "../src/user-presets.ts";

const near = (a: number, b: number, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);

const store = () => ({
  BBL: { machine: {}, process: {}, filament: {} }, OrcaFilamentLibrary: { machine: {}, process: {}, filament: {} },
  Prusa: {
    machine: {
      base: { a: "parent", b: "parent", c: "parent" }, tpl: { name: "tpl", setting_id: "X", b: "template", c: "template" },
      P: { type: "machine", instantiation: "true", inherits: "base", include: ["tpl"], c: "own", printer_notes: "HF_NOZZLE", nozzle_diameter: ["0.4"], default_print_profile: "0.20mm Slow", default_filament_profile: ["Gone PLA"] },
    },
    process: {
      "0.20mm Slow": { instantiation: "true", compatible_printers: [], compatible_printers_condition: "printer_notes!~/.*HF_NOZZLE.*/", wall_loops: "2" },
      "0.10mm Fast": { instantiation: "true", compatible_printers_condition: "printer_notes=~/.*HF_NOZZLE.*/ and nozzle_diameter[0]==0.4", wall_loops: "2", post_process: [], inner_wall_speed: ["100", "200"], sparse_infill_density: "15%" },
      "0.20mm Fast": { instantiation: "true", compatible_printers_condition: "printer_notes=~/.*HF_NOZZLE.*/ and nozzle_diameter[0]==0.4", wall_loops: "2" },
    },
    filament: { "Generic ABS": { instantiation: "true" }, "Generic PLA @P": { instantiation: "true", nozzle_temperature: ["220"], nozzle_temperature_range_low: ["190"], nozzle_temperature_range_high: ["240"] } },
  },
}) as never;

test("presets merge parent, then includes, then own keys", () => {
  const m = new Profiles(store()).resolve("Prusa", "machine", "P");
  assert.deepEqual([m.a, m.b, m.c, m.name, m.setting_id], ["parent", "template", "own", "P", undefined]);
});

test("a default for another nozzle falls back to the same layer height and to PLA", () => {
  const p = new Profiles(store());
  assert.deepEqual(p.compatible("P", "process"), ["0.10mm Fast", "0.20mm Fast"]);
  assert.equal(p.defaults("P").process, "0.20mm Fast");
  assert.equal(p.defaults("P").filament, "Generic PLA @P");
});

test("conditions", () => {
  const v = { printer_notes: "A\nPRINTER_MODEL_MK4S\n", nozzle_diameter: ["0.4"] };
  assert.equal(evaluate("printer_notes=~/.*MK4S.*/ and nozzle_diameter[0]==0.4", v), true);
  assert.equal(evaluate("printer_notes!~/.*MK4S.*/ or !(nozzle_diameter[0]>0.3)", v), false);
  assert.throws(() => evaluate("nozzle_diameter[0]==", v));
  assert.throws(() => evaluate("a ; b", v));
});

test("overrides are checked", () => {
  const p = new Profiles(store()), pr = p.resolve("Prusa", "process", "0.10mm Fast"), f = p.resolve("Prusa", "filament", "Generic PLA @P");
  const go = (o: Record<string, string | number | boolean>) => applyOverrides(p, pr, f, o);
  const r = go({ sparse_infill_density: 40, inner_wall_speed: 150, wall_loops: "4", nozzle_temperature: 230 });
  assert.equal(r.process.sparse_infill_density, "40%");
  assert.deepEqual(r.process.inner_wall_speed, ["150", "150"]);
  assert.deepEqual(r.filament.nozzle_temperature, ["230"]);
  assert.equal(pr.wall_loops, "2", "the shared preset must not change");
  for (const bad of [{ post_process: "rm -rf /" }, { machine_start_gcode: "M104 S999" }, { layer_change_gcode: "x" }, { compatible_printers: "x" }, { nope: 1 }, { nozzle_temperature: 300 }, { sparse_infill_density: 140 }, { wall_loops: "abc" }, { seam_position: "left" }, { wall_loops: "2\nM104" }])
    assert.throws(() => go(bad as never), JSON.stringify(bad));
});

test("cost", () => {
  const c = cost({ filaments: [{ preset: "x", grams: 60, perKg: 25 }, { preset: "y", grams: 40, perKg: 12.5 }], seconds: 7200, copies: 2 }, { ...defaultCosts, electricityPerKwh: 0.5, averageWatts: 100, machinePerHour: 1, labourPerHour: 30, labourMinutes: 10, failurePercent: 20, markupPercent: 50 });
  // attempt = 2 + 0.10 + 2 = 4.10; with failures 5.125; plus 5 labour
  near(c.failures, 1.025); near(c.total, 10.13); near(c.quote, 15.19); near(c.perPart, 5.06);
});

test("G-code: arcs, relative and absolute extrusion, travel, both comment styles", () => {
  const L = parseGcode("M83\nG1 X5 Y5 E9\n;LAYER_CHANGE\n;Z:0.2\n;TYPE:Outer wall\n;WIDTH:0.5\nG1 X0 Y0 F100\nG1 X10 E1\nG3 X0 Y10 I-10 J0 E1\nG1 X50 Y50\nG1 E-1\n; CHANGE_LAYER\n; Z_HEIGHT: 0.4\n; FEATURE: Sparse infill\nM82\nG92 E0\nG1 X60 E2\nG1 X70 E1\n");
  assert.equal(L.length, 2);
  assert.deepEqual([L[0].z, L[1].z, L[1].features.length], [0.2, 0.4, 1]);
  let length = 0;
  for (let i = 0; i < L[0].segments.length; i += 5) length += Math.hypot(L[0].segments[i + 2] - L[0].segments[i], L[0].segments[i + 3] - L[0].segments[i + 1]);
  near(length, 10 + Math.PI * 5, 0.1);
  const a = packLayers(L, 0, 1), b = packLayers(L, a.next!, 1);
  assert.deepEqual([a.layers.length, a.next, b.next], [1, 1, null]);
  assert.equal(Buffer.from(a.data, "base64").length, L[0].features.length * 12);
});

test("Bambu Connect link matches Bambu's documented example", () => {
  assert.equal(bambuConnectUrl("/tmp/cube.gcode.3mf", "Cube"), "bambu-connect://import-file?path=%2Ftmp%2Fcube.gcode.3mf&name=Cube&version=1.0.0");
});

test("presets saved in the OrcaSlicer app are offered and inherit from the official ones", () => {
  const dir = process.env.ORCA_DATA_DIR = mkdtempSync(join(tmpdir(), "orca-"));
  const put = (kind: string, o: Record<string, unknown>) => { mkdirSync(join(dir, "user/default", kind), { recursive: true }); writeFileSync(join(dir, "user/default", kind, `${o.name}.json`), JSON.stringify(o)); };
  put("machine", { name: "My P", inherits: "P", c: "mine" });
  put("process", { name: "Strong", inherits: "0.20mm Fast", wall_loops: "6" });
  put("filament", { name: "Orphan", inherits: "Not here" });
  const p = new Profiles(store());
  p.setUser(readUserPresets());
  assert.ok(p.printers().some((x) => x.name === "My P"));
  assert.deepEqual([p.resolve("Prusa", "machine", "My P").c, p.resolve("Prusa", "machine", "My P").a], ["mine", "parent"]);
  assert.equal(p.compatible("My P", "process")[0], "Strong");
  assert.equal(p.resolve("Prusa", "process", "Strong").wall_loops, "6");
  assert.ok(!p.compatible("P", "filament").includes("Orphan"));
});

test("setup keeps an app's other settings, and leaves a file it can't read alone", () => {
  const f = join(mkdtempSync(join(tmpdir(), "app-")), "mcp.json");
  writeFileSync(f, JSON.stringify({ theme: "x", mcpServers: { other: { command: "o" } } }));
  addToFile(f, "node", ["s.js"]);
  assert.deepEqual(JSON.parse(readFileSync(f, "utf8")), { theme: "x", mcpServers: { other: { command: "o" }, slicebridge: { command: "node", args: ["s.js"] } } });
  writeFileSync(f, "{ // comment\n}");
  assert.throws(() => addToFile(f, "node", []), /left alone/);
  assert.equal(readFileSync(f, "utf8"), "{ // comment\n}");
});
