// Slices for resin printers: PrusaSlicer draws the layers, and UVtools writes them in the printer's own file type. Both run as separate programs.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { dataDir } from "./config.ts";
import { drainHoles, sealed, to3mf, type Hole, type Hollow } from "./drain.ts";
import { packLayers, type Layer } from "./gcode.ts";
import { extent, loadMesh, placement, settle, signedVolume, transform, type Mesh } from "./mesh.ts";
import { findModel, keepNewest, plainName, sliceable } from "./model.ts";
import { inTurn, orcaPath, type Extra } from "./orca.ts";
import { allPlaced, arrange, checkPlate, footprint, groupsOf, overlapped, type Place } from "./plate.ts";
import { holds, moving, roomFor } from "./resin-rules.ts";
import { layerNames, openZip, pngRows, preview, type Preview, type Screen } from "./resin-preview.ts";
import { flatten, toStl, type Indexed } from "./solid.ts";

const setTo = (name: string) => { const v = process.env[name]; return v && !v.startsWith("${") ? v : undefined; }; // an unset extension option can arrive unexpanded
const programFiles = () => process.env.ProgramFiles ?? "C:\\Program Files";

function slicerPaths(): string[] {
  const set = setTo("PRUSASLICER_PATH");
  if (set) return [set];
  if (process.platform === "darwin") return ["/Applications", join(homedir(), "Applications")].flatMap((d) => [join(d, "PrusaSlicer.app"), join(d, "Original Prusa Drivers/PrusaSlicer.app")]).map((d) => join(d, "Contents/MacOS/PrusaSlicer"));
  if (process.platform === "win32") return [join(programFiles(), "Prusa3D", "PrusaSlicer", "prusa-slicer-console.exe")];
  return ["/usr/bin/prusa-slicer", "/usr/local/bin/prusa-slicer", "/opt/PrusaSlicer/bin/prusa-slicer"];
}
function converterPaths(): string[] {
  const set = setTo("UVTOOLS_PATH"), home = setTo("UVTOOLS_HOME"), exe = process.platform === "win32" ? "UVtoolsCmd.exe" : "UVtoolsCmd";
  if (set) return [set];
  if (home) return [join(home, exe)];
  if (process.platform === "darwin") return ["/Applications", join(homedir(), "Applications")].map((d) => join(d, "UVtools.app/Contents/MacOS", exe));
  if (process.platform === "win32") return [join(programFiles(), "UVtools", exe)];
  return [join("/opt/uvtools", exe), join("/opt/UVtools", exe)];
}
/** Where PrusaSlicer and UVtools are on this computer, if they are. */
export const resinTools = (): { slicer?: string; converter?: string } => ({ slicer: slicerPaths().find((p) => existsSync(p)), converter: converterPaths().find((p) => existsSync(p)) });

