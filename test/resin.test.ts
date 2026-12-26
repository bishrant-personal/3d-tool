import assert from "node:assert/strict";
import { after, test } from "node:test";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FEATURES, type Layer } from "../src/gcode.ts";
import { checkResin, lostIn, printSeconds, resinDefaults, resinLayers, resinPrinters, resinTools, sliceResin, storable, type ResinRequest } from "../src/resin.ts";
import { defaultCosts } from "../src/config.ts";
import { outlines } from "../src/resin-preview.ts";
import { resinCost, resinJob, resinState } from "../src/resins.ts";
import { toStl } from "../src/solid.ts";

const home = mkdtempSync(join(tmpdir(), "sb-resin-"));
process.env.SLICEBRIDGE_HOME = home;
after(() => rmSync(home, { recursive: true, force: true }));

const { slicer, converter } = resinTools(), skip = !slicer ? "PrusaSlicer isn't installed" : !converter ? "UVtools isn't installed" : false;
const fixture = (f: string) => join(import.meta.dirname, "fixtures", f), M7 = "Anycubic Photon Mono M7 Pro", SMALL = "EPAX X10";
// Stand-in exposures, not advice.
const material = { name: "Test grey", kind: "standard", exposure: 2, bottomExposure: 25, bottomLayers: 4 };
const ask = (more: Partial<ResinRequest> = {}): ResinRequest => ({ model: fixture("overhang.stl"), printer: SMALL, layerHeight: 0.1, material, ...more });

