// Every resin setting the panel offers has to change the print, and in the right direction. One slice each, so run it by part: node --test --test-name-pattern "supports act" test/resin-settings.test.ts
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { layerNames, openZip, pngRows } from "../src/resin-preview.ts";
import { resinPrinters, resinTools } from "../src/resin.ts";
import { resinJob, resinState, type ResinJob } from "../src/resins.ts";
import { toStl } from "../src/solid.ts";

const home = mkdtempSync(join(tmpdir(), "sb-set-"));
process.env.SLICEBRIDGE_HOME = home;
after(() => rmSync(home, { recursive: true, force: true }));
const { slicer, converter } = resinTools(), skip = !slicer || !converter ? "needs PrusaSlicer and UVtools" : false;

function box(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): number[] {
  const v = [z1, z2].flatMap((z) => [y1, y2].flatMap((y) => [x1, x2].map((x) => [x, y, z])));
  return [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5].flatMap((i) => v[i]);
}
const model = (name: string, ...boxes: number[][]) => { const f = join(home, `${name}.stl`); writeFileSync(f, toStl(Float32Array.from(boxes.flat()))); return f; };
const roof = () => model("roof", box(0, 0, 0, 26, 18, 2), box(0, 0, 2, 3, 18, 14), box(0, 0, 14, 42, 18, 16)); // a roof partly over its own floor and partly over nothing
const block = () => model("block", box(0, 0, 0, 20, 18, 16)), fin = () => model("fin", box(0, 0, 0, 0.8, 16, 4)), frame = () => model("frame", box(0, 0, 0, 16, 4, 5), box(0, 12, 0, 16, 16, 5), box(0, 4, 0, 4, 12, 5), box(12, 4, 0, 16, 12, 5));

type Seen = { ml: number; height: number; seconds: number; mark: string; greys: number; /** the support tips just under the part, and their average size in pixels */ tips: number; tip: number; job: ResinJob };
type Set = Record<string, string>;
/** How many separate lit spots a layer has, and their average size. */
async function spots(png: Buffer): Promise<[number, number]> {
  const rows: Buffer[] = []; await pngRows(png, (y, px) => { rows[y] = Buffer.from(px); });
  let count = 0, area = 0;
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < rows[y].length; x++) if (rows[y][x] > 127) { count++; const todo = [[x, y]]; rows[y][x] = 0; for (let p; p = todo.pop();) { area++; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = p[0] + i, b = p[1] + j; if (rows[b]?.[a] > 127) { rows[b][a] = 0; todo.push([a, b]); } } } }
  return [count, area / (count || 1)];
}
let jobs = 0;
const kept = new Map<string, Promise<Seen>>();
/** Slices with these settings at 0.1 mm, and measures what came out. */
function made(part: string, overrides: Set, printer = "EPAX X10"): Promise<Seen> {
  const key = JSON.stringify([part, overrides, printer]);
  if (!kept.has(key)) kept.set(key, (async () => {
    const id = `s${String(process.pid % 1000).padStart(3, "0")}${String(jobs++).padStart(4, "0")}`, job = await resinJob({ model: part, printer, process: "0.1 mm", overrides }, id);
    const zip = openZip(join(home, "jobs", id, "layers.sl1")), hash = createHash("sha1"), tones = new Uint8Array(256);
    let [tips, tip] = [0, 0];
    try { const names = layerNames(zip); for (const n of names) hash.update(zip.read(n)); await pngRows(zip.read(names[Math.floor(names.length / 2)]), (_, px) => { for (const v of px) tones[v] = 1; }); if (overrides.supports_enable !== "0" && overrides.pad_around_object !== "1" && part === roof()) [tips, tip] = await spots(zip.read(names[names.length - 163])); } finally { zip.close(); }
    return { tips, tip, ml: job.resin.ml, height: job.resin.height, seconds: job.seconds, mark: hash.digest("hex"), greys: tones.reduce((a, b) => a + b, 0), job };
  })());
  return kept.get(key)!;
}
type Way = "more resin" | "less resin" | "taller" | "lower" | "longer" | "other layers" | "more greys" | "more tips" | "fewer tips" | "wider tips";
const WAYS: Record<Way, (a: Seen, b: Seen) => boolean> = { "more resin": (a, b) => b.ml > a.ml, "less resin": (a, b) => b.ml < a.ml, taller: (a, b) => b.height > a.height, lower: (a, b) => b.height < a.height, longer: (a, b) => b.seconds > a.seconds, "other layers": (a, b) => a.mark !== b.mark, "more greys": (a, b) => b.greys > a.greys, "more tips": (a, b) => b.tips > a.tips, "fewer tips": (a, b) => b.tips < a.tips, "wider tips": (a, b) => b.tip > a.tip * 1.15 };
async function acts(part: string, base: Set, all: [key: string, from: string, to: string, way: Way][], printer?: string) {
  for (const [key, from, to, way] of all) {
    const a = await made(part, { ...base, [key]: from }, printer), b = await made(part, { ...base, [key]: to }, printer);
    assert.ok(WAYS[way](a, b), `${key} from ${from} to ${to} should give ${way}: ${JSON.stringify([a, b].map(({ job, ...x }) => x))}`);
    if (process.env.SHOW) console.log(`${key} | ${from} → ${to} | ${way} | ${a.ml} → ${b.ml} ml, ${a.height} → ${b.height} mm, ${a.seconds} → ${b.seconds} s${a.tips ? `, ${a.tips} → ${b.tips} tips of ${Math.round(a.tip)} → ${Math.round(b.tip)} px` : ""}`);
  }
}

