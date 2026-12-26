import { basename, extname } from "node:path";
import { BambuLan, openBambuConnect, readFingerprint } from "./bambu.ts";
import { changeConfig, findPrinter, loadConfig, type PrinterConfig } from "./config.ts";
import { madeBy } from "./makers.ts";
import { bedMax, shipped } from "./nozzles.ts";
import { discover, type Found } from "./discover.ts";
import { mask, record } from "./log.ts";
import { Moonraker } from "./moonraker.ts";
import { OctoPrint } from "./octoprint.ts";
import { getJob, profiles, sameButNozzle, type SliceResult } from "./orca.ts";
import { PrusaLink } from "./prusalink.ts";
import { resinPrinters } from "./resin.ts";
import { isResin } from "./resins.ts";
import { boardOf, Sdcp } from "./sdcp.ts";

export type Status = { state: string; ready: boolean; nozzle?: number; nozzleTarget?: number; bed?: number; bedTarget?: number; progress?: number; secondsLeft?: number; layer?: number; layers?: number; jobId?: number;
  nozzleDiameter?: number; loaded?: Loaded[]; /** what the printer says is wrong */ problem?: string };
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

function open(p: PrinterConfig): Connection {
  if (p.connection === "prusalink") return new PrusaLink(p);
  if (p.connection === "bambu-lan") return new BambuLan(p);
  if (p.connection === "moonraker") return new Moonraker(p);
  if (p.connection === "octoprint") return new OctoPrint(p);
  if (p.connection === "sdcp") return new Sdcp(p);
  throw new Error(`${p.id} is set up through Bambu Connect, which can receive files but can't be monitored or controlled from here. Use the Bambu app, or set it up in LAN Developer Mode.`);
}

const DID = { upload: "Sent a file", start: "Started a print", pause: "Paused", resume: "Resumed", stop: "Stopped", heat: "Set the heaters" };
const secrets = (p: PrinterConfig) => [p.secret];
const last = new Map<string, string>();
/** One line for each change the printer reports, not for each time it is asked. */
function notice(p: PrinterConfig, s: Status) {
  const tenth = s.ready || s.progress === undefined ? "" : String(Math.floor(s.progress / 10)), now = [/expos|lower|lift/.test(s.state) ? "printing" : s.state, tenth, s.problem].join("|");
  if (last.get(p.id) === now) return;
  last.set(p.id, now);
  const heat = [s.nozzle === undefined ? "" : `nozzle ${Math.round(s.nozzle)} °C`, s.bed === undefined ? "" : `plate ${Math.round(s.bed)} °C`];
  record({ printer: p.id, what: `Reports ${s.state}`, ok: !s.problem, detail: [s.problem, !s.ready && s.progress !== undefined ? `${s.progress}%` : "", !s.ready && s.layer !== undefined && s.layers ? `layer ${s.layer} of ${s.layers}` : "", ...heat].filter(Boolean).join(", ") }, secrets(p));
}

/** A connection that writes what it does, and what goes wrong, to the log. */
export function connect(p: PrinterConfig): Connection {
  const c = open(p);
  return new Proxy(c, { get(_, name: keyof Connection) {
    const f = c[name] as ((...a: any[]) => Promise<any>) | undefined;
    if (typeof f !== "function") return f;
    return async (...a: any[]) => {
      const from = Date.now();
      try {
        const r = await f.apply(c, a);
        if (name === "status") { if (r.problem) r.problem = mask(r.problem, secrets(p)); notice(p, r); } else record({ printer: p.id, what: DID[name], ok: true, ms: Date.now() - from, detail: name === "upload" ? a[1] : name === "start" ? a[0] : name === "heat" ? Object.entries(a[0]).map(([k, v]) => `${k} ${v} °C`).join(", ") : undefined }, secrets(p));
        return r;
      } catch (e) {
        // A printer may repeat the key in what it says, so it is taken out before anyone sees it.
        const detail = mask((e as Error).message, secrets(p));
        if (name !== "status" || last.get(p.id) !== detail) record({ printer: p.id, what: name === "status" ? "Did not answer" : `Failed: ${DID[name].toLowerCase()}`, ok: false, ms: Date.now() - from, detail }, secrets(p));
        if (name === "status") last.set(p.id, detail);
        throw new Error(detail);
      }
    };
  } });
}

const watched = new Set<string>();
/** Follows a print to its end, for the log, as long as this program runs. */
export function watch(p: PrinterConfig) {
  if (p.connection === "bambu-connect" || watched.has(p.id)) return;
  watched.add(p.id);
  // Asking a P1 or A1 for everything too often slows it down: once in five minutes, says github.com/Doridian/OpenBambuAPI.
  const every = p.connection === "bambu-lan" ? 5 * 60_000 : 30_000;
  let failed = 0;
  const look = async () => {
    const still = loadConfig().printers.some((x) => x.id === p.id), s = still ? await connect(p).status().catch(() => null) : undefined;
    if (s) failed = 0; else failed++;
    if (!still || s?.ready || failed > 10) return void watched.delete(p.id);
    setTimeout(look, every).unref();
  };
  setTimeout(look, every).unref();
}

