// PrusaLink, following Prusa's published OpenAPI description (Prusa-Link-Web/spec/openapi.yaml).
import { createHash, randomBytes } from "node:crypto";
import type { PrinterConfig } from "./config.ts";
import { get, parse, sendFile, type Answer } from "./http.ts";
import type { Connection, Status } from "./printers.ts";

const md5 = (s: string) => createHash("md5").update(s).digest("hex");

export class PrusaLink implements Connection {
  private p: PrinterConfig;
  private nozzle?: number;
  constructor(p: PrinterConfig) { this.p = p; }

  private async request(method: string, path: string, headers: Record<string, string> = {}, file?: string): Promise<Answer> {
    // Ask for the challenge on a harmless read, so a large upload isn't sent twice.
    const host = this.p.host!, challenge = (await get(this.p, host, "GET", "/api/version")).headers["www-authenticate"] ?? "";
    const all = { ...headers, ...(/^digest/i.test(challenge) ? { Authorization: this.digest(challenge, method, path) } : {}) };
    const res = file ? await sendFile(this.p, host, method, path, all, file) : await get(this.p, host, method, path, all);
    if (res.status === 401) throw new Error(`${this.p.id} refused the username or password`);
    if (res.status === 409) throw new Error(`${this.p.id} is busy or the file already exists (HTTP 409)`);
    if (res.status >= 300) throw new Error(`${this.p.id} answered HTTP ${res.status} to ${method} ${path}: ${res.text.slice(0, 200)}`);
    return res;
  }
  private async read(path: string) { return parse(this.p, (await this.request("GET", path)).text); }

  private digest(challenge: string, method: string, uri: string): string {
    const f = Object.fromEntries([...challenge.matchAll(/(\w+)=(?:"([^"]*)"|([^\s,]+))/g)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3]]));
    if (f.algorithm && f.algorithm.toUpperCase() !== "MD5") throw new Error(`Unsupported digest algorithm ${f.algorithm}`);
    const user = this.p.username || "maker", cnonce = randomBytes(8).toString("hex"), nc = "00000001";
    const ha1 = md5(`${user}:${f.realm}:${this.p.secret ?? ""}`), ha2 = md5(`${method}:${uri}`);
    const qop = f.qop?.split(",").map((x) => x.trim()).includes("auth");
    const response = md5(qop ? `${ha1}:${f.nonce}:${nc}:${cnonce}:auth:${ha2}` : `${ha1}:${f.nonce}:${ha2}`);
    return `Digest username="${user}", realm="${f.realm}", nonce="${f.nonce}", uri="${uri}", response="${response}"` +
      (qop ? `, qop=auth, nc=${nc}, cnonce="${cnonce}"` : "") + (f.opaque ? `, opaque="${f.opaque}"` : "");
  }

  async status(): Promise<Status> {
    // Older firmware has no nozzle to report, which is no reason to fail.
    this.nozzle ??= await this.read("/api/v1/info").then((i) => Number(i.nozzle_diameter) || 0, () => 0);
    const s = await this.read("/api/v1/status") as { printer?: Record<string, never>; job?: Record<string, never> };
    const p = (s.printer ?? {}) as Record<string, number | string | undefined>, j = s.job as Record<string, number> | undefined;
    if (!p.state) throw new Error(`${this.p.id} answered, but not like PrusaLink. Check the address and the kind of connection.`);
    const state = String(p.state);
    return {
      state, ready: ["IDLE", "READY", "FINISHED", "STOPPED"].includes(state),
      nozzle: p.temp_nozzle as number, nozzleTarget: p.target_nozzle as number, bed: p.temp_bed as number, bedTarget: p.target_bed as number,
      progress: j?.progress, secondsLeft: j?.time_remaining, jobId: j?.id, nozzleDiameter: this.nozzle || undefined,
      problem: ["ERROR", "ATTENTION"].includes(state) ? "It needs attention. Look at its screen." : undefined,
    };
  }

  async upload(file: string, name: string): Promise<string> {
    const list = (await this.read("/api/v1/storage")).storage_list as { path: string; available: boolean; read_only?: boolean; ro?: boolean }[];
    const s = Array.isArray(list) ? list.find((x) => x?.available && !x.read_only && !x.ro) : undefined;
    if (!s) throw new Error(`${this.p.id} has no writable storage. Is its USB drive in?`);
    const path = `/${s.path.replace(/^\/|\/$/g, "")}/${encodeURIComponent(name)}`;
    await this.request("PUT", `/api/v1/files${path}`, { "Content-Type": "application/octet-stream", "Print-After-Upload": "?0", Overwrite: "?1" }, file);
    return path;
  }

  async start(remote: string) { await this.request("POST", `/api/v1/files${remote}`); }

  private async job(): Promise<number> {
    const { jobId } = await this.status();
    if (jobId === undefined) throw new Error(`${this.p.id} has no print running`);
    return jobId;
  }
  async pause() { await this.request("PUT", `/api/v1/job/${await this.job()}/pause`); }
  async resume() { await this.request("PUT", `/api/v1/job/${await this.job()}/resume`); }
  async stop() { await this.request("DELETE", `/api/v1/job/${await this.job()}`); }
}
