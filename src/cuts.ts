// Cut jobs: starting them, finding them again, and slicing every piece.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { dataDir } from "./config.ts";
import { loadMesh, placement, transform } from "./mesh.ts";
import { findModel, keepNewest, sliceable } from "./model.ts";
import { begin, inTurn, profiles, within, type SliceRequest } from "./orca.ts";
import { first } from "./profiles.ts";
import type { Cut, CutJob, CutOptions } from "./split.ts";

/** Width, depth and height a piece may have, with room for a brim and away from spots the printer keeps for itself. */
export async function roomOf(printer: string): Promise<number[]> {
  const pr = await profiles(), m = pr.resolve(pr.vendorOf(printer), "machine", printer);
  const span = (pts: unknown) => { const p = ([pts].flat().filter(Boolean) as string[]).map((s) => s.split("x").map(Number)); return p.length > 2 ? [0, 1].map((k) => Math.max(...p.map((q) => q[k])) - Math.min(...p.map((q) => q[k]))) : [0, 0]; };
  const [w, d] = span(m.printable_area), [xw, xd] = span(m.bed_exclude_area);
  // Printers with two nozzles can't reach the full width with both.
  const reach = ([m.extruder_printable_area].flat().filter(Boolean) as string[]).map((s) => span(s.split(","))[0]).filter(Boolean);
  const width = Math.min(w, ...reach), blocked = xw > 0 && xd > 0;
  const plate = blocked && (width - xw) * d > width * (d - xd) ? [width - xw, d] : [width, blocked ? d - xd : d];
  return [plate[0] - 10, plate[1] - 10, Number(first(m.printable_height)) - 2];
}

export type CutRequest = CutOptions & { model: string; printer: string; scale?: number; rotate?: number[] };
const running = new Map<string, Promise<Cut>>();
const dirOf = (id: string) => { if (!/^[a-z0-9]{8}$/.test(id)) throw new Error(`Bad cut id "${id}"`); return join(dataDir(), "cuts", id); };

export function beginCut(req: CutRequest): string {
  const id = randomBytes(4).toString("hex");
  running.set(id, inTurn(() => cut(id, req)));
  running.get(id)!.catch(() => {});
  return id;
}
export async function waitCut(id: string, ms: number): Promise<Cut | undefined> {
  const job = running.get(id);
  return job ? within(job, ms) : getCut(id);
}
export function getCut(id: string): Cut {
  try { return JSON.parse(readFileSync(join(dirOf(id), "cut.json"), "utf8")); } catch { throw new Error(`No cut "${id}"`); }
}

async function cut(id: string, { model, printer, scale = 1, rotate = [0, 0, 0], ...options }: CutRequest): Promise<Cut> {
  const path = findModel(model), room = await roomOf(printer), mesh = await loadMesh(await sliceable(path));
  const m = placement(rotate, scale), dir = dirOf(id);
  const job: CutJob = { dir, name: basename(path, extname(path)).replace(/[^\w.-]+/g, "_").slice(0, 40) || "model", bodies: mesh.bodies.map((b) => transform(b, m)), room, options };
  const beside = join(import.meta.dirname, "cut-worker.js");
  const result = await new Promise<Omit<Cut, "id" | "model" | "printer">>((resolve, reject) => {
    const w = new Worker(existsSync(beside) ? beside : join(import.meta.dirname, "cut-worker.ts"), { workerData: job });
    w.once("message", (r) => { r.error ? reject(new Error(r.error)) : resolve(r.cut); w.terminate(); });
    w.once("error", (e) => reject(new Error(`Cutting failed: ${(e as Error).message}`)));
    w.once("exit", () => reject(new Error("Cutting stopped before it finished, probably for lack of memory")));
  });
  const done: Cut = { id, model: path, printer, ...result };
  writeFileSync(join(dir, "cut.json"), JSON.stringify(done));
  keepNewest(join(dataDir(), "cuts"), 20, /^[a-z0-9]{8}$/);
  return done;
}

/** One job for each piece and each size of dowel, with the settings that piece needs. */
export function slicePieces(cut: Cut, base: Omit<SliceRequest, "model" | "printer">, only?: number[]) {
  const walls = Math.max(4, Number(base.overrides?.wall_loops) || 0);
  const pieces = cut.pieces.filter((p) => !only || only.includes(p.id)).map((p) => ({
    label: `Piece ${p.id}`, piece: p.id as number | undefined,
    id: begin({ ...base, model: p.file, printer: cut.printer, orient: "keep", overrides: { ...base.overrides, wall_loops: walls, ...(p.supports ? { enable_support: true } : {}), ...(p.brim ? { brim_type: "outer_only", brim_width: 5 } : {}) } }),
  }));
  const dowels = only ? [] : cut.dowels.map((d) => ({ label: `Dowels, ${d.diameter} mm`, piece: undefined, id: begin({ ...base, model: d.file, printer: cut.printer, copies: Math.min(100, d.count + 2), overrides: { ...base.overrides, sparse_infill_density: 100 } }) }));
  return [...pieces, ...dowels];
}
