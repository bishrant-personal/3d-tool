import { basename } from "node:path";
import { BambuLan, openBambuConnect, readFingerprint } from "./bambu.ts";
import { findPrinter, loadConfig, saveConfig, type PrinterConfig } from "./config.ts";
import { getJob, profiles, sameButNozzle, type SliceResult } from "./orca.ts";
import { PrusaLink } from "./prusalink.ts";

export type Status = { state: string; ready: boolean; nozzle?: number; nozzleTarget?: number; bed?: number; bedTarget?: number; progress?: number; secondsLeft?: number; layer?: number; layers?: number; jobId?: number;
  nozzleDiameter?: number; loaded?: Loaded[] };
export type Loaded = { /** AMS slot from 0, or the external spool */ slot: number | "external"; material: string; color?: string };
/** AMS slot for each of the job's filaments, null for one it doesn't use. Left out: the external spool. */
export type StartOptions = { file: string; slots?: (number | null)[] };
/** Target temperatures in °C; 0 turns a heater off. */
export type Heat = { nozzle?: number; bed?: number };
export interface Connection {
  status(): Promise<Status>;
  upload(file: string, name: string): Promise<string>;
  start(remote: string, o: StartOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
  /** Missing when the printer has no way to do it. */
  heat?(t: Heat): Promise<void>;
}

export function connect(p: PrinterConfig): Connection {
  if (p.connection === "prusalink") return new PrusaLink(p);
  if (p.connection === "bambu-lan") return new BambuLan(p);
  throw new Error(`${p.id} is set up through Bambu Connect, which can receive files but can't be monitored or controlled from here. Use the Bambu app, or set it up in LAN Developer Mode.`);
}

/** Checks that a printer answers, then saves it. */
export async function savePrinter(given: PrinterConfig): Promise<PrinterConfig[]> {
  const c = loadConfig(), old = c.printers.find((p) => p.id === given.id);
  if (!/^[\w -]{1,40}$/.test(given.id)) throw new Error("For the name, use letters, numbers, spaces and dashes");
  if (given.host && !/^[\w.-]+(:\d+)?$/.test(given.host)) throw new Error("Give an address like 192.168.1.20");
  if (given.serial && !/^[A-Za-z0-9]{8,24}$/.test(given.serial)) throw new Error("That isn't a serial number");
  const prusa = (await profiles()).vendorOf(given.preset) === "Prusa";
  if ((given.connection === "prusalink") !== prusa) throw new Error(`${given.connection} doesn't work with a ${prusa ? "Prusa" : "Bambu Lab"} printer`);
  // A saved password is only reused for the same address, so it can't be sent somewhere else.
  const p: PrinterConfig = { ...given, secret: given.secret || (old?.host === given.host ? old?.secret : undefined) };
  if (p.connection !== "bambu-connect") {
    if (!p.host || !p.secret) throw new Error("The address and the password or access code are needed");
    if (p.connection === "bambu-lan") {
      if (!p.serial) throw new Error("The serial number is needed");
      p.certFingerprint = await readFingerprint(p);
    }
    await connect(p).status();
  }
  c.printers = [...c.printers.filter((x) => x.id !== p.id), p];
  saveConfig(c);
  return c.printers;
}

export function checkMatch(job: SliceResult, p: PrinterConfig) {
  // Another nozzle size is fine if the printer says it is fitted, which checkLoaded looks at.
  if (!sameButNozzle(job.printer, p.preset)) throw new Error(`Job ${job.id} was sliced for "${job.printer}", but ${p.id} is a "${p.preset}". Slice it again for that printer.`);
}

const remoteName = (job: SliceResult, ext: string) => `${basename(job.project, ".gcode.3mf").slice(0, 40)}_${job.id}${ext}`;

/** Sends a job without starting it. */
export async function send(jobId: string, printerId: string): Promise<{ remote?: string; message: string }> {
  const job = getJob(jobId), p = findPrinter(printerId);
  checkMatch(job, p);
  if (p.connection === "bambu-connect") {
    await openBambuConnect(job.project, basename(job.project, ".gcode.3mf"));
    return { message: "Opened in Bambu Connect on this computer. Pick the printer and start the print there." };
  }
  const isPrusa = p.connection === "prusalink";
  const remote = await connect(p).upload(isPrusa ? job.gcode : job.project, remoteName(job, isPrusa ? ".gcode" : ".gcode.3mf"));
  return { remote, message: `Uploaded to ${p.id}. It has not started.` };
}

const place = (slot: number | "external") => slot === "external" ? "the external spool" : slot >= 128 ? `AMS HT ${slot - 127}` : `AMS ${"ABCD"[slot >> 2] ?? (slot >> 2) + 1}, slot ${slot % 4 + 1}`;
const distance = (a: string, b?: string) => b ? Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16))) : 200;