function exec(exe: string, args: string[], cwd: string, timeoutMs: number, /** said when it has been silent this long: it is stuck */ stuck?: { ms: number; say: string }): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let output = "", silent: NodeJS.Timeout | undefined;
    const listen = () => { clearTimeout(silent); if (stuck) silent = setTimeout(() => { clearTimeout(timer); p.kill("SIGKILL"); reject(new Error(stuck.say)); }, stuck.ms); };
    const keep = (d: Buffer) => { output = (output + d).slice(-4_000_000); listen(); };
    p.stdout.on("data", keep);
    p.stderr.on("data", keep);
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error(`${basename(exe)} did not finish within ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
    p.on("error", (e) => { clearTimeout(timer); clearTimeout(silent); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); clearTimeout(silent); resolve({ code, output }); });
    listen();
  });
}
const lastWords = (output: string) => output.split(/[\r\n]+/).filter((l) => l.trim() && !/=>|^\[[#-]+\]|XDG_RUNTIME_DIR/.test(l)).slice(-6).join("\n");

// ---- Printers

type Ini = Record<string, string>;
const readIni = (text: string): Ini => Object.fromEntries([...text.matchAll(/^([a-z0-9_]+) = ?(.*?)\r?$/gm)].map((m) => [m[1], m[2]]));

export type ResinPrinter = {
  brand: string; name: string; /** unique */ preset: string;
  pixels: [number, number]; /** mm */ size: [number, number, number]; /** micrometres */ pixel: [number, number];
  /** file extension */ format: string;
  /** Peels by tilting the vat, so the lift values in its profile are placeholders and not real distances. */
  tilt: boolean;
  /** the movements, waits and light its file has a place for */ holds: string[];
  minExposure: number; maxExposure: number; minBottomExposure: number; maxBottomExposure: number;
  /** Lift heights in mm, speeds in mm/min, waits in seconds. */
  notes: Record<string, string>;
};
type Known = ResinPrinter & { ini: Ini };

/** PrusaSlicer's own Prusa profiles, one file with a section for each. */
function prusaBundle(slicer: string): Map<string, Ini> {
  const bin = dirname(slicer);
  const file = [join(bin, "resources"), join(bin, "../Resources"), join(bin, "../resources"), join(bin, "../share/PrusaSlicer"), "/usr/share/PrusaSlicer"].map((d) => join(d, "profiles/PrusaResearchSLA.ini")).find((f) => existsSync(f));
  if (!file) return new Map();
  const raw = new Map(readFileSync(file, "utf8").split(/^\[/m).slice(1).map((s) => { const end = s.indexOf("]"); return [s.slice(0, end), readIni(s.slice(end + 1))]; }));
  const full = (key: string): Ini => {
    const own = raw.get(key) ?? {}, kind = key.slice(0, key.indexOf(":") + 1);
    return { ...Object.assign({}, ...(own.inherits ?? "").split(";").filter(Boolean).map((p) => full(kind + p.trim()))), ...own };
  };
  return new Map([...raw.keys()].filter((k) => /^(printer|sla_print):[^*]/.test(k)).map((k) => [k, full(k)]));
}

let cached: { for: string; printers: Known[]; bundle: Map<string, Ini> } | undefined;
function known() {
  const { slicer, converter } = resinTools(), id = `${slicer}|${converter}`;
  if (cached?.for === id) return cached;
  const bundle = slicer ? prusaBundle(slicer) : new Map<string, Ini>(), printers: Known[] = [];
  const add = (brand: string, name: string, preset: string, ini: Ini, format: string) => {
    const notes = Object.fromEntries([...(ini.printer_notes ?? "").replaceAll("\\n", "\n").matchAll(/^([A-Za-z]+\d?)_(-?[\d.]+)$/gm)].filter((m) => m[1] !== "FILEVERSION").map((m) => [m[1], m[2]]));
    const area = bed(ini), pixels: [number, number] = [Number(ini.display_pixels_x), Number(ini.display_pixels_y)];
    const um = (k: 0 | 1) => Math.round(Number(k ? ini.display_height : ini.display_width) / pixels[k] * 1e5) / 100;
    printers.push({
      brand, name, preset, pixels, size: [area.w, area.d, Number(ini.max_print_height)], pixel: [um(0), um(1)], format, notes, tilt: brand === "Prusa" || Number(notes.LiftHeight) <= 1, holds: brand === "Prusa" ? ["greys"] : holds(format, Number(/FILEVERSION_(\d+)/.exec(ini.printer_notes)?.[1] ?? 0)),
      minExposure: Number(ini.min_exposure_time), maxExposure: Number(ini.max_exposure_time), minBottomExposure: Number(ini.min_initial_exposure_time), maxBottomExposure: Number(ini.max_initial_exposure_time), ini,
    });
  };
  for (const [k, ini] of bundle) if (k.startsWith("printer:")) { const preset = k.slice(8); add("Prusa", preset.replace("Original Prusa ", ""), preset, ini, ini.printer_model.toLowerCase()); }
  const dir = converter && join(dirname(converter), "Assets/PrusaSlicer/printer");
  for (const f of dir && existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!f.endsWith(".ini") || f.startsWith("UVtools ")) continue; // its own test entries
    const preset = f.slice(0, -4), ini = readIni(readFileSync(join(dir!, f), "utf8")), format = /FILEFORMAT_([A-Za-z0-9.]+)/.exec(ini.printer_notes ?? "")?.[1];
    // All of them were tried with a real slice (UVtools 7.2.3, PrusaSlicer 2.9.8), and none had to be left out.
    // Phrozen names the same file .prz: https://phrozen3d.com/products/sonic-mini-8k-s
    const kind = preset === "Phrozen Sonic Mini 8K S" ? "prz" : format?.toLowerCase().split(".").at(-1);
    // UVtools has the CGR Mini's pixels here, which would be 119 × 47 µm on this 192 × 120 mm screen. It is a 4K one.
    if (preset === "Wanhao CGR Mono") Object.assign(ini, { display_pixels_x: "3840", display_pixels_y: "2400" });
    if (kind) add(preset.split(" ")[0], preset.slice(preset.indexOf(" ") + 1), preset, ini, kind);
  }
  return cached = { for: id, printers, bundle };
}
function bed(ini: Ini) {
  const p = ini.bed_shape.split(",").map((c) => c.split("x").map(Number)), side = (k: number) => [Math.min(...p.map((c) => c[k])), Math.max(...p.map((c) => c[k]))];
  const [x1, x2] = side(0), [y1, y2] = side(1), mm = (n: number) => Math.round(n * 1000) / 1000;
  return { x: x1, y: y1, w: mm(x2 - x1), d: mm(y2 - y1) };
}
export const resinPrinters = (): ResinPrinter[] => known().printers.map(({ ini, ...p }) => p);

// ---- Settings

const SUPPORT: Record<string, [number, number]> = {
  base_diameter: [0, 30], base_height: [0, 30], base_safety_distance: [0, 10], critical_angle: [1, 90], head_front_diameter: [0.1, 5], head_penetration: [0, 5], head_width: [0, 20],
  max_bridge_length: [0, 100], max_bridges_on_pillar: [0, 50], max_pillar_link_distance: [0, 100], max_weight_on_model: [0, 1000], object_elevation: [0, 150], pillar_diameter: [0.1, 15], pillar_widening_factor: [0, 1],
};
const NUMBERS: Record<string, [number, number]> = {
  ...Object.fromEntries(["support_", "branchingsupport_"].flatMap((k) => Object.entries(SUPPORT).map(([n, r]) => [k + n, r]))),
  support_points_density_relative: [0, 500], support_points_minimal_distance: [0, 100], // the distance is still read by PrusaSlicer 2.9.8, but does nothing
  pad_wall_thickness: [0.1, 30], pad_wall_height: [0, 30], pad_brim_size: [0, 30], pad_max_merge_distance: [0, 1000], pad_wall_slope: [45, 90], pad_object_gap: [0, 10], pad_object_connector_stride: [0.1, 100], pad_object_connector_width: [0, 10], pad_object_connector_penetration: [0, 10],
  hollowing_min_thickness: [0.5, 10], hollowing_quality: [0, 1], hollowing_closing_distance: [0, 10],
  elefant_foot_compensation: [0, 5], elefant_foot_min_width: [0, 5], absolute_correction: [-1, 1], gamma_correction: [0, 1], slice_closing_radius: [0, 5], zcorrection_layers: [0, 50],
};
const PERCENTS = ["support_small_pillar_diameter_percent", "branchingsupport_small_pillar_diameter_percent"];
const SWITCHES = ["supports_enable", "support_buildplate_only", "branchingsupport_buildplate_only", "pad_enable", "pad_around_object", "pad_around_object_everywhere", "hollowing_enable"];
const CHOICES: Record<string, string[]> = { support_tree_type: ["default", "branching"], support_pillar_connection_mode: ["zigzag", "cross", "dynamic"], branchingsupport_pillar_connection_mode: ["zigzag", "cross", "dynamic"], slicing_mode: ["regular", "even_odd", "close_holes"] };
const WHOLE = /max_bridges_on_pillar|density_relative|zcorrection/;
/** Values the two kinds of support share. PrusaSlicer reads a set of its own for branching ones, so they are given in both. */
const SHARED = [...Object.keys(SUPPORT).filter((n) => n !== "pillar_widening_factor" && n !== "max_weight_on_model"), "buildplate_only", "small_pillar_diameter_percent"];
/** Used when a resin overrides a print setting. PrusaSlicer's command line fills these with its own defaults, which then quietly replace ours, so each is switched off. */
const REPLACED = ["absolute_correction", "elefant_foot_compensation", "faded_layers", "pad_wall_slope", "support_points_density_relative", ...["support_", "branchingsupport_"].flatMap((k) => ["critical_angle", "head_front_diameter", "head_penetration", "head_width", "max_bridge_length", "max_bridges_on_pillar", "max_pillar_link_distance", "pillar_diameter", "small_pillar_diameter_percent"].map((n) => k + n))];

/** What the printer's file can hold. Creality's cxdlp keeps whole mm/s, whole mm and whole seconds, and tenths of a second for the exposure. UVtools rounds speeds to the nearest, which can be faster than asked, or 0. */
export function storable(format: string, values: Record<string, string>): Record<string, string> {
  if (format !== "cxdlp") return values;
  return Object.fromEntries(Object.entries(values).map(([k, v]) => { const n = Number(v), to = /Speed$/.test(k) ? Math.max(60, Math.floor(n / 60) * 60) : /^(Bottom)?LiftHeight$/.test(k) ? Math.max(1, Math.round(n)) : k === "WaitTimeBeforeCure" ? Math.max(1, Math.round(n)) : n; return [k, Number.isFinite(n) ? String(to) : v]; }));
}

/** UVtools' names for how the plate moves. Speeds are in mm/min. */
const MOTION = /^(Bottom)?(WaitTime(BeforeCure|AfterCure|AfterLift)|LightOffDelay|LightPWM|(Lift|Retract)(Height|Speed|Acceleration)2?)$|^TransitionLayerCount$/;

const number = (what: string, v: unknown, min: number, max: number, unit = ""): number => {
  const n = typeof v === "string" && /^-?\d*\.?\d+$/.test(v) ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) throw new Error(`${what} must be a number, not ${JSON.stringify(v)}`);
  if (n < min || n > max) throw new Error(`${what} must be from ${min} to ${max}${unit}, not ${n}`);
  return n;
};
const whole = (what: string, v: unknown, min: number, max: number) => { const n = number(what, v, min, max); if (!Number.isInteger(n)) throw new Error(`${what} must be a whole number, not ${n}`); return n; };

function readSetting(key: string, v: unknown): string {
  if (key === "layer_height" || key === "faded_layers" || /exposure_time$/.test(key)) throw new Error(`Set ${key} with the layer height and the resin, not as a setting`);
  if (Object.hasOwn(NUMBERS, key)) return String((WHOLE.test(key) ? whole : number)(key, v, ...NUMBERS[key]));
  if (PERCENTS.includes(key)) return `${number(key, typeof v === "string" ? v.replace(/%$/, "") : v, 1, 100, "%")}%`;
  if (SWITCHES.includes(key)) { if (![true, false, 0, 1, "0", "1", "true", "false"].includes(v as never)) throw new Error(`${key} must be true or false, not ${JSON.stringify(v)}`); return v === true || v === 1 || v === "1" || v === "true" ? "1" : "0"; }
  if (Object.hasOwn(CHOICES, key)) { if (!CHOICES[key].includes(v as string)) throw new Error(`${key} must be ${CHOICES[key].join(", ")}, not ${JSON.stringify(v)}`); return v as string; }
  throw new Error(`Unknown resin setting ${JSON.stringify(key)}. Use one of ${[...Object.keys(NUMBERS), ...PERCENTS, ...SWITCHES, ...Object.keys(CHOICES)].filter((k) => !k.startsWith("branching")).join(", ")}.`);
}

/** The same checks PrusaSlicer makes, with the numbers in the message. */
function checkSupports(p: Ini) {
  // Without PrusaSlicer's window the rim takes the place of the floor, which ends up under the plate, and the supports stand on nothing.
  if (p.pad_enable === "1" && Number(p.pad_wall_height) > 0) throw new Error("pad_wall_height has to stay 0: with a rim, PrusaSlicer's command line cuts off the floor of the pad, which holds the supports.");
  if (p.supports_enable !== "1") return;
  const kind = p.support_tree_type === "branching" ? "branchingsupport_" : "support_", get = (n: string) => Number(p[kind + n]);
  const [tip, post, neck, depth, raised] = ["head_front_diameter", "pillar_diameter", "head_width", "head_penetration", "object_elevation"].map(get);
  if (tip > post) throw new Error(`The support tip (${tip} mm) can't be wider than its post (${post} mm)`);
  if (depth > neck) throw new Error(`The support tip can't go ${depth} mm into the part when its head is only ${neck} mm long`);
  const need = roomFor(tip, neck, post, depth);
  if (!(p.pad_enable === "1" && p.pad_around_object === "1") && raised < need) throw new Error(`Supports this size need the part raised at least ${need} mm (tip ${tip} + head ${neck} + post ${post} - depth ${depth}), not ${raised} mm. Set ${kind}object_elevation higher, or use smaller supports.`);
}

