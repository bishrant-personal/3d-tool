// Bambu Lab printers, two ways:
//  - Bambu Connect: Bambu's own app and documented link. The person picks the printer and presses print there.
//  - LAN Developer Mode: local MQTT and FTPS. Bambu doesn't support this; the messages follow the community's
//    OpenBambuAPI notes, so treat it as experimental.
import { createHash, X509Certificate } from "node:crypto";
import { createReadStream, readFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { connect as tlsConnect, type TLSSocket } from "node:tls";
import mqtt from "mqtt";
import { BAMBU_CA } from "./bambu-ca.ts";
import type { PrinterConfig } from "./config.ts";
import { quiet } from "./http.ts";
import { openUrl } from "./open.ts";
import type { Connection, Heat, Loaded, StartOptions, Status } from "./printers.ts";

export function bambuConnectUrl(file: string, name: string) {
  return `bambu-connect://import-file?path=${encodeURIComponent(file)}&name=${encodeURIComponent(name)}&version=1.0.0`;
}

export async function openBambuConnect(file: string, name: string): Promise<void> {
  await openUrl(bambuConnectUrl(file, name)).catch(() => { throw new Error(`Could not open Bambu Connect. Install it from Bambu Lab, or open this file in it yourself: ${file}`); });
}

type Tray = { id?: string; tray_type?: string; tray_color?: string };
const colorOf = (t: Tray) => /^[0-9a-f]{6}/i.test(t.tray_color ?? "") && t.tray_type ? `#${t.tray_color!.slice(0, 6).toUpperCase()}` : undefined;
/** Slots count on across AMS units, four each. An AMS HT holds one spool and keeps its own number, from 128. */
const slotOf = (unit: unknown, tray: unknown) => Number(unit) >= 128 ? Number(unit) : Number(unit) * 4 + Number(tray);
const hex = (n: unknown) => (Number(n) >>> 0).toString(16).toUpperCase().padStart(8, "0").replace(/(....)(....)/, "$1-$2");
/** Error codes in the form Bambu Lab's wiki lists them. */
const trouble = (r: Record<string, any>) => [...(Number(r.print_error) ? [`error ${hex(r.print_error)}`] : []), ...(Array.isArray(r.hms) ? r.hms : []).slice(0, 5).map((h: any) => `HMS ${hex(h.attr)}-${hex(h.code)}`)].join(", ") || undefined;
/** Filament the printer reports. */
function loadedFilament(r: Record<string, any>) {
  const out: Loaded[] = [];
  for (const unit of r.ams?.ams ?? []) for (const t of (unit.tray ?? []) as Tray[]) out.push({ slot: slotOf(unit.id, t.id), material: t.tray_type ?? "", color: colorOf(t) });
  if (r.vt_tray) out.push({ slot: "external", material: r.vt_tray.tray_type ?? "", color: colorOf(r.vt_tray) });
  return out.length ? out : undefined;
}

const fingerprint = (s: TLSSocket) => createHash("sha256").update(s.getPeerCertificate(true).raw ?? Buffer.alloc(0)).digest("hex");
const ports = () => ({ mqtt: Number(process.env.SLICEBRIDGE_BAMBU_MQTT_PORT ?? 8883), ftps: Number(process.env.SLICEBRIDGE_BAMBU_FTPS_PORT ?? 990) });

/**
 * Printers use certificates from Bambu's own CA with the serial number as the name, which the usual checks reject.
 * So check the serial, and the fingerprint recorded when the printer was added, before anything else is sent.
 * The signature is checked by hand when a printer is added, or another device could claim the serial and be given the access code.
 */
function secure(p: PrinterConfig, port: number, session?: Buffer): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    const s = tlsConnect({ host: p.host, port, servername: p.serial, rejectUnauthorized: false, session });
    const timer = setTimeout(() => s.destroy(new Error("timed out")), 10_000);
    s.once("error", (e) => { clearTimeout(timer); reject(new Error(`Could not reach ${p.id} at ${p.host}:${port}: ${e.message}`)); });
    s.once("secureConnect", () => {
      clearTimeout(timer);
      if (!s.isSessionReused()) {
        const cn = s.getPeerCertificate().subject?.CN;
        const problem = cn !== p.serial ? `its certificate is for "${cn}", not serial ${p.serial}`
          : p.certFingerprint && fingerprint(s) !== p.certFingerprint ? "its certificate changed since you added it. If you reset the printer or updated its firmware, add it again" : "";
        if (problem) { s.destroy(); return reject(new Error(`Refused to connect to ${p.id}: ${problem}.`)); }
      }
      resolve(s);
    });
  });
}

