// Runs OrcaSlicer's own command line. SliceBridge never generates G-code itself.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { dataDir, loadConfig } from "./config.ts";
import { cost, type Cost } from "./cost.ts";
import { loadMesh, merge, placement, settle, transform, type Mesh } from "./mesh.ts";
import { bestSide } from "./orient.ts";
import { flatten, toStl, type Indexed } from "./solid.ts";
import { findModel, keepNewest, sliceable } from "./model.ts";
import { first, loadProfiles, type Profiles } from "./profiles.ts";
import { applyOverrides, BED_TYPES, bedTemperatures, type Overrides } from "./settings.ts";

function candidates(): string[] {
  const set = process.env.ORCA_SLICER;
  if (set && !set.startsWith("${")) return [set]; // an unset extension option can arrive unexpanded
  if (process.platform === "darwin") return ["/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer", join(homedir(), "Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer")];
  if (process.platform === "win32") return [join(process.env.ProgramFiles ?? "C:\\Program Files", "OrcaSlicer", "orca-slicer.exe")];
  return ["/usr/bin/orca-slicer", "/usr/local/bin/orca-slicer", "/opt/OrcaSlicer/AppRun", join(homedir(), "Applications/OrcaSlicer.AppImage")];
}

export function run(args: string[], cwd: string, timeoutMs: number): Promise<{ code: number | null; output: string }> {
  const exe = candidates().find((p) => existsSync(p));
  if (!exe) throw new Error("OrcaSlicer was not found. Install it from https://github.com/OrcaSlicer/OrcaSlicer/releases, or set ORCA_SLICER to its program file.");
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let output = "";
    const keep = (d: Buffer) => { output = (output + d).slice(-4_000_000); };
    p.stdout.on("data", keep);
    p.stderr.on("data", keep);
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error(`OrcaSlicer did not finish within ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
    p.on("error", (e) => { clearTimeout(timer); reject(e); });
    p.on("close", (code) => { clearTimeout(timer); resolve({ code, output }); });
  });
}

let version: Promise<string> | undefined;
export function orcaVersion(): Promise<string> {
  version ??= run(["--help"], tmpdir(), 30_000).then(({ output }) => {
    const v = process.env.ORCA_VERSION ?? /OrcaSlicer-(\d+\.\d+\.\d+(?:-[a-z0-9]+)?)/.exec(output)?.[1];
    if (!v) throw new Error("Could not read OrcaSlicer's version. Set ORCA_VERSION to it, e.g. 2.5.4.");
    const [a, b] = v.split(".").map(Number);
    if (a < 2 || a === 2 && b < 5) throw new Error(`OrcaSlicer ${v} is too old: version 2.5 or later is needed for slicing statistics`);
    return v;
  });
  version.catch(() => { version = undefined; });
  return version;
}
export const profiles = async (): Promise<Profiles> => loadProfiles(await orcaVersion(), (m) => console.error(m));

export type Filament = { preset?: string; color?: string; overrides?: Overrides };
export type Extra = { model: string; copies?: number; filament?: number; scale?: number; rotate?: number[]; /** keeps its place against the main model, as one part */ attached?: boolean };
export type SliceRequest = {
  model: string; printer: string; process?: string; filament?: string; bedType?: string; overrides?: Overrides;
  copies?: number; orient?: "keep" | "auto"; scale?: number; rotate?: number[];
  /** Fits another nozzle size of the same printer. */
  nozzle?: number;
  /** Up to 16, numbered from 1. The first is the main one. */
  filaments?: Filament[];
  /** Filament number for each separate body, in the order the panel lists them. */
  bodyFilaments?: number[];
  /** From this height up, use this filament. */
  bands?: { from: number; filament: number }[];
  extras?: Extra[];
};
export type UsedFilament = { preset: string; color: string; material: string; overrides: Record<string, string>; grams: number; /** purge tower and flushing */ wasteGrams: number };
export type SliceResult = {
  id: string; model: string; printer: string; process: string; filament: string; bedType: string; bedTemperature: number;
  overrides: Record<string, string>; copies: number; orient: string; scale: number; rotate: number[];
  filaments: UsedFilament[]; changes: number; bodyFilaments: number[]; bands: { from: number; filament: number }[]; extras: Extra[];
  /** What the printer must have fitted. */
  nozzle: number;
  seconds: number; grams: number; wasteGrams: number; metres: number; layers: number;
  features: { name: string; seconds: number; grams: number }[];
  warnings: string[]; cost: Cost; gcode: string; project: string;
};

export const COLORS = ["#2F8F96", "#F2F2F0", "#E4572E", "#1F2A30", "#F2B632", "#3C6FD1", "#8E5BC4", "#4CA64C", "#D64B8A", "#8A5A3B", "#9AA5AB", "#17B1C4", "#B7D334", "#7A1F2B", "#F59E8B", "#2B3A8C"];

/** How many filaments a printer can swap by itself in one print. */
export function filamentSlots(printer: string, vendor: string, nozzles: number): number {
  if (vendor !== "Prusa") return 16; // with AMS units
  return /MMU/.test(printer) ? 5 : /XL 5T|INDX/.test(printer) ? nozzles : 1;
}

const jobDir = (id: string) => {
  if (!/^[a-z0-9]{8}$/.test(id)) throw new Error(`Bad job id "${id}"`);
  return join(dataDir(), "jobs", id);
};

// Chat apps drop slow tool calls, so a slice runs as a job that callers wait on for a while and can come back to.
// One at a time: OrcaSlicer already uses every core.
const jobs = new Map<string, Promise<SliceResult>>();
let queue: Promise<unknown> = Promise.resolve();

export function begin(req: SliceRequest): string {
  const id = randomBytes(4).toString("hex");
  const job = inTurn(() => slice(req, id));
  jobs.set(id, job);
  return id;
}
/** Runs heavy work one piece at a time. */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const job = queue.then(work);
  queue = job.catch(() => {});
  return job;
}

/** The result, or undefined if it needs longer than `ms`. Throws if slicing failed. */
export async function wait(id: string, ms: number): Promise<SliceResult | undefined> {
  const job = jobs.get(id);
  if (!job) return getJob(id);
  return within(job, ms);
}
/** The promise's result, or undefined if it isn't there in time. */
export async function within<T>(job: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | number | undefined;
  try { return await Promise.race([job, new Promise<undefined>((r) => { timer = setTimeout(r, Math.max(0, ms)); })]); }
  finally { clearTimeout(timer); }
}

export async function slice(req: SliceRequest, id = randomBytes(4).toString("hex")): Promise<SliceResult> {
  const model = findModel(req.model);
  const pr = await profiles();
  const printer = req.nozzle ? pr.withNozzle(req.printer, req.nozzle) : req.printer;
  const vendor = pr.vendorOf(printer), defaults = pr.defaults(printer), machine = pr.resolve(vendor, "machine", printer);
  // Asking for another nozzle size replaces presets made for the old one.
  const fits = (kind: "process" | "filament", name?: string) => name && (printer === req.printer || pr.compatible(printer, kind).includes(name)) ? name : undefined;
  const processName = fits("process", req.process) ?? defaults.process;
  const wanted: Filament[] = req.filaments?.length ? req.filaments : [{ preset: req.filament }];
  const names = wanted.map((f) => fits("filament", f.preset) ?? fits("filament", req.filament) ?? defaults.filament);
  for (const [kind, name] of [["process", processName], ...names.map((n) => ["filament", n])] as ["process" | "filament", string][]) {
    if (!pr.compatible(printer, kind).includes(name)) throw new Error(`"${name}" is not a ${kind} preset for ${printer}. Use list_presets to see them.`);
  }
  const copies = req.copies ?? 1, scale = req.scale ?? 1, orient = req.orient ?? "keep", rotate = req.rotate ?? [0, 0, 0];
  const bodyFilaments = req.bodyFilaments ?? [], bands = [...req.bands ?? []].sort((a, b) => a.from - b.from), extras = req.extras ?? [];

  const slots = filamentSlots(printer, vendor, [machine.nozzle_diameter].flat().length);
  if (wanted.length > slots) throw new Error(slots === 1 ? `${printer} can't change filament during a print. Choose a preset with an MMU3 or several tools, or print each colour as its own part.` : `${printer} takes at most ${slots} filaments in one print, not ${wanted.length}`);
  for (const n of [...bodyFilaments, ...bands.map((b) => b.filament), ...extras.map((e) => e.filament ?? 1)]) if (!Number.isInteger(n) || n < 1 || n > wanted.length) throw new Error(`Filament ${n} isn't in the list of ${wanted.length}. They are numbered from 1.`);
  if (bodyFilaments.length && bands.length) throw new Error("Colour by body or by height, not both");
  if (bands.length && extras.some((e) => e.attached)) throw new Error("Colours by height don't work together with attached models");
  if (bands.some((b, i) => b.from <= 0 || i && b.from === bands[i - 1].from)) throw new Error("Each colour change needs its own height above 0");
  const colors = wanted.map((f, i) => f.color ?? COLORS[i]);
  for (const c of colors) if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error(`"${c}" isn't a colour like #FF8800`);

  const processPreset = pr.resolve(vendor, "process", processName);
  const sets = names.map((n, i) => applyOverrides(pr, processPreset, pr.resolve(vendor, "filament", n), { ...req.overrides, ...wanted[i].overrides }));
  const set = applyOverrides(pr, processPreset, sets[0].filament, req.overrides ?? {});
  const bedType = fits("process", req.process) || !req.nozzle ? req.bedType ?? defaults.bedType : defaults.bedType;
  if (!BED_TYPES.includes(bedType)) throw new Error(`Unknown plate "${bedType}". Use one of ${BED_TYPES.join(", ")}.`);
  names.forEach((n, i) => {
    const t = bedTemperatures(sets[i].filament);
    if (!t[bedType]) throw new Error(`${n} has no temperature for "${bedType}", so it isn't meant for it. Plates it supports: ${BED_TYPES.filter((b) => t[b]).join(", ") || "none listed"}.`);
  });

  const file = await sliceable(model);
  const mesh = await loadMesh(file);
  const hints: string[] = [];
  const raw = mesh.size.map((n) => n * scale), mm = raw.map((n) => n.toFixed(raw[0] < 1 ? 3 : 1)).join(" × ");
  if (Math.max(...raw) < 5) hints.push(`The part is only ${mm} mm. If it was drawn in inches use scale 25.4; if in metres, 1000.`);
  if (!mesh.watertight) hints.push("The model isn't watertight, so walls or infill may be missing. Check the toolpaths, or export it again.");
  names.forEach((n, i) => {
    const hrc = Number(first(sets[i].filament.required_nozzle_HRC)) || 0;
    if (hrc >= 40) hints.push(`${n} is abrasive. Use a hardened nozzle: it soon wears out brass or stainless steel.${Number(first(machine.nozzle_diameter)) < 0.4 ? " It also clogs nozzles under 0.4 mm easily." : ""}`);
  });
  const area = (machine.printable_area as string[]).map((p) => p.split("x").map(Number)), across = [0, 1].map((k) => Math.max(...area.map((p) => p[k])) - Math.min(...area.map((p) => p[k])));
  const height = orient === "keep" ? turnedHeight(mesh, rotate) * scale : 0, tallest = Number(first(machine.printable_height));
  if (height > tallest + 0.01 || Math.min(...raw) > tallest || [...raw].sort((a, b) => b - a)[0] > Math.hypot(across[0], across[1], tallest)) throw new Error(`This ${mm} mm part doesn't fit ${printer}, which prints ${across.join(" × ")} × ${tallest} mm. ${height > tallest && Math.max(...raw) <= Math.max(...across) ? "Lay it down with rotate, or cut" : "Cut"} it into pieces with cut_model.`);

  const dir = jobDir(id);
  mkdirSync(dir, { recursive: true });
  const write = (name: string, data: object) => { const f = join(dir, name); writeFileSync(f, JSON.stringify(data)); return f; };
  const m = write("machine.json", { ...machine, name: pr.systemPrinter(printer), from: "system" });
  const process = { ...set.process, from: "system", curr_bed_type: bedType, post_process: [] };
  const fs = sets.map((x, i) => write(`filament_${i + 1}.json`, { ...x.filament, from: "system" }));
  const name = basename(model, extname(model)).replace(/[^\w.-]+/g, "_").slice(0, 60) || "model";
  const layer = Number(first(set.process.layer_height)) || 0.2;
  const compose = bodyFilaments.length > 0 || bands.length > 0 || extras.length > 0;
  let want = height;

  const attempt = async (tower?: number[]) => {
    const p = write("process.json", { ...process, ...(tower ? { wipe_tower_x: [String(tower[0])], wipe_tower_y: [String(tower[1])] } : {}) });
    const args = ["--load-settings", `${m};${p}`, "--load-filaments", fs.join(";"), ...(wanted.length > 1 ? ["--filament-colour", colors.join(";")] : [])];
    if (compose) args.push("--load-assemble-list", write("plate.json", await plate()));
    else {
      // Without --ensure-on-bed, a scaled or turned part stays centred where it was, and whatever is under the bed is cut off.
      args.push("--ensure-on-bed", "--arrange", "1", "--orient", orient === "auto" ? "1" : "0");
      if (scale !== 1) args.push("--scale", String(scale));
      for (const [i, flag] of ["--rotate-x", "--rotate-y", "--rotate"].entries()) if (rotate[i]) args.push(flag, String(rotate[i]));
      if (copies > 1) args.push(...(/\.3mf$/i.test(file) ? ["--repetitions", String(copies)] : ["--clone-objects", String(copies)]));
    }
    args.push("--slice", "0", "--export-statistics", "--debug", "2", "--outputdir", dir, "--export-3mf", `${name}.gcode.3mf`, ...(compose ? [] : [file]));
    return run(args, dir, 60 * 60_000);
  };

  /** Several bodies, colours or models: each is placed here and listed for OrcaSlicer, which arranges the plate. */
  let list: object | undefined;
  const plate = async () => {
    if (list) return list;
    const objects: object[] = [];
    let n = 0, index = 0;
    const put = (bodies: { b: Indexed; filament: number }[], count: number, ranges?: object[]) => {
      const start = index + 1;
      if (bodies.length > 1) index += count;
      for (const { b, filament } of bodies) {
        const path = join(dir, `body_${++n}.stl`);
        writeFileSync(path, toStl(flatten(b)));
        objects.push({ path, count, filaments: Array(count).fill(filament), ...(bodies.length > 1 ? { assemble_index: Array.from({ length: count }, (_, k) => start + k) } : {}), ...(ranges ? { height_ranges: ranges } : {}) });
      }
    };
    const placed = (x: Mesh, r: number[], s: number, f: (i: number) => number) => x.bodies.map((b, i) => ({ b: transform(b, placement(r, s)), filament: f(i) }));
    const turn = orient === "auto" ? bestSide(mesh.bodies.map((b) => transform(b, placement([0, 0, 0], scale)))).matrix : undefined;
    const main = placed(mesh, rotate, scale, (i) => bodyFilaments[i] ?? 1);
    for (const e of extras.filter((x) => x.attached)) main.push(...placed(await loadMesh(await sliceable(findModel(e.model))), rotate, scale, () => e.filament ?? 1));
    if (turn) for (const x of main) x.b = transform(x.b, turn);
    want = settle(main.map((x) => x.b))[2];
    const above = bands.filter((b) => b.from < want);
    if (above.length < bands.length) hints.push(`The part is ${want.toFixed(1)} mm tall, so colour changes above that were left out.`);
    // OrcaSlicer ignores height ranges on an object made of several bodies, so those become one body first.
    put(above.length ? [{ b: merge(main.map((x) => x.b)), filament: 1 }] : main, copies, above.length ? above.map((b, i) => ({ min_z: b.from, max_z: above[i + 1]?.from ?? want + 1, range_params: { extruder: String(b.filament), layer_height: String(layer) } })) : undefined);
    for (const e of extras.filter((x) => !x.attached)) {
      const x = placed(await loadMesh(await sliceable(findModel(e.model))), e.rotate ?? [0, 0, 0], e.scale ?? 1, () => e.filament ?? 1);
      want = Math.max(want, settle(x.map((y) => y.b))[2]);
      put(x, e.copies ?? 1);
    }
    return list = { plates: [{ plate_name: name, need_arrange: true, objects }] };
  };

  let { code, output } = await attempt();
  // OrcaSlicer's own spot for the purge tower can be off the plate on printers with several nozzles.
  const [w, d] = across, spots = [[0.2 * w, 0.2 * d], [0.15 * w, 0.7 * d], [0.6 * w, 0.75 * d]];
  while (code !== 0 && /prime tower.*outside|tower.*(collid|conflict|overlap)/i.test(output) && spots.length) ({ code, output } = await attempt(spots.shift()!.map(Math.round)));

  const plates = readdirSync(dir).filter((x) => /^plate_\d+\.gcode$/.test(x));
  if (code !== 0 || !plates.length) {
    let reason = "";
    try { reason = JSON.parse(readFileSync(join(dir, "result.json"), "utf8")).error_string; } catch { /* written on Linux only */ }
    const log = output.split("\n").filter((l) => l.trim() && !/XDG_RUNTIME_DIR/.test(l)).slice(-6).join("\n");
    throw new Error([`OrcaSlicer could not slice this ${mm} mm part (exit ${code}). ${reason}`, ...hints, log].join("\n").trim());
  }
  if (plates.length > 1) throw new Error(`This needs ${plates.length} plates. Slice fewer copies or models at a time.`);

  const gcode = join(dir, "plate_1.gcode");
  const stats = JSON.parse(readFileSync(join(dir, "plate_1.statistics.json"), "utf8")).summary;
  const warnings = [...hints, ...warningsFrom(dir, output)];
  if ([set.process.post_process].flat().some(Boolean)) warnings.push("This process preset runs a post-processing script. SliceBridge doesn't run scripts, so it was skipped.");
  const written = readEnds(gcode);
  // Never pass off part of a model as the whole. When OrcaSlicer picks the side to lay it on, the height isn't known here.
  if (orient === "keep" || compose) {
    const got = Number(/^; max_z_height: ([\d.]+)/m.exec(written)?.[1]);
    if (Math.abs(got - want) > Math.max(2 * layer, want * 0.02)) throw new Error(`OrcaSlicer sliced ${got} mm of a part that should be ${want.toFixed(1)} mm tall, so the result was thrown away. ${mesh.watertight ? "Try another orientation." : "The model has holes in its surface, which is the likely cause. Repair it (in OrcaSlicer: right-click, Fix Model), or export it again."}`);
  }
  const actual = gcodeSettings(written);
  for (const [k, v] of Object.entries({ ...set.applied, curr_bed_type: bedType })) {
    const got = actual[k];
    if (got !== undefined && !same(got, v)) warnings.push(`${k} was set to ${v}, but OrcaSlicer used ${got}`);
  }
  type Used = { id: number; length: number; weight: number; prime_tower?: { weight: number }; flush?: { weight: number } };
  const used = stats.filaments as Used[], cents = (n: number) => Math.round(n * 100) / 100;
  const filaments = names.map((preset, i): UsedFilament => {
    const u = used.find((x) => x.id === i + 1);
    return { preset, color: colors[i], material: first(sets[i].filament.filament_type), overrides: applyOverrides(pr, processPreset, sets[i].filament, wanted[i].overrides ?? {}).applied, grams: cents(u?.weight ?? 0), wasteGrams: cents((u?.prime_tower?.weight ?? 0) + (u?.flush?.weight ?? 0)) };
  });
  const wasteGrams = cents(filaments.reduce((a, f) => a + f.wasteGrams, 0));
  const idle = filaments.flatMap((f, i) => f.grams ? [] : [i + 1]);
  if (idle.length) warnings.push(`Filament ${idle.join(" and ")} isn't used anywhere in this print.`);
  if (wasteGrams > 0.3 * stats.weight && wasteGrams > 5) warnings.push(`${Math.round(wasteGrams / stats.weight * 100)}% of the filament is purged when changing colours. Printing several copies at once, or colouring by height, wastes much less per part.`);
  const { costs, printers } = loadConfig();
  const result: SliceResult = {
    id, model, printer, process: processName, filament: names[0], bedType, bedTemperature: bedTemperatures(set.filament)[bedType],
    overrides: set.applied, copies, orient, scale, rotate, filaments, changes: stats.filament_changes ?? 0, bodyFilaments, bands, extras, nozzle: Number(first(machine.nozzle_diameter)),
    seconds: Math.round(stats.time), grams: cents(stats.weight), wasteGrams,
    metres: Math.round(used.reduce((a, x) => a + x.length, 0) / 10) / 100, layers: stats.layer_count,
    features: Object.entries(stats.features as Record<string, { time: number; weight: number }>).map(([n, v]) => ({ name: n, seconds: Math.round(v.time), grams: cents(v.weight) })),
    warnings,
    cost: cost({ filaments: filaments.map((f, i) => ({ preset: f.preset, grams: used.find((x) => x.id === i + 1)?.weight ?? 0, perKg: Number(first(sets[i].filament.filament_cost)) || 0 })), seconds: stats.time, copies, watts: printers.find((x) => sameButNozzle(x.preset, printer))?.averageWatts }, costs),
    gcode, project: join(dir, `${name}.gcode.3mf`),
  };
  write("slicebridge.json", result);
  for (const f of readdirSync(dir)) if (/^body_\d+\.stl$/.test(f)) rmSync(join(dir, f)); // they can be large, and the 3MF holds them
  keepNewest(join(dataDir(), "jobs"), 60, /^[a-z0-9]{8}$/);
  return result;
}

/** True for the same printer, whatever size of nozzle it has. */
export const sameButNozzle = (a: string, b: string) => a.replace(/\d\.\d+(?= nozzle)/, "") === b.replace(/\d\.\d+(?= nozzle)/, "");

/** The settings and header sit at the ends of the file, which can be larger than a string may be. */
function readEnds(path: string): string {
  const size = statSync(path).size, part = 512 * 1024;
  if (size <= 2 * part) return readFileSync(path, "utf8");
  const fd = openSync(path, "r"), b = Buffer.alloc(2 * part + 1, "\n");
  try { readSync(fd, b, 0, part, 0); readSync(fd, b, part + 1, part, size - part); } finally { closeSync(fd); }
  return b.toString("utf8");
}

/** Height after turning about X, then Y. Turning about Z doesn't change it. */
export function turnedHeight(m: Pick<Mesh, "bodies">, [x, y]: number[]): number {
  const [sx, cx, sy, cy] = [Math.sin(x * Math.PI / 180), Math.cos(x * Math.PI / 180), Math.sin(y * Math.PI / 180), Math.cos(y * Math.PI / 180)];
  let min = Infinity, max = -Infinity;
  for (const { points: p } of m.bodies) for (let i = 0; i < p.length; i += 3) { const z = -sy * p[i] + cy * (sx * p[i + 1] + cx * p[i + 2]); if (z < min) min = z; if (z > max) max = z; }
  return max - min;
}

export function getJob(id: string): SliceResult {
  try { return JSON.parse(readFileSync(join(jobDir(id), "slicebridge.json"), "utf8")); }
  catch { throw new Error(`No sliced job "${id}"`); }
}

function warningsFrom(dir: string, output: string): string[] {
  const found = new Set<string>();
  try {
    const r = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
    for (const w of r.warnings ?? []) { const m = typeof w === "string" ? w : w.message ?? w.class; if (m && /\s/.test(m)) found.add(m); } // skip bare class names
    for (const p of r.sliced_plates ?? []) if (p.warning_message) found.add(p.warning_message);
  } catch { /* written on Linux only: fall back to the log */ }
  if (!found.size) for (const l of output.split("\n")) if (/\[warning\]/i.test(l) && /support|overhang|bridge|cantilever|conflict/i.test(l)) found.add(l.replace(/^.*\[warning\]\s*/i, "").trim());
  return [...found];
}

function gcodeSettings(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(/^; ([a-z_0-9]+) = (.*)$/gm)) out[m[1]] = m[2].trim();
  return out;
}
const same = (got: string, want: string) => got.split(",").every((g) => {
  const a = g.trim().replace(/%$/, ""), b = want.replace(/%$/, "");
  return a === b || a !== "" && Number(a) === Number(b);
});