// ---- Slicing

export type ResinMaterial = { name: string; kind: string; /** seconds a layer */ exposure: number; bottomExposure: number; bottomLayers: number; /** g/ml */ density?: number; pricePerLitre?: number };
export type ResinRequest = { model: string; printer: string; layerHeight: number; material: ResinMaterial; settings?: Record<string, string | number | boolean>; motion?: Record<string, number>; copies?: number; scale?: number; rotate?: number[]; extras?: Extra[]; /** one for each copy, instead of copies */ places?: Place[];
  /** Makes up for shrinking: how much larger to print along the plate's X, Y and Z, 1 for as drawn. */ stretch?: number[]; /** pixels to soften each edge over */ blur?: number; /** mm across, for "auto" holes */ drain?: number;
  /** Drain holes. "auto" gives every sealed hollow two. A list is for the main model, in its file's own coordinates before scaling and turning. */
  holes?: "auto" | ResinHole[] };
/** `at` is on the outside of the part and `direction` points into it. Diameter and depth are in printed mm. */
export type ResinHole = Hole & { /** set when it is in an extra model */ model?: string };
export type ResinResult = {
  tech: "resin"; id: string; model: string; printer: string; material: ResinMaterial; layerHeight: number; settings: Record<string, string>; motion: Record<string, number>;
  copies: number; scale: number; rotate: number[]; extras: Extra[]; places?: Place[]; /** where drain holes were made, as in the request */ holes: ResinHole[];
  seconds: number; ml: number; grams: number; layers: number; /** mm, with supports */ height: number; /** supports and pad, when the part's own volume is known */ supportMl?: number;
  warnings: string[]; /** true once checkResin has looked for islands and traps */ checked: boolean; /** the printer's file */ file: string; format: string;
};

const jobDir = (id: string) => {
  if (!/^[a-z0-9]{8}$/.test(id)) throw new Error(`Bad job id "${id}"`);
  return join(dataDir(), "jobs", id);
};
/** What a tilting vat takes to peel and settle, in seconds. The profile holds no real figure: about 5 s is usual at normal speed. */
const TILT_SECONDS = 5;
const DENSITY = 1.1;

/** Takes its own place in the slicing queue, so don't call it from inside `inTurn`. */
export function sliceResin(req: ResinRequest, id = randomBytes(4).toString("hex")): Promise<ResinResult> {
  return inTurn(() => slice(req, id));
}

async function readModel(path: string, slicer: string, dir: string): Promise<Mesh> {
  let file = await sliceable(findModel(path));
  if (extname(file).toLowerCase() !== ".stl" && !orcaPath()) {
    const out = join(dir, "converted.stl");
    rmSync(out, { force: true });
    const { output } = await exec(slicer, ["--datadir", join(dataDir(), "prusaslicer"), "--export-stl", "-o", out, file], dir, 300_000);
    if (!existsSync(out)) throw new Error(`PrusaSlicer could not read ${path}\n${lastWords(output)}`);
    file = out;
  }
  return loadMesh(file);
}