export type Match = { filament: number; preset: string; material: string; color: string; slot: number | "external" | null; where: string; note?: string };
/** Suggests a slot for each filament a job uses: the right material first, then the nearest colour. */
export function matchFilaments(job: SliceResult, loaded: Loaded[] | undefined): Match[] {
  const free = new Set((loaded ?? []).filter((x) => x.material && (job.filaments.length === 1 || x.slot !== "external")));
  return job.filaments.flatMap((f, i): Match[] => {
    if (!f.grams) return [];
    const base = { filament: i + 1, preset: f.preset, material: f.material, color: f.color };
    const best = [...free].filter((x) => x.material === f.material).sort((a, b) => distance(f.color, a.color) - distance(f.color, b.color))[0];
    if (!best) return [{ ...base, slot: job.filaments.length === 1 ? "external" : null, where: job.filaments.length === 1 ? place("external") : "no slot", note: loaded ? `No ${f.material} is loaded` : undefined }];
    if (job.filaments.length > 1) free.delete(best);
    return [{ ...base, slot: best.slot, where: place(best.slot), note: job.filaments.length > 1 && distance(f.color, best.color) > 90 ? `The nearest ${f.material} is ${best.color ?? "of unknown colour"}` : undefined }];
  });
}

/** Compares what the job needs with what the printer says it has. Printers that don't say are left to the person. */
export function checkLoaded(job: SliceResult, p: PrinterConfig, s: Status, slots?: (number | null)[]) {
  const stop = (why: string): never => { throw new Error(`${why} Nothing was started.`); };
  if (s.nozzleDiameter ? Math.abs(s.nozzleDiameter - job.nozzle) > 0.01 : job.printer !== p.preset) stop(s.nozzleDiameter ? `${p.id} reports a ${s.nozzleDiameter} mm nozzle, but the job is for ${job.nozzle} mm.` : `The job is for a ${job.nozzle} mm nozzle, ${p.id} is set up as "${p.preset}", and it doesn't say what is fitted. Change it in the Printers tab if you swapped the nozzle.`);
  if (p.connection !== "bambu-lan") return;
  if (!slots && job.filaments.filter((f) => f.grams).length > 1) stop("A print with several filaments needs an AMS slot for each.");
  job.filaments.forEach((f, i) => {
    if (!f.grams) return;
    const slot = slots ? slots[i] ?? null : "external";
    if (slot === null) return stop(`Filament ${i + 1}, ${f.preset}, has no AMS slot.`);
    if (!s.loaded) return;
    const there = s.loaded.find((x) => x.slot === slot);
    if (slot !== "external" && !there?.material) stop(`${place(slot)} on ${p.id} is empty or unknown.`);
    if (there?.material && there.material !== f.material) stop(`${p.id} reports ${there.material} in ${place(slot)}, but filament ${i + 1} is ${f.material}.`);
  });
}

/** Turns the heaters on or off while nothing is printing. Only call with heat after a person has confirmed. */
export async function heat(p: PrinterConfig, t: Heat): Promise<string> {
  if (t.nozzle === undefined && t.bed === undefined) throw new Error("Give a nozzle or bed temperature");
  // The limits of Bambu Lab's P1 and A1 printers. Their firmware has its own as well.
  if ((t.nozzle ?? 0) < 0 || (t.nozzle ?? 0) > 300 || (t.bed ?? 0) < 0 || (t.bed ?? 0) > 100) throw new Error("The nozzle can go from 0 to 300 °C and the bed from 0 to 100 °C");
  const c = connect(p);
  if (!c.heat) throw new Error("PrusaLink can't set temperatures. Use the printer's screen.");
  const s = await c.status();
  if (!s.ready) throw new Error(`${p.id} is ${s.state}. Temperatures can only be set while nothing is printing.`);
  await c.heat({ ...(t.nozzle === undefined ? {} : { nozzle: Math.round(t.nozzle) }), ...(t.bed === undefined ? {} : { bed: Math.round(t.bed) }) });
  return `${p.id}: ${[t.nozzle === undefined ? "" : t.nozzle ? `nozzle heating to ${Math.round(t.nozzle)} °C` : "nozzle heater off", t.bed === undefined ? "" : t.bed ? `bed heating to ${Math.round(t.bed)} °C` : "bed heater off"].filter(Boolean).join(", ")}.${t.nozzle || t.bed ? " It stays hot until you turn it off." : ""}`;
}

const starting = new Set<string>();
/** Uploads and starts. Only call after a person has confirmed. */
export async function sendAndStart(jobId: string, printerId: string, slots?: (number | null)[]): Promise<string> {
  const job = getJob(jobId), p = findPrinter(printerId);
  checkMatch(job, p);
  if (p.connection === "bambu-connect") return (await send(jobId, printerId)).message;
  if (starting.has(printerId)) throw new Error(`A print is already being sent to ${printerId}`);
  starting.add(printerId);
  try {
    const c = connect(p);
    const ready = async () => {
      const s = await c.status();
      if (!s.ready) throw new Error(`${p.id} is ${s.state}, so nothing was started`);
      checkLoaded(job, p, s, slots);
    };
    await ready();
    const { remote } = await send(jobId, printerId);
    await ready(); // the upload can take minutes, and someone may have used the printer
    await c.start(remote!, { file: job.project, slots });
    await new Promise((r) => setTimeout(r, Number(process.env.SLICEBRIDGE_SETTLE_MS ?? 4000)));
    const after = await c.status().catch(() => undefined);
    return after && !after.ready ? `${p.id} accepted the print and is ${after.state}.` : `${p.id} accepted the print, but hasn't reported starting yet. Check its screen.`;
  } finally {
    starting.delete(printerId);
  }
}
