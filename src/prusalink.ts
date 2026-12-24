// PrusaLink, following Prusa's published OpenAPI description (Prusa-Link-Web/spec/openapi.yaml).
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { PrinterConfig } from "./config.ts";
import type { Connection, Status } from "./printers.ts";

const md5 = (s: string) => createHash("md5").update(s).digest("hex");

export class PrusaLink implements Connection {
  private p: PrinterConfig;
  private nozzle?: number;
  constructor(p: PrinterConfig) { this.p = p; }

  private async request(method: string, path: string, headers: Record<string, string> = {}, body?: Buffer, timeout = 15_000): Promise<Response> {
    const url = `http://${this.p.host}${path}`;
    const send = async (auth?: string, data?: Buffer) => {
      try {
        return await fetch(url, { method, headers: { Accept: "application/json", ...headers, ...(auth ? { Authorization: auth } : {}) }, body: data as never, signal: AbortSignal.timeout(timeout), redirect: "error" });
      } catch (e) {
        throw new Error(`Could not reach ${this.p.id} at ${this.p.host}: ${((e as Error).cause as Error)?.message ?? (e as Error).message}`);
      }
    };
    // Ask for the challenge on a harmless read, so a large upload isn't sent twice.
    const probe = await fetch(`http://${this.p.host}/api/version`, { signal: AbortSignal.timeout(15_000), redirect: "error" }).catch((e) => {
      throw new Error(`Could not reach ${this.p.id} at ${this.p.host}: ${((e as Error).cause as Error)?.message ?? (e as Error).message}`);
    });
    await probe.body?.cancel();
    const challenge = probe.headers.get("www-authenticate") ?? "";
    const res = await send(/^digest/i.test(challenge) ? this.digest(challenge, method, path) : undefined, body);
    if (res.status === 401) throw new Error(`${this.p.id} refused the username or password`);
    if (res.status === 409) throw new Error(`${this.p.id} is busy or the file already exists (HTTP 409)`);
    if (!res.ok) throw new Error(`${this.p.id} answered HTTP ${res.status} to ${method} ${path}: ${(await res.text()).slice(0, 200)}`);
    return res;
  }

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
    this.nozzle ??= await this.request("GET", "/api/v1/info").then((r) => r.json()).then((i) => Number(i.nozzle_diameter) || 0, () => 0);
    const s = await (await this.request("GET", "/api/v1/status")).json() as { printer?: Record<string, never>; job?: Record<string, never> };
    const p = (s.printer ?? {}) as Record<string, number | string | undefined>, j = s.job as Record<string, number> | undefined;
    const state = String(p.state ?? "UNKNOWN");
    return {
      state, ready: ["IDLE", "READY", "FINISHED", "STOPPED"].includes(state),
      nozzle: p.temp_nozzle as number, nozzleTarget: p.target_nozzle as number, bed: p.temp_bed as number, bedTarget: p.target_bed as number,
      progress: j?.progress, secondsLeft: j?.time_remaining, jobId: j?.id, nozzleDiameter: this.nozzle || undefined,
    };
  }

  async upload(file: string, name: string): Promise<string> {
    const list = (await (await this.request("GET", "/api/v1/storage")).json()).storage_list as { path: string; available: boolean; read_only?: boolean; ro?: boolean }[];
    const s = list?.find((x) => x.available && !x.read_only && !x.ro);
    if (!s) throw new Error(`${this.p.id} has no writable storage. Is its USB drive in?`);
    const path = `/${s.path.replace(/^\/|\/$/g, "")}/${encodeURIComponent(name)}`;
    const data = readFileSync(file);
    await this.request("PUT", `/api/v1/files${path}`, { "Content-Type": "application/octet-stream", "Content-Length": String(data.length), "Print-After-Upload": "?0", Overwrite: "?1" }, data, 15 * 60_000);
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