async function slice(req: ResinRequest, id: string): Promise<ResinResult> {
  const model = findModel(req.model), { slicer, converter } = resinTools(), { printers } = known();
  if (!slicer) throw new Error("PrusaSlicer was not found. Install it from https://www.prusa3d.com/prusaslicer, or set PRUSASLICER_PATH to its program file.");
  const printer = printers.find((p) => p.preset === req.printer);
  if (!printer) throw new Error(converter || /Prusa/.test(req.printer) ? `No resin printer "${req.printer}". The printers are the ones UVtools and PrusaSlicer have profiles for, so very new ones can be missing.` : "UVtools was not found. Install it from https://github.com/sn4k3/UVtools/releases, or set UVTOOLS_PATH to its UVtoolsCmd program.");
  const { ini } = printer, prusa = printer.brand === "Prusa", { material } = req;
  for (const [what, v] of [["The resin's name", material.name], ["The resin's kind", material.kind]]) if (typeof v !== "string" || /[\x00-\x1f\\]/.test(v)) throw new Error(`${what} must be one line of plain text`);
  const layerHeight = number("Layer height", req.layerHeight, 0.01, 0.2, " mm");
  const exposure = number("Exposure", material.exposure, printer.minExposure, printer.maxExposure, ` s on ${printer.preset}`), bottomExposure = number("Bottom exposure", material.bottomExposure, printer.minBottomExposure, printer.maxBottomExposure, ` s on ${printer.preset}`);
  const bottomLayers = whole("Bottom layers", material.bottomLayers, 0, 100), density = number("Density", material.density ?? DENSITY, 0.5, 5, " g/ml"), price = number("Price per litre", material.pricePerLitre ?? 0, 0, 1e6);
  const places = req.places?.length ? req.places : undefined, copies = whole("Copies", places?.length ?? req.copies ?? 1, 1, 500), scale = number("Scale", places?.[0].scale ?? req.scale ?? 1, 1e-6, 1e6), rotate = places?.[0].rotate ?? req.rotate ?? [0, 0, 0], extras = req.extras ?? [];
  if (rotate.length !== 3) throw new Error("rotate needs three angles: X, Y and Z");
  rotate.forEach((r) => number("Rotation", r, -3600, 3600, "°"));
  const stretch = (req.stretch ?? [1, 1, 1]).map((n) => number("Stretch", n, 0.9, 1.1)), blur = whole("Edge blur", req.blur ?? 0, 0, 10), drain = number("Drain hole size", req.drain ?? DRAIN, 1, 20, " mm");
  if (stretch.length !== 3) throw new Error("stretch needs three numbers: X, Y and Z");

  const settings = Object.fromEntries(Object.entries(req.settings ?? {}).map(([k, v]) => [k, readSetting(k, v)]));
  const motion = Object.fromEntries(Object.entries(req.motion ?? {}).map(([k, v]) => {
    if (!MOTION.test(k)) throw new Error(`Unknown motion value ${JSON.stringify(k)}. Use names such as LiftHeight, LiftSpeed, RetractSpeed, WaitTimeBeforeCure or BottomLiftHeight.`);
    return [k, number(k, v, 0, /Height/.test(k) ? 100 : 10_000)];
  }));
  if (prusa && Object.keys(motion).length) throw new Error(`${printer.preset} decides its own movements, so motion values have no effect on it`);
  const print: Ini = { ...startingPrint(printer, layerHeight), ...settings, faded_layers: String(bottomLayers) };
  if (print.support_tree_type === "branching") for (const n of SHARED) if (!((`branchingsupport_${n}`) in settings) && print[`support_${n}`] !== undefined) print[`branchingsupport_${n}`] = print[`support_${n}`];
  checkSupports(print);

  const dir = jobDir(id);
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(dataDir(), "prusaslicer"), { recursive: true });
  const scrap = () => { for (const f of ["model.stl", "model.3mf", "converted.stl", "cache", "try"]) rmSync(join(dir, f), { recursive: true, force: true }); };
  try {
    const mesh = await readModel(model, slicer, dir), warnings: string[] = [], area = bed(ini);
    const placed = (m: Mesh, r: number[], s: number) => m.bodies.map((b) => { const t = transform(b, placement(r, s)); return stretch.every((n) => n === 1) ? t : { ...t, points: t.points.map((v, k) => v * stretch[k % 3]) }; });
    /** Puts a model on Z = 0 around the plate's middle, and remembers how it got there. */
    const stand = (path: string, bodies: Indexed[], r: number[], s: number, count: number, at: number[][]): Thing => {
      const { min, max } = extent(bodies), moved = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]];
      return { path, bodies, size: settle(bodies), count, at, holes: [], matrix: placement(r, s), scale: s, stretch, moved };
    };
    const inlays: Mesh[] = [];
    for (const e of extras.filter((x) => x.attached)) inlays.push(await readModel(e.model, slicer, dir));
    const mains = groupsOf({ places, copies, rotate, scale }), loose = extras.filter((x) => !x.attached), others = loose.map((e) => groupsOf(e));
    const things = mains.map((g) => stand(model, [mesh, ...inlays].flatMap((m) => placed(m, g.rotate, number("Scale", g.scale, 1e-6, 1e6))), g.rotate, g.scale, g.count, g.at));
    let watertight = mesh.watertight;
    for (const [i, e] of loose.entries()) {
      const m = await readModel(e.model, slicer, dir);
      watertight &&= m.watertight;
      for (const g of others[i]) things.push(stand(e.model, placed(m, g.rotate, number("Scale", g.scale, 1e-6, 1e6)), g.rotate, g.scale, whole("Copies", g.count, 1, 500), g.at));
    }
    const raw = things[0].size, mm = raw.map((n) => n.toFixed(raw[0] < 1 ? 3 : 1)).join(" × ");
    if (Math.max(...raw) < 5) warnings.push(`The part is only ${mm} mm. If it was drawn in inches use scale 25.4; if in metres, 1000.`);
    if (!watertight) warnings.push("The model isn't watertight, so parts of it may be missing or filled in. Check the layers, or export it again.");

    // Under a part that stands on the plate there is nothing for a pad to hold, and PrusaSlicer stops.
    if (print.pad_enable === "1" && print.supports_enable !== "1" && print.pad_around_object !== "1") { print.pad_enable = "0"; warnings.push("Without supports a pad only goes around the part, so there is none here. Turn on \"Around the part\" for one."); }
    if (print.supports_enable !== "1" && print.pad_around_object === "1") print.pad_around_object_everywhere = "1"; // it follows the supports otherwise, and there are none
    const pad = print.pad_enable === "1", supported = print.supports_enable === "1", rim = 0.2 + (pad ? Number(print.pad_brim_size ?? 1.6) : 0) + (supported ? Number(print.support_base_diameter ?? 3) / 2 : 0);
    const fixed = (!!places || loose.some((e) => e.places)) && allPlaced([...mains, ...others.flat()]);
    if (fixed) { const joined = checkPlate(things.flatMap((t) => { const outline = footprint(t.bodies.map((b) => b.points)); return t.at.map((at) => ({ name: basename(t.path), size: t.size, outline, at })); }), area.w - 2 * rim, area.d - 2 * rim); if (joined) warnings.push(`${overlapped(joined)}, so they print joined together.`); }
    const spots = fixed ? things.flatMap((t, i) => t.at.map(([x, y]) => ({ i, x, y }))) : arrange(things.flatMap((t, i) => Array.from({ length: t.count }, () => ({ i, w: t.size[0], d: t.size[1] }))), area.w - 2 * rim, area.d - 2 * rim, supported ? 4 : 2);
    if (!spots) {
      const total = things.reduce((n, t) => n + t.count, 0), fits = Math.max(...things.map((t) => t.size[0])) <= area.w - 2 * rim && Math.max(...things.map((t) => t.size[1])) <= area.d - 2 * rim;
      const turned = raw[1] <= area.w - 2 * rim && raw[0] <= area.d - 2 * rim;
      throw new Error(fits ? `${total} parts don't fit the ${area.w} × ${area.d} mm plate of ${printer.preset} at once. Make fewer copies.` : `This ${mm} mm part doesn't fit ${printer.preset}, which prints ${printer.size.join(" × ")} mm${rim > 1 ? `, with ${rim.toFixed(1)} mm around it for ${pad ? "the pad" : "supports"}` : ""}. ${turned ? "Turn it 90° about Z." : "Cut it into pieces with cut_model."}`);
    }
    const centre = [area.x + area.w / 2, area.y + area.d / 2], parts: Indexed[] = [];
    spots.forEach(({ i, x, y }) => {
      const at = [centre[0] + x, centre[1] + y, 0], bodies = things[i].bodies.map((b) => ({ points: b.points.map((v, k) => v + at[k % 3]), triangles: b.triangles }));
      let n = 0;
      const points = new Float32Array(bodies.reduce((s, b) => s + b.points.length, 0)), triangles = new Uint32Array(bodies.reduce((s, b) => s + b.triangles.length, 0));
      let v = 0;
      for (const b of bodies) { points.set(b.points, v); for (const t of b.triangles) triangles[n++] = t + v / 3; v += b.points.length; }
      parts.push({ points, triangles });
    });
    const tall = Math.max(...things.map((t) => t.size[2])), around = pad && print.pad_around_object === "1", raise = supported && !around ? Number(print[print.support_tree_type === "branching" ? "branchingsupport_object_elevation" : "support_object_elevation"]) : 0, under = pad && !around ? Number(print.pad_wall_thickness) : 0;
    if (tall + raise + under > printer.size[2]) throw new Error(`This is ${(tall + raise + under).toFixed(1)} mm tall${raise ? ` with ${raise} mm of supports under it` : ""}, and ${printer.preset} prints up to ${printer.size[2]} mm. Lay it down with rotate, or cut it into pieces with cut_model.`);

    if (Array.isArray(req.holes)) for (const t of things.slice(0, mains.length)) t.holes = req.holes.map((h) => intoPlate(readHole(h), t));

    const customs = { ...(printer.notes.LiftingSpeed && { LiftSpeed: Number(printer.notes.LiftingSpeed) }), ...motion };
    if (printer.format === "cxdlp") {
      const moves = Object.fromEntries(Object.entries({ ...printer.notes, ...customs }).filter(([k]) => MOTION.test(k)).map(([k, v]) => [k, String(v)])), kept = storable(printer.format, moves);
      const changed = Object.keys(motion).filter((k) => Number(kept[k]) !== motion[k]);
      if (changed.length) warnings.push(`This printer's file only holds whole steps, so ${listed(changed.map((k) => `${plain(k)} ${motion[k]} became ${kept[k]}`))}.`);
      Object.assign(customs, Object.fromEntries(Object.entries(kept).map(([k, v]) => [k, Number(v)])));
    }
    // These have a single light-off time, during which the plate moves too. UVtools can lose the wait on the way there, so it is worked out here.
    if (ONE_WAIT.test(printer.format) || printer.format === "ctb" && /FILEVERSION_[123]\b/.test(ini.printer_notes ?? "")) {
      const all = { ...printer.notes, ...Object.fromEntries(Object.entries(customs).map(([k, v]) => [k, String(v)])) } as Ini, own = customs as Record<string, number>;
      for (const b of ["", "Bottom"]) {
        const wait = Number(all[`${b}WaitTimeBeforeCure`] ?? (b && all.WaitTimeBeforeCure)) || 0;
        if (wait) own[`${b}LightOffDelay`] = Math.round((moving(all, b) + wait) * 100) / 100;
        for (const k of ["BeforeCure", "AfterCure", "AfterLift"]) delete own[`${b}WaitTime${k}`];
      }
    }
    // UVtools 7.2.3 writes the settings into this file, without the steps the printer follows.
    if (printer.format === "jxs") warnings.push("This printer's file is missing its list of steps, so it may not print, or ignore your waits and light power. Slice it in the program UniFormation supplies instead.");
    if (printer.format === "qdt") warnings.push(`This printer's file has no exposure times in it. Set them on the printer: ${exposure} s a layer, and ${bottomExposure} s for the first ${bottomLayers}.`);
    const job: Ini = {
      ...ini, ...print, ...Object.fromEntries(REPLACED.map((k) => [`material_ow_${k}`, "nil"])),
      printer_technology: "SLA", exposure_time: String(exposure), initial_exposure_time: String(bottomExposure),
      initial_layer_height: String(layerHeight), // otherwise 0.3 mm, however thin the rest are
      material_density: String(density), bottle_cost: String(price), bottle_volume: "1000", bottle_weight: String(density), sla_material_settings_id: material.name,
      material_notes: ["START_CUSTOM_VALUES", ...Object.entries(customs).map(([k, v]) => `${k}_${v}`), "END_CUSTOM_VALUES"].join("\\n"),
    };
    for (const k of ["inherits", "compatible_printers", "compatible_printers_condition", "output_filename_format", "default_sla_print_profile", "default_sla_material_profile", "bed_custom_model", "bed_custom_texture"]) delete job[k];
    writeIni(join(dir, "resin.ini"), job);
    if (req.holes === "auto") for (const t of things) t.holes = await openHollows(slicer, dir, job, t, raise <= 0, drain);
    const holes = spots.flatMap(({ i, x, y }) => things[i].holes.map((h) => ({ ...h, at: [h.at[0] + centre[0] + x, h.at[1] + centre[1] + y, h.at[2]] })));
    writeModel(join(dir, "model"), parts, holes);

    const name = plainName(basename(model, extname(model))), sl1 = join(dir, prusa ? `${name}.${printer.format}` : "layers.sl1");
    for (const f of readdirSync(dir)) if (f.startsWith("layers.") || f === `${name}.${printer.format}`) rmSync(join(dir, f), { force: true });
    const { code, output } = await exec(slicer, ["--datadir", join(dataDir(), "prusaslicer"), "--load", join(dir, "resin.ini"), "--center", centre.join(","), "--export-sla", "-o", sl1, join(dir, holes.length ? "model.3mf" : "model.stl")], dir, 60 * 60_000,
      { ms: 10 * 60_000, say: "PrusaSlicer got stuck on this part. It can do that while it places supports under a rounded foot. Turn the part 5° about X and slice again." });
    if (!existsSync(sl1)) throw new Error([`PrusaSlicer could not slice this ${mm} mm part (exit ${code}).`, ...warnings, lastWords(output)].join("\n").trim()); // it exits with 0 even then

    const zip = openZip(sl1);
    let layers: number, stats: Ini, used: Ini;
    try { layers = layerNames(zip).length; stats = readIniLoose(zip.read("config.ini").toString()); used = readIni(zip.read("prusaslicer.ini").toString()); } finally { zip.close(); }
    const height = layers * layerHeight, want = tall + raise + under, slack = Math.max(2.5 * layerHeight, want * 0.01);
    if (Math.abs(height - want) > slack) throw new Error(`PrusaSlicer sliced ${height.toFixed(2)} mm of something that should be ${want.toFixed(2)} mm tall, so the result was thrown away. ${watertight ? "Try another orientation." : "The model has holes in its surface, which is the likely cause. Repair it, or export it again."}`);
    for (const [k, v] of Object.entries(print)) if (used[k] !== undefined && !same(used[k], v) && (k in settings || Number.isFinite(parseFloat(v)))) warnings.push(`${k} was set to ${v}, but PrusaSlicer used ${used[k]}`);

    // The layers are traced while UVtools writes the printer's file, as each leaves the computer half idle.
    const screen: Screen = { pixels: printer.pixels, size: [Number(ini.display_width), Number(ini.display_height)], mirror: [used.display_mirror_x === "1", used.display_mirror_y === "1"], portrait: used.display_orientation === "portrait" };
    const file = join(dir, `${name}.${printer.format}`), hollow = print.hollowing_enable === "1" || holes.length > 0;
    const asked = { ...Object.fromEntries(Object.entries({ ...printer.notes, ...customs }).map(([k, v]) => [k, String(v)])), ExposureTime: String(exposure), BottomExposureTime: String(bottomExposure), BottomLayerCount: String(bottomLayers) };
    const both = await Promise.allSettled([ // the archive can only be deleted once neither has it open
      preview(sl1, screen, layerHeight, parts, Math.max(0, height - tall), [area.x, area.y], hollow || raise <= 0 ? Math.min(0.7, ...holes.map((h) => h.diameter / 4)) : undefined),
      prusa ? Math.round(Number(stats.printTime)) : convert(converter!, sl1, file, dir, layers, printer.tilt, asked, /^(goo|prz)$/.test(printer.format) && !/FILEVERSION_5/.test(ini.printer_notes) ? "GooFile" : "auto", blur).then((c) => { if (c.read) warnings.push(...lostIn(c.read, { ...Object.fromEntries(Object.entries(motion).map(([k, v]) => [k, Number((asked as Ini)[k] ?? v)])), ...(printer.format === "qdt" ? {} : { ExposureTime: exposure, BottomExposureTime: bottomExposure }) }, /^(qdt|svgx|nanodlp)$/.test(printer.format))); return c.seconds; }),
    ]);
    for (const b of both) if (b.status === "rejected") throw b.reason;
    const [seen, seconds] = both.map((b) => (b as PromiseFulfilledResult<unknown>).value) as [Preview, number];
    const lost = seen.found.filter((f) => f < (print.hollowing_enable === "1" ? 0.02 : 0.7)).length;
    if (lost) { const what = `${lost} of ${seen.found.length} parts ${lost === 1 ? "is" : "are"} missing or incomplete in the sliced layers`; if (watertight) throw new Error(`${what}, so the result was thrown away. Try another orientation or fewer copies.`); warnings.push(`${what}. Repair the model, or export it again.`); }
    if (seen.touches) warnings.push("The pad under the part reaches the edge of the screen, so its rim is cut off. The part itself is whole.");
    // Small dips in a part that was never hollowed, such as screw holes, do no harm.
    const all = seen.voxels ? sealed(seen.voxels, hollow ? 10 : 500) : [], floor = seen.voxels ? seen.voxels.w * seen.voxels.h : 0, onPlate = (h: Hollow) => raise + under <= 0 && h.cells.some((c) => c < floor), millilitres = (list: Hollow[]) => (list.reduce((n, h) => n + h.volume, 0) / 1000).toFixed(2);
    const shut = all.filter((h) => !onPlate(h)), cups = all.filter(onPlate);
    if (cups.length) warnings.push(`${cups.length === 1 ? "A hollow opens" : `${cups.length} hollows open`} onto the plate, which shuts in ${millilitres(cups)} ml of liquid resin. The part can come off the plate, or spill when you take it off. Turn it over, tilt it on supports, or add a drain hole low on its side.`);
    if (shut.length) warnings.push(`${shut.length === 1 ? "A hollow is" : `${shut.length} hollows are`} sealed, with ${millilitres(shut)} ml of liquid resin inside. It can leak out or crack the part later. ${holes.length ? "The drain holes don't reach. Move them, or make them deeper." : "Add drain holes."}`);
    writeFileSync(join(dir, "layers.json"), JSON.stringify(packLayers(seen.layers, 0, Infinity)));

    const round = (n: number) => Math.round(n * 100) / 100, ml = Number(stats.usedMaterial);
    const own = things.reduce((n, t) => n + t.count * t.bodies.reduce((v, b) => v + signedVolume(b), 0), 0) / 1000;
    const result: ResinResult = {
      tech: "resin", id, model, printer: printer.preset, material: { ...material, density }, layerHeight, settings, motion, copies, scale, rotate, extras, ...(places ? { places } : {}), holes: things.filter((_, i) => !i || i >= mains.length).flatMap((t, i) => t.holes.map((h) => ({ ...fromPlate(h, t), ...(i ? { model: t.path } : {}) }))),
      seconds, ml: round(ml), grams: round(ml * density), layers, height: round(height),
      ...(watertight && print.hollowing_enable !== "1" ? { supportMl: supported || pad ? round(Math.max(0, ml - own)) : 0 } : {}),
      warnings, checked: false, file, format: printer.format,
    };
    save(result);
    dropLayers(id);
    keepNewest(join(dataDir(), "jobs"), 60, /^[a-z0-9]{8}$/);
    return result;
  } catch (e) {
    for (const f of readdirSync(dir)) if (f !== "resin.ini") rmSync(join(dir, f), { recursive: true, force: true });
    throw e;
  } finally { scrap(); }
}

