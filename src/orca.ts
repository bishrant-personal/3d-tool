// Runs OrcaSlicer's own command line. SliceBridge never generates G-code itself.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { dataDir, loadConfig } from "./config.ts";
import { cost, type Cost } from "./cost.ts";
import { loadMesh } from "./mesh.ts";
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

export type SliceRequest = {
  model: string; printer: string; process?: string; filament?: string; bedType?: string; overrides?: Overrides;
  copies?: number; orient?: "keep" | "auto"; scale?: number; rotate?: number[];
};
export type SliceResult = {
  id: string; model: string; printer: string; process: string; filament: string; bedType: string; bedTemperature: number;
  overrides: Record<string, string>; copies: number; orient: string; scale: number; rotate: number[];
  /** What the printer must have fitted and loaded. */
  nozzle: number; material: string;
  seconds: number; grams: number; metres: number; layers: number;
  features: { name: string; seconds: number; grams: number }[];
  warnings: string[]; cost: Cost; gcode: string; project: string;
};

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
  const job = queue.then(() => slice(req, id));
  queue = job.catch(() => {});
  jobs.set(id, job);
  return id;
}

/** The result, or undefined if it needs longer than `ms`. Throws if slicing failed. */
export async function wait(id: string, ms: number): Promise<SliceResult | undefined> {
  const job = jobs.get(id);
  if (!job) return getJob(id);
  let timer: NodeJS.Timeout | number | undefined;
  try { return await Promise.race([job, new Promise<undefined>((r) => { timer = setTimeout(r, ms); })]); }
  finally { clearTimeout(timer); }
}