export type Way = PrinterConfig["connection"];
/** The ways a printer can take prints from here. None means its file goes by hand. */
export function waysFor(vendor: string, resin?: { brand: string; format: string }, printer = "", flavour = ""): Way[] {
  if (resin) return resin.brand === "Elegoo" && ["goo", "ctb"].includes(resin.format) ? ["sdcp"] : [];
  const made = madeBy(printer);
  // Marlin listens on USB, which OctoPrint is made for. Flashforge, Qidi and the Sermoons only take their makers' own programs.
  if (made) return made.klipper ? ["moonraker"] : /^marlin/.test(flavour) && !/^(Flashforge|Qidi|Creality Sermoon)/.test(printer) ? ["octoprint"] : [];
  return ({ BBL: ["bambu-connect", "bambu-lan"], Prusa: ["prusalink", "octoprint"], Anycubic: ["moonraker", "octoprint"] } as Record<string, Way[]>)[vendor] ?? [];
}
export async function waysOf(preset: string): Promise<Way[]> {
  const r = resinPrinters().find((x) => x.preset === preset);
  if (r) return waysFor("", r);
  const pr = await profiles(), vendor = pr.vendorOf(preset);
  return waysFor(vendor, undefined, pr.cleanPrinter(preset), String([pr.resolve(vendor, "machine", preset).gcode_flavor].flat()[0] ?? ""));
}
/** What the owner has to know before connecting it. */
export const wayNote = (preset: string) => madeBy(preset)?.klipper;

/** Printers that answered on this network, each with the preset it most likely needs. */
export async function findPrinters(): Promise<(Found & { preset?: string; added?: string })[]> {
  const known = loadConfig().printers, all = (await profiles()).printers().map((p) => p.name), resin = resinPrinters();
  const plain = (s: string) => s.toLowerCase().replace(/elegoo|[^a-z0-9]/g, "");
  return (await discover()).map((f) => ({ ...f,
    preset: f.connection === "bambu-lan" ? f.model && all.find((n) => n === `${f.model} 0.4 nozzle`) : f.connection === "sdcp" && f.model ? resin.find((x) => x.brand === "Elegoo" && plain(x.name) === plain(f.model!))?.preset : undefined,
    added: known.find((p) => p.serial ? p.serial === f.serial : p.host === f.host)?.id,
  }));
}

/** Checks that a printer answers, then saves it. */
export async function savePrinter(given: PrinterConfig): Promise<PrinterConfig[]> {
  const c = loadConfig(), old = c.printers.find((p) => p.id === given.id);
  if (!/^[\w -]{1,40}$/.test(given.id)) throw new Error("For the name, use letters, numbers, spaces and dashes");
  if (given.host && !/^[\w.-]+(:\d+)?$/.test(given.host)) throw new Error("Give an address like 192.168.1.20");
  if (given.serial && !/^[A-Za-z0-9]{8,40}$/.test(given.serial)) throw new Error("That isn't a serial number");
  const ways = await waysOf(given.preset);
  if (!ways.length) throw new Error(`There is no connection to the ${given.preset} yet. Download the sliced file and print it from USB or the maker's app.`);
  if (!ways.includes(given.connection)) throw new Error(`${given.connection} doesn't work with a ${given.preset}`);
  // A saved password is only reused for the same address and kind of connection, so it can't be sent somewhere else.
  const p: PrinterConfig = { ...given, secret: given.secret || (old?.host === given.host && old?.connection === given.connection ? old?.secret : undefined) };
  if (p.connection !== "bambu-connect") {
    // Moonraker usually trusts its own network, and SDCP has no password at all.
    if (!p.host || !p.secret && !["moonraker", "sdcp"].includes(p.connection)) throw new Error(p.host ? "The password, access code or API key is needed" : "The address is needed");
    if (p.connection === "sdcp") {
      p.serial = given.serial || await boardOf(p.host);
      if (!p.serial) throw new Error(`No resin printer answered at ${p.host}. Check the address, and that the printer is on the same network.`);
      const { files, pixels } = await new Sdcp(p).about(), want = resinPrinters().find((x) => x.preset === p.preset)!;
      if (files.length && !files.some((f) => f.replace(/^\./, "") === want.format)) throw new Error(`The printer there takes ${files.join(" and ")} files, not the .${want.format} files made for a ${p.preset}. Pick the right model first.`);
      if (/^\d+x\d+$/.test(pixels) && pixels.split("x").sort().join() !== want.pixels.map(String).sort().join()) throw new Error(`The printer there has a ${pixels} screen, not the ${want.pixels.join(" × ")} of a ${p.preset}. Pick the right model first.`);
    }
    if (p.connection === "bambu-lan") {
      if (!p.serial) throw new Error("The serial number is needed");
      p.certFingerprint = await readFingerprint(p);
    }
    await connect(p).status();
  }
  record({ printer: p.id, what: old ? "Changed" : "Added", ok: true, detail: [p.preset, p.connection, p.host].filter(Boolean).join(", ") }, secrets(p));
  return changeConfig((c) => { c.printers = [...c.printers.filter((x) => x.id !== p.id), p]; }).printers;
}