type Thing = { path: string; bodies: Indexed[]; size: number[]; count: number; /** places, when they were given */ at: number[][]; /** where the model stands on the plate */ holes: Hole[]; matrix: number[]; scale: number; /** along the plate */ stretch: number[]; moved: number[] };
const turn = (m: number[], p: number[]) => [0, 1, 2].map((k) => m[k * 3] * p[0] + m[k * 3 + 1] * p[1] + m[k * 3 + 2] * p[2]);
const back = (t: Thing, p: number[]) => [0, 1, 2].map((k) => (t.matrix[k] * p[0] + t.matrix[k + 3] * p[1] + t.matrix[k + 6] * p[2]) / t.scale ** 2);
const intoPlate = (h: Hole, t: Thing): Hole => ({ ...h, at: turn(t.matrix, h.at).map((c, k) => c * t.stretch[k] - t.moved[k]), direction: turn(t.matrix, h.direction).map((c) => c / t.scale) });
const fromPlate = (h: Hole, t: Thing): Hole => { const tidy = (n: number) => Math.round(n * 1000) / 1000; return { at: back(t, h.at.map((c, k) => (c + t.moved[k]) / t.stretch[k])).map(tidy), direction: back(t, h.direction).map((c) => tidy(c * t.scale)), diameter: h.diameter, depth: tidy(h.depth) }; };
function readHole(h: ResinHole): Hole {
  const three = (what: string, v: unknown) => { if (!Array.isArray(v) || v.length !== 3) throw new Error(`A drain hole's ${what} needs three numbers`); return v.map((n) => number(`A drain hole's ${what}`, n, -1e5, 1e5)); };
  const d = three("direction", h.direction), len = Math.hypot(...d);
  if (!len) throw new Error("A drain hole's direction can't be 0, 0, 0");
  return { at: three("place", h.at), direction: d.map((n) => n / len), diameter: number("A drain hole's diameter", h.diameter, 0.5, 30, " mm"), depth: number("A drain hole's depth", h.depth, 0.1, 200, " mm") };
}
const writeIni = (file: string, job: Ini) => writeFileSync(file, Object.entries(job).map(([k, v]) => `${k} = ${v}`).join("\n") + "\n");
function writeModel(path: string, parts: Indexed[], holes: Hole[]) {
  if (holes.length) return writeFileSync(`${path}.3mf`, to3mf(parts, holes));
  const all = new Float32Array(parts.reduce((n, b) => n + b.triangles.length * 3, 0));
  let o = 0;
  for (const b of parts) { const f = flatten(b); all.set(f, o); o += f.length; }
  writeFileSync(`${path}.stl`, toStl(all));
}
/** Slices once roughly, without supports, to see where PrusaSlicer leaves hollows, and picks two drain holes for each. */
async function openHollows(slicer: string, dir: string, job: Ini, t: Thing, onPlate: boolean, drain: number): Promise<Hole[]> {
  const dot = Math.max(0.25, Math.max(t.size[0], t.size[1]) / 500), layer = Math.max(0.2, Math.round(t.size[2] / 240 * 100) / 100), size = [t.size[0] + 4, t.size[1] + 4], pixels = size.map((s) => Math.ceil(s / dot)), [w, d] = pixels.map((p) => p * dot);
  const rough = join(dir, "try");
  mkdirSync(rough, { recursive: true });
  writeIni(join(rough, "resin.ini"), {
    ...job, supports_enable: "0", pad_enable: "0", layer_height: String(layer), initial_layer_height: String(layer), elefant_foot_compensation: "0", max_print_height: String(Math.ceil(t.size[2]) + 10), bed_shape: `0x0,${w}x0,${w}x${d},0x${d}`,
    display_width: String(w), display_height: String(d), display_pixels_x: String(pixels[0]), display_pixels_y: String(pixels[1]), display_orientation: "landscape", display_mirror_x: "0", display_mirror_y: "0",
  });
  const parts = t.bodies.map((b) => ({ points: b.points.map((v, k) => v + [w / 2, d / 2, 0][k % 3]), triangles: b.triangles })), sl1 = join(rough, "try.sl1");
  writeModel(join(rough, "model"), parts, []);
  const { output } = await exec(slicer, ["--datadir", join(dataDir(), "prusaslicer"), "--load", join(rough, "resin.ini"), "--center", `${w / 2},${d / 2}`, "--export-sla", "-o", sl1, join(rough, "model.stl")], rough, 30 * 60_000);
  if (!existsSync(sl1)) throw new Error(`PrusaSlicer could not hollow this part.\n${lastWords(output)}`);
  const { voxels } = await preview(sl1, { pixels, size: [w, d], mirror: [false, false], portrait: false }, layer, parts, 0, [0, 0], dot);
  rmSync(rough, { recursive: true, force: true });
  return sealed(voxels!, 30).slice(0, 20).flatMap((h) => drainHoles(voxels!, h, drain, onPlate)).map((h) => ({ ...h, at: [h.at[0] - w / 2, h.at[1] - d / 2, h.at[2]] }));
}
/** Across, in mm. Smaller ones clog and are hard to rinse through. */
const DRAIN = 3;