export async function slice(req: SliceRequest, id = randomBytes(4).toString("hex")): Promise<SliceResult> {
  const model = findModel(req.model);
  const pr = await profiles();
  const vendor = pr.vendorOf(req.printer);
  const defaults = pr.defaults(req.printer);
  const processName = req.process ?? defaults.process, filamentName = req.filament ?? defaults.filament;
  for (const [kind, name] of [["process", processName], ["filament", filamentName]] as const) {
    if (!pr.compatible(req.printer, kind).includes(name)) throw new Error(`"${name}" is not a ${kind} preset for ${req.printer}. Use list_presets to see them.`);
  }
  const copies = req.copies ?? 1, scale = req.scale ?? 1, orient = req.orient ?? "keep", rotate = req.rotate ?? [0, 0, 0];
  const machine = pr.resolve(vendor, "machine", req.printer);
  const set = applyOverrides(pr, pr.resolve(vendor, "process", processName), pr.resolve(vendor, "filament", filamentName), req.overrides ?? {});
  const bedType = req.bedType ?? defaults.bedType;
  const temps = bedTemperatures(set.filament);
  if (!BED_TYPES.includes(bedType)) throw new Error(`Unknown plate "${bedType}". Use one of ${BED_TYPES.join(", ")}.`);
  if (!temps[bedType]) throw new Error(`${filamentName} has no temperature for "${bedType}", so it isn't meant for it. Plates it supports: ${BED_TYPES.filter((b) => temps[b]).join(", ") || "none listed"}.`);

  const file = await sliceable(model);
  const mesh = await loadMesh(file);
  const size = mesh.size.map((n) => n * scale), mm = size.map((n) => n.toFixed(size[0] < 1 ? 3 : 1)).join(" × ");
  const hints: string[] = [];
  if (Math.max(...size) < 5) hints.push(`The part is only ${mm} mm. If it was drawn in inches use scale 25.4; if in metres, 1000.`);
  if (!mesh.watertight) hints.push("The model isn't watertight, so walls or infill may be missing. Check the toolpaths, or export it again.");

  const dir = jobDir(id);
  mkdirSync(dir, { recursive: true });
  const write = (name: string, data: object) => { const f = join(dir, name); writeFileSync(f, JSON.stringify(data)); return f; };
  const m = write("machine.json", { ...machine, name: pr.systemPrinter(req.printer), from: "system" });
  const p = write("process.json", { ...set.process, from: "system", curr_bed_type: bedType, post_process: [] });
  const f = write("filament.json", { ...set.filament, from: "system" });
  const name = basename(model, extname(model)).replace(/[^\w.-]+/g, "_").slice(0, 60) || "model";

  // Without --ensure-on-bed, a scaled or turned part stays centred where it was, and whatever is under the bed is cut off.
  const args = ["--load-settings", `${m};${p}`, "--load-filaments", f, "--ensure-on-bed", "--arrange", "1", "--orient", orient === "auto" ? "1" : "0"];
  if (scale !== 1) args.push("--scale", String(scale));
  for (const [i, flag] of ["--rotate-x", "--rotate-y", "--rotate"].entries()) if (rotate[i]) args.push(flag, String(rotate[i]));
  if (copies > 1) args.push("--clone-objects", String(copies));
  args.push("--slice", "0", "--export-statistics", "--debug", "2", "--outputdir", dir, "--export-3mf", `${name}.gcode.3mf`, file);
  const { code, output } = await run(args, dir, 30 * 60_000);

  const plates = readdirSync(dir).filter((x) => /^plate_\d+\.gcode$/.test(x));
  if (code !== 0 || !plates.length) {
    let reason = "";
    try { reason = JSON.parse(readFileSync(join(dir, "result.json"), "utf8")).error_string; } catch { /* written on Linux only */ }
    const log = output.split("\n").filter((l) => l.trim() && !/XDG_RUNTIME_DIR/.test(l)).slice(-6).join("\n");
    throw new Error([`OrcaSlicer could not slice this ${mm} mm part (exit ${code}). ${reason}`, ...hints, log].join("\n").trim());
  }
  if (plates.length > 1) throw new Error(`${copies} copies need ${plates.length} plates. Slice fewer copies at a time.`);

  const gcode = join(dir, "plate_1.gcode");
  const stats = JSON.parse(readFileSync(join(dir, "plate_1.statistics.json"), "utf8")).summary;
  const warnings = [...hints, ...warningsFrom(dir, output)];
  if ([set.process.post_process].flat().some(Boolean)) warnings.push("This process preset runs a post-processing script. SliceBridge doesn't run scripts, so it was skipped.");
  const written = readFileSync(gcode, "utf8");
  // Never pass off part of a model as the whole. With "auto" OrcaSlicer picks the orientation, so the height isn't known here.
  if (orient === "keep") {
    const want = turnedHeight(mesh.positions, rotate) * scale, got = Number(/^; max_z_height: ([\d.]+)/m.exec(written)?.[1]);
    const layer = Number(first(set.process.layer_height)) || 0.3;
    if (Math.abs(got - want) > Math.max(2 * layer, want * 0.02)) throw new Error(`OrcaSlicer sliced ${got} mm of a part that should be ${want.toFixed(1)} mm tall, so the result was thrown away. Try another orientation, or cut the part in a design tool.`);
  }
  const actual = gcodeSettings(written);
  for (const [k, want] of Object.entries({ ...set.applied, curr_bed_type: bedType })) {
    const got = actual[k];
    if (got !== undefined && !same(got, want)) warnings.push(`${k} was set to ${want}, but OrcaSlicer used ${got}`);
  }
  const { costs, printers } = loadConfig();
  const result: SliceResult = {
    id, model, printer: req.printer, process: processName, filament: filamentName, bedType, bedTemperature: temps[bedType],
    overrides: set.applied, copies, orient, scale, rotate, nozzle: Number(first(machine.nozzle_diameter)), material: first(set.filament.filament_type),
    seconds: Math.round(stats.time), grams: Math.round(stats.weight * 100) / 100,
    metres: Math.round(stats.filaments.reduce((a: number, x: { length: number }) => a + x.length, 0) / 10) / 100, layers: stats.layer_count,
    features: Object.entries(stats.features as Record<string, { time: number; weight: number }>).map(([n, v]) => ({ name: n, seconds: Math.round(v.time), grams: Math.round(v.weight * 100) / 100 })),
    warnings,
    cost: cost({ grams: stats.weight, seconds: stats.time, copies, filament: filamentName, profilePerKg: Number(first(set.filament.filament_cost)) || 0, watts: printers.find((x) => x.preset === req.printer)?.averageWatts }, costs),
    gcode, project: join(dir, `${name}.gcode.3mf`),
  };
  write("slicebridge.json", result);
  keepNewest(join(dataDir(), "jobs"), 40, /^[a-z0-9]{8}$/);
  return result;
}

/** Height after turning about X, then Y. Turning about Z doesn't change it. */
export function turnedHeight(p: Float32Array, [x, y]: number[]): number {
  const [sx, cx, sy, cy] = [Math.sin(x * Math.PI / 180), Math.cos(x * Math.PI / 180), Math.sin(y * Math.PI / 180), Math.cos(y * Math.PI / 180)];
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < p.length; i += 3) { const z = -sy * p[i] + cy * (sx * p[i + 1] + cx * p[i + 2]); if (z < min) min = z; if (z > max) max = z; }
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
