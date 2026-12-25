// OctoPrint, following https://docs.octoprint.org/en/master/api/
import type { PrinterConfig } from "./config.ts";
import { talk } from "./http.ts";
import type { Connection, Status } from "./printers.ts";

export class OctoPrint implements Connection {
  private p: PrinterConfig;
  constructor(p: PrinterConfig) { this.p = p; }
  private ask(method: string, path: string, body?: object, o: { file?: { path: string; name: string; fields: Record<string, string> }; allow?: number } = {}) {
    return talk(this.p, method, path, { port: 80, headers: { "X-Api-Key": this.p.secret ?? "", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body), ...o });
  }

  async status(): Promise<Status> {
    // 409 means OctoPrint is up but isn't connected to the printer.
    const [s, j] = await Promise.all([this.ask("GET", "/api/printer?exclude=sd", undefined, { allow: 409 }), this.ask("GET", "/api/job")]);
    if (!s) return { state: "Not connected to OctoPrint", ready: false };
    if (!s.state) throw new Error(`${this.p.id} answered, but not like OctoPrint. Check the address and the kind of connection.`);
    const f = s.state.flags ?? {}, t = s.temperature ?? {}, left = j.progress?.printTimeLeft, done = j.progress?.completion;
    return {
      state: String(s.state?.text ?? "Unknown"), ready: !!f.ready && !f.printing && !f.paused && !f.pausing && !f.cancelling && !f.error,
      nozzle: t.tool0?.actual, nozzleTarget: t.tool0?.target, bed: t.bed?.actual, bedTarget: t.bed?.target,
      progress: typeof done === "number" ? Math.round(done) : undefined, secondsLeft: typeof left === "number" ? left : undefined, problem: f.error || f.closedOrError ? String(s.state?.error || s.state?.text) : undefined,
    };
  }

  async upload(file: string, name: string): Promise<string> {
    const r = await this.ask("POST", "/api/files/local", undefined, { file: { path: file, name, fields: { select: "false", print: "false" } } });
    return r.files?.local?.path ?? name;
  }
  async start(remote: string) { await this.ask("POST", `/api/files/local/${remote.split("/").map(encodeURIComponent).join("/")}`, { command: "select", print: true }); }
  async pause() { await this.ask("POST", "/api/job", { command: "pause", action: "pause" }); }
  async resume() { await this.ask("POST", "/api/job", { command: "pause", action: "resume" }); }
  async stop() { await this.ask("POST", "/api/job", { command: "cancel" }); }
}
