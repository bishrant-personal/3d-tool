// Resin printers on ChiTu's network boards, Elegoo's among them, following the published SDCP 3.0 notes:
// https://github.com/cbd-tech/SDCP-Smart-Device-Control-Protocol-V3.0.0
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import type { PrinterConfig } from "./config.ts";
import { sdcpHello } from "./discover.ts";
import type { Connection, Status } from "./printers.ts";

const MACHINE = ["idle", "printing", "receiving a file", "testing exposure", "checking itself"];
const PRINT = ["idle", "homing", "lowering", "exposing", "lifting", "pausing", "paused", "stopping", "stopped", "finished", "checking the file"];
const TROUBLE = ["", "the file arrived damaged", "the file could not be read", "the file is for another screen resolution", "the file format is wrong", "the file is for another model"];
const REFUSED = ["", "it is busy", "it can't find the file", "the file arrived damaged", "the file could not be read", "the file is for another screen resolution", "it doesn't know the file format", "the file is for another model"];
const PIECE = 1024 * 1024;

export class Sdcp implements Connection {
  private p: PrinterConfig;
  constructor(p: PrinterConfig) { this.p = p; }
  private host() { return this.p.host!.includes(":") ? this.p.host! : `${this.p.host}:3030`; }

  /** Sends one command and waits for the message that `done` accepts. */
  private exchange<T>(cmd: number, data: object, done: (m: any, mine: boolean) => T | undefined): Promise<T> {
    const id = randomUUID().replaceAll("-", ""), board = this.p.serial ?? "";
    return new Promise<T>((resolve, reject) => {
      const ws = new WebSocket(`ws://${this.host()}/websocket`), timer = setTimeout(() => end(() => reject(new Error(`${this.p.id} did not answer`))), 15_000);
      const end = (f: () => void) => { clearTimeout(timer); f(); try { ws.close(); } catch { /* already closed */ } };
      ws.onerror = () => end(() => reject(new Error(`Could not reach ${this.p.id} at ${this.host()}`)));
      ws.onclose = () => end(() => reject(new Error(`${this.p.id} closed the connection. It may already have too many apps connected.`)));
      ws.onopen = () => ws.send(JSON.stringify({ Id: randomUUID().replaceAll("-", ""), Data: { Cmd: cmd, Data: data, RequestID: id, MainboardID: board, TimeStamp: Math.floor(Date.now() / 1000), From: 0 }, Topic: `sdcp/request/${board}` }));
      ws.onmessage = (e) => {
        let m: any;
        try { m = JSON.parse(String(e.data)); } catch { return; }
        if (!m || typeof m !== "object") return;
        try { const r = done(m, m.Data?.RequestID === id); if (r !== undefined) end(() => resolve(r)); } catch (x) { end(() => reject(x)); }
      };
    });
  }
  private command(cmd: number, data: object = {}) {
    return this.exchange(cmd, data, (m, mine) => {
      if (!mine) return undefined;
      const ack = Number(m.Data.Data?.Ack ?? NaN);
      if (Number.isNaN(ack)) throw new Error(`${this.p.id} gave an answer that couldn't be read`);
      if (ack) throw new Error(`${this.p.id} refused: ${REFUSED[ack] ?? `code ${ack}`}`);
      return true;
    });
  }

  /** What the printer says about itself: the files it takes and its screen. */
  about(): Promise<{ files: string[]; pixels: string }> {
    return this.exchange(1, {}, (m) => m.Attributes && { files: (m.Attributes.SupportFileType ?? []).map((x: string) => x.toLowerCase()), pixels: String(m.Attributes.Resolution ?? "") });
  }

  status(): Promise<Status> {
    return this.exchange(0, {}, (m) => {
      const s = m.Status;
      // Only a status it really gives may count as idle.
      if (s?.CurrentStatus === undefined || [s.CurrentStatus].flat().some((n) => !Number.isFinite(Number(n)))) return undefined;
      const now = [s.CurrentStatus].flat().map(Number).filter((n) => n), job = s.PrintInfo ?? {}, busy = now.length > 0, printing = now.includes(1), error = Number(job.ErrorNumber) || 0;
      return {
        state: printing ? PRINT[job.Status] ?? "printing" : busy ? MACHINE[now[0]] ?? `status ${now[0]}` : "idle", ready: !busy,
        ...(printing && job.TotalLayer ? { progress: Math.round(job.CurrentLayer / job.TotalLayer * 100), layer: job.CurrentLayer, layers: job.TotalLayer, secondsLeft: Math.max(0, (job.TotalTicks - job.CurrentTicks) / 1000) || undefined } : {}),
        problem: error ? TROUBLE[error] ?? `error ${error}` : undefined,
      };
    });
  }

  async upload(file: string, name: string): Promise<string> {
    const all = readFileSync(file), sum = createHash("md5").update(all).digest("hex"), id = randomUUID().replaceAll("-", "");
    for (let at = 0; at < all.length; at += PIECE) {
      const form = new FormData();
      for (const [k, v] of Object.entries({ "S-File-MD5": sum, Check: "1", Offset: String(at), Uuid: id, TotalSize: String(all.length) })) form.append(k, v);
      form.append("File", new Blob([all.subarray(at, at + PIECE)]), name);
      const r = await fetch(`http://${this.host()}/uploadFile/upload`, { method: "POST", body: form, signal: AbortSignal.timeout(60_000), redirect: "error" }).catch((e) => { throw new Error(`${this.p.id} stopped taking the file: ${(e.cause as Error)?.message ?? e.message}`); });
      const answer = (await r.json().catch(() => null) ?? {}) as { code?: string; messages?: { message?: unknown }[] };
      if (answer.code !== "000000") throw new Error(`${this.p.id} refused the file (${answer.messages?.[0]?.message ?? answer.code ?? `HTTP ${r.status}`})`);
    }
    // It checks the whole file before it is idle again.
    for (let i = 0; i < 60; i++) { const s = await this.status(); if (s.ready || !/receiving|checking/.test(s.state)) break; await new Promise((r) => setTimeout(r, 1000)); }
    return name;
  }
  async start(remote: string) { await this.command(128, { Filename: remote, StartLayer: 0 }); }
  async pause() { await this.command(129); }
  async stop() { await this.command(130); }
  async resume() { await this.command(131); }
}

/** The board's own number, which every message carries. */
export const boardOf = async (host: string) => (await sdcpHello(host.split(":")[0], 3000))[0]?.serial;
