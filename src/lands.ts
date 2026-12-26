// Orders for land blocks: one thread each, and the finished files go in a folder in the library.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { dataDir } from "./config.ts";
import { circuit, CREDIT, LAND, type Order } from "./land.ts";
import type { LandDone, LandJob } from "./land-worker.ts";
import { addSet } from "./library.ts";
import { plainName } from "./model.ts";

type Running = { result: Promise<LandDone>; progress: string };
const running = new Map<string, Running>();
export type LandOrder = Order & { name?: string; plates?: boolean };
const titleOf = (o: LandOrder) => o.name?.trim() || (o.circuit ? circuit(o.circuit).name : o.land ? `Land at ${o.land.lat}, ${o.land.lon}` : `Land plates, fit ${o.fit ?? LAND.fit}`);

function start(o: LandOrder): Running {
  const { name: _n, plates = true, ...order } = o, title = titleOf(o), dir = join(dataDir(), "models");
  mkdirSync(dir, { recursive: true });
  const size = `${o.square ?? LAND.square} mm${o.squares ? `, ${o.squares.join(" by ")}` : ""}`, job: LandJob = { order, dir, slug: `land-${plainName(title, 40).toLowerCase().replaceAll("_", "-")}-${createHash("sha1").update(JSON.stringify(order)).digest("hex").slice(0, 6)}`, plates };
  const beside = join(import.meta.dirname, "land-worker.js"), run: Running = { progress: "Starting", result: undefined as never };
  run.result = new Promise<LandDone>((resolve, reject) => {
    const w = new Worker(existsSync(beside) ? beside : join(import.meta.dirname, "land-worker.ts"), { workerData: job });
    w.on("message", (r) => { if (r.progress) { run.progress = r.progress; return; } if (r.error) reject(new Error(r.error)); else { addSet(r.done.files, "Land blocks", `${title}, ${size}`); resolve(r.done); } w.terminate(); });
    w.once("error", (e) => reject(new Error(`The land could not be made: ${(e as Error).message}`)));
    w.once("exit", () => reject(new Error("Making the land stopped before it finished, probably for lack of memory")));
  });
  run.result.catch(() => {});
  return run;
}
/** The same order again waits for the one that is running. */
export async function orderLand(o: LandOrder, patience: number): Promise<{ done?: LandDone; progress: string }> {
  const key = JSON.stringify(o); if (o.circuit) circuit(o.circuit);
  let run = running.get(key);
  if (!run) { if (running.size >= 2) throw new Error("Two sets of land are being made already. Wait for one to finish"); running.set(key, run = start(o)); }
  let timer: NodeJS.Timeout | undefined;
  try { const done = await Promise.race([run.result, new Promise<undefined>((r) => { timer = setTimeout(() => r(undefined), patience); })]); if (done) running.delete(key); return { done, progress: run.progress }; }
  catch (e) { running.delete(key); throw e; }
  finally { clearTimeout(timer); }
}
export function landSummary(o: LandOrder, d: LandDone): string {
  const [c, r] = d.squares, total = c * r, lock = "Print the lock test in Land plates on the home page first: it shows which fit suits the printer. Two pits is the usual fit of 0.15; for one pit order again with fit 0.1, for three pits with 0.22. Only the plates change, the blocks, keys and studs stay.";
  if (!o.circuit && !o.land) return [`${titleOf(o)}: plates of ${d.square} mm with ${o.fit ?? LAND.fit} mm of room on each side of a lock. In the library under Land blocks.`, ...d.files.map((f) => `${f.name}: ${f.path}`), "Print plates in PETG or PLA with 4 walls, studs in PETG with 6 walls lying as they are. No supports.", lock].join("\n");
  return [
    `${titleOf(o)}: ${total} square${total === 1 ? "" : "s"} of ${d.square} mm, ${c} from west to east and ${r} from south to north, ${c * d.square} by ${r * d.square} mm together. In the library under Land blocks.`,
    `Scale 1 to ${d.scale.toLocaleString("en")}, heights ${d.steeper === 1 ? "true" : `drawn ${d.steeper} times steeper`}, tallest block ${d.tallest.toFixed(0)} mm.${d.track ? ` The track is ${d.track.length.toLocaleString("en")} m round and rises ${d.track.rise} m.` : ""} ${o.meets === false ? "The land is cut off where it ends, so it only joins more of the same." : "The outer edges come down to the common height, so any other set joins."}`,
    "Every block has its number underneath. Number 1 is the north-west corner, and they go on as one reads.",
    ...d.files.map((f) => `${f.name}: ${f.path}`),
    "Print plates in PETG or PLA with 4 walls, studs in PETG with 6 walls lying as they are, blocks with 8% infill. No supports.", lock,
    CREDIT.heights, ...(o.circuit ? [CREDIT.circuits] : []),
  ].join("\n");
}