const save = (r: ResinResult) => { const f = join(jobDir(r.id), "resin.json"); writeFileSync(`${f}.tmp`, JSON.stringify(r)); renameSync(`${f}.tmp`, f); };
export function getResinJob(id: string): ResinResult {
  try { return JSON.parse(readFileSync(join(jobDir(id), "resin.json"), "utf8")); }
  catch { throw new Error(`No sliced resin job "${id}"`); }
}
/** PrusaSlicer's archive is as large as the printer's file, and only needed until checkResin has run. The newest few keep theirs. */
function dropLayers(newest: string) {
  const jobs = join(dataDir(), "jobs");
  const kept = readdirSync(jobs).filter((x) => x !== newest).map((x) => join(jobs, x, "layers.sl1")).map((f) => ({ f, t: statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0 })).filter((x) => x.t).sort((a, b) => b.t - a.t);
  for (const { f } of kept.slice(2)) rmSync(f, { force: true });
}
const readIniLoose = (text: string): Ini => Object.fromEntries([...text.matchAll(/^(\w+) = ?(.*?)\r?$/gm)].map((m) => [m[1], m[2]]));
const same = (got: string, want: string) => got === want || got !== "" && Number(got.replace(/%$/, "")) === Number(want.replace(/%$/, ""));

/** The print values a slice starts from, before the request's own settings. */
export function resinDefaults(preset: string, layerHeight: number): Record<string, string> {
  const printer = known().printers.find((p) => p.preset === preset);
  if (!printer) throw new Error(`No resin printer "${preset}"`);
  return startingPrint(printer, layerHeight);
}
function startingPrint({ ini, brand }: Known, layerHeight: number): Ini {
  const base = basePrint(brand === "Prusa" ? ini : undefined, layerHeight);
  for (const k of ["inherits", "compatible_printers", "compatible_printers_condition", "output_filename_format", "default_sla_print_profile", "sla_print_settings_id"]) delete base[k];
  return { elefant_foot_compensation: ini.elefant_foot_compensation ?? "0", elefant_foot_min_width: ini.elefant_foot_min_width ?? "0.2", gamma_correction: ini.gamma_correction ?? "1", absolute_correction: ini.absolute_correction ?? "0", ...base, layer_height: String(layerHeight) };
}
/** The supplied print profile nearest this layer height. */
function basePrint(prusa: Ini | undefined, layerHeight: number): Ini {
  const { bundle } = known(), { converter } = resinTools();
  const near = <T,>(all: [number, T][]) => all.sort((a, b) => Math.abs(a[0] - layerHeight) - Math.abs(b[0] - layerHeight))[0]?.[1];
  let found: Ini | undefined;
  if (prusa) found = near([...bundle].filter(([k, v]) => k.startsWith("sla_print:") && v.compatible_printers_condition?.includes(`"${prusa.printer_model}"`)).map(([, v]) => [Number(v.layer_height), v]));
  else {
    const dir = join(dirname(converter!), "Assets/PrusaSlicer/sla_print");
    const f = near(readdirSync(dir).filter((x) => x.endsWith("Medium Supports.ini")).map((x) => [Number(/\d+\.\d+/.exec(x)?.[0]), x]));
    found = f ? readIni(readFileSync(join(dir, f), "utf8")) : undefined;
  }
  if (!found) throw new Error("No resin print profile was found. Install PrusaSlicer and UVtools again.");
  return { ...found };
}