function box(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): number[] {
  const v = [z1, z2].flatMap((z) => [y1, y2].flatMap((y) => [x1, x2].map((x) => [x, y, z])));
  return [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5].flatMap((i) => v[i]);
}
const model = (name: string, ...boxes: number[][]) => { const f = join(home, name); writeFileSync(f, toStl(Float32Array.from(boxes.flat()))); return f; };
/** Ends of the model's own outlines (not supports) in a layer. */
const ends = (l: Layer) => l.features.flatMap((f, i) => FEATURES[f] === "Outer wall" ? [l.segments.slice(i * 5, i * 5 + 2)] : []);
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not near ${b}`);

test("outlines follow a lit square and its hole", () => {
  const v = new Float32Array(100);
  for (let y = 1; y < 9; y++) for (let x = 1; x < 9; x++) v[y * 10 + x] = x > 3 && x < 6 && y > 3 && y < 6 ? 0 : 1;
  const area = (l: Float64Array) => { let a = 0; for (let i = 0, n = l.length; i < n; i += 2) a += l[i] * l[(i + 3) % n] - l[(i + 2) % n] * l[i + 1]; return a / 2; };
  const [outer, hole] = outlines(v, 10, 10).map(area).sort((a, b) => b - a);
  near(outer, 64, 1); near(hole, -4, 1);
});

test("printing time counts every move and wait", () => {
  const v = { LayerCount: "100", BottomLayerCount: "4", BottomExposureTime: "25", ExposureTime: "2", BottomLiftHeight: "6", BottomLiftSpeed: "60", BottomRetractSpeed: "120", LiftHeight: "5", LiftSpeed: "60", RetractSpeed: "150", WaitTimeBeforeCure: "1" };
  assert.equal(printSeconds(v, false), Math.round(4 * (25 + 6 + 3) + 96 * (2 + 1 + 5 + 2)));
  assert.equal(printSeconds({ ...v, LightOffDelay: "9", WaitTimeBeforeCure: "0" }, false), Math.round(4 * 34 + 96 * (2 + 9)));
});

test("the printers UVtools and PrusaSlicer know", { skip }, () => {
  const all = resinPrinters();
  assert.ok(all.length > 140, `only ${all.length}`);
  assert.equal(new Set(all.map((p) => p.preset)).size, all.length);
  assert.ok(!all.some((p) => p.brand === "UVtools"));
  const m7 = all.find((p) => p.preset === M7)!;
  assert.deepEqual([m7.brand, m7.pixels, m7.pixel, m7.format, m7.tilt, m7.notes.LiftHeight], ["Anycubic", [13312, 5120], [16.8, 24.8], "pwsz", false, "8"]);
  assert.equal(all.find((p) => p.preset === "Elegoo Saturn 4 Ultra 12K")!.tilt, true);
  assert.equal(all.find((p) => /SL1S/.test(p.preset))!.format, "sl1s");
  for (const p of all) assert.ok(p.size.every((n) => n > 0) && p.pixel.every((n) => n > 5 && n < 200) && /^[a-z0-9]+$/.test(p.format), JSON.stringify(p));
  const d = resinDefaults(M7, 0.05);
  assert.deepEqual([d.layer_height, d.support_pillar_diameter, d.elefant_foot_compensation, d.gamma_correction], ["0.05", "1.2", "0.2", "0"]);
});

test("refuses what would fail or do harm", { skip }, async () => {
  const no = (more: Partial<ResinRequest>, why: RegExp) => assert.rejects(sliceResin(ask(more)), why);
  await no({ printer: "Anycubic Toaster" }, /No resin printer/);
  await no({ settings: { nonsense: 1 } }, /Unknown resin setting/);
  await no({ settings: { "pad_enable = 0\nprinter_notes": 1 } }, /Unknown resin setting/);
  await no({ settings: { support_head_width: "3\npost_process = x" } }, /must be a number/);
  await no({ settings: { support_tree_type: "organic" } }, /must be default, branching/);
  await no({ settings: { supports_enable: "maybe" } }, /true or false/);
  await no({ settings: { layer_height: 0.02 } }, /layer height/);
  await no({ material: { ...material, name: "Grey\nexposure_time = 90" } }, /one line/);
  await no({ material: { ...material, exposure: 0.2 } }, /Exposure must be from 1/);
  await no({ material: { ...material, bottomExposure: 900 } }, /Bottom exposure must be/);
  await no({ motion: { Lift: 3 } }, /Unknown motion value/);
  await no({ motion: { LiftHeight: Number.NaN } }, /must be a number/);
  await no({ settings: { support_critical_angle: 0 } }, /support_critical_angle must be from 1/); // PrusaSlicer fills the memory on 0
  await no({ settings: { support_head_front_diameter: 2 } }, /can't be wider than its post/);
  await no({ settings: { support_object_elevation: 2 } }, /raised at least 4\.8 mm/);
  await no({ settings: { pad_wall_height: 2 } }, /has to stay 0/);
  await no({ copies: 40 }, /don't fit/);
  await no({ scale: 3 }, /doesn't fit/);
  await no({ scale: 10, model: model("post.stl", box(0, 0, 0, 5, 5, 50)) }, /mm tall/);
});

for (const printer of [M7, "Anycubic Photon Mono M5s", "Elegoo Saturn 4 Ultra 12K", "Original Prusa SL1S SPEED"]) test(`slices for ${printer}`, { skip }, async () => {
  const r = await sliceResin(ask({ printer })), p = resinPrinters().find((x) => x.preset === printer)!;
  assert.ok(existsSync(r.file) && statSync(r.file).size > 100_000 && r.file.endsWith(`.${p.format}`));
  near(r.height, 41, 1); near(r.layers * 0.1, r.height, 0.11);
  assert.ok(r.supportMl! > 0.3 && r.ml > 15 && r.grams > r.ml, JSON.stringify(r));
  assert.ok(r.seconds > r.layers * 5 && r.seconds < r.layers * 25, `${r.seconds} s for ${r.layers} layers`);
  assert.deepEqual(r.warnings, []);
  const l = resinLayers(r.id);
  assert.ok(l.length <= 251 && l.length > 100);
  near(l.at(-1)!.z, r.height, 0.01);
});

for (const rotate of [[0, 0, 0], [45, 0, 0]]) test(`the motor bracket turned ${rotate}, on a 13K screen`, { skip }, async () => {
  const r = await sliceResin(ask({ model: fixture("nema17_bracket.stl"), printer: M7, layerHeight: 0.05, rotate }));
  assert.deepEqual(r.warnings, []);
});

test("copies, scale, rotation and other models all arrive", { skip }, async () => {
  const block = model("block.stl", box(0, 0, 0, 10, 16, 8)), flat = { supports_enable: false, pad_enable: false };
  const one = await sliceResin(ask({ model: block, settings: flat }));
  near(one.ml, 1.28, 0.03); near(one.height, 8, 0.01); assert.equal(one.supportMl! < 0.03, true);
  const many = await sliceResin(ask({ model: block, settings: flat, copies: 5, scale: 1.5, rotate: [90, 0, 0], extras: [{ model: block, copies: 2 }] }));
  near(many.height, 24, 0.11); near(many.ml, 5 * 1.28 * 1.5 ** 3 + 2 * 1.28, 0.3);
});

test("resin objects go where they are put, and not over the edge", { skip }, async () => {
  const block = model("placed.stl", box(0, 0, 0, 10, 16, 8)), flat = { supports_enable: false, pad_enable: false };
  const put = await sliceResin(ask({ model: block, settings: flat, places: [{ at: [-15, 20] }, { at: [12, -25], scale: 1.5 }] }));
  near(put.height, 12, 0.06); near(put.ml, 1.28 * (1 + 1.5 ** 3), 0.2);
  await assert.rejects(sliceResin(ask({ model: block, settings: flat, places: [{ at: [0, 0] }, { at: [0, 900] }] })), /hangs over the edge/);
});

// A backwards F catches a preview that is mirrored either way, or turned.
test("the preview isn't mirrored", { skip }, async () => {
  const f = model("f.stl", box(0, 0, 0, 4, 30, 6), box(4, 26, 0, 20, 30, 6), box(4, 13, 0, 12, 17, 6));
  for (const printer of [SMALL, "Uniz IBEE", "Original Prusa SL1S SPEED"]) {
    const r = await sliceResin(ask({ model: f, printer, settings: { supports_enable: false, pad_enable: false } })), [w, d] = resinPrinters().find((p) => p.preset === printer)!.size;
    const pts = ends(resinLayers(r.id)[30]).map(([x, y]) => [x - w / 2 + 10, y - d / 2 + 15]);
    near(Math.min(...pts.map((p) => p[0])), 0, 0.3); near(Math.max(...pts.map((p) => p[1])), 30, 0.3);
    near(Math.max(...pts.filter((p) => p[1] > 25).map((p) => p[0])), 20, 0.3);
    near(Math.max(...pts.filter((p) => p[1] > 10 && p[1] < 20).map((p) => p[0])), 12, 0.3);
    near(Math.max(...pts.filter((p) => p[1] < 10).map((p) => p[0])), 4, 0.3);
  }
});

test("support sizes are used, and motion reaches the printer's file", { skip }, async () => {
  const thick = await sliceResin(ask({ settings: { support_pillar_diameter: 2, support_head_front_diameter: 1, support_object_elevation: 8 } })), slow = await sliceResin(ask({ motion: { LiftHeight: 10, BottomLiftHeight: 10 } }));
  assert.ok(thick.supportMl! > slow.supportMl! * 1.5, `${thick.supportMl} against ${slow.supportMl}`);
  assert.ok(slow.seconds > thick.seconds, `${slow.seconds} against ${thick.seconds}`);
  assert.deepEqual([thick.warnings, slow.warnings], [[], []]);
});

test("values the printer's file lost are named, and those it keeps another way aren't", () => {
  const bottom = { ExposureTime: "30", LiftHeight: "8", LiftSpeed: "60", RetractSpeed: "150", WaitTimeBeforeCure: "2.5", LightPWM: "255" }, normal = { ...bottom, ExposureTime: "2.5", LiftSpeed: "119.4" };
  const read = { bottom, after: { ...normal, ExposureTime: "20" }, normal, fade: 0 };
  assert.deepEqual(lostIn(read, { LiftSpeed: 120, BottomLiftSpeed: 60, TransitionLayerCount: 5, ExposureTime: 2.5 }), []);
  assert.match(lostIn(read, { BottomWaitTimeBeforeCure: 20 })[0], /wait before light of the bottom layers 20 became 2.5/);
  assert.match(lostIn({ ...read, after: normal }, { TransitionLayerCount: 5, LightPWM: 100 })[0], /no place for layers to fade and light power/);
  assert.deepEqual(lostIn({ ...read, after: normal, fade: 5 }, { TransitionLayerCount: 5 }), []);
  // 8 mm up at 60 and down at 150 take 11.2 s.
  assert.deepEqual(lostIn({ ...read, bottom: { ...bottom, WaitTimeBeforeCure: "0", LightOffDelay: "15.2" } }, { BottomWaitTimeBeforeCure: 4 }), []);
});

test("whole steps in Creality's files never move faster than asked, or stand still", () => {
  assert.deepEqual(storable("cxdlp", { LiftSpeed: "80", RetractSpeed: "150", BottomLiftSpeed: "20", LiftHeight: "6.6", WaitTimeBeforeCure: "0", TransitionLayerCount: "4" }), { LiftSpeed: "60", RetractSpeed: "120", BottomLiftSpeed: "60", LiftHeight: "7", WaitTimeBeforeCure: "1", TransitionLayerCount: "4" });
  assert.deepEqual(storable("ctb", { LiftSpeed: "80" }), { LiftSpeed: "80" });
});

test("a file that can't hold what was asked says so", { skip }, async () => {
  const part = model("small.stl", box(0, 0, 0, 8, 8, 2)), over = { supports_enable: "0", pad_enable: "0" };
  const halot = await resinJob({ model: part, printer: "Creality Halot One Plus CL-79", overrides: { ...over, LiftSpeed: "100" } }, "ab000001");
  assert.ok(halot.warnings.some((w) => w.includes("lift speed 100 became 60")), halot.warnings.join());
  const galaxy = await resinJob({ model: part, printer: "Emake3D Galaxy 1", overrides: over }, "ab000002");
  assert.ok(galaxy.warnings.some((w) => /no exposure times in it/.test(w)), galaxy.warnings.join());
});

test("the printer gets a file it can read, and hears of what the file leaves out", { skip }, async () => {
  const part = model("small.stl", box(0, 0, 0, 8, 8, 2)), over = { supports_enable: "0", pad_enable: "0" }, start = (f: string) => readFileSync(f).subarray(0, 4).toString("latin1");
  const [saturn, jupiter, mini, halot] = await Promise.all([["Elegoo Saturn 3 Ultra", {}], ["Elegoo Jupiter 2", {}], ["Phrozen Sonic Mini 8K S", {}], ["Creality Halot One Plus CL-79", { WaitTimeAfterCure: "3", pad_enable: "1" }]].map(([printer, more], i) => resinJob({ model: part, printer: printer as string, overrides: { ...over, ...more as object } }, `ab00001${i}`)));
  assert.deepEqual([start(saturn.gcode), start(jupiter.gcode), start(mini.gcode)], ["V3.0", "V5.1", "V3.0"]); assert.match(mini.gcode, /\.prz$/);
  assert.ok(halot.warnings.some((w) => /no place for .*wait after light/.test(w)) && halot.warnings.some((w) => /^Without supports a pad/.test(w)), halot.warnings.join());
  assert.deepEqual(resinPrinters().find((p) => p.preset === "Wanhao CGR Mono")!.pixel, [50, 50]);
});

test("hollow parts get holes, or a warning", { skip }, async () => {
  const block = model("solid.stl", box(100, 0, 0, 130, 20, 24)), settings = { hollowing_enable: true, hollowing_min_thickness: 2 };
  const shut = await sliceResin(ask({ model: block, settings }));
  assert.match(shut.warnings.join(), /hollow is sealed/);
  const open = await sliceResin(ask({ model: block, settings, holes: "auto", rotate: [20, 0, 30], copies: 2 }));
  assert.equal(open.holes.length, 2); assert.deepEqual(open.warnings, []);
  // Square to the plate the wall falls between two cells of the rough look inside, and the hole has to start outside it and end inside.
  assert.deepEqual((await sliceResin(ask({ model: model("cube.stl", box(0, 0, 0, 30, 30, 30)), printer: "Anycubic Photon Mono M7 Pro", settings, holes: "auto" }))).warnings, []);
  const again = await sliceResin(ask({ model: block, settings, holes: open.holes, scale: 1 }));
  assert.deepEqual(again.warnings, []); near(again.holes[0].at[0], open.holes[0].at[0], 0.01);
  const short = await sliceResin(ask({ model: block, settings, holes: [{ at: [100, 10, 12], direction: [1, 0, 0], diameter: 3, depth: 1 }] }));
  assert.match(short.warnings.join(), /don't reach/);
});

test("checking finds what floats, and nothing in a supported part", { skip }, async () => {
  const good = await sliceResin(ask());
  assert.deepEqual(await checkResin(good.id), []);
  const bad = await sliceResin(ask({ settings: { supports_enable: false, pad_enable: false }, model: model("loose.stl", box(0, 0, 0, 5, 5, 10), box(5, 0, 8, 15, 5, 10), box(20, 0, 5, 25, 5, 10)) }));
  assert.match((await checkResin(bad.id)).join(), /1 spot starts in mid-air, the first at 5\.0 mm/);
  assert.equal(existsSync(join(home, "jobs", bad.id, "layers.sl1")), false);
});

test("no STL can be taken for text", () => {
  // Every byte after the title is under 128, as in a part of whole millimetres.
  const stl = toStl(Float32Array.from([0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 0, 0, 2, 0, 0, 0, 2]));
  assert.ok(stl.subarray(84, 212).some((b) => b > 127)); assert.equal(stl.readFloatLE(84), -0);
  assert.equal(toStl(new Float32Array(0)).length, 84);
});

const roll = (printer: string, filament = "Other resin", process = "0.05 mm") => resinState({ printer, filaments: [filament], process }).rolls[0];
test("guessed exposures suit the screen and the layer height", { skip }, () => {
  const guess = (printer: string) => ["0.03 mm", "0.05 mm", "0.1 mm"].map((h) => { const r = roll(printer, undefined, h); assert.equal(r.resin.quality, "guess"); return [+r.values.exposure_time, +r.values.initial_exposure_time]; });
  assert.deepEqual(guess("Anycubic Photon S"), [[6.8, 60], [8, 60], [10.4, 60]]);
  assert.deepEqual(guess("Nova3D Bene4 Mono")[1], [2.5, 30]);
  for (const p of resinPrinters()) { const [thin, usual, thick] = guess(p.preset); assert.ok(thin[0] <= usual[0] && thick[0] <= usual[0] * 1.31 && thick[1] === usual[1], p.preset); }
});

test("the plate moves the way the printer's maker says", { skip }, () => {
  const v = (printer: string, ...names: string[]) => { const x = roll(printer, names.shift()).values; return names.map((n) => +x[n]); };
  assert.deepEqual(v("Phrozen Sonic Mega 8K", "Phrozen Aqua 8K Resin", "LiftHeight", "LiftSpeed", "BottomLiftHeight", "WaitTimeBeforeCure", "TransitionLayerCount"), [7, 45, 8, 4, 6]);
  assert.deepEqual(v(M7, "Anycubic Standard Resin V2", "LiftHeight", "LiftSpeed", "RetractSpeed", "WaitTimeBeforeCure"), [8, 360, 360, 0.5]);
  assert.deepEqual(v(M7, "Other resin", "LiftSpeed"), [120]); // another maker's resin keeps the slow profile
  assert.deepEqual(v("Creality Halot One CL-60", "Creality Castable Jewelry Resin", "LiftSpeed", "WaitTimeBeforeCure"), [60, 5]);
  assert.equal(roll("Original Prusa SL1S SPEED").values.TransitionLayerCount, undefined);
  assert.equal(roll("Elegoo Saturn 4 Ultra 16K").values.LiftSpeed, resinPrinters().find((p) => p.preset === "Elegoo Saturn 4 Ultra 16K")!.notes.LiftSpeed);
  assert.match(roll("Phrozen Sonic Mega 8K", "Phrozen Aqua Clear Plus").resin.note!, /may be a slip/);
  assert.match(roll("Anycubic Photon P1 Max", "Anycubic Standard Resin").resin.note!, /pages differ/);
});

test("a resin print pays for what is left in the vat, for failures and for washing", { skip }, () => {
  const at = (ml: number, given = {}) => resinCost({ printer: M7, name: "Other resin", ml, density: 1.1, seconds: 18_000, layers: 1000, copies: 1 }, { ...defaultCosts, ...given });
  const c = at(100, { wastePercent: 10, failurePercent: 20 }), sum = (k: typeof c) => k.lines!.reduce((a, [, v]) => a + v, 0);
  assert.ok(Math.abs(sum(c) - c.total) < 1e-4); assert.ok(Math.abs(c.waste! - c.material / 10) < 1e-4); assert.ok(Math.abs(c.failures - c.used.making! / 5) < 1e-4);
  assert.equal(at(2).used.wasteGrams, 5.5, "a tiny print still wets the plate and the filter");
  assert.match(at(100, { filamentPerKg: { "Other resin": 40 } }).assumptions[0], /40 USD\/kg, your price/);
});

test("a resin or layer height without a time is swapped only with a warning", { skip }, async () => {
  const block = model("swap.stl", box(0, 0, 0, 8, 8, 2)), flat = { supports_enable: false, pad_enable: false };
  const job = await resinJob({ model: block, printer: "Phrozen Sonic Mega 8K", filament: "Siraya Tech Fast Navy Grey", process: "0.03 mm", overrides: { ...flat, exposure_time: 9, initial_exposure_time: 8 } }, "swaptest");
  assert.match(job.warnings.join("\n"), /no exposure time for Siraya Tech Fast Navy Grey.*was used[^]*no exposure time for 0\.03 mm[^]*bottom layers get less light \(8 s\)/);
  const plain = await resinJob({ model: block, printer: "Phrozen Sonic Mega 8K", filament: "Phrozen Aqua 8K Resin", process: "0.05 mm", overrides: flat }, "plaintst");
  assert.deepEqual(plain.warnings, []); assert.equal(plain.resin.height, 2);
});

test("a cup open side down on the plate is warned about, a small dip isn't", { skip }, async () => {
  const flat = { supports_enable: false, pad_enable: false }, walls = (h: number, d: number) => [box(0, 0, 0, 4, 24, h), box(20, 0, 0, 24, 24, h), box(4, 0, 0, 20, 4, h), box(4, 20, 0, 20, 24, h), box(0, 0, h, 24, 24, h + d)];
  const cup = await sliceResin(ask({ model: model("cup.stl", ...walls(8, 2)), settings: flat }));
  assert.match(cup.warnings.join(), /hollow opens onto the plate, which shuts in 2\.\d+ ml/);
  assert.deepEqual((await sliceResin(ask({ model: model("dip.stl", ...walls(1, 4)), settings: flat }))).warnings, []);
  assert.deepEqual((await sliceResin(ask({ model: model("cup-up.stl", ...walls(8, 2)), settings: flat, rotate: [180, 0, 0] }))).warnings, []);
});
