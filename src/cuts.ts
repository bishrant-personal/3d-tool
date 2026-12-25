// Cut jobs: starting them, finding them again, and slicing every piece.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { dataDir } from "./config.ts";
import { loadMesh, placement, transform } from "./mesh.ts";
import { findModel, plainName, sliceable } from "./model.ts";
import { inTurn, profiles, within, type SliceRequest } from "./orca.ts";
import { isResin, resinRoom } from "./resins.ts";
import { beginAny } from "./slice.ts";
import { isRound } from "./plate.ts";
import { first } from "./profiles.ts";
import type { Connector } from "./joints.ts";
import { suggestFor, type Cut, type CutJob, type CutOptions } from "./split.ts";

const points = (v: unknown) => ([v].flat().filter(Boolean) as string[]).map((s) => s.split("x").map(Number));
/** Width and depth of the largest rectangle on the plate that stays off what the printer keeps for itself: a corner, strips along the sides, or a border drawn as two outlines. */
export function freePlate(area: number[][], closed: number[][] = []): number[] {
  if (area.length < 3) return [0, 0];
  const lines = [0, 1].map((k) => { const p = area.map((q) => q[k]), lo = Math.min(...p), hi = Math.max(...p); return [...new Set([lo, hi, ...closed.map((q) => q[k]).filter((c) => c > lo && c < hi)])].sort((a, b) => a - b); }), [xs, ys] = lines;
  if (closed.length < 3) {
    const whole = lines.map((l) => l.at(-1)! - l[0]);
    // A round plate takes the square that fits inside the circle.
    return isRound(area) ? whole.map((s) => s / Math.SQRT2) : whole;
  }
  const shut = xs.slice(1).map((x, i) => ys.slice(1).map((y, j) => {
    const cx = (x + xs[i]) / 2, cy = (y + ys[j]) / 2;
    return closed.filter(([ax, ay], n) => { const [bx, by] = closed[(n + 1) % closed.length]; return ay > cy !== by > cy && cx < ax + (cy - ay) / (by - ay) * (bx - ax); }).length % 2 > 0;
  }));
  let best = [0, 0];
  for (let i = 0; i < xs.length; i++) for (let k = i + 1; k < xs.length; k++) for (let j = 0; j < ys.length; j++) for (let l = j + 1; l < ys.length; l++) {
    const w = xs[k] - xs[i], d = ys[l] - ys[j];
    if (w * d > best[0] * best[1] && !shut.slice(i, k).some((c) => c.slice(j, l).some(Boolean))) best = [w, d];
  }
  return best;
}

/** Width, depth and height a piece may have, with room for a brim and away from spots the printer keeps for itself. */
export async function roomOf(printer: string): Promise<number[]> {
  if (isResin(printer)) return resinRoom(printer);
  const pr = await profiles(), m = pr.resolve(pr.vendorOf(printer), "machine", printer);
  const [w, d] = freePlate(points(m.printable_area), points(m.bed_exclude_area));
  // Printers with two nozzles can't reach the full width with both.
  const reach = ([m.extruder_printable_area].flat().filter(Boolean) as string[]).map((s) => freePlate(points(s.split(",")))[0]).filter(Boolean);
  return [Math.min(w, ...reach) - 10, d - 10, Number(first(m.printable_height)) - 2];
}

export type CutRequest = CutOptions & { model: string; printer: string; scale?: number; rotate?: number[] };
const running = new Map<string, Promise<Cut>>();
export type Progress = { /** 0 to 1 */ part: number; step: string };
/** How far each cut is, and what whoever asks has last been told. */
const news = new Map<string, { now: Progress; told?: Progress }>();
const dirOf = (id: string) => { if (!/^[a-z0-9]{8}$/.test(id)) throw new Error(`Bad cut id "${id}"`); return join(dataDir(), "cuts", id); };

export function beginCut(req: CutRequest): string {
  const id = randomBytes(4).toString("hex");
  news.set(id, { now: { part: 0, step: "Waiting for other work to finish" } });
  running.set(id, inTurn(() => cut(id, req)));
  running.get(id)!.catch(() => {}).finally(() => news.delete(id));
  return id;
}
export async function waitCut(id: string, ms: number): Promise<Cut | undefined> {
  const job = running.get(id);
  return job ? within(job, ms) : getCut(id);
}
/** The finished cut, or how far it is. While it moves this answers a few times a second; while nothing changes it waits up to `ms`. */
export async function nextCut(id: string, ms: number): Promise<{ cut: Cut | null; progress: Progress }> {
  const until = Date.now() + ms;
  for (let pause = 250; ; pause = 100) {
    const cut = await waitCut(id, pause);
    if (cut) return { cut, progress: { part: 1, step: "Done" } };
    const n = news.get(id);
    if (n && (n.now !== n.told || Date.now() >= until)) return { cut: null, progress: n.told = n.now };
  }
}
export function getCut(id: string): Cut {
  try { return JSON.parse(readFileSync(join(dirOf(id), "cut.json"), "utf8")); } catch { throw new Error(`No cut "${id}"`); }
}