/** Files UVtools writes right and reads back wrong, tried with 7.2.3. */
const MISREAD = /^cws$/;
const ONE_WAIT = /^(phz|fdg|photon|cbddlp)$/;
/** What the printer's file holds, from its first layer, the first one after the bottom layers, and its last. */
type FileRead = { bottom: Ini; after: Ini; normal: Ini; /** layers that fade, by its header */ fade: number };
const PLAIN: Record<string, string> = { WaitTimeBeforeCure: "wait before light", WaitTimeAfterCure: "wait after light", WaitTimeAfterLift: "wait after lift", LightPWM: "light power", LiftHeight: "lift height", LiftSpeed: "lift speed", RetractSpeed: "return speed", LiftHeight2: "second lift height", LiftSpeed2: "second lift speed", RetractHeight2: "slow return height", RetractSpeed2: "slow return speed", ExposureTime: "exposure", TransitionLayerCount: "layers to fade" };
const plain = (k: string) => k.startsWith("Bottom") && PLAIN[k.slice(6)] ? `${PLAIN[k.slice(6)]} of the bottom layers` : PLAIN[k] ?? k;
const listed = (all: string[]) => all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all.join("");
/** Says which of the values asked for the file doesn't hold. `bare`: a type without movements, for which UVtools shows 6 mm and 100 mm/min. */
export function lostIn({ bottom, after, normal, fade }: FileRead, asked: Record<string, number>, bare = false): string[] {
  const gone: string[] = [], changed: string[] = [];
  for (const [k, want] of Object.entries(asked)) {
    if (k === "TransitionLayerCount") { if (want > 0 && fade !== want && Number(after.ExposureTime) <= Number(normal.ExposureTime) + 0.01 && Number(bottom.ExposureTime) > Number(normal.ExposureTime) + 0.1) gone.push(k); continue; }
    const from = k.startsWith("Bottom") ? bottom : normal, key = k.replace(/^Bottom/, ""), got = Number(from[key]);
    if (from[key] === undefined || !(want > 0)) continue;
    // Some hold one wait, during which the plate moves too.
    if (key === "WaitTimeBeforeCure" && !got && Number(from.LightOffDelay) >= moving(from) + want - 0.2) continue;
    // Speeds are kept in mm a second, and light in percent, by some.
    if (Math.abs(got - want) <= (/Speed$/.test(k) ? Math.max(1, want * 0.02) : /PWM/.test(k) ? 3 : /Exposure/.test(k) ? 0.02 : 0.06)) continue;
    if (got && !/PWM/.test(k) && !(bare && got === (/Height/.test(k) ? 6 : /Speed/.test(k) ? 100 : 0))) changed.push(`${plain(k)} ${want} became ${Math.round(got * 100) / 100}`); else gone.push(k);
  }
  return [...(gone.length ? [`This printer's file has no place for ${listed(gone.map(plain))}, so the printer uses its own. Set ${gone.length === 1 ? "it" : "them"} on the printer, if it can.`] : []), ...(changed.length ? [`This printer's file can't hold every value, so ${listed(changed)}.`] : [])];
}
/** Writes the printer's own file. Returns the printing time in seconds and what the file says of the movements. */
async function convert(converter: string, sl1: string, file: string, dir: string, layers: number, tilt: boolean, asked: Ini, target: string, blur = 0): Promise<{ seconds: number; read?: FileRead }> {
  // Left to itself UVtools writes every .goo as version 5.1, which is laid out differently and was made for the Jupiter 2: https://github.com/sn4k3/UVtools/pull/1129
  // UVtools' --no-progress breaks this command; -q before it is what keeps the output short.
  const { code, output } = await exec(converter, ["-q", "convert", sl1, target, file, ...(file.endsWith(".pm4n") ? ["-v", "517"] : []), "--cache-folder", join(dir, "cache")], dir, 60 * 60_000);
  // With "auto" it ignores the name asked for, and puts its file beside the archive under the archive's name.
  const made = target === "auto" && readdirSync(dir).find((f) => /^layers\.(?!sl1$|json$)/.test(f));
  if (made) renameSync(join(dir, made), file);
  if (!existsSync(file) || !statSync(file).size) throw new Error(`UVtools could not write the printer's file (exit ${code}).\n${lastWords(output)}`);
  if (blur) {
    const soft = join(dir, `soft${extname(file)}`); // its size has to be odd: the pixel itself, and as many on each side
    const { output } = await exec(converter, ["-q", "run", file, "OperationBlur", "-p", "BlurOperation=StackBlur", "-p", `Size=${blur * 2 + 1}`, "-o", soft, "--cache-folder", join(dir, "cache")], dir, 60 * 60_000);
    if (!existsSync(soft) || !statSync(soft).size) throw new Error(`UVtools could not soften the edges.\n${lastWords(output)}`);
    renameSync(soft, file);
  }
  const v = await properties(converter, file, dir);
  if (Number(v.LayerCount) !== layers) throw new Error(`The printer's file has ${v.LayerCount ?? "no"} layers instead of ${layers}, so it was thrown away`);
  // What a file says of itself as a whole leaves out much of the bottom layers, and some types say nothing. Its layers have it all.
  const bottoms = Number(asked.BottomLayerCount), fade = Number(asked.TransitionLayerCount) || 0;
  if (!MISREAD.test(extname(file).slice(1)) && layers > bottoms + fade && statSync(file).size < 40e6) {
    const [bottom, after, normal] = await layerValues(converter, file, dir, [0, bottoms, layers - 1]);
    if (normal) {
      // Anycubic's files give the whole lift as the first part of it.
      for (const [l, b] of [[bottom, "Bottom"], [after, ""], [normal, ""]] as const) { const second = Number(asked[`${b}LiftHeight2`]) || 0, first = Number(asked[`${b}LiftHeight`]); if (second && Number(l.LiftHeight2) === second && Math.abs(Number(l.LiftHeight) - first - second) < 0.01) l.LiftHeight = String(first); }
      // This one has no exposures in it, so UVtools shows its own.
      if (file.endsWith(".qdt")) { bottom.ExposureTime = asked.BottomExposureTime; after.ExposureTime = normal.ExposureTime = asked.ExposureTime; }
      const own = Number(v.TransitionLayerCount) || 0, fades = own === fade || Number(after.ExposureTime) > Number(normal.ExposureTime) + 0.01;
      return { read: { bottom, after, normal, fade: own }, seconds: printSeconds({ ...normal, ...Object.fromEntries(Object.entries(bottom).map(([k, x]) => [`Bottom${k}`, x])), LayerCount: String(layers), BottomLayerCount: String(bottoms), TransitionLayerCount: String(fades ? fade : 0) }, tilt) };
    }
  }
  // Read quickly, a file made of G-code shows only defaults, and others leave out some of the bottom layers. Those come from what was asked for.
  if (v.SupportGCode === "True") return { seconds: printSeconds({ LiftHeight: "6", LiftSpeed: "100", RetractSpeed: "100", BottomLiftHeight: "6", BottomLiftSpeed: "100", BottomRetractSpeed: "100", ...asked, LayerCount: v.LayerCount }, tilt) };
  for (const k of ["BeforeCure", "AfterCure", "AfterLift"]) if (Number(v[`WaitTime${k}`])) v[`BottomWaitTime${k}`] = asked[`BottomWaitTime${k}`] ?? v[`BottomWaitTime${k}`];
  if (!Number(v.BottomRetractSpeed)) v.BottomRetractSpeed = "100";
  return { seconds: printSeconds(v, tilt) };
}
async function layerValues(converter: string, file: string, dir: string, layers: number[]): Promise<Ini[]> {
  const { output } = await exec(converter, ["-q", "print-properties", file, ...layers.flatMap((i) => ["-i", String(i)]), "--cache-folder", join(dir, "cache")], dir, 30 * 60_000);
  const found = new Map(output.split(/^(?=Index: )/m).slice(1).map((x) => { const v = Object.fromEntries([...x.matchAll(/^(\w+): (.*?)\r?$/gm)].map((m) => [m[1], m[2]])); return [Number(v.Index), v] as const; }));
  return layers.every((i) => found.has(i)) ? layers.map((i) => found.get(i)!) : [];
}
async function properties(converter: string, file: string, dir: string): Promise<Ini> {
  // The quick way fails on some types, such as Creality's cxdlp, whose files are fine.
  for (const quick of [["--partial-mode"], []]) {
    const { output } = await exec(converter, ["-q", "print-properties", file, ...quick, "--cache-folder", join(dir, "cache")], dir, 30 * 60_000);
    const found = Object.fromEntries([...output.matchAll(/^(\w+): (.*?)\r?$/gm)].map((m) => [m[1], m[2]]));
    if (found.LayerCount) return found;
  }
  return {};
}