/** Whether Bambu Lab signed this certificate, directly or through one the printer sent along. */
function fromBambu(s: TLSSocket): boolean {
  const roots = (process.env.SLICEBRIDGE_BAMBU_CA ?? BAMBU_CA).match(/-----BEGIN[^]+?-----END CERTIFICATE-----/g)!.map((x) => new X509Certificate(x).publicKey);
  const good = (c: X509Certificate, key: X509Certificate["publicKey"]) => { try { return c.verify(key); } catch { return false; } };
  let c = s.getPeerCertificate(true);
  for (let i = 0; i < 4 && c?.raw; i++) {
    const own = new X509Certificate(c.raw), next = c.issuerCertificate;
    if (roots.some((k) => good(own, k))) return true;
    if (!next?.raw || next === c || !good(own, new X509Certificate(next.raw).publicKey)) return false;
    c = next;
  }
  return false;
}

/** Called once, when the person adds the printer. */
export async function readFingerprint(p: PrinterConfig): Promise<string> {
  const s = await secure({ ...p, certFingerprint: undefined }, ports().mqtt);
  const f = fingerprint(s), good = fromBambu(s);
  s.destroy();
  if (!good) throw new Error(`The device at ${p.host} has no certificate from Bambu Lab, so the access code was not sent. Check the address, or use Bambu Connect.`);
  return f;
}

export class BambuLan implements Connection {
  private p: PrinterConfig;
  constructor(p: PrinterConfig) {
    if (!p.certFingerprint) throw new Error(`Add ${p.id} again in the Printers tab, so its certificate can be recorded`);
    this.p = p;
  }