test("supports act: what they are", { skip }, () => acts(roof(), {}, [
  ["supports_enable", "0", "1", "more resin"], ["support_strength", "light", "medium", "wider tips"], ["support_strength", "light", "heavy", "wider tips"], ["support_tree_type", "default", "branching", "other layers"],
  ["support_points_density_relative", "100", "250", "more tips"], ["support_buildplate_only", "0", "1", "less resin"], ["support_object_elevation", "5", "9", "taller"],
]));
test("supports act: sizes", { skip }, () => acts(roof(), {}, [
  ["support_head_front_diameter", "0.4", "1.2", "wider tips"], ["support_head_front_diameter", "0.4", "1.2", "fewer tips"], ["support_head_penetration", "0.2", "0.7", "other layers"], ["support_pillar_diameter", "1", "2", "more resin"], ["support_head_width", "1.5", "3", "other layers"],
  ["support_base_diameter", "1.5", "3", "more resin"], ["support_base_height", "1", "3", "more resin"],
]));
test("supports act: bracing", { skip }, async () => {
  await acts(roof(), {}, [["support_pillar_connection_mode", "zigzag", "cross", "more resin"], ["support_max_pillar_link_distance", "10", "0", "less resin"], ["support_critical_angle", "45", "65", "other layers"], ["support_max_bridge_length", "10", "2", "other layers"]]);
  await acts(join(import.meta.dirname, "fixtures", "nema17_bracket.stl"), {}, [["support_max_bridges_on_pillar", "3", "1", "other layers"], ["support_base_safety_distance", "1", "4", "other layers"]]);
});
test("supports act: branching", { skip }, () => acts(roof(), { support_tree_type: "branching" }, [
  ["support_head_front_diameter", "0.4", "1.2", "other layers"], ["support_pillar_diameter", "1", "2", "more resin"], ["support_points_density_relative", "100", "250", "more resin"], ["support_object_elevation", "5", "9", "taller"], ["support_critical_angle", "45", "65", "other layers"],
  ["branchingsupport_pillar_widening_factor", "0", "1", "more resin"], ["branchingsupport_max_weight_on_model", "0", "100", "other layers"],
]));
test("the pad acts", { skip }, async () => {
  await acts(roof(), {}, [["pad_enable", "0", "1", "more resin"], ["pad_wall_thickness", "0.2", "2", "taller"], ["pad_brim_size", "0.1", "5", "more resin"], ["pad_around_object", "0", "1", "lower"]]);
  await acts(roof(), { pad_wall_thickness: "2" }, [["pad_wall_slope", "90", "50", "other layers"]]);
  await acts(join(import.meta.dirname, "fixtures", "nema17_bracket.stl"), { pad_wall_thickness: "1" }, [["pad_max_merge_distance", "0", "60", "other layers"]]);
});
test("the pad around the part acts", { skip }, () => acts(roof(), { pad_around_object: "1", pad_wall_thickness: "1" }, [
  ["pad_object_gap", "0.5", "2", "other layers"], ["pad_object_connector_stride", "3", "15", "other layers"], ["pad_object_connector_width", "0.5", "2", "more resin"], ["pad_object_connector_penetration", "0", "0.8", "other layers"],
]));
test("hollowing acts", { skip }, async () => {
  const flat = { supports_enable: "0", pad_enable: "0" }, inside = { ...flat, hollowing_enable: "1", hollowing_min_thickness: "2" };
  await acts(block(), flat, [["hollowing_enable", "0", "1", "less resin"]]);
  await acts(block(), inside, [["hollowing_min_thickness", "2", "4", "more resin"], ["hollowing_closing_distance", "0", "4", "other layers"], ["hollowing_quality", "0", "1", "other layers"], ["drain_holes", "0", "1", "less resin"], ["drain_diameter", "2", "5", "less resin"]]);
  assert.deepEqual((await made(block(), inside)).job.warnings.filter((w) => /sealed/.test(w)), [], "hollowing brings its own holes");
});
test("fit acts", { skip }, async () => {
  const flat = { supports_enable: "0", pad_enable: "0" };
  await acts(frame(), flat, [["absolute_correction", "-0.1", "0.1", "more resin"], ["elefant_foot_compensation", "0", "0.4", "less resin"], ["size_x", "100", "104", "more resin"], ["size_y", "100", "104", "more resin"], ["size_z", "100", "104", "taller"]]);
  await acts(join(import.meta.dirname, "fixtures", "nema17_bracket.stl"), flat, [["slicing_mode", "regular", "close_holes", "more resin"]]);
  await acts(fin(), { ...flat, elefant_foot_compensation: "0.5" }, [["elefant_foot_min_width", "0.1", "0.6", "other layers"]]);
  await acts(roof(), {}, [["zcorrection_layers", "0", "5", "less resin"]]);
});
const quick = { supports_enable: "0", pad_enable: "0" }, small = () => model("small", box(0, 0, 0, 8, 8, 3)), leaning = () => model("leaning", box(0, 0, 0, 8, 8, 3).map((v, i, all) => i % 3 === 0 ? v + all[i + 1] * 0.31 : v));
test("edges act", { skip }, async () => {
  await acts(leaning(), quick, [["gamma_correction", "0", "1", "more greys"]]);
  const tones = async (blur: string) => {
    const { job } = await made(leaning(), { ...quick, gamma_correction: "0", edge_blur: blur }), out = join(home, `x${blur}`), seen = new Set<number>();
    spawnSync(converter!, ["-q", "extract", job.gcode, out, "-c", "Layers", "--range", "10:10"]);
    const png = readdirSync(out, { recursive: true }).map(String).find((f) => /png$/i.test(f))!;
    await pngRows(readFileSync(join(out, png)), (_, px) => { for (const v of px) seen.add(v); });
    return seen.size;
  };
  const [hard, soft] = [await tones("0"), await tones("2")];
  assert.ok(soft > hard, `${hard} tones, then ${soft}`);
});
test("movements, waits and light act, by what is in the printer's file", { skip }, async () => {
  const full = "Elegoo Mars 2 Pro", two = { ...quick, LiftHeight2: "3", BottomLiftHeight2: "3" }, back = { ...two, RetractHeight2: "3", BottomRetractHeight2: "3" };
  await acts(small(), quick, [["LiftHeight", "5", "9", "longer"], ["LiftSpeed", "200", "60", "longer"], ["RetractSpeed", "300", "80", "longer"], ["BottomLiftHeight", "5", "9", "longer"], ["BottomLiftSpeed", "150", "40", "longer"], ["BottomRetractSpeed", "300", "60", "longer"], ["LiftHeight2", "0", "5", "longer"], ["BottomLiftHeight2", "0", "5", "longer"],
    ...["", "Bottom"].flatMap((b) => ["BeforeCure", "AfterCure", "AfterLift"].map((k): [string, string, string, Way] => [`${b}WaitTime${k}`, "1", "4", "longer"]))], full);
  await acts(small(), two, [["LiftSpeed2", "300", "60", "longer"], ["BottomLiftSpeed2", "300", "60", "longer"], ["RetractHeight2", "0", "4", "longer"], ["BottomRetractHeight2", "0", "4", "longer"]], full);
  await acts(small(), back, [["RetractSpeed2", "150", "30", "longer"], ["BottomRetractSpeed2", "150", "30", "longer"]], full);
});
test("exposure acts", { skip }, () => acts(small(), quick, [["exposure_time", "2", "4", "longer"], ["initial_exposure_time", "20", "40", "longer"], ["faded_layers", "3", "8", "longer"], ["TransitionLayerCount", "0", "8", "longer"]]));