/** From what the printer's file really holds, as some types can't store every value.
 *  UVtools' own PrintTime is 300 s longer: it adds that to every print for homing and the last lift. On tilting printers it is meaningless, as it takes the 0.05 mm placeholders for real moves. */
export function printSeconds(v: Record<string, string>, tilt: boolean): number {
  const n = (k: string) => Number(v[k]) || 0, layers = n("LayerCount"), bottom = Math.min(layers, n("BottomLayerCount")), fade = Math.min(layers - bottom, n("TransitionLayerCount"));
  const layer = (b: string) => {
    const moves = tilt ? TILT_SECONDS : moving(v, b);
    const waits = n(`${b}WaitTimeBeforeCure`) + n(`${b}WaitTimeAfterCure`) + n(`${b}WaitTimeAfterLift`);
    // Older printers have one light-off time, during which the plate moves.
    return n(`${b}ExposureTime`) + (waits ? waits + moves : Math.max(moves, n(`${b}LightOffDelay`)));
  };
  const step = (n("BottomExposureTime") - n("ExposureTime")) / (fade + 1);
  return Math.round(bottom * layer("Bottom") + (layers - bottom) * layer("") + step * fade * (fade + 1) / 2);
}

/** Looks for islands, suction cups and trapped resin, and adds them to the job's warnings. Kept apart from slicing: it takes about as long again. */
export function checkResin(id: string): Promise<string[]> {
  return inTurn(async () => {
    const job = getResinJob(id);
    if (job.checked) return job.warnings;
    const { converter } = resinTools(), dir = jobDir(id), printer = known().printers.find((p) => p.preset === job.printer);
    if (!converter || !printer) throw new Error("UVtools was not found, and it does this check. Install it from https://github.com/sn4k3/UVtools/releases.");
    const drawn = join(dir, "layers.sl1"), archive = existsSync(drawn) ? drawn : printer.brand === "Prusa" ? job.file : undefined;
    const { code, output } = await exec(converter, ["-q", "print-issues", archive ?? job.file, "-i", "-s", "-r", "-t", "--cache-folder", join(dir, "cache")], dir, 60 * 60_000);
    rmSync(join(dir, "cache"), { recursive: true, force: true });
    if (!/^Issues: \d+/m.test(output)) throw new Error(`UVtools could not check this print (exit ${code}).\n${lastWords(output)}`);
    const found = [...output.matchAll(/^(\w+), (\d+)(?:-(\d+))?[^,]*, ([\d.]+)px(\S*), \{X=(\d+),Y=(\d+),Width=(\d+),Height=(\d+)\}/gm)].map((m) => ({ kind: m[1], from: +m[2], to: +(m[3] ?? m[2]), pixels: +m[4], box: m.slice(6, 10).map(Number) }));
    const area = printer.pixel[0] * printer.pixel[1] / 1e6, at = (layer: number) => `${(layer * job.layerHeight).toFixed(1)} mm`, of = (kind: string) => found.filter((f) => f.kind === kind);
    const warnings: string[] = [], several = (n: number, one: string, many = `${one}s`) => n === 1 ? `1 ${one}` : `${n} ${many}`;
    // UVtools also calls a wide flat area an island when it rests on nothing but support tips, so each is looked at again here.
    const islands = of("Island").filter((f) => f.pixels * area >= 0.02), loose = archive ? await floating(archive, islands) : [];
    if (loose.length) warnings.push(`${several(loose.length, "spot starts", "spots start")} in mid-air, the first at ${at(loose[0].from)} up, and will fall into the vat. Add supports or raise their density.`);
    else if (!archive && islands.length) warnings.push(`${several(islands.length, "area starts", "areas start")} with little or nothing under ${islands.length === 1 ? "it" : "them"}, the first at ${at(islands[0].from)} up. Check that supports reach there.`);
    const cups = of("SuctionCup").filter((f) => f.pixels * area >= 1);
    if (cups.length) warnings.push(`${several(cups.length, "hollow", "hollows")} open towards the screen and sealed above, the first at ${at(cups[0].from)} up. It pulls on the film like a suction cup${job.holes.length ? " until the print reaches a drain hole. If that is far up, move a hole nearer the plate, or tilt the part." : ". Add a vent hole, or tilt the part."}`);
    // One layer's trap is given as an area, a deeper one as a volume in pixels.
    const traps = of("ResinTrap").map((f) => ({ ...f, mm3: f.pixels * area * job.layerHeight })).filter((f) => f.mm3 >= 1);
    if (traps.length) warnings.push(`${several(traps.length, "pocket traps", "pockets trap")} liquid resin, ${(traps.reduce((n, f) => n + f.mm3, 0) / 1000).toFixed(2)} ml in all, the first at ${at(traps[0].from)} up. Add a drain hole, or tilt the part.`);
    if (of("TouchingBound").length && !job.warnings.some((w) => /edge of the screen/.test(w))) warnings.push("The print touches the edge of the screen, so some of it may be cut off. Use fewer copies or a smaller scale.");
    const done = { ...job, warnings: [...job.warnings, ...warnings], checked: true };
    save(done);
    rmSync(drawn, { force: true });
    return done.warnings;
  });
}

/** Those with nothing lit under them in the layer below. */
async function floating<T extends { from: number; box: number[] }>(archive: string, islands: T[]): Promise<T[]> {
  const zip = openZip(archive), out: T[] = [];
  try {
    const names = layerNames(zip);
    for (const layer of [...new Set(islands.map((f) => f.from))].sort((a, b) => a - b)) {
      if (!layer) continue;
      const all = islands.filter((f) => f.from === layer);
      const cut = (n: number) => { const rows = new Map<number, Buffer>(), top = Math.min(...all.map((f) => f.box[1])), end = Math.max(...all.map((f) => f.box[1] + f.box[3])); return pngRows(zip.read(names[n]), (y, px) => { if (y >= top && y < end) rows.set(y, Buffer.from(px)); }).then(() => rows); };
      const [here, below] = await Promise.all([cut(layer), cut(layer - 1)]);
      for (const f of all) {
        const [x, y, w, h] = f.box;
        let held = 0;
        for (let j = y; j < y + h && held < 10; j++) { const a = here.get(j)!, b = below.get(j)!; for (let i = x; i < x + w; i++) if (a[i] > 127 && b[i] > 127) held++; }
        if (held < 10) out.push(f);
      }
    }
  } finally { zip.close(); }
  return out;
}

/** The sliced layers as outlines for the 3D view, at most 250 of them. Millimetres from the plate's front left corner. */
export function resinLayers(id: string): Layer[] {
  getResinJob(id);
  const { layers, data } = JSON.parse(readFileSync(join(jobDir(id), "layers.json"), "utf8")) as ReturnType<typeof packLayers>, b = Buffer.from(data, "base64");
  let o = 0;
  return layers.map(({ z, height, count }) => {
    const l: Layer = { z, height, segments: [], features: [], tools: [] };
    for (let i = 0; i < count; i++, o += 12) {
      for (let k = 0; k < 4; k++) l.segments.push(b.readUInt16LE(o + k * 2) / 100 - 50);
      l.segments.push(b.readUInt16LE(o + 8) / 1000); l.features.push(b[o + 10]); l.tools.push(b[o + 11]);
    }
    return l;
  });
}
