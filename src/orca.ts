// Runs OrcaSlicer's own command line. SliceBridge never generates G-code itself.
import { madeBy } from "./makers.ts";
import { MATERIALS, abrasive, bedLimit, cautions, clogs, hasHighFlow, isHard, shipped, twoNozzles, type Material } from "./nozzles.ts";
import { AsyncLocalStorage } from "node:async_hooks";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { dataDir, loadConfig } from "./config.ts";
import { powerOf } from "./power.ts";
import { filamentPrice } from "./prices.ts";
import { cost, type Cost } from "./cost.ts";
import { extent, loadMesh, merge, objectsOf, painted, placement, reachable, settle, transform, type Mesh } from "./mesh.ts";
import { bestSide } from "./orient.ts";
import { allPlaced, checkPlate, footprint, groupsOf, isRound, overlapped, type Place } from "./plate.ts";
import { flatten, toStl, type Indexed } from "./solid.ts";
import { findModel, keepNewest, plainName, sliceable } from "./model.ts";
import { first, forNozzle, loadProfiles, product, type Profiles, forCommandLine } from "./profiles.ts";
import { applyOverrides, BED_TYPES, bedTemperatures, chamberMax, PLATES, type Overrides } from "./settings.ts";

function candidates(): string[] {
  const set = process.env.ORCA_SLICER;
  if (set && !set.startsWith("${")) return [set]; // an unset extension option can arrive unexpanded
  if (process.platform === "darwin") return ["/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer", join(homedir(), "Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer")];
  if (process.platform === "win32") return [join(process.env.ProgramFiles ?? "C:\\Program Files", "OrcaSlicer", "orca-slicer.exe")];
  return ["/usr/bin/orca-slicer", "/usr/local/bin/orca-slicer", "/opt/OrcaSlicer/AppRun", join(homedir(), "Applications/OrcaSlicer.AppImage")];
}

/** Where OrcaSlicer is on this computer, if it is. */
export const orcaPath = () => candidates().find((p) => existsSync(p));

/** Set while a job's own work runs, so that cancelling it reaches the program it started. */
const stopping = new AsyncLocalStorage<AbortSignal>();
/** `ours` is false for work that others may be waiting for too, which goes on when the job is cancelled. */
export function run(args: string[], cwd: string, timeoutMs: number, ours = true): Promise<{ code: number | null; output: string }> {
  const exe = orcaPath(), stop = ours ? stopping.getStore() : undefined;
  if (!exe) throw new Error("OrcaSlicer was not found. Install it from https://github.com/OrcaSlicer/OrcaSlicer/releases, or set ORCA_SLICER to its program file.");
  stop?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let output = "";
    const keep = (d: Buffer) => { output = (output + d).slice(-4_000_000); };
    p.stdout.on("data", keep);
    p.stderr.on("data", keep);
    const timer = setTimeout(() => { p.kill("SIGKILL"); reject(new Error(`OrcaSlicer did not finish within ${Math.round(timeoutMs / 1000)} s`)); }, timeoutMs);
    const cancel = () => { p.kill("SIGKILL"); reject(stop!.reason); }, done = () => { clearTimeout(timer); stop?.removeEventListener("abort", cancel); };
    stop?.addEventListener("abort", cancel, { once: true });
    p.on("error", (e) => { done(); reject(e); });
    p.on("close", (code) => { done(); resolve({ code, output }); });
  });
}

/** On Windows OrcaSlicer prints nothing to another program, so its version comes from the installer's own record. */
function installedVersion(): string | undefined {
  if (process.platform !== "win32") return;
  const exe = orcaPath()?.toLowerCase();
  for (const root of ["HKLM\\SOFTWARE\\WOW6432Node", "HKLM\\SOFTWARE", "HKCU\\SOFTWARE"]) {
    const { stdout } = spawnSync("reg", ["query", `${root}\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\OrcaSlicer`], { encoding: "utf8", windowsHide: true });
    const value = (name: string) => new RegExp(`${name}\\s+REG_SZ\\s+(.+)`).exec(stdout ?? "")?.[1].trim();
    if (exe && value("DisplayIcon")?.toLowerCase() === exe) return /^\d+\.\d+\.\d+(-[a-z0-9]+)?/.exec(value("DisplayVersion") ?? "")?.[0];
  }
}