// What a file has no place for isn't offered, and what is offered is in the file.
const EACH = [["Anycubic Photon M3 Max", "Creality LD-002R", "Elegoo Mars 2 Pro", "Elegoo Mars 4 DLP", "Creality Halot One CL-60", "Creality Halot Mage CL-103L"], ["Anycubic Photon Mono M7 Pro", "Anycubic Photon Zero", "Voxelab Polaris 5.5", "Longer Orange 10", "UniFormation GKone", "Anet N4", "FlashForge Hunter"]];
for (const [i, some] of EACH.entries()) test(`every movement offered is kept by the file, ${i + 1} of ${EACH.length}`, { skip }, async () => {
  const want: Set = { LiftHeight: "6", LiftSpeed: "60", RetractSpeed: "180", BottomLiftHeight: "7", BottomLiftSpeed: "120", BottomRetractSpeed: "240", LiftHeight2: "3", LiftSpeed2: "240", BottomLiftHeight2: "4", BottomLiftSpeed2: "300", RetractHeight2: "2", RetractSpeed2: "120", BottomRetractHeight2: "3", BottomRetractSpeed2: "60", WaitTimeBeforeCure: "3", WaitTimeAfterCure: "1", WaitTimeAfterLift: "2", BottomWaitTimeBeforeCure: "5", BottomWaitTimeAfterCure: "2", BottomWaitTimeAfterLift: "4", LightPWM: "128", BottomLightPWM: "200", TransitionLayerCount: "3" };
  for (const printer of some) {
    assert.ok(resinPrinters().some((p) => p.preset === printer), printer);
    const fields = resinState({ printer, process: "0.1 mm" }).tabs.flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => f.key))), moves = Object.fromEntries(Object.entries(want).filter(([k]) => fields.includes(k)));
    const { job } = await made(small(), { ...quick, ...moves }, printer);
    assert.deepEqual(job.warnings.filter((w) => /no place for|(lift|return|wait|power|fade)[^,]* became/.test(w)), [], `${printer} was offered ${Object.keys(moves).join(", ")}`);
    if (process.env.SHOW) console.log(`${printer} | ${job.resin.format} | ${Object.keys(moves).length} movements kept`);
  }
});