type Placed = Pick<CutRequest, "model" | "printer" | "scale" | "rotate">;
async function placed({ model, printer, scale = 1, rotate = [0, 0, 0] }: Placed) {
  const path = findModel(model), room = await roomOf(printer), mesh = await loadMesh(await sliceable(path)), m = placement(rotate, scale);
  return { path, room, resin: isResin(printer), bodies: mesh.bodies.map((b) => transform(b, m)) };
}
/** Which kind of joint suits a part, in one sentence. */
export const suggestCut = async (q: Placed): Promise<{ connector: Connector; why: string }> => suggestFor(await placed(q));

async function cut(id: string, { model, printer, scale, rotate, ...options }: CutRequest): Promise<Cut> {
  const tell = (now: Progress) => { const n = news.get(id); if (n && now.part >= n.now.part) n.now = now; };
  tell({ part: 0, step: "Reading the model" });
  const { path, room, resin, bodies } = await placed({ model, printer, scale, rotate }), dir = dirOf(id);
  const job: CutJob = { dir, name: plainName(basename(path, extname(path)), 40) || "model", bodies, room, resin, options };
  const beside = join(import.meta.dirname, "cut-worker.js");
  const result = await new Promise<Omit<Cut, "id" | "model" | "printer">>((resolve, reject) => {
    const w = new Worker(existsSync(beside) ? beside : join(import.meta.dirname, "cut-worker.ts"), { workerData: job });
    w.on("message", (r) => { if (r.progress) return tell(r.progress); r.error ? reject(new Error(r.error)) : resolve(r.cut); w.terminate(); });
    w.once("error", (e) => reject(new Error(`Cutting failed: ${(e as Error).message}`)));
    w.once("exit", () => reject(new Error("Cutting stopped before it finished, probably for lack of memory")));
  });
  const done: Cut = { id, model: path, printer, ...result };
  writeFileSync(join(dir, "cut.json"), JSON.stringify(done));
  return done;
}

/** How many copies go on each plate, with room between them. */
export function platefuls(total: number, size?: number[], plate?: number[]): number[] {
  const most = plate && size ? Math.min(100, Math.max(1, Math.floor(plate[0] / (size[0] + 6)) * Math.floor(plate[1] / (size[1] + 6)))) : 100;
  return Array.from({ length: Math.ceil(total / most) }, (_, n) => Math.min(most, total - n * most));
}
/** One job for each piece and each kind of pin or key, with the settings it needs. More pins than one plate takes get more jobs, at the end. */
export function slicePieces(cut: Cut, base: Omit<SliceRequest, "model" | "printer">, only?: number[]) {
  const resin = isResin(cut.printer), walls = Math.max(4, Number(base.overrides?.wall_loops) || 0);
  // A screen is often much wider than it is deep, and pieces lie on their best side without regard to that.
  const room = resin ? resinRoom(cut.printer) : undefined;
  const turned = (size: number[]) => room && (size[0] > room[0] || size[1] > room[1]) && size[1] <= room[0] && size[0] <= room[1] ? { rotate: [0, 0, 90] as [number, number, number] } : {};
  const pieces = cut.pieces.filter((p) => !only || only.includes(p.id)).map((p) => ({
    label: `Piece ${p.id}`, piece: p.id as number | undefined,
    id: beginAny({ ...base, model: p.file, printer: cut.printer, orient: "keep", ...turned(p.size), overrides: resin ? base.overrides : { ...base.overrides, wall_loops: walls, ...(p.supports ? { enable_support: true, ...(p.fromPlate ? { support_on_build_plate_only: true } : {}) } : {}), ...(p.brim ? { brim_type: "outer_only", brim_width: 5 } : {}) } }),
  }));
  const plate = cut.room ?? room, more: typeof pieces = [];
  const loose = only ? [] : [...cut.dowels.map((d) => ({ label: `Dowels, ${d.diameter} mm${cut.dowels.some((x) => x !== d && x.diameter === d.diameter) ? `, ${d.length} mm long` : ""}`, file: d.file, count: d.count, size: [d.length, d.diameter] })), ...(cut.extras ?? []).flatMap((e) => e.file ? [{ label: e.name, file: e.file, count: e.count, size: e.size }] : [])].map(({ label, file, count, size }) => {
    // Two spares
    const loads = platefuls(count + 2, size, plate), jobs = loads.length;
    const start = (n: number) => ({ label: jobs > 1 ? `${label}, plate ${n + 1} of ${jobs}` : label, piece: undefined, id: beginAny({ ...base, model: file, printer: cut.printer, copies: loads[n], overrides: resin ? { ...base.overrides, hollowing_enable: "0" } : { ...base.overrides, sparse_infill_density: 100 } }) });
    for (let n = 1; n < jobs; n++) more.push(start(n));
    return start(0);
  });
  return [...pieces, ...loose, ...more];
}
