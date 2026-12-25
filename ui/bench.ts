/** Runs the Play tab's tests: in a worker, or a little at a time on the page where a worker isn't allowed. */
import { MATTER } from "../src/matter.ts";
import { trial, type Ask, type Model, type Outcome } from "../src/trials.ts";

/** src/play-worker.ts as text, put here by build.mjs. */
declare const PLAY_WORKER: string;
type Said = { ready?: true; part?: number; done?: Outcome; error?: string };

export class Bench {
  private worker?: Worker;
  private has?: Model;
  /** Some AI apps don't allow workers in what they show. */
  private barred = false;
  private stopNow?: () => void;
  /** How the last test ran, for tests of the panel. */
  ran: "worker" | "page" | "" = "";

  private start(): Promise<Worker | undefined> {
    if (this.worker || this.barred) return Promise.resolve(this.worker);
    return new Promise((found) => {
      let w: Worker | undefined;
      const end = (ok: boolean) => { clearTimeout(late); if (w) { w.onmessage = w.onerror = null; if (!ok) w.terminate(); } this.barred = !ok; found(this.worker = ok ? w : undefined); }, late = setTimeout(() => end(false), 8000);
      try {
        const url = URL.createObjectURL(new Blob([PLAY_WORKER], { type: "text/javascript" }));
        w = new Worker(url); w.onmessage = () => { URL.revokeObjectURL(url); end(true); }; w.onerror = (e) => { e.preventDefault(); URL.revokeObjectURL(url); end(false); };
      } catch { end(false); }
    });
  }
  /** Undefined if it was stopped. `told` hears how far it is, from 0 to 1. */
  async run(model: Model, ask: Ask, told: (part: number) => void): Promise<Outcome | undefined> {
    this.stop();
    let over = false, leave: () => void = () => {};
    this.stopNow = () => { over = true; leave(); };
    const w = await this.start();
    if (over) return;
    this.ran = w ? "worker" : "page";
    try {
      return await new Promise<Outcome | undefined>((done, failed) => {
        leave = () => { if (w) { w.terminate(); this.worker = this.has = undefined; } done(undefined); };
        if (w) {
          w.onmessage = ({ data }: { data: Said }) => { if (data.part !== undefined) told(data.part); else if (data.done) done(data.done); else if (data.error) failed(new Error(data.error)); };
          w.onerror = (e) => { e.preventDefault(); this.worker = this.has = undefined; failed(new Error("This test stopped unexpectedly. Try again.")); };
          w.postMessage({ ask, ...(this.has === model ? {} : { model }) }); this.has = model;
          return;
        }
        // Eight thousandths of a second at a time leaves room for the page to draw and to answer.
        const work = trial(model, ask, MATTER), turn = () => {
          if (over) return;
          if (document.hidden) return void setTimeout(turn, 300);
          try { for (const end = performance.now() + 8; ;) { const r = work.next(); if (r.done) return done(r.value); if (performance.now() > end) { told(r.value); break; } } }
          catch (e) { return failed(e as Error); }
          requestAnimationFrame(() => setTimeout(turn));
        };
        turn();
      });
    } finally { if (!over) this.stopNow = undefined; }
  }
  stop() { const s = this.stopNow; this.stopNow = undefined; s?.(); }
}
