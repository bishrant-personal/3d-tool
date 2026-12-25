// Moonraker, the web interface of Klipper printers: https://moonraker.readthedocs.io/en/latest/external_api/introduction/
// Anycubic's own firmware doesn't have it. Kobra printers get it from Rinkhals, a community add-on.
import type { PrinterConfig } from "./config.ts";
import { talk } from "./http.ts";
import type { Connection, Status } from "./printers.ts";

export class Moonraker implements Connection {
  private p: PrinterConfig;
  constructor(p: PrinterConfig) { this.p = p; }
  private ask(method: string, path: string, more: { file?: { path: string; name: string; fields: Record<string, string> }; timeout?: number; late?: string } = {}) {
    return talk(this.p, method, path, { port: 7125, headers: this.p.secret ? { "X-Api-Key": this.p.secret } : {}, ...more });
  }
  /** Klipper answers only when it is done, and can't break off heating: klipper.discourse.group/t/9433. Chat apps don't wait much longer than this. */
  private order(what: string) {
    return this.ask("POST", `/printer/print/${what}`, { timeout: Number(process.env.SLICEBRIDGE_ORDER_MS ?? 30_000), late: `${this.p.id} was told, but hasn't done it yet. While it heats up it can't do anything else, and does this afterwards. In an emergency, use the stop button on the printer or switch it off.` });
  }

  async status(): Promise<Status> {
    const { result } = await this.ask("GET", "/printer/objects/query?webhooks&print_stats&display_status&extruder&heater_bed&configfile=settings"), s = result?.status ?? {};
    if (!s.webhooks?.state) throw new Error(`${this.p.id} answered, but not like Moonraker. Check the address and the kind of connection.`);
    const klipper = s.webhooks.state, state = klipper === "ready" ? String(s.print_stats?.state ?? "unknown") : `Klipper ${klipper}`;
    const done = Number(s.display_status?.progress), spent = Number(s.print_stats?.print_duration);
    return {
      state, ready: ["standby", "complete", "cancelled", "error"].includes(state),
      nozzle: s.extruder?.temperature, nozzleTarget: s.extruder?.target, bed: s.heater_bed?.temperature, bedTarget: s.heater_bed?.target,
      progress: Number.isFinite(done) ? Math.round(done * 100) : undefined, secondsLeft: done > 0.02 && spent > 0 ? spent / done - spent : undefined,
      layer: s.print_stats?.info?.current_layer ?? undefined, layers: s.print_stats?.info?.total_layer ?? undefined,
      nozzleDiameter: Number(s.configfile?.settings?.extruder?.nozzle_diameter) || undefined,
      problem: (klipper === "ready" ? s.print_stats?.message : s.webhooks?.state_message)?.trim() || undefined,
    };
  }

  async upload(file: string, name: string): Promise<string> {
    const r = await this.ask("POST", "/server/files/upload", { file: { path: file, name, fields: { root: "gcodes", print: "false" } } });
    return r.item?.path ?? r.result?.item?.path ?? name;
  }
  async start(remote: string) { await this.order(`start?filename=${encodeURIComponent(remote)}`); }
  async pause() { await this.order("pause"); }
  async resume() { await this.order("resume"); }
  async stop() { await this.order("cancel"); }
}