export function checkMatch(job: SliceResult, p: PrinterConfig) {
  // Another nozzle size is fine if the printer says it is fitted, which checkLoaded looks at.
  if (!sameButNozzle(job.printer, p.preset)) throw new Error(`Job ${job.id} was sliced for "${job.printer}", but ${p.id} is a "${p.preset}". Slice it again for that printer.`);
}

const remoteName = (job: SliceResult, ext: string) => `${(isResin(job.printer) ? basename(job.gcode, ext) : basename(job.project, ".gcode.3mf")).replace(/[^\w.-]+/g, "_").slice(0, 40)}_${job.id}${ext}`; // printers may only know plain letters

/** Sends a job without starting it. */
export async function send(jobId: string, printerId: string): Promise<{ remote?: string; message: string }> {
  const job = getJob(jobId), p = findPrinter(printerId);
  checkMatch(job, p);
  if (p.connection === "bambu-connect") {
    await openBambuConnect(job.project, basename(job.project, ".gcode.3mf"));
    record({ printer: p.id, what: "Opened in Bambu Connect", ok: true, detail: basename(job.project) });
    return { message: "Opened in Bambu Connect on this computer. Pick the printer and start the print there." };
  }
  const plain = p.connection !== "bambu-lan", remote = await connect(p).upload(plain ? job.gcode : job.project, plain ? remoteName(job, extname(job.gcode)) : remoteName(job, ".gcode.3mf"));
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

/** The filament boxes of the other brands are matched on their own screens. */
const changer = (p: PrinterConfig) => !["bambu-lan", "bambu-connect", "prusalink"].includes(p.connection) && !p.preset.startsWith("Prusa");

/** Compares what the job needs with what the printer says it has. Printers that don't say are left to the person. */
export function checkLoaded(job: SliceResult, p: PrinterConfig, s: Status, slots?: (number | null)[]) {
  const stop = (why: string): never => { throw new Error(`${why} Nothing was started.`); };
  if (isResin(job.printer)) return;
  if (changer(p) && job.filaments.filter((f) => f.grams).length > 1) stop(`${p.id} can't be told from here which filament sits in which slot. Use Upload only, then start it on the printer and match the filaments there.`);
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

/** Refuses temperatures the printer isn't made for. Its firmware has limits as well. */
export function checkHeat(preset: string, { nozzle = 0, bed = 0 }: Heat) {
  const hottest = shipped(preset).maxTemp ?? 300, plate = bedMax(preset);
  if (!(nozzle >= 0 && nozzle <= hottest && bed >= 0 && bed <= plate)) throw new Error(`The nozzle can go from 0 to ${hottest} °C and the bed from 0 to ${plate} °C`);
}

/** Turns the heaters on or off while nothing is printing. Only call with heat after a person has confirmed. */
export async function heat(p: PrinterConfig, t: Heat): Promise<string> {
  if (t.nozzle === undefined && t.bed === undefined) throw new Error("Give a nozzle or bed temperature");
  checkHeat(p.preset, t);
  const c = connect(p);
  if (!c.heat) throw new Error("Temperatures can only be set on Bambu Lab printers in Developer Mode. Use the printer's screen.");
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
      try {
        if (!s.ready) throw new Error(`${p.id} is ${s.state}, so nothing was started`);
        checkLoaded(job, p, s, slots);
      } catch (e) { record({ printer: p.id, what: "Refused to start", ok: false, detail: (e as Error).message }, secrets(p)); throw e; }
    };
    await ready();
    const { remote } = await send(jobId, printerId);
    await ready(); // the upload can take minutes, and someone may have used the printer
    const failed = await c.start(remote!, { file: job.project, slots }).then(() => undefined, (e: Error) => e);
    watch(p);
    await new Promise((r) => setTimeout(r, Number(process.env.SLICEBRIDGE_SETTLE_MS ?? 4000)));
    const after = await c.status().catch(() => undefined);
    if (failed) { if (!after || after.ready) throw failed; return `${p.id} didn't confirm the start, but is now ${after.state}. Check its screen.`; }
    return after && !after.ready ? `${p.id} accepted the print and is ${after.state}.` : `${p.id} accepted the print, but hasn't reported starting yet. Check its screen.`;
  } finally {
    starting.delete(printerId);
  }
}
