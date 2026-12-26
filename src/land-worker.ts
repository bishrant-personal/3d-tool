// Shaping land takes a while and the geometry engine never gives memory back, so every set gets a thread of its own.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parentPort, workerData } from "node:worker_threads";
import { kit, LAND, makeLand, stlOf, type Order } from "./land.ts";
import { geometry } from "./solid.ts";

export type LandJob = { order: Order; dir: string; /** the start of every file name */ slug: string; /** plates and locks too */ plates: boolean };
export type LandDone = { files: { path: string; name: string; copies: number }[]; squares: [number, number]; square: number; scale: number; steeper: number; highest: number; tallest: number; track?: { length: number; rise: number } };
async function run({ order, dir, slug, plates }: LandJob): Promise<LandDone> {
  const files: LandDone["files"] = [], made: [string, Buffer][] = [], bare = !order.circuit && !order.land, S = order.square ?? LAND.square;
  if (bare && (S % LAND.grid || S < 100 || S > 400)) throw new Error("Land plates are 100, 150, 200, 250, 300, 350 or 400 mm square");
  // Without a place there is nothing to shape: only plates and locks, with the fit that was asked for.
  const s = bare ? { blocks: [], squares: order.squares ?? [1, 1] as [number, number], square: S, scale: 1, steeper: 1, highest: 0 } : await makeLand(order, (progress) => parentPort!.postMessage({ progress })), [C, R] = s.squares;
  const put = (part: string, name: string, stl: Buffer, copies = 1) => { const path = join(dir, `${slug}-${part}.stl`); made.push([path, stl]); files.push({ path, name: copies > 1 ? `${name}, print ${copies}` : name, copies }); };
  for (const b of s.blocks) { put(`${b.number}`, `Square ${b.number}`, stlOf(b.land)); if (b.road) put(`${b.number}-road`, `Road for square ${b.number}`, stlOf(b.road)); }
  if (plates || bare) {
    const k = kit(await geometry(), order.fit), n = s.square / LAND.grid, per = Math.min(2, n);
    put("plate", "Plate", stlOf(k.plate(s.square)), C * R); put("key", "Key", stlOf(k.key()), Math.max(1, ((C - 1) * R + (R - 1) * C) * per)); put("stud", "Stud", stlOf(k.stud()), C * R * 4); put("cap", "Edge cap, if you like", stlOf(k.cap()), 2 * (C + R) * n);
    if (bare) put("plain", "Plain block for your own scene", stlOf(k.locked(k.ground(S, () => LAND.ground, 10), S)));
  }
  // The library shows the newest first, so the first block is written last.
  for (const [path, stl] of made.reverse()) writeFileSync(path, stl);
  return { ...("track" in s && s.track ? { track: s.track } : {}), files, squares: s.squares, square: s.square, scale: s.scale, steeper: s.steeper, highest: s.highest, tallest: Math.max(LAND.ground, ...s.blocks.map((b) => b.land.boundingBox().max[2])) };
}
if (parentPort) run(workerData as LandJob).then((done) => parentPort!.postMessage({ done }), (e) => parentPort!.postMessage({ error: (e as Error).message }));