  /** Sends one command and waits for the report that `done` accepts. */
  private async exchange<T>(message: Record<string, Record<string, unknown>>, done: (report: Record<string, any>) => T | undefined, timeout = 15_000): Promise<T> {
    const socket = await secure(this.p, ports().mqtt);
    const topic = `device/${this.p.serial}`;
    const client = new mqtt.MqttClient(() => socket as never, { username: "bblp", password: this.p.secret, reconnectPeriod: 0, connectTimeout: 10_000, protocolVersion: 4, clientId: `slicebridge-${process.pid}-${Date.now() % 1e6}` });
    try {
      return await new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`${this.p.id} did not answer. Is Developer Mode on?`)), timeout);
        const end = (f: () => void) => { clearTimeout(timer); f(); };
        client.on("error", (e) => end(() => reject(new Error(`${this.p.id}: ${/not authorized|bad user/i.test(e.message) ? "wrong access code" : e.message}`))));
        client.on("close", () => end(() => reject(new Error(`${this.p.id} closed the connection. Check the access code and that Developer Mode is on.`))));
        client.on("message", (_t, data) => {
          let report;
          try { report = JSON.parse(data.toString()); } catch { return; }
          try { const r = done(report); if (r !== undefined) end(() => resolve(r)); } catch (e) { end(() => reject(e)); }
        });
        client.on("connect", () => client.subscribe(`${topic}/report`, (e) => e ? end(() => reject(e)) : client.publish(`${topic}/request`, JSON.stringify(message), { qos: 1 })));
      });
    } finally {
      client.end(true);
      socket.destroy();
    }
  }

  private command(command: string, extra: Record<string, unknown> = {}) {
    const sequence_id = String(Date.now() % 1e9);
    return this.exchange({ print: { sequence_id, command, param: "", ...extra } }, ({ print: r }) => {
      if (r?.command !== command || r.sequence_id !== undefined && String(r.sequence_id) !== sequence_id) return undefined;
      if (r.result && !/^success$/i.test(r.result)) throw new Error(`${this.p.id} refused "${command}": ${r.reason ?? r.result}`);
      return true;
    });
  }

  status(): Promise<Status> {
    // P1 and A1 printers normally send only what changed, so ask for everything.
    return this.exchange({ pushing: { sequence_id: "0", command: "pushall", version: 1, push_target: 1 } }, ({ print: r }) => r?.gcode_state === undefined ? undefined : {
      state: r.gcode_state, ready: ["IDLE", "FINISH", "FAILED"].includes(r.gcode_state),
      nozzle: r.nozzle_temper, nozzleTarget: r.nozzle_target_temper, bed: r.bed_temper, bedTarget: r.bed_target_temper,
      progress: r.mc_percent, secondsLeft: r.mc_remaining_time === undefined ? undefined : r.mc_remaining_time * 60, layer: r.layer_num, layers: r.total_layer_num,
      nozzleDiameter: Number(r.nozzle_diameter) || undefined, loaded: loadedFilament(r), problem: trouble(r),
    });
  }

  /** Implicit FTPS, just enough to store one file. */
  async upload(file: string, name: string): Promise<string> {
    const control = await secure(this.p, ports().ftps);
    let session: Buffer | undefined, data: TLSSocket | undefined;
    control.on("session", (s) => { session = s; });
    let buffer = "";
    const waiting: { resolve: (s: string) => void; reject: (e: Error) => void }[] = [], ready: string[] = [];
    const lost = (e?: Error) => { for (const w of waiting.splice(0)) w.reject(e ?? new Error(`${this.p.id} closed the file connection`)); };
    control.on("data", (d) => {
      buffer += d;
      for (let m; (m = /^(\d{3})(?: .*|-[\s\S]*?^\1 .*)\r?\n/m.exec(buffer)) && m.index === 0;) {
        buffer = buffer.slice(m[0].length);
        const w = waiting.shift();
        if (w) w.resolve(m[0].trim()); else ready.push(m[0].trim());
      }
    });
    control.on("error", lost);
    control.on("close", () => lost());
    const reply = () => new Promise<string>((resolve, reject) => {
      const r = ready.shift();
      if (r) return resolve(r);
      const timer = setTimeout(() => control.destroy(new Error(`${this.p.id} stopped answering during the upload`)), quiet());
      waiting.push({ resolve: (x) => { clearTimeout(timer); resolve(x); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    });
    const ask = async (line: string | null, ok: RegExp) => {
      if (line !== null) control.write(line + "\r\n");
      const r = await reply();
      if (!ok.test(r)) throw new Error(`${this.p.id} refused the upload: ${r}`);
      return r;
    };
    try {
      await ask(null, /^220/);
      await ask("USER bblp", /^(331|230)/);
      await ask(`PASS ${this.p.secret}`, /^230/);
      await ask("PBSZ 0", /^2/);
      await ask("PROT P", /^2/);
      await ask("TYPE I", /^2/);
      const m = /\((?:\d+,){4}(\d+),(\d+)\)/.exec(await ask("PASV", /^227/));
      if (!m) throw new Error(`${this.p.id} gave no data port`);
      control.write(`STOR ${name}\r\n`); // some servers only greet the data connection after STOR
      data = await secure(this.p, Number(m[1]) * 256 + Number(m[2]), session);
      await ask(null, /^1/);
      const line = data.on("error", () => {});
      // Only silence ends it, however slow the printer is.
      line.setTimeout(quiet(), () => line.destroy(new Error("it went quiet")));
      await pipeline(createReadStream(file), line).catch((e) => { throw new Error(`${this.p.id} stopped taking the file: ${e.message}`); });
      await ask(null, /^226|^250/);
      control.write("QUIT\r\n");
      return name;
    } finally {
      data?.destroy();
      control.destroy();
    }
  }

  async start(remote: string, o: StartOptions) {
    await this.command("project_file", {
      param: "Metadata/plate_1.gcode", project_id: "0", profile_id: "0", task_id: "0", subtask_id: "0", subtask_name: remote.replace(/\.gcode\.3mf$/, ""),
      url: `ftp:///${remote}`, md5: createHash("md5").update(readFileSync(o.file)).digest("hex"), timelapse: false, bed_type: "auto",
      bed_leveling: true, flow_cali: true, vibration_cali: true, layer_inspect: true,
      // In the order of the job's filaments, -1 for one it doesn't use: the order OrcaSlicer itself uses.
      use_ams: !!o.slots,
      ams_mapping: o.slots ? o.slots.map((n) => n ?? -1) : "",
      ...(o.slots ? { ams_mapping2: o.slots.map((n) => n === null ? { ams_id: 255, slot_id: 255 } : n >= 128 ? { ams_id: n, slot_id: 0 } : { ams_id: n >> 2, slot_id: n % 4 }) } : {}),
    });
  }
  async heat(t: Heat) {
    const line = [t.nozzle === undefined ? "" : `M104 S${t.nozzle}`, t.bed === undefined ? "" : `M140 S${t.bed}`].filter(Boolean).join("\n");
    await this.command("gcode_line", { param: `${line}\n` });
  }
  async pause() { await this.command("pause"); }
  async resume() { await this.command("resume"); }
  async stop() { await this.command("stop"); }
}