let version: Promise<string> | undefined;
/** What it answered last time, for as long as the program file is the same one. */
function knownVersion(): { id: string; file: string; version?: string } | undefined {
  try {
    const exe = orcaPath()!, { mtimeMs, size } = statSync(exe), id = `${exe}|${mtimeMs}|${size}`, file = join(dataDir(), "orca-version.json");
    try { const k = JSON.parse(readFileSync(file, "utf8")); return { id, file, version: k.id === id ? k.version : undefined }; } catch { return { id, file }; }
  } catch { return undefined; }
}
export function orcaVersion(): Promise<string> {
  const known = version || process.env.ORCA_VERSION ? undefined : knownVersion();
  if (known?.version) return version = Promise.resolve(known.version);
  version ??= run(["--help"], tmpdir(), 30_000).then(({ output }) => {
    const v = process.env.ORCA_VERSION ?? /OrcaSlicer-(\d+\.\d+\.\d+(?:-[a-z0-9]+)?)/.exec(output)?.[1] ?? installedVersion();
    if (!v) throw new Error("Could not read OrcaSlicer's version. Set ORCA_VERSION to it, e.g. 2.5.4.");
    const [a, b] = v.split(".").map(Number);
    if (a < 2 || a === 2 && b < 5) throw new Error(`OrcaSlicer ${v} is too old: version 2.5 or later is needed for slicing statistics`);
    if (known) try { mkdirSync(dataDir(), { recursive: true, mode: 0o700 }); writeFileSync(known.file, JSON.stringify({ id: known.id, version: v })); } catch { /* asked again next time */ }
    return v;
  });
  version.catch(() => { version = undefined; });
  return version;
}
export const profiles = async (): Promise<Profiles> => loadProfiles(await orcaVersion(), (m) => console.error(m));

export type Filament = { preset?: string; color?: string; overrides?: Overrides; /** 1 or 2, on printers with two nozzles; left out, OrcaSlicer picks */ nozzle?: number };
export type Extra = { model: string; copies?: number; filament?: number; scale?: number; rotate?: number[]; /** keeps its place against the main model, as one part */ attached?: boolean; /** one for each copy, instead of copies, rotate and scale */ places?: Place[] };
export type SliceRequest = {
  model: string; printer: string; process?: string; filament?: string; bedType?: string; overrides?: Overrides;
  copies?: number; orient?: "keep" | "auto"; scale?: number; rotate?: number[]; /** one for each copy, instead of copies */ places?: Place[];
  /** Fits another nozzle size of the same printer. */
  nozzle?: number;
  /** What is fitted, if it isn't what the printer shipped with. */
  nozzleMaterial?: Material; highFlow?: boolean;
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
  filaments: UsedFilament[]; changes: number; bodyFilaments: number[]; bands: { from: number; filament: number }[]; extras: Extra[]; places?: Place[];
  /** What the printer must have fitted. */
  nozzle: number; nozzleMaterial?: Material; highFlow?: boolean; /** for each filament, which nozzle prints it, on printers with two */ sides?: string[];
  seconds: number; grams: number; wasteGrams: number; metres: number; layers: number;
  features: { name: string; seconds: number; grams: number }[];
  warnings: string[]; cost: Cost; gcode: string; project: string;
};

export const COLORS = ["#2F8F96", "#F2F2F0", "#E4572E", "#1F2A30", "#F2B632", "#3C6FD1", "#8E5BC4", "#4CA64C", "#D64B8A", "#8A5A3B", "#9AA5AB", "#17B1C4", "#B7D334", "#7A1F2B", "#F59E8B", "#2B3A8C"];

/** How many filaments a printer can swap by itself in one print. */
export function filamentSlots(printer: string, vendor: string, nozzles: number, changeGcode: unknown): number {
  // With as many ACE units as each one takes, by Anycubic's own pages. Without real change commands in its preset, a printer would run on with the first filament.
  if (vendor === "Anycubic") return first(changeGcode).length <= 100 ? 1 : /S1 Max|Kobra X/.test(printer) ? 16 : 8;
  if (vendor === "BBL") return 16; // with AMS units
  if (vendor !== "Prusa") return madeBy(printer)?.colours ?? 1;
  return /MMU/.test(printer) ? 5 : /XL 5T|INDX/.test(printer) ? nozzles : 1;
}

const jobDir = (id: string) => {
  if (!/^[a-z0-9]{8}$/.test(id)) throw new Error(`Bad job id "${id}"`);
  return join(dataDir(), "jobs", id);
};

// Chat apps drop slow tool calls, so a slice runs as a job that callers wait on for a while and can come back to.
// One at a time: OrcaSlicer already uses every core.
const jobs = new Map<string, Promise<SliceResult>>(), stops = new Map<string, AbortController>();
let queue: Promise<unknown> = Promise.resolve();