// Twelve slices hold every pair of two values of eleven settings (Plackett and Burman's design), so whatever two of them do to each other shows up here.
const PAIRED: [string, string, string][] = [["supports_enable", "0", "1"], ["support_strength", "light", "heavy"], ["support_tree_type", "default", "branching"], ["support_head_front_diameter", "0.4", "1.2"], ["support_points_density_relative", "80", "200"], ["pad_enable", "0", "1"], ["pad_around_object", "0", "1"], ["pad_wall_slope", "90", "50"], ["pad_wall_thickness", "0.2", "2"], ["hollowing_enable", "0", "1"], ["LiftHeight2", "0", "4"]];
const ROW = [1, 1, 0, 1, 1, 1, 0, 0, 0, 1, 0], RUNS = [...ROW.map((_, i) => ROW.map((_, j) => ROW[(j + 11 - i) % 11])), ROW.map(() => 0)];
test("the twelve hold every pair", () => { for (let a = 0; a < 11; a++) for (let b = 0; b < a; b++) assert.equal(new Set(RUNS.map((r) => `${r[a]}${r[b]}`)).size, 4); });
for (const half of [0, 1]) test(`any two settings together print, ${half + 1} of 2`, { skip }, async () => {
  for (const [i, run] of RUNS.entries()) if (i % 2 === half) {
    const mine = Object.fromEntries(PAIRED.map(([k, low, high], j) => [k, run[j] ? high : low])), it = await made(roof(), mine, "Elegoo Mars 2 Pro"), raised = mine.supports_enable === "1" && !(mine.pad_enable === "1" && mine.pad_around_object === "1");
    assert.ok(raised ? it.height > 20 : it.height < 18.1, `${i}: ${it.height} mm`);
    assert.deepEqual(it.job.warnings.filter((w) => /no place for|can't hold/.test(w)), []);
    if (process.env.SHOW) console.log(`${i + 1} | ${Object.values(mine).join(" ")} | ${it.height} mm, ${it.ml} ml, ${it.seconds} s | ${it.job.warnings.filter((w) => / now\./.test(w)).join(" ")}`);
  }
});
test("the same choices print on another printer, resin and layer height", { skip }, async () => {
  const mine = { support_strength: "heavy", support_pillar_diameter: "2", hollowing_enable: "1", pad_wall_slope: "60", pad_wall_thickness: "1" };
  for (const printer of ["Anycubic Photon M3 Max", "Creality Halot One CL-60", "Original Prusa SL1S SPEED"]) {
    const s = resinState({ printer }), offered = new Set(s.tabs.flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => f.key))));
    for (const k of Object.keys(mine)) assert.ok(offered.has(k), `${printer} ${k}`);
    for (const process of [s.processes[0], s.processes.at(-1)!].filter((x, i, all) => all.indexOf(x) === i)) { const job = await resinJob({ model: block(), printer, process, overrides: mine }, `m${Math.abs(jobs++ + 9e6)}`); assert.ok(job.resin.height > 21, `${printer} ${process}`); if (globalThis.process.env.SHOW) console.log(`${printer} | ${process} | ${job.resin.height} mm, ${job.resin.ml} ml | ${job.warnings.length} notes`); }
  }
});
