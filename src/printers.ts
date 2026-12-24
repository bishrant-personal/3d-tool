import { basename } from "node:path";
import { BambuLan, openBambuConnect, readFingerprint } from "./bambu.ts";
import { findPrinter, loadConfig, saveConfig, type PrinterConfig } from "./config.ts";
import { getJob, profiles, type SliceResult } from "./orca.ts";
import { PrusaLink } from "./prusalink.ts";

export type Status = { state: string; ready: boolean; nozzle?: number; nozzleTarget?: number; bed?: number; bedTarget?: number; progress?: number; secondsLeft?: number; layer?: number; layers?: number; jobId?: number;
  nozzleDiameter?: number; loaded?: { slot: number | "external"; material: string }[] };
export type StartOptions = { file: string; amsSlot?: number };
export interface Connection {
  status(): Promise<Status>;
  upload(file: string, name: string): Promise<string>;
  start(remote: string, o: StartOptions): Promise<void>;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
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
  if (job.printer !== p.preset) throw new Error(`Job ${job.id} was sliced for "${job.printer}", but ${p.id} is a "${p.preset}". Slice it again for that printer.`);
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

/** Compares what the job needs with what the printer says it has. Printers that don't say are left to the person. */
export function checkLoaded(job: SliceResult, id: string, s: Status, amsSlot?: number) {
  if (s.nozzleDiameter && Math.abs(s.nozzleDiameter - job.nozzle) > 0.01) throw new Error(`${id} reports a ${s.nozzleDiameter} mm nozzle, but the job is for ${job.nozzle} mm. Nothing was sent.`);
  if (!s.loaded) return;
  const slot = s.loaded.find((x) => x.slot === (amsSlot ?? "external")), where = amsSlot === undefined ? "the external spool" : `AMS slot ${amsSlot + 1}`;
  if (amsSlot !== undefined && !slot?.material) throw new Error(`${where} on ${id} is empty or unknown. Nothing was sent.`);
  if (slot?.material && slot.material !== job.material) throw new Error(`${id} reports ${slot.material} in ${where}, but the job is for ${job.material}. Nothing was sent.`);
}

const starting = new Set<string>();
/** Uploads and starts. Only call after a person has confirmed. */
export async function sendAndStart(jobId: string, printerId: string, amsSlot?: number): Promise<string> {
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
      checkLoaded(job, p.id, s, amsSlot);
    };
    await ready();
    const { remote } = await send(jobId, printerId);
    await ready(); // the upload can take minutes, and someone may have used the printer
    await c.start(remote!, { file: job.project, amsSlot });
    await new Promise((r) => setTimeout(r, Number(process.env.SLICEBRIDGE_SETTLE_MS ?? 4000)));
    const after = await c.status().catch(() => undefined);
    return after && !after.ready ? `${p.id} accepted the print and is ${after.state}.` : `${p.id} accepted the print, but hasn't reported starting yet. Check its screen.`;
  } finally {
    starting.delete(printerId);
  }
}