export function begin(req: SliceRequest): string {
  return track((id) => inTurn(() => slice(req, id)));
}
/** Starts a job under a new id that `wait` knows. */
export function track(work: (id: string) => Promise<SliceResult>): string {
  const id = randomBytes(4).toString("hex"), stop = new AbortController(), job = stopping.run(stop.signal, () => work(id));
  job.catch(() => {}).finally(() => stops.delete(id)); // whoever waits for it hears of a failure
  jobs.set(id, job); stops.set(id, stop);
  return id;
}
/** Stops a job that is waiting or running. False when it had already ended. */
export function cancelJob(id: string): boolean {
  const stop = stops.get(id);
  if (!stop) { if (!jobs.has(id)) getJob(id); return false; }
  stop.abort(new Error(`Job ${id} was cancelled`));
  return true;
}
/** Runs heavy work one piece at a time. */
export function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const stop = stopping.getStore(), job = queue.then(() => { stop?.throwIfAborted(); return work(); });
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
  const vendor = pr.vendorOf(printer), defaults = pr.defaults(printer), machine = forCommandLine(pr.resolve(vendor, "machine", printer), vendor);
  // Asking for another nozzle size replaces presets made for the old one.
  const fits = (kind: "process" | "filament", name?: string) => printer === req.printer ? name : pr.carry(printer, kind, name);
  const processName = fits("process", req.process) ?? defaults.process;
  const wanted: Filament[] = req.filaments?.length ? req.filaments : [{ preset: req.filament }];
  const names = wanted.map((f) => fits("filament", f.preset) ?? fits("filament", req.filament) ?? defaults.filament);
  for (const [kind, name] of [["process", processName], ...names.map((n) => ["filament", n])] as ["process" | "filament", string][]) {
    if (!pr.compatible(printer, kind).includes(name)) throw new Error(`"${name}" is not a ${kind} preset for ${printer}. Use list_presets to see them.`);
  }
  const places = req.places?.length ? req.places : undefined, copies = places?.length ?? req.copies ?? 1, scale = places?.[0].scale ?? req.scale ?? 1, orient = req.orient ?? "keep", rotate = places?.[0].rotate ?? req.rotate ?? [0, 0, 0];
  const bodyFilaments = req.bodyFilaments ?? [], bands = [...req.bands ?? []].sort((a, b) => a.from - b.from), extras = req.extras ?? [];

  const known = pr.cleanPrinter(printer), slots = filamentSlots(known, vendor, [machine.nozzle_diameter].flat().length, machine.change_filament_gcode);
  if (wanted.length > slots) throw new Error(slots === 1 ? /Kobra 3 0/.test(printer) ? `OrcaSlicer can't change filament on ${printer}. Use Anycubic's own slicer for several colours, or print each colour as its own part.` : `${printer} can't change filament during a print. Choose ${vendor === "Prusa" ? "a preset with an MMU3 or several tools" : "a printer with a filament changer"}, or print each colour as its own part.` : `${printer} takes at most ${slots} filaments in one print, not ${wanted.length}`);
  for (const n of [...bodyFilaments, ...bands.map((b) => b.filament), ...extras.map((e) => e.filament ?? 1)]) if (!Number.isInteger(n) || n < 1 || n > wanted.length) throw new Error(`Filament ${n} isn't in the list of ${wanted.length}. They are numbered from 1.`);
  if (bodyFilaments.length && bands.length) throw new Error("Colour by body or by height, not both");
  if (bands.length && extras.some((e) => e.attached)) throw new Error("Colours by height don't work together with attached models");
  if (bands.some((b, i) => b.from <= 0 || i && b.from === bands[i - 1].from)) throw new Error("Each colour change needs its own height above 0");
  const colors = wanted.map((f, i) => f.color ?? COLORS[i]);
  for (const c of colors) if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error(`"${c}" isn't a colour like #FF8800`);

  const processPreset = pr.resolve(vendor, "process", processName), fitted = shipped(known), material = req.nozzleMaterial ?? fitted.material, hints: string[] = [];
  const sets = names.map((n, i) => applyOverrides(pr, processPreset, forNozzle(pr.resolve(vendor, "filament", n), material, fitted.material), { ...req.overrides, ...wanted[i].overrides }));
  const set = applyOverrides(pr, processPreset, sets[0].filament, req.overrides ?? {});
  const usualBed = pr.bedFor(printer, bedTemperatures(sets[0].filament));
  const bedType = fits("process", req.process) || !req.nozzle ? req.bedType ?? usualBed : usualBed;
  if (!BED_TYPES.includes(bedType)) throw new Error(`Unknown plate "${bedType}". Use one of ${BED_TYPES.join(", ")}.`);
  names.forEach((n, i) => {
    const t = bedTemperatures(sets[i].filament);
    if (!t[bedType]) throw new Error(`${n} has no temperature for "${bedType}", so it isn't meant for it. Plates it supports: ${BED_TYPES.filter((b) => t[b]).join(", ") || "none listed"}.`);
  });

  const size = Number(first(machine.nozzle_diameter)), highFlow = !!req.highFlow, sides = twoNozzles(printer);
  if (highFlow && !hasHighFlow(printer, size)) throw new Error(`There are no high flow settings for ${printer}.${/^Prusa/.test(printer) ? " Choose its HF preset instead." : ""}`);
  if (wanted.some((f) => f.nozzle) && !sides) throw new Error(`${printer} has one nozzle, so filaments can't be given to different ones.`);
  const { max: top, unconfirmed: guessed } = bedLimit(known), cooler = new Map<string, number>(), odd: string[] = [], heads = ["nozzle_temperature", "nozzle_temperature_initial_layer"];
  names.forEach((n, i) => {
    const { filament, applied } = sets[i];
    for (const key of [PLATES[bedType], `${PLATES[bedType]}_initial_layer`]) {
      const plate = Number(first(filament[key])) || 0;
      if (plate <= top) continue;
      if (key in applied) throw new Error(guessed ? `No source says how hot the plate of ${printer} gets, so ${top} °C is the most used here, not ${plate} °C.` : `The plate of ${printer} only reaches ${top} °C, not ${plate} °C.`);
      // A preset made for hotter printers still works, as hot as this one gets.
      filament[key] = [String(top)];
      cooler.set(product(n), Math.max(plate, cooler.get(product(n)) ?? 0));
    }
    const hottest = Math.max(...heads.map((k) => Number(first(filament[k])) || 0)), [lo, hi] = ["low", "high"].map((k) => Number(first(filament[`nozzle_temperature_range_${k}`])));
    const out = lo && hi ? heads.filter((k) => !(k in applied)).map((k) => Number(first(filament[k]))).find((t) => t && (t < lo || t > hi)) : undefined;
    if (out) odd.push(`${product(n)} at ${out} °C, outside its own ${lo} to ${hi} °C`);
    if ("chamber_temperature" in applied && Number(applied.chamber_temperature) > chamberMax(printer)) throw new Error(`The chamber of ${printer} only reaches ${chamberMax(printer)} °C, not ${applied.chamber_temperature} °C.`);
    if (fitted.unconfirmed && hottest > fitted.maxTemp!) hints.push(`${n} prints at ${hottest} °C. How hot this printer's nozzle gets is not confirmed, so check that in its manual first.`);
    else if (fitted.maxTemp && hottest > fitted.maxTemp) throw new Error(`${n} prints at ${hottest} °C, but this printer's nozzle only reaches ${fitted.maxTemp} °C. Choose another filament.`);
  });
  if (cooler.size) hints.push(`${guessed ? `How hot this printer's plate gets is not confirmed, so it stays at ${top} °C.` : `This printer's plate reaches ${top} °C, so it stays at that.`} The usual is ${[...cooler].map(([n, t]) => `${t} °C for ${n}`).join(" and ")}.`);
  if (odd.length) hints.push(`The preset prints ${[...new Set(odd)].join(" and ")}. Check the label on the spool.`);
  // A smooth plate only counts where it was chosen over a textured one.
  const chose = bedType !== "High Temp Plate" || sets.every((x) => bedTemperatures(x.filament)["Textured PEI Plate"]) ? bedType : "";
  hints.push(...cautions(names.map((n, i) => ({ preset: n, type: first(sets[i].filament.filament_type) })), known, chose, wanted.length < 2 ? undefined : vendor === "BBL" ? "AMS" : vendor === "Anycubic" && !/Kobra X/.test(known) ? "ACE" : madeBy(known) && !/Creator 5|D3 Pro/.test(known) ? "filament changer" : undefined));
  const thick = Number(first(set.process.layer_height)), [thin, most] = ["min", "max"].map((k) => Number(first(machine[`${k}_layer_height`])));
  if (most && thick > most + 1e-6) hints.push(`Layers of ${thick} mm are thicker than the ${most} mm this nozzle is meant for, so they may not hold together.`);
  else if (thin && thick < thin - 1e-6) hints.push(`Layers of ${thick} mm are thinner than the ${thin} mm this nozzle is meant for, so the surface may be rough.`);
  if (req.process && !fits("process", req.process)) hints.push(`${product(req.process)} has no version for a ${size} mm nozzle, so this uses ${product(processName)}.`);

  const file = await sliceable(model);
  const mesh = await loadMesh(file);
  let touching = "", stand = rotate;
  const raw = mesh.size.map((n) => n * scale), mm = raw.map((n) => n.toFixed(raw[0] < 1 ? 3 : 1)).join(" × ");
  if (Math.max(...raw) < 5) hints.push(`The part is only ${mm} mm. If it was drawn in inches use scale 25.4; if in metres, 1000.`);
  if (!mesh.watertight) hints.push("The model isn't watertight, so walls or infill may be missing. Check the toolpaths, or export it again.");
  names.forEach((n, i) => {
    const type = first(sets[i].filament.filament_type);
    if (!isHard(material) && abrasive(n, type, Number(first(sets[i].filament.required_nozzle_HRC)) || 0)) hints.push(`${n} is abrasive. Use a hardened nozzle: it soon wears out ${MATERIALS[material].toLowerCase()}.`);
    if (clogs(n, type, size, highFlow)) hints.push(`${n} can clog a ${size} mm ${highFlow ? "high flow " : ""}nozzle. ${highFlow && size >= 0.4 ? "Use a standard one or a bigger one." : "Use a bigger one."}`);
  });
  const area = (machine.printable_area as string[]).map((p) => p.split("x").map(Number)), across = [0, 1].map((k) => Math.max(...area.map((p) => p[k])) - Math.min(...area.map((p) => p[k])));
  const objects = objectsOf(mesh), sizes = objects.map((o) => { const { min, max } = extent(o); return max.map((n, k) => (n - min[k]) * scale).sort((a, b) => a - b); });
  if (bodyFilaments.length > mesh.bodies.length) hints.push(`The model has ${mesh.bodies.length} separate solid${mesh.bodies.length === 1 ? "" : "s"}, so the filament numbers after that were left out.`);
  const height = orient === "keep" ? Math.max(...objects.map((bodies) => turnedHeight({ bodies }, rotate))) * scale : 0, tallest = Number(first(machine.printable_height));
  if (height > tallest + 0.01 || sizes.some((s) => s[0] > tallest || s[2] > Math.hypot(across[0], across[1], tallest))) throw new Error(`This ${mm} mm part doesn't fit ${printer}, which prints ${across.join(" × ")} × ${tallest} mm. ${height > tallest && Math.max(...raw) <= Math.max(...across) ? "Lay it down with rotate, or cut" : "Cut"} it into pieces with cut_model.`);

  const dir = jobDir(id);
  mkdirSync(dir, { recursive: true });
  const write = (name: string, data: object) => { const f = join(dir, name); writeFileSync(f, JSON.stringify(data)); return f; };
  const m = write("machine.json", { ...machine, name: pr.systemPrinter(printer), from: "system" });
  const process = { ...set.process, from: "system", curr_bed_type: bedType, post_process: [] };
  const fs = sets.map((x, i) => write(`filament_${i + 1}.json`, { ...Object.fromEntries(Object.entries(x.filament).filter(([k, v]) => !(k.startsWith("filament_flush_") && [v].flat().includes("nil")))), from: "system" }));
  const name = plainName(basename(model, extname(model)));
  const layer = Number(first(set.process.layer_height)) || 0.2;
  // OrcaSlicer's command line can't repeat a 3MF, so its copies are placed here too.
  const compose = bodyFilaments.length > 0 || bands.length > 0 || extras.length > 0 || !!places || copies > 1 && /\.3mf$/i.test(file);
  if (compose && painted(file)) hints.push("The colours painted in this 3MF were left out. To keep them, slice one copy on its own, without other models, places or colours.");
  if ([...places ?? [], ...extras.flatMap((e) => e.places ?? [])].some((p) => p.at) && !allPlaced([...groupsOf({ places, copies }), ...extras.filter((e) => !e.attached).flatMap(groupsOf)])) hints.push("Not every object was given a place, so the whole plate was arranged.");
  /** Whether something this wide and deep only fits the plate turned by 90°. */
  const sideways = ([w, d]: number[]) => (w > across[0] || d > across[1]) && d <= across[0] && w <= across[1], quarter = [0, -1, 0, 1, 0, 0, 0, 0, 1], aside = "Turned by 90° to fit the plate.";
  if (!compose && orient === "keep") {
    const flat = objects.map((o) => { const { min, max } = extent(o.map((b) => transform(b, placement(rotate, scale)))); return max.map((n, k) => n - min[k]); });
    if (flat.some(sideways) && flat.every(([w, d]) => d <= across[0] && w <= across[1])) { stand = [rotate[0], rotate[1], (rotate[2] + 450) % 360]; hints.push(aside); }
  }
  let want = height;

  const attempt = async (tower?: number[]) => {
    const p = write("process.json", { ...process, ...(tower ? { wipe_tower_x: [String(tower[0])], wipe_tower_y: [String(tower[1])] } : {}) });
    const args = ["--load-settings", `${m};${p}`, "--load-filaments", fs.join(";"), ...(wanted.length > 1 ? ["--filament-colour", colors.join(";")] : []), ...(highFlow ? ["--nozzle-volume-type", Array([machine.nozzle_diameter].flat().length).fill("High Flow").join(",")] : []),
      ...(wanted.some((f) => f.nozzle) ? ["--filament-map-mode", "Manual", "--filament-map", wanted.map((f) => f.nozzle ?? 1).join(",")] : [])];
    if (compose) args.push("--load-assemble-list", write("plate.json", await plate()));
    else {
      // Without --ensure-on-bed, a scaled or turned part stays centred where it was, and whatever is under the bed is cut off.
      args.push("--ensure-on-bed", "--arrange", "1", "--orient", orient === "auto" ? "1" : "0");
      if (scale !== 1) args.push("--scale", String(scale));
      for (const [i, flag] of ["--rotate-x", "--rotate-y", "--rotate"].entries()) if (stand[i]) args.push(flag, String(stand[i]));
      if (copies > 1) args.push("--clone-objects", String(copies));
    }
    args.push("--slice", "0", "--export-statistics", "--debug", "2", "--outputdir", dir, "--export-3mf", `${name}.gcode.3mf`, ...(compose ? [] : [reachable(file, dir)]));
    return run(args, dir, 60 * 60_000);
  };

  /** Several bodies, colours or models: each is placed here and listed for OrcaSlicer, which arranges the plate. */
  let list: object | undefined;
  const plate = async () => {
    if (list) return list;
    const objects: object[] = [];
    let n = 0, index = 0;
    const mains = groupsOf({ places, copies, rotate, scale }), loose = extras.filter((x) => !x.attached), others = loose.map((e) => groupsOf(e));
    // With "auto" the sides change, and the places with them.
    const fixed = orient === "keep" && (!!places || loose.some((e) => e.places)) && allPlaced([...mains, ...others.flat()]), middle = [0, 1].map((k) => Math.min(...area.map((p) => p[k])) + across[k] / 2);
    touching = "";
    const standing: Parameters<typeof checkPlate>[0] = [];
    const put = (what: string, bodies: { b: Indexed; filament: number }[], count: number, at: number[][], ranges?: object[]) => {
      if (!fixed) {
        const size = settle(bodies.map((x) => x.b));
        if (sideways(size)) { for (const x of bodies) x.b = transform(x.b, quarter); if (!hints.includes(aside)) hints.push(aside); }
      }
      const start = index + 1;
      if (bodies.length > 1 || fixed) index += count;
      if (fixed) {
        // OrcaSlicer adds up the places of repeated objects, so each is listed on its own.
        const size = settle(bodies.map((x) => x.b)), outline = footprint(bodies.map((x) => x.b.points));
        for (const p of at) standing.push({ name: what, size, outline, at: p });
      }
      for (const { b, filament } of bodies) {
        const path = join(dir, `body_${++n}.stl`);
        writeFileSync(path, toStl(flatten(b)));
        if (fixed) at.forEach((p, k) => objects.push({ path, count: 1, filaments: [filament], pos_x: [middle[0] + p[0]], pos_y: [middle[1] + p[1]], pos_z: [0], ...(bodies.length > 1 ? { assemble_index: [start + k] } : {}), ...(ranges ? { height_ranges: ranges } : {}) }));
        else objects.push({ path, count, filaments: Array(count).fill(filament), ...(bodies.length > 1 ? { assemble_index: Array.from({ length: count }, (_, k) => start + k) } : {}), ...(ranges ? { height_ranges: ranges } : {}) });
      }
    };
    const placed = (x: Mesh, r: number[], s: number, f: (i: number) => number) => x.bodies.map((b, i) => ({ b: transform(b, placement(r, s)), filament: f(i) }));
    const inlays = await Promise.all(extras.filter((x) => x.attached).map(async (e) => ({ e, mesh: await loadMesh(await sliceable(findModel(e.model))) })));
    let left = 0;
    want = 0;
    for (const g of mains) {
      const main = placed(mesh, g.rotate, g.scale, (i) => bodyFilaments[i] ?? 1);
      for (const x of inlays) main.push(...placed(x.mesh, g.rotate, g.scale, () => x.e.filament ?? 1));
      if (orient === "auto") { const { matrix } = bestSide(main.map((x) => x.b)); for (const x of main) x.b = transform(x.b, matrix); }
      const high = settle(main.map((x) => x.b))[2], above = bands.filter((b) => b.from < high);
      want = Math.max(want, high); left = Math.max(left, bands.length - above.length);
      // OrcaSlicer ignores height ranges on an object made of several bodies, so those become one body first.
      put(basename(model), above.length ? [{ b: merge(main.map((x) => x.b)), filament: 1 }] : main, g.count, g.at, above.length ? above.map((b, i) => ({ min_z: b.from, max_z: above[i + 1]?.from ?? high + 1, range_params: { extruder: String(b.filament), layer_height: String(layer) } })) : undefined);
    }
    if (left) hints.push(`The part is ${want.toFixed(1)} mm tall, so colour changes above that were left out.`);
    for (const [i, e] of loose.entries()) {
      const m = await loadMesh(await sliceable(findModel(e.model)));
      for (const g of others[i]) {
        const x = placed(m, g.rotate, g.scale, () => e.filament ?? 1);
        want = Math.max(want, settle(x.map((y) => y.b))[2]);
        put(basename(e.model), x, g.count, g.at);
      }
    }
    if (want > tallest + 0.01) throw new Error(`Something on this plate is ${want.toFixed(1)} mm tall, and ${printer} prints up to ${tallest} mm.`);
    const joined = checkPlate(standing, across[0], across[1], isRound(area));
    touching = joined ? overlapped(joined) : "";
    return list = { plates: [{ plate_name: name, need_arrange: !fixed, objects }] };
  };

  let { code, output } = await attempt();
  if (code !== 0 && touching) throw new Error(`${touching}, which OrcaSlicer won't slice. Move them apart, or arrange the plate again.`);
  if (touching) hints.push(`${touching}, so they may print joined together.`);
  // OrcaSlicer's own spot for the purge tower can be off the plate on printers with several nozzles.
  const [w, d] = across, spots = [[0.2 * w, 0.2 * d], [0.15 * w, 0.7 * d], [0.6 * w, 0.75 * d]];
  while (code !== 0 && /prime tower.*outside|tower.*(collid|conflict|overlap)/i.test(output) && spots.length) ({ code, output } = await attempt(spots.shift()!.map(Math.round)));

  const plates = readdirSync(dir).filter((x) => /^plate_\d+\.gcode$/.test(x));
  if (code !== 0 || !plates.length) {
    let reason = "";
    try { reason = JSON.parse(readFileSync(join(dir, "result.json"), "utf8")).error_string; } catch { /* written on Linux only */ }
    const log = output.split("\n").map((l) => l.replace(/Slic3r::CLI::run found error.*$/, "").trim()).filter((l) => l && !/XDG_RUNTIME_DIR/.test(l)).slice(-6).join("\n");
    if (/empty first layer/i.test(log)) throw new Error([`This part barely touches the plate the way it lies now, so the first layer would be empty. ${orient === "keep" ? "Turn it onto a flat side, or t" : "T"}urn on supports.`, ...hints].join("\n"));
    throw new Error([`OrcaSlicer could not slice this ${mm} mm part (error ${code! | 0}). ${reason}`, ...hints, log].join("\n").trim());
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
    // A raft adds to the height, so only missing layers count then.
    const slack = Math.max(2 * layer, want * 0.02);
    if (got < want - slack || got > want + slack && !(Number(first(set.process.raft_layers)) > 0)) throw new Error(`OrcaSlicer sliced ${got} mm of a part that should be ${want.toFixed(1)} mm tall, so the result was thrown away. ${mesh.watertight ? "Try another orientation." : "The model has holes in its surface, which is the likely cause. Repair it (in OrcaSlicer: right-click, Fix Model), or export it again."}`);
  }
  const actual = gcodeSettings(written), map = /^; filament_map = ([\d,]+)/m.exec(written)?.[1].split(",").map(Number);
  const ignored = new Set<string>();
  sets.forEach((x, i) => {
    for (const [k, v] of Object.entries({ ...x.applied, curr_bed_type: bedType })) {
      // Filament settings are listed one after another, or several for each filament on printers with two kinds of nozzle.
      const all = actual[k]?.split(","), each = (all?.length ?? 0) / sets.length, got = (all && Number.isInteger(each) ? all.slice(i * each, (i + 1) * each) : all)?.join(",");
      if (got !== undefined && actual[k] !== v && !same(got, v)) ignored.add(`${k} was set to ${v}, but OrcaSlicer used ${got}`);
    }
  });
  warnings.push(...ignored);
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
  if (sides && map && filaments.filter((f) => f.grams).length > 1) warnings.push(`Load each filament on its own side: ${filaments.map((f, i) => `filament ${i + 1} in the ${sides[(map[i] ?? 1) - 1].toLowerCase()} nozzle`).join(", ")}.`);
  const { costs, printers } = loadConfig();
  const result: SliceResult = {
    id, model, printer, process: processName, filament: names[0], bedType, bedTemperature: bedTemperatures(sets[0].filament)[bedType],
    overrides: set.applied, copies, orient, scale, rotate: stand, filaments, changes: stats.filament_changes ?? 0, bodyFilaments, bands, extras, ...(places ? { places } : {}), nozzle: size, nozzleMaterial: material, ...(highFlow ? { highFlow } : {}), ...(sides && map ? { sides: names.map((_, i) => sides[(map[i] ?? 1) - 1]) } : {}),
    seconds: Math.round(stats.time), grams: cents(stats.weight), wasteGrams,
    metres: Math.round(used.reduce((a, x) => a + x.length, 0) / 10) / 100, layers: stats.layer_count,
    features: Object.entries(stats.features as Record<string, { time: number; weight: number }>).map(([n, v]) => ({ name: n, seconds: Math.round(v.time), grams: cents(v.weight) })),
    warnings,
    cost: cost({ filaments: filaments.map((f, i) => ({ preset: f.preset, grams: used.find((x) => x.id === i + 1)?.weight ?? 0, type: String(first(sets[i].filament.filament_type) ?? ""), ...filamentPrice(f.preset, String(first(sets[i].filament.filament_type) ?? ""), Number(first(sets[i].filament.filament_cost)) || 0) })), seconds: stats.time, copies, power: powerOf(pr.systemPrinter(printer), String(first(sets[0].filament.filament_type) ?? ""), costs, printers.find((x) => sameButNozzle(x.preset, printer))?.averageWatts) }, costs),
    gcode, project: join(dir, `${name}.gcode.3mf`),
  };
  write("slicebridge.json", result);
  for (const f of readdirSync(dir)) if (/^(body_\d+|model)\.(stl|obj|3mf)$/i.test(f)) rmSync(join(dir, f)); // they can be large, and the 3MF holds them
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
  catch {
    if (/^[a-z0-9]{8}$/.test(id) && existsSync(jobDir(id))) throw new Error(`Job ${id} failed or was interrupted, so there is no result. Slice it again.`);
    throw new Error(`No sliced job "${id}"`);
  }
}

