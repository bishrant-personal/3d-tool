import assert from "node:assert/strict";
import { abrasive, bedMax, cautions, clogs, drying, shipped } from "../src/nozzles.ts";
import { test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bambuConnectUrl } from "../src/bambu.ts";
import { addToFile } from "../src/cli.ts";
import { evaluate } from "../src/condition.ts";
import { filamentSlots } from "../src/orca.ts";
import { defaultCosts } from "../src/config.ts";
import { fromExchangeRateApi, fromRastraBank } from "../src/rate.ts";
import { cost } from "../src/cost.ts";
import { filamentPrice } from "../src/prices.ts";
import { packLayers, parseGcode } from "../src/gcode.ts";
import { Profiles, forCommandLine, forNozzle } from "../src/profiles.ts";
import { looks } from "../src/looks.ts";
import { apply, stack } from "../src/rules.ts";
import { unmet } from "../src/fields.ts";
import { applyOverrides, TABS, tabsFor, fieldValues } from "../src/settings.ts";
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

const plain = { type: "PLA", from: "maker" as const }, power = { watts: 100, from: "usual" as const };
test("cost", () => {
  const c = cost({ filaments: [{ ...plain, preset: "x", grams: 60, perKg: 25 }, { ...plain, preset: "y", grams: 40, perKg: 12.5 }], seconds: 7200, copies: 2, power }, { ...defaultCosts, electricityPerKwh: 0.5, machinePerHour: 1, labourPerHour: 30, labourMinutes: 10, wastePercent: 10, failurePercent: 20, markupPercent: 50 });
  // making = 2 + 0.2 waste + 0.10 + 2 = 4.30; a fifth more for failures; plus 5 labour
  near(c.waste!, 0.2); near(c.failures, 0.86); near(c.total, 10.16); near(c.quote, 15.24); near(c.perPart, 5.08);
  // Small prints still add up to the paisa in rupees, and a price typed in rupees reads as one.
  const small = { filaments: [{ ...plain, preset: "x", grams: 1.3, perKg: 15.99 }], seconds: 700, copies: 1, power }, s = cost(small, { ...defaultCosts, electricityPerKwh: 14 / 148.86 });
  assert.ok(Math.abs((s.lines!.reduce((a, [, v]) => a + v, 0) - s.total) * 148.86) < 0.005);
  assert.match(s.assumptions[1], / 0\.094048 USD per kWh$/);
  assert.equal(cost(small, { ...defaultCosts, minimumQuote: 3 }).quote, 3);
  // A harder material fails more often, and a filament that isn't used doesn't count.
  const hard = (grams: number) => cost({ ...small, filaments: [...small.filaments, { ...plain, type: "PA-CF", preset: "z", grams, perKg: 60 }] }, defaultCosts).used.failurePercent;
  assert.ok(hard(5) > s.used.failurePercent); assert.equal(hard(0), s.used.failurePercent);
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

test("the rupee rate is the newest one published, per dollar", () => {
  const day = (date: string, sell: string, unit = 1) => ({ date, rates: [{ currency: { iso3: "INR", unit: 100 }, sell: "160.15" }, { currency: { iso3: "USD", unit }, sell }] });
  assert.deepEqual(fromRastraBank({ data: { payload: [day("2026-12-22", "148.10"), day("2026-12-23", "148.77")] } }), { nprPerUsd: 148.77, date: "2026-12-23", source: "Nepal Rastra Bank" });
  assert.equal(fromRastraBank({ data: { payload: [day("2026-12-23", "1487.7", 10)] } }).nprPerUsd, 148.77);
  assert.throws(() => fromRastraBank({ data: { payload: [] } }));
  assert.deepEqual(fromExchangeRateApi({ rates: { NPR: 148.657286 }, time_last_update_unix: 1798070551 }), { nprPerUsd: 148.66, date: "2026-12-24", source: "exchangerate-api.com" });
  assert.throws(() => fromExchangeRateApi({ rates: {} }));
});

test("printer presets the command line would refuse are corrected, and others left alone", () => {
  const ring = forCommandLine({ name: "x", printable_area: ["0x0", "255x0", "255x255", "0x255"], bed_exclude_area: ["0x0", "255x0", "255x255", "0x255", "0x0", "2x2", "2x253", "253x253", "253x2", "2x2"], retraction_distances_when_cut: ["0"] });
  assert.deepEqual(ring.printable_area, ["2x2", "253x2", "253x253", "2x253"]);
  assert.deepEqual([ring.bed_exclude_area, ring.retraction_distances_when_cut], [[], ["18"]]);
  const corner = { name: "y", printable_area: ["0x0", "256x0", "256x256", "0x256"], bed_exclude_area: ["0x0", "18x0", "18x28", "0x28"], retraction_distances_when_cut: ["12"] };
  assert.deepEqual(forCommandLine(corner), corner);
  const old = { name: "z", gcode_flavor: "marlin", layer_change_gcode: ";LAYER" };
  assert.equal(forCommandLine(old, "Anycubic").layer_change_gcode, ";LAYER\nG92 E0");
  assert.deepEqual(forCommandLine({ ...old, use_relative_e_distances: "0" }, "Anycubic"), { ...old, use_relative_e_distances: "0" }, "absolute extrusion must not be reset");
  assert.match(String(forCommandLine({ ...old, before_layer_change_gcode: ";G92 E0.0" }, "Anycubic").layer_change_gcode), /G92 E0$/, "a commented line is no reset");
  assert.deepEqual(forCommandLine(old, "BBL"), old);
});

test("the model list keeps names, hides what was deleted, and never touches files elsewhere", async () => {
  const { deleteAsset, library, renameAsset } = await import("../src/library.ts"), was = process.env.SLICEBRIDGE_HOME, home = mkdtempSync(join(tmpdir(), "library-"));
  process.env.SLICEBRIDGE_HOME = home;
  try {
    mkdirSync(join(home, "models")); mkdirSync(join(home, "jobs", "abcd1234"), { recursive: true });
    const copy = join(home, "models", "a.stl"), other = join(mkdtempSync(join(tmpdir(), "elsewhere-")), "b.stl");
    writeFileSync(copy, "x"); writeFileSync(other, "x");
    writeFileSync(join(home, "jobs", "abcd1234", "slicebridge.json"), JSON.stringify({ model: other, seconds: 60, cost: { quote: 2 }, printer: "P" }));
    const names = () => library().filter((a) => a.path === copy || a.path === other).map((a) => a.name).sort();
    assert.deepEqual(names(), ["a.stl", "b.stl"]);
    renameAsset(copy, "  My   part "); assert.deepEqual(names(), ["My part", "b.stl"]);
    deleteAsset(other, false); deleteAsset(copy, false); assert.deepEqual(names(), []);
    deleteAsset(copy, true); assert.deepEqual(names(), ["My part"]);
    const notes = JSON.parse(readFileSync(join(home, "library.json"), "utf8")), old = new Date(Date.now() - 3_600_000);
    utimesSync(copy, old, old);
    writeFileSync(join(home, "library.json"), JSON.stringify({ ...notes, deleted: { [copy]: Date.now() - 600_000, [other]: Date.now() - 600_000 } }));
    utimesSync(other, old, old); utimesSync(join(home, "jobs", "abcd1234", "slicebridge.json"), old, old);
    assert.deepEqual(names(), []);
    assert.deepEqual([existsSync(copy), existsSync(other)], [false, true]);
    assert.throws(() => deleteAsset("C:/nowhere.stl", false), /isn't in the list/);
  } finally { if (was === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = was; }
});

test("a model has the colour in its name until the person gives it another", async () => {
  const { colourAsset, dressFor, library, namedColour } = await import("../src/library.ts"), was = process.env.SLICEBRIDGE_HOME;
  process.env.SLICEBRIDGE_HOME = mkdtempSync(join(tmpdir(), "colours-"));
  try {
    assert.deepEqual(["Cap (black)", "Sun (yellow or orange)", "Shade (white or natural PETG)", "Back ring, one quarter (orange red)", "Lid (Apple AirPods 3)", "Redwood (2)", "Stand"].map((n) => namedColour(n)?.name), ["Black", "Yellow", "White", "Orange red", undefined, undefined, undefined]);
    const cap = () => library().find((a) => a.name === "Cap (black)")!, stand = library().find((a) => a.name === "Ribbon Book Stand")!;
    assert.equal(cap().dress?.looks[0].name, "Black"); assert.equal(stand.dress?.looks[0].name, "Ochre"); assert.equal(cap().recoloured, undefined);
    colourAsset([cap().path, stand.path], { name: "Jade White", color: "#FFFFFF" });
    assert.deepEqual([cap().dress, dressFor(stand.path)], [{ looks: [{ name: "Jade White", color: "#FFFFFF" }] }, { looks: [{ name: "Jade White", color: "#FFFFFF" }] }]); assert.equal(cap().recoloured, true);
    colourAsset([cap().path, stand.path]); assert.equal(cap().dress?.looks[0].name, "Black"); assert.equal(cap().recoloured, undefined);
  } finally { if (was === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = was; }
});

test("a model made for the person goes in a category, and one only tried out isn't listed", async () => {
  const { addModels, library } = await import("../src/library.ts"), keep = { ...process.env }, home = mkdtempSync(join(tmpdir(), "made-")), temp = mkdtempSync(join(tmpdir(), "tried-"));
  process.env.SLICEBRIDGE_HOME = home;
  try {
    mkdirSync(join(home, "jobs", "abcd1234"), { recursive: true });
    const tried = join(temp, "ny-roof-5.stl"), theirs = join(mkdtempSync(join(tmpdir(), "elsewhere-")), "theirs.stl"), at = (name: string) => library().find((a) => a.name === name);
    writeFileSync(tried, "x"); writeFileSync(theirs, "y");
    const sliced = (model: string) => writeFileSync(join(home, "jobs", "abcd1234", "slicebridge.json"), JSON.stringify({ model, seconds: 60, cost: { quote: 2 }, printer: "P" }));
    process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp;
    sliced(tried); assert.equal(at("ny-roof-5.stl"), undefined);
    sliced(theirs); assert.equal(at("theirs.stl")?.category, "New models");
    // Test prints of a model still being made, in another copy of this tool.
    const copy = join(mkdtempSync(join(tmpdir(), "elsewhere-")), "stands-copy"), made = join(copy, "models", "ready", "elephant-stand.stl"); mkdirSync(join(copy, "models", "ready"), { recursive: true }); writeFileSync(made, "z"); process.env.TEMP = process.env.TMP = process.env.TMPDIR = join(temp, "not-here");
    sliced(made); assert.equal(at("elephant-stand.stl")?.category, "New models"); writeFileSync(join(copy, "package.json"), '{"name":"slicebridge"}'); assert.equal(at("elephant-stand.stl"), undefined);
    process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp;
    const { files: [f] } = addModels([{ path: tried, name: "Roof 5" }], "land BLOCKS", "Temple");
    rmSync(tried);
    assert.deepEqual([at("Roof 5")?.category, at("Roof 5")?.set?.name, at("Roof 5")?.path, existsSync(f.path)], ["Land blocks", "Temple", f.path, true]);
    writeFileSync(tried, "other"); assert.notEqual(addModels([{ path: tried, name: "Roof 5b" }], "Toys").files[0].path, f.path); assert.equal(at("Roof 5b")?.set, undefined);
    assert.throws(() => addModels([{ path: tried, name: "a" }], "New models"), /Name a category/);
    assert.throws(() => addModels([{ path: join(temp, "none.stl"), name: "a" }], "Toys"), /There is no/);
  } finally { for (const k of ["SLICEBRIDGE_HOME", "TEMP", "TMP", "TMPDIR"]) if (keep[k] === undefined) delete process.env[k]; else process.env[k] = keep[k]; }
});

test("moving the tool's folder keeps its models in their folders, with their prices and colours", async () => {
  const { colourAsset, library, whereNow } = await import("../src/library.ts"), was = process.env.SLICEBRIDGE_HOME, home = mkdtempSync(join(tmpdir(), "moved-")), own = join(import.meta.dirname, "..", "models", "ready");
  process.env.SLICEBRIDGE_HOME = home;
  try {
    const old = join(home, "old", "models", "ready"), gone = join(old, "pebble-clock-cap.stl"), now = join(own, "pebble-clock-cap.stl");
    mkdirSync(join(home, "jobs", "abcd1234"), { recursive: true });
    writeFileSync(join(home, "jobs", "abcd1234", "slicebridge.json"), JSON.stringify({ model: gone, seconds: 60, cost: { quote: 2 }, printer: "P" }));
    writeFileSync(join(home, "library.json"), JSON.stringify({ colours: { [gone]: { name: "Red", color: "#ff0000" } } }));
    const caps = () => library().filter((a) => a.path.endsWith("pebble-clock-cap.stl"));
    const right = () => { const all = caps(); assert.equal(all.length, 1); assert.deepEqual([all[0].path, all[0].category, all[0].set?.name, all[0].last?.quote, all[0].dress?.looks[0].name], [now, "Clocks", "Pebble Clock", 2, "Red"]); };
    right();
    // The old address may also still open, as a link to the new one.
    mkdirSync(join(home, "old")); symlinkSync(join(own, ".."), join(home, "old", "models"), "junction");
    right();
    colourAsset([now], { name: "Blue", color: "#0000ff" }); assert.equal(caps()[0].dress?.looks[0].name, "Blue");
    // Another file that only has the same name is the person's own.
    const theirs = join(home, "theirs", "models", "ready"); mkdirSync(theirs, { recursive: true }); writeFileSync(join(theirs, "pebble-clock-cap.stl"), "x");
    assert.equal(whereNow(join(theirs, "pebble-clock-cap.stl")), join(theirs, "pebble-clock-cap.stl"));
  } finally { if (was === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = was; }
});

test("parts of one model share a folder, and a model can be put in another", async () => {
  const { deleteAsset, library, placeAssets, renameAsset } = await import("../src/library.ts"), was = process.env.SLICEBRIDGE_HOME, home = mkdtempSync(join(tmpdir(), "folders-"));
  process.env.SLICEBRIDGE_HOME = home;
  try {
    mkdirSync(join(home, "models")); mkdirSync(join(home, "cuts", "ab12"), { recursive: true });
    const model = join(home, "models", "box.stl"), piece = (n: number) => join(home, "cuts", "ab12", `piece-${n}.stl`), dowel = join(home, "cuts", "ab12", "dowel.stl");
    for (const f of [model, piece(1), piece(2), dowel]) writeFileSync(f, "x");
    writeFileSync(join(home, "cuts", "ab12", "cut.json"), JSON.stringify({ model, printer: "P", pieces: [1, 2].map((id) => ({ id, file: piece(id) })), dowels: [{ file: dowel, diameter: 5, count: 4 }] }));
    const at = (path: string) => library().find((a) => a.path === path)!;
    assert.deepEqual([at(piece(1)).name, at(piece(1)).set?.name, at(dowel).copies, at(model).set], ["Piece 1", "box.stl, cut", 4, undefined]);
    assert.equal(at(piece(1)).set!.id, at(dowel).set!.id);
    const cap = library().find((a) => a.name === "Cap")!; assert.deepEqual([cap.category, cap.set?.name], ["Home", "Bottle"]);
    renameAsset(at(piece(1)).set!.id, "My box"); assert.equal(at(piece(2)).set!.name, "My box");
    placeAssets([model, piece(1)], " Boxes ", "Spares"); assert.deepEqual([at(model).category, at(model).set?.name, at(piece(1)).set?.id === at(model).set?.id], ["Boxes", "Spares", true]);
    placeAssets([model], "", ""); assert.deepEqual([at(model).category, at(model).set], ["New models", undefined]);
    deleteAsset(piece(2), false); assert.equal(at(piece(2)), undefined); assert.ok(existsSync(piece(2)));
  } finally { if (was === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = was; }
});

test("preset rules limit the maker's value and never raise a ceiling or lower a floor", () => {
  assert.deepEqual([apply("<60", "200"), apply("<60", "45"), apply("<60", "0"), apply("<60", "50%"), apply("<60", undefined)], ["60", undefined, undefined, undefined, undefined]);
  assert.deepEqual([apply(">6", "2"), apply(">6", "8"), apply(">6", undefined)], ["6", undefined, "6"]);
  assert.deepEqual([apply("x1.05", "0.98"), apply("gyroid", "grid"), apply("gyroid", "gyroid")], ["1.029", "gyroid", undefined]);
  // One preset on top of another starts from what the first one left, and layers stay within the printer's limits.
  assert.deepEqual(stack({ top: "5", layer_height: "0.2" }, [{ top: "<4", layer_height: "0.28" }, { top: ">5" }], [0.08, 0.25]), { layer_height: "0.25" });
});

test("preset rules can follow the layer height, whichever preset set it", () => {
  const gap = [{ support_top_z_distance: ">=0.2mm", top_shell_layers: ">3, >1mm thick" }], of = (layer: string, sets = gap as Record<string, string>[], hand?: string) => stack({ layer_height: layer, support_top_z_distance: "0.1", top_shell_layers: "3" }, sets, [0.04, 0.56], hand);
  assert.deepEqual(of("0.2"), { support_top_z_distance: "0.2", top_shell_layers: "5" });
  assert.deepEqual(of("0.08"), { support_top_z_distance: "0.24", top_shell_layers: "13" });
  assert.deepEqual(of("0.42"), { support_top_z_distance: "0.42" });
  assert.equal(of("0.2", [...gap, { layer_height: "0.28" }]).support_top_z_distance, "0.28", "a preset put on later counts too");
  assert.equal(of("0.2", gap, "0.12").support_top_z_distance, "0.24", "so does a height set by hand");
  assert.equal(stack({ filament_flow_ratio: "1.02" }, [{ filament_flow_ratio: "x1.05, <1.05" }]).filament_flow_ratio, "1.05");
});

test("filaments are known by name where their type says too little", () => {
  assert.ok(abrasive("Elegoo PLA-CF @System", "PLA") && abrasive("Generic PLA Glow", "PLA") && abrasive("Bambu PA6-GF", "PA6-GF"));
  assert.ok(!abrasive("Generic PA @System", "PA", 40) && !abrasive("Bambu PLA Galaxy", "PLA", 3) && !abrasive("Bambu PLA Basic", "PLA", 3));
  assert.ok(clogs("Bambu PLA Wood", "PLA", 0.2) && !clogs("Bambu PLA Wood", "PLA", 0.4) && clogs("Bambu PLA-CF", "PLA-CF", 0.4, true) && clogs("Bambu TPU 85A", "TPU", 0.3));
  assert.deepEqual([shipped("Bambu Lab P1S 0.4 nozzle"), shipped("Anycubic Kobra 2 Neo 0.4 nozzle").maxTemp, shipped("Bambu Lab X1 Carbon 0.4 nozzle").material], [{ material: "stainless", maxTemp: 300 }, 260, "hardened"]);
});

test("a filament only for supports has no say in the presets", () => {
  const roll = (preset: string, type: string) => ({ preset, filament: { filament_type: [type] } as never }), of = (...rolls: ReturnType<typeof roll>[]) => looks("Bambu Lab P1S 0.4 nozzle", "BBL", { nozzle_diameter: ["0.4"] } as never, rolls, { layer_height: "0.2", inner_wall_line_width: "0.45" });
  assert.equal(of(roll("Bambu PLA Basic", "PLA"), roll("Bambu Support For PLA", "PLA")).find((l) => l.id === "strong")?.no, undefined);
  assert.match(of(roll("Bambu Support For PLA", "PLA")).find((l) => l.id === "strong")!.no!, /supports/);
});

test("presets follow the printer and the filament", () => {
  const m = { nozzle_diameter: ["0.4"], min_layer_height: ["0.08"], max_layer_height: ["0.25"], printer_structure: "i3" }, values = { layer_height: "0.2", wall_loops: "2" };
  const others = { nozzles: [0.25, 0.4, 0.6].map((size) => ({ size, preset: `Prusa MK4S ${size} nozzle` })), filaments: [{ preset: "Generic PLA", type: "PLA" }, { preset: "Generic TPU", type: "TPU" }, { preset: "Generic ABS", type: "ABS" }, { preset: "Generic PLA Silk", type: "PLA" }] };
  const of = (types: string | string[], machine: object = m, printer = "Prusa MK4S 0.4 nozzle", vendor = "Prusa") => Object.fromEntries(looks(printer, vendor, machine as never, [types].flat().map((type) => ({ preset: `Generic ${type}`, filament: { filament_type: [type] } as never })), values, others).map((l) => [l.id, l]));
  const pla = of("PLA");
  assert.deepEqual([pla["soft-flex"].no, pla["warp-guard"].no, pla["silk-shine"].no], ["Needs TPU", "Barely warps. A brim is enough", "Needs a silk filament"]);
  // What can't be used says what to change, and as little as possible.
  assert.deepEqual([pla["soft-flex"].fix, pla["silk-shine"].fix], [{ slots: [0], filament: "Generic TPU" }, { slots: [0], filament: "Generic PLA Silk" }]);
  assert.equal(of("TPU")["soft-flex"].no, undefined);
  const wide = of("PLA", { ...m, nozzle_diameter: ["0.6"] }).miniature;
  assert.match(wide.no!, /Lines are wider/); assert.equal(wide.fix!.nozzle!.size, 0.4); assert.equal(wide.fix!.filament, undefined);
  assert.match(of("ABS", m, "Bambu Lab A1 mini 0.4 nozzle", "BBL")["warp-guard"].no!, /too cool/);
  // Every filament in the print has to suit, and the one that doesn't is the one to change.
  const two = of(["PLA", "TPU"]);
  assert.match(two.smooth.no!, /\(filament 2 is TPU\)/); assert.deepEqual(two.smooth.fix!.slots, [1]);
  assert.equal(of(["PLA", "PETG"]).watertight.filament.length, 2);
});

test("a preset only advises a filament this printer and print can take", () => {
  const spool = (preset: string, type: string, heat: number, low: number, high: number, plate = 60) => ({ preset, type, heat, range: [low, high], plate });
  const PLA = spool("Generic PLA", "PLA", 220, 190, 240), ABS = spool("Generic ABS", "ABS", 260, 240, 280, 90), PC = spool("Generic PC", "PC", 270, 260, 290, 110), CF = spool("Generic PA-CF", "PA-CF", 280, 260, 300, 90), HOT = spool("Generic PA", "PA", 300, 280, 320, 90), TPU = spool("Generic TPU", "TPU", 230, 200, 250, 35), SUP = spool("Generic Support For PLA", "PLA", 220, 190, 240);
  const fix = (id: string, rolls: ReturnType<typeof spool>[], filaments: ReturnType<typeof spool>[], printer = "Prusa MK4S 0.4 nozzle") => looks(printer, "Prusa", { nozzle_diameter: ["0.4"] } as never, rolls.map((r) => ({ preset: r.preset, filament: { filament_type: [r.type], nozzle_temperature: [String(r.heat)], nozzle_temperature_range_low: [String(r.range[0])], nozzle_temperature_range_high: [String(r.range[1])] } as never })), { layer_height: "0.2" }, { nozzles: [], filaments }).find((l) => l.id === id)!.fix;
  // Too hot for the nozzle, too hot for the plate, and fibre on brass.
  assert.equal(fix("warp-guard", [PLA], [CF, HOT, ABS])!.filament, "Generic ABS");
  assert.equal(fix("warp-guard", [PLA], [CF, HOT]), undefined);
  assert.equal(fix("warp-guard", [PLA], [PC, ABS], "Bambu Lab P1S 0.4 nozzle")!.filament, "Generic ABS");
  assert.equal(fix("warp-guard", [PLA], [CF, ABS], "Bambu Lab X1 Carbon 0.4 nozzle")!.filament, "Generic PA-CF");
  // What stays in the print decides what can join it. A support filament that can't stay is changed too.
  assert.deepEqual(fix("strong", [PLA, TPU], [ABS, PLA]), { slots: [1], filament: "Generic PLA" });
  assert.equal(fix("strong", [PLA, TPU], [ABS]), undefined);
  assert.deepEqual([fix("warp-guard", [PLA, SUP], [ABS])!.slots, fix("soft-flex", [PLA, SUP], [TPU])!.slots], [[0, 1], [0]]);
});

test("presets suit the material and the machine", () => {
  const of = (preset: string, type: string, printer = "Bambu Lab P1S 0.4 nozzle", structure?: string) => Object.fromEntries(looks(printer, "BBL", { nozzle_diameter: ["0.4"], printer_structure: structure } as never, [{ preset, filament: { filament_type: [type] } as never }], { layer_height: "0.2" }).map((l) => [l.id, l]));
  assert.equal(of("Generic PLA", "PLA")["fast-draft"].process.sparse_infill_density, "<10");
  assert.deepEqual([of("Generic PC", "PC").watertight.no, of("Generic PA", "PA").watertight.no], [undefined, undefined]); assert.match(of("Generic PA-CF", "PA-CF").watertight.no!, /Filler/);
  assert.match(of("Generic PLA", "PLA").watertight.note!, /^If it leaks/);
  assert.match(of("Generic ASA", "ASA")["costume-helmet"].note!, /door shut/); assert.match(of("Generic ASA", "ASA", "Bambu Lab A1 0.4 nozzle")["costume-helmet"].no!, /warp/);
  assert.match(of("Eolas Prints TPU D60 UV Resistant", "TPU")["soft-flex"].no!, /stiff/); assert.deepEqual([of("Generic TPU 95A", "TPU")["soft-flex"].no, of("COEX TPE 30D", "TPU")["soft-flex"].no], [undefined, undefined]);
  const speed = (printer: string, structure?: string) => of("Generic PLA", "PLA", printer, structure).lithophane.process.outer_wall_speed;
  assert.deepEqual([speed("Prusa XL 0.4 nozzle"), speed("Prusa XL 5T 0.4 nozzle"), speed("Anycubic Predator 0.4 nozzle"), speed("Bambu Lab P1S 0.4 nozzle", "corexy"), speed("Prusa MK4S 0.4 nozzle"), speed("Bambu Lab A1 0.4 nozzle", "i3")], ["<60", "<60", "<60", "<60", "<30", "<30"]);
});

test("settings are checked the way OrcaSlicer reads them", () => {
  const p = new Profiles(store()), f = { ...p.resolve("Prusa", "filament", "Generic PLA @P"), nozzle_temperature_range_low: ["190"], nozzle_temperature_range_high: ["240"] };
  const pr = { ...p.resolve("Prusa", "process", "0.10mm Fast"), support_type: "tree(auto)", support_style: "organic", support_line_width: "0.42" };
  const go = (o: Record<string, string | number | boolean>) => applyOverrides(Object.assign(Object.create(p), { knownKeys: (k: string) => new Set(k === "process" ? ["support_line_width", "flush_into_objects"] : ["nozzle_temperature_range_high"]) }), pr, f, o);
  for (const [o, why] of [[{ wall_loops: 2.5 }, /whole number/], [{ outer_wall_speed: "1e999" }, /a number/], [{ outer_wall_speed: "50%" }, /a number/], [{ raft_layers: "3.7" }, /whole number/], [{ line_width: "0,5" }, /number or a percentage/], [{ line_width: 99999 }, /0 to 10 mm/], [{ line_width: "5000%" }, /0 to 1000 %/], [{ scarf_joint_speed: 0 }, /1 mm\/s or more/], [{ tree_support_tip_diameter: 0 }, /0.1 to 10/],
    [{ infill_wall_overlap: "900%" }, /-100 to 100 %/], [{ support_top_z_distance: 99 }, /0 to 5/], [{ support_line_width: "0,4" }, /is not a number/], [{ flush_into_objects: true }, /lose its colours/], [{ nozzle_temperature_range_high: 400, nozzle_temperature: 300 }, /190 to 240/]] as const) assert.throws(() => go(o as never), why, JSON.stringify(o));
  assert.deepEqual(go({ line_width: "120 %", infill_wall_overlap: "-5%", flush_into_objects: false, adaptive_infill_mode: "lobes", support_line_width: "105%" }).applied, { line_width: "120%", infill_wall_overlap: "-5%", flush_into_objects: "0", adaptive_infill_mode: "lobes", support_line_width: "105%" });
  assert.equal(go({ support_type: "normal(auto)" }).process.support_style, "default");
  assert.equal(go({}).process.support_style, "organic");
});

test("old names of settings become the new ones, and the nearest preset wins", () => {
  const s = store() as any;
  s.Prusa.filament.old = { chamber_temperatures: ["0"] }; s.Prusa.filament.kid = { inherits: "old", chamber_temperature: ["60"] }; s.Prusa.filament.late = { inherits: "kid", chamber_temperatures: ["45"] };
  s.Prusa.process.old = { wall_infill_order: "inner wall/outer wall/infill", sparse_infill_anchor: "2,5" };
  const p = new Profiles(s), at = (n: string) => p.resolve("Prusa", "filament", n);
  assert.deepEqual([at("kid").chamber_temperature, at("late").chamber_temperature, at("late").chamber_temperatures], [["60"], ["45"], undefined]);
  const o = p.resolve("Prusa", "process", "old");
  assert.deepEqual([o.wall_sequence, o.infill_anchor], ["inner wall/outer wall", "2.5"]);
  assert.deepEqual(applyOverrides(p, o, at("old"), { chamber_temperatures: 50 }).filament.chamber_temperature, ["50"]);
});

test("a setting says what it needs first", () => {
  const all = new Map(TABS.flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => [f.key, f] as const)))), say = (k: string, v: Record<string, string>) => unmet(all.get(k)!, (x) => v[x])?.say;
  for (const f of all.values()) for (const n of f.needs ?? []) { const lead = all.get(n.key); assert.ok(lead, `${f.key} needs ${n.key}`); for (const v of [...n.is ?? [], ...n.not ?? []]) if (lead.options) assert.ok(lead.options.includes(v), `${n.key} has no ${v}`); }
  assert.match(say("ironing_speed", { ironing_type: "no ironing" })!, /Ironing/);
  assert.equal(say("ironing_speed", { ironing_type: "top" }), undefined);
  assert.equal(say("ironing_speed", {}), undefined, "unknown is not a reason to refuse");
  assert.match(say("prime_tower_width", { enable_prime_tower: "1", wipe_tower_wall_type: "rib" })!, /own width/);
  const field = (name: string, v: string, k: string) => tabsFor({ name, support_chamber_temp_control: "1" }, v).flatMap((t) => t.groups.flatMap((g) => g.fields)).find((f) => f.key === k);
  assert.deepEqual([field("Bambu Lab X1E 0.4 nozzle", "BBL", "chamber_temperature")?.max, field("Bambu Lab H2D 0.4 nozzle", "BBL", "chamber_temperature")?.max], [60, 65]);
  assert.ok(!field("x", "BBL", "wipe_tower_wall_type")!.options!.includes("cone") && !field("x", "BBL", "prime_volume") && field("x", "Prusa", "prime_volume"));
});

test("settings a printer has no use for are left out", () => {
  const keys = (m: object, v: string) => tabsFor(m as never, v).flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => f.key)));
  assert.ok(keys({ auxiliary_fan: "1" }, "BBL").includes("additional_cooling_fan_speed"));
  assert.ok(!keys({}, "Prusa").includes("additional_cooling_fan_speed"));
  assert.ok(!keys({}, "Prusa").includes("filament_prime_volume"));
});

test("hardware the maker says is missing isn't offered, and chambers stop at their own limit", () => {
  const all = { support_chamber_temp_control: "1", auxiliary_fan: "1", support_air_filtration: "1" };
  const has = (name: string, v: string) => { const f = tabsFor({ name, ...all }, v).flatMap((t) => t.groups.flatMap((g) => g.fields)); return [f.find((x) => x.key === "chamber_temperature")?.max, f.some((x) => x.key === "additional_cooling_fan_speed"), f.some((x) => x.key === "activate_air_filtration")]; };
  for (const [name, v, want] of [["Anycubic Kobra 3 0.4 nozzle", "Anycubic", [undefined, true, false]], ["Anycubic Kobra 3 Max 0.4 nozzle", "Anycubic", [65, true, true]], ["Creality K2 0.4 nozzle", "Creality", [undefined, true, true]], ["Creality K2 Plus 0.4 nozzle", "Creality", [60, true, true]], ["Bambu Lab P2S 0.4 nozzle", "BBL", [65, true, false]], ["Bambu Lab X1E 0.4 nozzle", "BBL", [60, true, true]], ["Bambu Lab H2D 0.4 nozzle", "BBL", [65, true, true]]] as const) assert.deepEqual(has(name, v), want, name);
});

test("plates are no bigger or hotter than the maker says", () => {
  const p = new Profiles({ Elegoo: { machine: { "Elegoo Neptune 4 Pro (0.4 nozzle)": { instantiation: "true", printable_area: ["0x0", "230x0", "230x230", "0x230"], printable_height: "300" }, "Elegoo Neptune 4 Plus (0.4 nozzle)": { instantiation: "true", printable_area: ["0x0", "325x0", "325x325", "0x325"], printable_height: "385" } }, process: {}, filament: { "Generic ABS @Prusa CORE One INDX": { instantiation: "true", filament_type: ["ABS"], filament_density: ["1.04"], filament_shrinkage_compensation_z: ["0.22%"] } } } } as never);
  const pro = p.resolve("Elegoo", "machine", "Elegoo Neptune 4 Pro (0.4 nozzle)"), plus = p.resolve("Elegoo", "machine", "Elegoo Neptune 4 Plus (0.4 nozzle)");
  assert.deepEqual([pro.printable_area, pro.printable_height], [["2.5x2.5", "227.5x2.5", "227.5x227.5", "2.5x227.5"], "265"]);
  assert.deepEqual([(plus.printable_area as string[])[2], plus.printable_height], ["322.5x322.5", "385"]);
  assert.deepEqual(p.resolve("Elegoo", "filament", "Generic ABS @Prusa CORE One INDX").filament_shrinkage_compensation_z, ["99.78%"]);
  assert.deepEqual([bedMax("Bambu Lab X1 Carbon 0.4 nozzle"), bedMax("Bambu Lab H2D 0.4 nozzle")], [110, 120]);
});

test("filament pushed out at a colour change is counted, for the right spool", async () => {
  const { purges, getJob } = await import("../src/orca.ts"), dir = mkdtempSync(join(tmpdir(), "purge-")), f = join(dir, "a.gcode");
  writeFileSync(f, "T0 S1\nG1 X1 E2\n;---Purge Station specific Gcode Start---\n  T1 S1\n  G1 E8.8 F1200\n  G1 Y0 E-0.8\n;---Purge Station specific Gcode End---\nG2 X1 I1 E3 ; E9\n");
  const { station } = await purges(f, 2);
  assert.deepEqual([station!.all, station!.purged.map((x) => Math.round(x * 10) / 10)], [[2, 11], [0, 8]]);
  writeFileSync(f, "M6211 A1 L200 T0 Q210\nM6211 T1 L83.5 M523\nT1\nM6211 T0 L20 M523\nM6211 T1 L83.5\n");
  assert.deepEqual((await purges(f, 2)).flushed, [20, 167]);
  const was = process.env.SLICEBRIDGE_HOME; process.env.SLICEBRIDGE_HOME = dir;
  try {
    mkdirSync(join(dir, "jobs", "abcd1234"), { recursive: true });
    writeFileSync(join(dir, "jobs", "abcd1234", "running"), String(process.ppid)); assert.throws(() => getJob("abcd1234"), /still being sliced/);
    writeFileSync(join(dir, "jobs", "abcd1234", "running"), "999999999"); assert.throws(() => getJob("abcd1234"), /was interrupted/);
  } finally { if (was === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = was; }
});

test("settings are saved one after another, and a lock that was left behind doesn't stop them", async () => {
  const { changeConfig, loadConfig } = await import("../src/config.ts"), was = process.env.SLICEBRIDGE_HOME, home = process.env.SLICEBRIDGE_HOME = mkdtempSync(join(tmpdir(), "lock-"));
  try {
    mkdirSync(join(home, "config.lock")); const old = new Date(Date.now() - 60_000); utimesSync(join(home, "config.lock"), old, old);
    changeConfig((c) => { c.costs.machinePerHour = 7; }); assert.equal(loadConfig().costs.machinePerHour, 7);
    assert.throws(() => changeConfig(() => { throw new Error("no"); }), /no/); assert.equal(existsSync(join(home, "config.lock")), false);
    assert.deepEqual(readdirSync(home), ["config.json"]);
  } finally { if (was === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = was; }
});

test("each filament has its own price, and says where it is from", () => {
  const at = (filamentPerKg: Record<string, number>, preset = "Generic PETG @K1") => cost({ filaments: [{ preset, type: "PETG", grams: 1000, ...filamentPrice(preset, "PETG", 1400) }], seconds: 0, copies: 1, power }, { ...defaultCosts, filamentPerKg });
  const usual = at({}).material; assert.ok(usual > 10 && usual < 40); assert.match(at({}).assumptions[0], /usual price for its kind/);
  // A price given on one printer counts on the next.
  assert.equal(at({ "Generic PETG @Bambu Lab P1S 0.4 nozzle": 31 }).material, 31);
});

test("Anycubic filaments print at the temperature for the nozzle, and what was typed stays", () => {
  const roll = (printer: string, more = {}) => ({ instantiation: "true", compatible_printers: [printer], nozzle_temperature: ["205"], nozzle_temperature_HS: ["270"], nozzle_temperature_BRASS: ["260"], fan_max_speed: ["100"], fan_max_speed_HS: ["0"], ...more });
  const empty = { machine: {}, process: {}, filament: {} }, pr = new Profiles({ BBL: empty, Prusa: empty, OrcaFilamentLibrary: empty, Anycubic: { ...empty, filament: { X: roll("Anycubic Kobra X 0.4 nozzle"), S: roll("Anycubic Kobra S1 0.4 nozzle"), N: roll("Anycubic Kobra X 0.4 nozzle", { nozzle_temperature_HS: ["0"] }) } } } as never);
  const of = (n: string) => pr.resolve("Anycubic", "filament", n), t = (p: object) => (p as any).nozzle_temperature[0];
  assert.deepEqual(["X", "S", "N"].map((n) => t(of(n))), ["270", "260", "205"]); assert.deepEqual(of("X").fan_max_speed, ["0"]);
  assert.equal(t(forNozzle(of("X"), "brass", "hardened")), "260");
  assert.equal(t(forNozzle({ ...of("X"), nozzle_temperature: ["245"] }, "brass", "hardened")), "245");
  pr.setUser({ stamp: "1", presets: { machine: {}, process: {}, filament: { Mine: { inherits: "X", nozzle_temperature: ["240"] } } } } as never);
  assert.equal(t(of("Mine")), "240");
});

test("official values that contradict the maker are corrected", () => {
  const empty = { machine: {}, process: {}, filament: {} }, base = { instantiation: "true", filament_density: ["1.04"], hot_plate_temp: ["100"], hot_plate_temp_initial_layer: ["100"], textured_plate_temp: ["0"], cool_plate_temp: ["0"] };
  const pr = new Profiles({ BBL: empty, Prusa: empty, Anycubic: empty, OrcaFilamentLibrary: { ...empty, filament: { "Fiberon PA612-CF @System": base, "Generic PC @System": base, "Generic PLA @Anycubic": base, "Generic PCTG @System": base } } } as never), of = (n: string) => pr.resolve("BBL", "filament", n);
  const pa = of("Fiberon PA612-CF @System"); assert.deepEqual([pa.hot_plate_temp, pa.hot_plate_temp_initial_layer, pa.cool_plate_temp], [["50"], ["50"], ["0"]]);
  assert.deepEqual(["Generic PC @System", "Generic PCTG @System"].map((n) => of(n).filament_density), [["1.2"], ["1.04"]]);
  assert.deepEqual(of("Generic PLA @Anycubic").textured_plate_temp, ["100"]);
  const f = (more: object) => ({ ...base, nozzle_temperature: ["240"], nozzle_temperature_initial_layer: ["230"], fan_min_speed: ["100"], fan_max_speed: ["100"], ...more }), machine = { instantiation: "true", printable_area: ["0x0", "250x0", "250x255", "0x255"], printable_height: "265" };
  const more = new Profiles({ BBL: empty, Prusa: empty, Anycubic: { ...empty, machine: { "Anycubic Vyper 0.4 nozzle": machine } }, OrcaFilamentLibrary: { ...empty, filament: { "eSUN PETG @System": f({ filament_type: ["PETG"], filament_density: ["1.27"] }), "Generic EVA @System": f({ filament_type: ["EVA"], filament_density: ["0"] }), "Artillery ABS @Artillery": f({ filament_type: ["ABS"], filament_density: ["1.24"] }), "Overture ASA @System": f({ filament_type: ["ASA"], filament_density: ["1.14"] }), "HP-TPU @K1": f({ filament_type: ["TPU"], filament_density: ["1.2"] }) } } } as never), get = (n: string) => more.resolve("BBL", "filament", n);
  assert.deepEqual(["eSUN PETG @System", "Generic EVA @System", "Artillery ABS @Artillery", "Overture ASA @System", "HP-TPU @K1"].map((n) => get(n).filament_density), [["1.27"], ["0.94"], ["1.04"], ["1.14"], ["1.2"]]);
  assert.deepEqual([get("Overture ASA @System").fan_min_speed, get("Overture ASA @System").fan_max_speed, get("Overture ASA @System").hot_plate_temp, get("Generic EVA @System").fan_min_speed], [["10"], ["60"], ["95"], ["100"]]);
  assert.deepEqual([get("HP-TPU @K1").nozzle_temperature, get("HP-TPU @K1").nozzle_temperature_initial_layer], [["220"], ["220"]]);
  const vyper = more.resolve("Anycubic", "machine", "Anycubic Vyper 0.4 nozzle"); assert.deepEqual([vyper.printable_area, vyper.printable_height], [["0x0", "245x0", "245x245", "0x245"], "260"]);
});

test("plate and nozzle limits, and what to watch out for", () => {
  assert.deepEqual(["Bambu Lab A1 mini", "Bambu Lab P1S", "Bambu Lab P2S", "Bambu Lab H2D", "Prusa MINI", "Prusa CORE One", "Anycubic Kobra 3 Max V2", "Anycubic Kobra 3 V2", "Anycubic Kobra X", "Bambu Lab A2L", "Anycubic Kobra S1 Max", "Anycubic Kobra Plus", "Anycubic Kobra 2 Plus", "Anycubic Kobra 2"].map((p) => bedMax(`${p} 0.4 nozzle`)), [80, 100, 110, 120, 100, 120, 90, 110, 100, 80, 120, 100, 90, 110]);
  assert.deepEqual(["Bambu Lab X1 Carbon 0.2", "Bambu Lab H2D Pro 0.2", "Bambu Lab A1 0.6", "Bambu Lab A1 0.4", "Bambu Lab H2D Pro 0.8"].map((p) => shipped(`${p} nozzle`).material), ["stainless", "stainless", "hardened", "stainless", "carbide"]);
  assert.deepEqual(["S1 Max", "X", "S1", "3 V2", "3"].map((p) => filamentSlots(`Anycubic Kobra ${p} 0.4 nozzle`, "Anycubic", 1, p === "3" ? "" : "T[next_extruder]".repeat(9))), [16, 16, 8, 8, 1]);
  assert.deepEqual(["Anycubic Kobra X", "Anycubic Kobra 3", "Prusa XL 5T", "Anycubic Kobra 2", "Anycubic Kobra Max", "Anycubic Kobra", "Anycubic Kobra 3 Max V2"].map((p) => shipped(`${p} 0.4 nozzle`).maxTemp), [300, 300, 290, 260, 260, 260, 350]);
  assert.ok(abrasive("FILL3D PPCF @System", "PP") && !abrasive("FILL3D PP @System", "PP"));
  assert.ok(clogs("COEX TPU 60A", "TPU", 0.3) && clogs("COEX TPE 30D", "TPU", 0.3) && !clogs("Bambu TPU 95A HF", "TPU", 0.3));
  const f = (preset: string, type: string) => ({ preset, type }), tpu = f("Bambu TPU 95A HF @BBL P1S", "TPU"), P1S = "Bambu Lab P1S 0.4 nozzle", A1 = "Bambu Lab A1 0.4 nozzle";
  assert.match(cautions([f("Bambu PLA Basic", "PLA"), tpu], P1S, "Textured PEI Plate", "AMS").join(), /^Bambu TPU 95A HF can jam in an AMS/);
  assert.deepEqual([cautions([tpu], P1S, "Textured PEI Plate"), cautions([f("Bambu TPU for AMS", "TPU-AMS")], P1S, "Textured PEI Plate", "AMS"), cautions([f("Generic ABS", "ABS")], P1S, "High Temp Plate")], [[], [], []]);
  assert.match(cautions([f("Generic PETG", "PETG")], A1, "High Temp Plate").join(), /glue stick/);
  const both = cautions([f("Generic ABS", "ABS"), f("Generic ASA", "ASA")], A1, "Textured PEI Plate", "AMS"); assert.equal(both.length, 1); assert.match(both[0], /^Generic ABS and Generic ASA can warp/);
  const dry = { "Bambu PLA Basic|PLA": "55 °C for 8", "Prusament PLA|PLA": "45 °C for 6", "Prusament PETG|PETG": "55 °C for 6", "Generic ABS|ABS": "80 °C for 8", "Generic ASA|ASA": "80 °C for 8", "Generic TPU|TPU": "70 °C for 8", "Generic PVA|PVA": "80 °C for 8 to 12", "Fiberon PA612-CF|PA": "100 °C for 10", "Fiberon PET-CF17|PET-CF": "100 °C for 10", "Bambu PPA-CF|PPA-CF": "100 to 140 °C for 8 to 12", "QIDI UltraPA|UltraPA": "80 °C for 8 to 12", "Generic HIPS|HIPS": "80 °C for 6" };
  for (const [k, v] of Object.entries(dry)) { const [preset, type] = k.split("|"); assert.equal(drying(preset, type), `${v} hours`, k); }
  assert.deepEqual([drying("addnorth PVDF Adamant S1", "PA"), drying("Generic EVA", "EVA")], [undefined, undefined]);
  assert.ok(abrasive("Fiberon PETG-ESD @System", "PETG", 3) && clogs("Overture Rock PLA", "PLA", 0.2));
  assert.deepEqual(["Prusa MK4", "Prusa MK3.5", "Prusa MK3S", "Prusa CORE One INDX 4T", "Anycubic Vyper", "Anycubic Kobra Neo", "Anycubic Predator"].map((p) => shipped(`${p} 0.4 nozzle`).maxTemp), [290, 290, 300, 290, 260, 260, 250]);
  assert.deepEqual([bedMax("Bambu Lab X1E 0.4 nozzle"), bedMax("Bambu Lab X1 0.4 nozzle"), bedMax("Anycubic Chiron 0.4 nozzle")], [110, 110, 100]);
});

test("a setting the preset leaves out shows what OrcaSlicer uses", () => {
  const v = fieldValues({ name: "p", seam_gap: "5%" }, { name: "f" });
  assert.deepEqual([v.seam_gap, v.fuzzy_skin, v.thick_bridges, v.brim_type, v.pressure_advance, v.top_bottom_infill_wall_overlap, v.supertack_plate_temp], ["5%", "disabled_fuzzy", "0", "auto_brim", "0.02", "25", undefined]);
});
test("every ready part has a colour, and a section if its object has them", async () => {
  const { dressFor } = await import("../src/library.ts"), { sectionOf } = await import("../src/sections.ts"), dir = join(import.meta.dirname, "..", "models", "ready");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const l = JSON.parse(readFileSync(join(dir, file), "utf8")), id = file.slice(0, -5), parts = (l.parts ?? []) as { file: string; name: string }[], found = parts.map((p) => sectionOf(id, p.name)?.name);
    for (const p of parts) { assert.ok(existsSync(join(dir, p.file)), p.file); if (l.kind !== "resin") assert.ok(dressFor(join(dir, p.file))?.looks.length, `${p.file} has no colour`); }
    if (found.some(Boolean)) assert.ok(found.every(Boolean), `${id}: ${parts.filter((_, i) => !found[i]).map((p) => p.name)} is in no section`);
  }
});
test("a cut through a part gives its outline, with holes the other way round", async () => {
  const { section } = await import("../ui/inside.ts"), { flatten, fromSolid, geometry } = await import("../src/solid.ts"), g = await geometry(), t = flatten(fromSolid(g.Manifold.cube([20, 10, 5]).subtract(g.Manifold.cube([4, 4, 9]).translate([3, 3, -1])))) as unknown as { triangles?: Float32Array };
  const at = Float32Array.from((t.triangles ?? t) as Iterable<number>), area = (l: number[]) => { let a = 0; for (let i = 0; i < l.length; i += 2) { const j = (i + 2) % l.length; a += l[i] * l[j + 1] - l[j] * l[i + 1]; } return a / 2; };
  const loops = section(at, 2.5).map(area).sort((a, b) => a - b); assert.deepEqual(loops.map(Math.round), [-16, 200]); assert.equal(section(at, 7).length, 0);
});