function warningsFrom(dir: string, output: string): string[] {
  const found = new Set<string>();
  try {
    const r = JSON.parse(readFileSync(join(dir, "result.json"), "utf8"));
    for (const w of r.warnings ?? []) { const m = typeof w === "string" ? w : w.message ?? w.class; if (m && /\s/.test(m)) found.add(m); } // skip bare class names
    for (const p of r.sliced_plates ?? []) if (p.warning_message) found.add(p.warning_message);
  } catch { /* written on Linux only: fall back to the log */ }
  const tidy = () => [...found].map((w) => w.replace(/(?:[A-Za-z]:)?[\\/](?:[^\\/\n]*[\\/])*([^\\/\n]+\.\w+)/g, "$1")); // only the file's name, not where it is
  if (found.size) return tidy();
  // On Windows the log goes to a file in the job's folder, and its lines don't say how serious they are.
  const logs = readdirSync(dir).filter((f) => f.endsWith(".log")).map((f) => readFileSync(join(dir, f), "utf8"));
  for (const l of [output, ...logs].join("\n").split("\n")) {
    const m = /slicing warnings: *(.+)/i.exec(l) ?? /\[warning\]\s*(.+)/i.exec(l);
    if (m && /support|overhang|bridge|cantilever|conflict/i.test(m[1])) found.add(m[1].trim());
  }
  return tidy();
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
