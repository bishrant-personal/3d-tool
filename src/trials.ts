// The tests of the Play tab, one function each. The arithmetic behind them is in src/play.ts.
import { STANDS, STEP, Rigid, GRAVITY, GRIP, BEND, around, between, blocks, finer, evened, evenness, LENGTH, flip, heft, invert, mul, scaled, outline, pull, solve, stance, stressOf, times, used, volumesOf, type Blocks, type Body, type Even, type Heft, type Inside, type M3, type Stance, type V3, type Work } from "./play.ts";
import { cut, type Chunk, type Crack } from "./shards.ts";
import { dropped, released, type Drop, type Track } from "./fall.ts";
import { outer } from "./pile.ts";
import type { Matter } from "./matter.ts";
import { moves, type Moves } from "./moves.ts";

/** `points` has nine numbers for each triangle, in mm, the way the part is printed. `counts` is the number of triangles in each shell. */
export type Model = { points: Float32Array; counts: number[]; inner: Inside; matter: Matter; /** put together from parts that may overlap a little */ built?: boolean; /** how many cubes to use, for tests */ cubes?: number };
export type Where = "above" | "side" | "end";
export type Lands = "flat" | "edge" | "corner";
export type Ask = { stand: number } & ({ test: "load"; where: Where; kg: number } | { test: "drop"; lands: Lands; /** mm */ height: number } | { test: "tip" } | { test: "moves" });
/** A piece of a broken part. */
export type Shard = { /** part of the solid that broke, and not another one that came loose */ broke: boolean; points: Float32Array; /** how many triangles each closed solid in it has */ solids: number[]; /** the same solids before their triangles were split for the colours */ hard: Float32Array[]; /** per corner */ shell: Uint16Array; bend: Float32Array; heat: Float32Array; heft: Heft; corners: V3[] };
/** What a corner of the picture does: how far it moves in mm and how much of its strength it uses, at the full load of the test. The picture has smaller triangles than the file. */
type Shown = { points: Float32Array; counts: number[]; bend: Float32Array; heat: Float32Array };
export type Better = { how: "turn" | "walls" | "filament"; /** what the number becomes, and the low end of it for a drop */ to: number; from?: number; filament?: string };
export type Weak = { at: V3; between: boolean; /** MPa that it stands at the weakest place, pulled or bent the way it is there */ limit: number };
type Common = { stand: number; mass: number; thin: boolean; better?: Better };
export type Loaded = Common & Shown & { test: "load"; where: Where; kg: number; /** kg */ breaks: number; /** kg at which it tips over if nobody holds it */ tips?: number; /** mm at the load, or where it breaks */ sag: number; spot: V3; push: V3; weak: Weak; /** it bends so far that the numbers stop meaning much */ floppy: boolean; /** it bows out sideways before the plastic itself gives */ bows: boolean; shards?: Shard[]; /** how the pieces go, from the moment it breaks */ parts?: Track; many: boolean };
export type Dropped = Common & Shown & { test: "drop"; lands: Lands; height: number; /** mm: it cracks somewhere from the first to the second */ breaks: number; surely: number; /** N. It never gets above what breaks it. */ force: number; /** how it hangs before the fall */ turn: M3; heft: Heft; corners: V3[]; weak: Weak; shards?: Shard[]; fall: Drop; many: boolean };
export type Tipped = { test: "tip"; /** degrees of slope at which it starts to slide instead */ slides: number; stand: number; stance: Stance; heft: Heft; corners: V3[]; /** the outermost corners of its skin */ hull: Float32Array; /** a side it stands much better on */ steadier?: { stand: number; angle: number } };
export type Moved = { test: "moves"; stand: number } & Moves;
export type Outcome = Loaded | Dropped | Tipped | Moved | { test: "none"; why: string };

type Ready = { b: Blocks; /** cube by its place in the grid, for each solid */ find: Int32Array[]; mine: Uint8Array /** solid of each triangle */; /** the same in smaller triangles, for the picture */ fine: { points: Float32Array; counts: number[]; mine: Uint8Array }; heft: Heft; corners: V3[] };
const ready = new WeakMap<Float32Array, { key: string; made: Ready }>();
const middles = (b: Body, h: number) => { const at = new Float32Array(3 * b.cells.length); for (let e = 0; e < b.cells.length; e++) for (let k = 0; k < 3; k++) at[e * 3 + k] = b.at[b.nodes[8 * e] * 3 + k] + h / 2; return at; };
function* prepare(m: Model): Work<Ready> {
  const key = JSON.stringify([m.inner, m.matter.name]), had = ready.get(m.points);
  if (had?.key === key) return had.made;
  const b = yield* blocks(m.points, m.counts, m.inner, m.matter.density, m.cubes), total = b.n[0] * b.n[1] * b.n[2];
  const solid = (points: Float32Array, counts: number[]) => { const out = new Uint8Array(points.length / 9); let t = 0; counts.forEach((n, s) => { out.fill(b.of[s], t, t += n); }); return out; }, mine = solid(m.points, m.counts), small = finer(m.points, m.counts, 1.8 * b.size);
  const find = b.bodies.map((x) => { const f = new Int32Array(total).fill(-1); x.cells.forEach((c, e) => { f[c] = e; }); return f; });
  const made = { b, find, mine, fine: { points: small.points, counts: small.counts, mine: solid(small.points, small.counts) }, heft: heft(b.bodies.map((x) => ({ at: middles(x, b.size), mass: x.mass })), b.size), corners: outline(m.points) };
  ready.set(m.points, { key, made });
  return made;
}
/** What is kept of a model for the next test, and mustn't be given away with a result. */
export const kept = (m: Model): ArrayBufferLike[] => { const f = ready.get(m.points)?.made.fine; return f ? [f.points.buffer, f.mine.buffer] : []; };
/** The cube a point lies in, or the nearest one beside it that is on the wanted side of the cracks. */
function cubeAt(r: Ready, g: number, x: number, y: number, z: number, fits?: (e: number) => boolean): number {
  const { b: { n, low, size }, find } = r, f = find[g], p = [(x - low[0]) / size, (y - low[1]) / size, (z - low[2]) / size], c = p.map((v, k) => Math.max(0, Math.min(n[k] - 1, Math.floor(v)))), here = f[(c[2] * n[1] + c[1]) * n[0] + c[0]];
  if (here >= 0 && (!fits || fits(here))) return here;
  let best = -1, near = Infinity;
  for (let reach = 1; reach < 4 && best < 0; reach++) for (let k = Math.max(0, c[2] - reach); k <= Math.min(n[2] - 1, c[2] + reach); k++) for (let j = Math.max(0, c[1] - reach); j <= Math.min(n[1] - 1, c[1] + reach); j++) for (let i = Math.max(0, c[0] - reach); i <= Math.min(n[0] - 1, c[0] + reach); i++) {
    const e = f[(k * n[1] + j) * n[0] + i]; if (e < 0 || fits && !fits(e)) continue;
    const d = (i + 0.5 - p[0]) ** 2 + (j + 0.5 - p[1]) ** 2 + (k + 0.5 - p[2]) ** 2; if (d < near) { near = d; best = e; }
  }
  return best;
}
/** Values at the corners of the cubes, carried over to a point of the picture. */
function sample(r: Ready, g: number, e: number, p: ArrayLike<number>, o: number, moved: Float64Array, heat: Float32Array, bend: Float32Array, hot: Float32Array, to: number) {
  const b = r.b.bodies[g], h = r.b.size, a = b.nodes[8 * e] * 3, t = [0, 1, 2].map((k) => Math.max(0, Math.min(1, (p[o + k] - b.at[a + k]) / h)));
  let x = 0, y = 0, z = 0, q = 0;
  for (let c = 0; c < 8; c++) { const w = (c & 1 ? t[0] : 1 - t[0]) * (c & 2 ? t[1] : 1 - t[1]) * (c & 4 ? t[2] : 1 - t[2]), n = b.nodes[8 * e + c]; x += w * moved[n * 3]; y += w * moved[n * 3 + 1]; z += w * moved[n * 3 + 2]; q += w * heat[n]; }
  bend[to * 3] = x; bend[to * 3 + 1] = y; bend[to * 3 + 2] = z; hot[to] = q;
}
function* shown(r: Ready, g: number, moved: Float64Array, heat: Float32Array): Work<Shown> {
  const { points, counts, mine } = r.fine, n = points.length / 3, bend = new Float32Array(3 * n), hot = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & 8191) === 0) yield i / n;
    if (mine[Math.floor(i / 3)] !== g) continue;
    const e = cubeAt(r, g, points[i * 3], points[i * 3 + 1], points[i * 3 + 2]);
    if (e >= 0) sample(r, g, e, points, i * 3, moved, heat, bend, hot, i);
  }
  return { points, counts, bend, heat: hot };
}
/** The skin lies between the corners of the cubes, so the weakest place would look calmer on it than it is. This brings it to what was worked out for that place, and the rest along with it. */
function lift(view: Shown, heat: Float32Array, at: ArrayLike<number>, peak: number, near: number) {
  const { points: p, heat: hot } = view; let most = 0; for (let i = 0; i < hot.length; i++) if (hot[i] > most && Math.hypot(p[i * 3] - at[0], p[i * 3 + 1] - at[1], p[i * 3 + 2] - at[2]) < near) most = hot[i];
  const by = most > 0 ? Math.max(1, Math.min(2, peak / most)) : 1; for (const l of [hot, heat]) for (let i = 0; i < l.length; i++) l[i] *= by;
}

// ---- Cracks ----

/** Enough for where the next crack goes and for how much something helps. */
const ROUGH = 3e-3, MOST_CRACKS = 9;
/** Corners that count when looking for the weakest place: not the ones where the test itself takes hold. */
type Strain = { stress: Float32Array; weight: Float32Array; even: (up: number) => Even; /** each corner's own strength used under 1 N, evened out over the length the plastic breaks over */ use: (m: Matter, up: number, skip: (n: number) => boolean) => { most: Float32Array; between: Uint8Array } };
function strainOf(r: Ready, g: number, m: Matter, moved: Float64Array, stiff = r.b.bodies[g].stiff, torn = false): Strain {
  const b = r.b.bodies[g], s = stressOf(b, r.b.size, m, moved, stiff), had: Even[] = [];
  const even = (up: number) => had[up] ??= evenness(b, r.b, s, stiff, up);
  return { ...s, even, use: (x, up, skip) => { const { along, across, thick } = even(up), n = s.weight.length, most = new Float32Array(n), between = new Uint8Array(n); for (let i = 0; i < n; i++) if (s.weight[i]) { const u = used(s.stress, i * 6, x, up, along[i], across[i], torn); most[i] = u.most; between[i] = u.between ? 1 : 0; } return { most: evened(b, r.b, most, thick, stiff, skip), between }; } };
}
/** How much of its strength every corner uses under 1 N. */
const strains = (s: Strain, m: Matter, skip: (n: number) => boolean) => s.use(m, 2, skip).most;
function weakest(b: Body, s: Strain, m: Matter, skip: (n: number) => boolean, up = 2) {
  let most = 0, node = -1, between = false; const u = s.use(m, up, skip);
  for (let n = 0; n < s.weight.length; n++) { if (s.weight[n] < 0.3 || skip(n)) continue; if (u.most[n] > most) { most = u.most[n]; node = n; between = !!u.between[n]; } }
  return { most, node, between };
}
/** What the plastic stands at one place, in MPa, for the way it is pulled, bent or pressed there. */
function limitAt(s: Strain, m: Matter, { node, between }: { node: number; between: boolean }, torn = false): number {
  if (node < 0) return m.pull[0];
  const t = s.stress.subarray(node * 6, node * 6 + 6), { along, across } = s.even(2), u = used(t, 0, m, 2, along[node], across[node], torn).most, press = Math.sqrt(((t[0] - t[1]) ** 2 + (t[1] - t[2]) ** 2 + (t[2] - t[0]) ** 2) / 2 + 3 * (t[3] ** 2 + t[4] ** 2 + t[5] ** 2)), pulled = pull(t).most;
  return !(u > 0) ? m.pull[0] : between ? Math.hypot(Math.max(0, t[2]), Math.hypot(t[4], t[5]) * Math.sqrt(3)) / u : !torn && press / m.bend[0] > 0.999 * u ? m.bend[0] : pulled / u;
}
/** Cuts straight through the solid at its weakest place, across the pull. Cubes on either side let go of each other; a crack stays in the limb it began in. */
function split(r: Ready, g: number, c: Crack, cut: Set<number>, all = false) {
  const { b: { n, size }, find } = r, b = r.b.bodies[g], f = find[g], step = [1, n[0], n[0] * n[1]], count = b.cells.length;
  const side = (e: number) => { let d = 0; for (let k = 0; k < 3; k++) d += (b.at[b.nodes[8 * e] * 3 + k] + size / 2 - c.at[k]) * c.way[k]; return d > 0; };
  const pairs = new Map<number, number[]>(), put = (e: number, p: number) => { const l = pairs.get(e); if (l) l.push(p); else pairs.set(e, [p]); };
  for (let e = 0; e < count; e++) for (let k = 0; k < 3; k++) { const cell = b.cells[e]; if (Math.floor(cell / step[k]) % n[k] === n[k] - 1) continue; const o = f[cell + step[k]]; if (o >= 0 && side(e) !== side(o)) { put(e, e * 3 + k); put(o, e * 3 + k); } }
  if (all) { for (const l of pairs.values()) for (const p of l) cut.add(p); return true; }
  let start = -1, near = Infinity;
  for (const e of pairs.keys()) { let d = 0; for (let k = 0; k < 3; k++) d += (b.at[b.nodes[8 * e] * 3 + k] + size / 2 - c.at[k]) ** 2; if (d < near) { near = d; start = e; } }
  if (start < 0) return false;
  const queue = [start], seen = new Set(queue), before = cut.size;
  while (queue.length) {
    const e = queue.pop()!, cell = b.cells[e], x = cell % n[0], y = Math.floor(cell / n[0]) % n[1], z = Math.floor(cell / step[2]);
    for (const p of pairs.get(e)!) cut.add(p);
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { if (x + i < 0 || x + i >= n[0] || y + j < 0 || y + j >= n[1] || z + k < 0 || z + k >= n[2] || Math.abs(i) + Math.abs(j) + Math.abs(k) > 2) continue; const o = f[cell + i + j * step[1] + k * step[2]]; if (o >= 0 && pairs.has(o) && !seen.has(o)) { seen.add(o); queue.push(o); } }
  }
  return cut.size > before;
}
/** Which piece each cube is in once the cracks are through. Crumbs stay with the largest. */
function apart(r: Ready, g: number, cut: Set<number>): { of: Int32Array; many: number } {
  const { b: { n }, find } = r, b = r.b.bodies[g], f = find[g], step = [1, n[0], n[0] * n[1]], count = b.cells.length, of = new Int32Array(count).fill(-1), size: number[] = [];
  for (let s = 0; s < count; s++) {
    if (of[s] >= 0) continue;
    const me = size.length, queue = [s]; of[s] = me; size.push(0);
    while (queue.length) {
      const e = queue.pop()!, cell = b.cells[e]; size[me] += b.mass[e];
      for (let k = 0; k < 3; k++) {
        const place = Math.floor(cell / step[k]) % n[k];
        if (place < n[k] - 1) { const o = f[cell + step[k]]; if (o >= 0 && of[o] < 0 && !cut.has(e * 3 + k)) { of[o] = me; queue.push(o); } }
        if (place > 0) { const o = f[cell - step[k]]; if (o >= 0 && of[o] < 0 && !cut.has(o * 3 + k)) { of[o] = me; queue.push(o); } }
      }
    }
  }
  const all = size.reduce((a, v) => a + v, 0), order = size.map((v, i) => ({ v, i })).sort((a, c) => c.v - a.v), big = order.filter((x, i) => i < 10 && x.v > 0.01 * all), to = new Map(big.map((x, i) => [x.i, i]));
  for (let e = 0; e < count; e++) of[e] = to.get(of[e]) ?? 0;
  return { of, many: big.length };
}
/** Cracks the solid, looks where it is weakest now, and goes on until something comes off. */
function* shatter(r: Ready, m: Model, g: number, force: Float64Array, held: Uint8Array, first: { at: V3; way: V3 }, moved: Float64Array, skip: (n: number) => boolean, enough: (of: Int32Array) => boolean, torn = false): Work<{ of: Int32Array; many: number; cracks: Crack[] }> {
  const b = r.b.bodies[g], cut = new Set<number>(), cracks: Crack[] = [first], stiff = b.stiff.slice();
  let now = first, last = moved;
  for (let q = 0; ; q++) {
    split(r, g, now, cut);
    const state = apart(r, g, cut);
    if (state.many > 1 && enough(state.of)) return { ...state, cracks };
    // It hangs on in too many places to follow: the first crack goes through all of it.
    if (q === MOST_CRACKS - 1) { const whole = new Set<number>(); split(r, g, first, whole, true); return { ...apart(r, g, whole), cracks: [first] }; }
    // Cubes the crack went through no longer carry anything.
    for (const p of cut) stiff[Math.floor(p / 3)] = 0;
    const s = yield* scaled(solve(b, r.b, m.matter, force, held, stiff, last, ROUGH), q / MOST_CRACKS, (q + 1) / MOST_CRACKS), next = strainOf(r, g, m.matter, last = s.moved, stiff, torn), w = weakest(b, next, m.matter, skip);
    if (w.node < 0 || !(w.most > 0)) return { ...state, cracks };
    cracks.push(now = crackAt(b, next.stress, w));
  }
}
const crackAt = (b: Body, stress: Float32Array, w: { node: number; between: boolean }): Crack => ({ at: [0, 1, 2].map((k) => b.at[w.node * 3 + k]) as V3, way: w.between ? [0, 0, 1] : pull(stress, w.node * 6).along });

/** A plane that runs exactly along a face can't be cut. It is moved by a hair, to where it has no corner on it. */
function beside(p: Float32Array, { at, way }: Crack): Crack {
  for (let q = 0; ; q++) { const by = 0.0113 * q * (q % 2 ? 1 : -1), to = at.map((v, k) => v + way[k] * by) as V3; let least = Infinity; for (let i = 0; i < p.length; i += 3) least = Math.min(least, Math.abs((p[i] - to[0]) * way[0] + (p[i + 1] - to[1]) * way[1] + (p[i + 2] - to[2]) * way[2])); if (least > 5e-4 / (1 + q) || q === 12) return { at: to, way }; }
}
/** Cuts the picture along the cracks and sorts it into the pieces, each closed where it broke. Other solids of the model stay whole and become pieces of their own. */
function* shards(r: Ready, { points: skin, counts }: Model, g: number, { of, many, cracks: exact }: { of: Int32Array; many: number; cracks: Crack[] }, moved: Float64Array, heat: Float32Array): Work<Shard[]> {
  const b = r.b.bodies[g], h = r.b.size, { mine } = r, others = r.b.bodies.map((_, i) => i).filter((i) => i !== g), total = many + others.length, out: { hard: Float32Array; shell: number; fine: Float32Array }[][] = Array.from({ length: total }, () => []), cracks = exact.map((c) => beside(skin, c)), most = Math.max(1.8 * h, Math.sqrt(2.3 * volumesOf(skin, counts).area / 60_000));
  const ready = (c: Chunk) => { const hard = Float32Array.from(c.points); return { hard, shell: c.shell, fine: finer(hard, [hard.length / 9], most).points }; };
  const sides = Array.from({ length: b.cells.length }, (_, e) => { const a = b.nodes[8 * e] * 3; return cracks.reduce((s, k, i) => s | ([0, 1, 2].reduce((v, x) => v + (b.at[a + x] + h / 2 - k.at[x]) * k.way[x], 0) > 0 ? 1 << i : 0), 0); });
  // A piece that has cubes but no surface of its own goes with the piece that has it.
  const goes = Int32Array.from({ length: many }, (_, i) => i), votes: { chunk: typeof out[number][number]; n: number[] }[] = []; let o = 0;
  for (const [shell, n] of counts.entries()) {
    yield 0.5 * shell / counts.length;
    if (mine[o / 9] !== g) { out[many + others.indexOf(mine[o / 9])].push(...cut(skin, o, o += n * 9, shell, []).map(ready)); continue; }
    for (const c of cut(skin, o, o += n * 9, shell, cracks)) {
      const chunk = ready(c), p = chunk.fine, n = new Array<number>(many).fill(0), by = Math.max(1, Math.floor(p.length / 9 / 400));
      for (let t = 0; t < p.length; t += 9 * by) { const e = cubeAt(r, g, (p[t] + p[t + 3] + p[t + 6]) / 3, (p[t + 1] + p[t + 4] + p[t + 7]) / 3, (p[t + 2] + p[t + 5] + p[t + 8]) / 3, (e) => sides[e] === c.mask); if (e >= 0) n[of[e]]++; }
      votes.push({ chunk, n });
    }
  }
  for (const { chunk, n } of votes) out[n.indexOf(Math.max(...n))].push(chunk);
  for (let i = 0; i < many; i++) if (!out[i].length) { const v = votes.reduce((x, y) => y.n[i] > x.n[i] ? y : x); goes[i] = v.n.indexOf(Math.max(...v.n)); }
  const at = middles(b, h), made: Shard[] = [], own = (e: number) => goes[of[e]];
  for (const [i, chunks] of out.entries()) {
    if (!chunks.length) continue;
    const solids = chunks.map((c) => c.fine.length / 9), n = 3 * solids.reduce((a, v) => a + v, 0), points = new Float32Array(3 * n), bend = new Float32Array(3 * n), hot = new Float32Array(n), shell = new Uint16Array(n);
    let k = 0; chunks.forEach((c, q) => { points.set(c.fine, 3 * k); shell.fill(c.shell, k, k += solids[q] * 3); });
    let h2: Heft;
    if (i < many) {
      for (let k = 0; k < n; k++) { const e = cubeAt(r, g, points[k * 3], points[k * 3 + 1], points[k * 3 + 2], (e) => own(e) === i); if (e >= 0) sample(r, g, e, points, k * 3, moved, heat, bend, hot, k); }
      const list = [...of.keys()].filter((e) => own(e) === i);
      h2 = heft([{ at: list.flatMap((e) => [at[e * 3], at[e * 3 + 1], at[e * 3 + 2]]), mass: list.map((e) => b.mass[e]) }], h);
    } else { const x = r.b.bodies[others[i - many]]; h2 = heft([{ at: middles(x, h), mass: x.mass }], h); }
    made.push({ broke: i < many, points, solids, hard: chunks.map((c) => c.hard), shell, bend, heat: hot, heft: h2, corners: outline(points, 60) });
    yield 0.5 + 0.5 * i / total;
  }
  return made;
}

// ---- What would help ----

/** Other filaments by how much they change the outcome, the common ones only. */
const COMMON = ["PLA", "PETG", "ASA", "PC"];
function* helped(r: Ready, m: Model, g: number, force: Float64Array, held: Uint8Array, moved: Float64Array, s: Strain, skip: (n: number) => boolean, now: number, all: Record<string, Matter>, fall?: Fall): Work<Better | undefined> {
  const b = r.b.bodies[g], base = weakest(b, s, m.matter, skip), gain = (u: number, give = 1, x = m.matter, more = false) => fall ? fall.from(1 / u, give, x, more) / now : base.most / u, found: Better[] = [];
  // Standing another way on the plate leaves the same stress, but layers that run another way through it.
  if (!m.matter.resin) { const best = Math.min(...[0, 1].map((k) => weakest(b, s, m.matter, skip, k).most)); if (base.between && gain(best) > 1.12) found.push({ how: "turn", to: now * gain(best) }); }
  if (m.inner.fill < 0.995 && b.more.some((v, i) => v > b.stiff[i] * 1.08)) {
    const x = yield* solve(b, r.b, m.matter, force, held, b.more, moved, ROUGH), t = strainOf(r, g, m.matter, x.moved, b.more, !!fall), u = weakest(b, t, m.matter, skip).most;
    let work = 0, was = 0; for (let i = 0; i < force.length; i++) { work += force[i] * x.moved[i]; was += force[i] * moved[i]; }
    // A stiffer and heavier part stops sooner, so the same fall pushes harder on it.
    found.push({ how: "walls", to: now * gain(u, work / was, m.matter, true) });
  }
  if (!m.matter.resin && !m.matter.rubbery) for (const name of COMMON) {
    const x = all[name]; if (name === m.matter.name) continue;
    const u = weakest(b, s, x, skip).most;
    found.push({ how: "filament", to: now * gain(u, m.matter.stiff[0] / x.stiff[0], x), filament: name });
  }
  const top = (how: Better["how"]) => found.filter((f) => f.how === how).sort((a, c) => c.to - a.to)[0], strong = (f?: Better) => f && f.to > now * 1.25 ? f : undefined, turn = top("turn"), walls = top("walls"), other = top("filament");
  // The cheapest help first, unless another gives half as much again.
  const pick = [strong(turn), strong(walls), strong(other)].filter((x): x is Better => !!x);
  return pick.reduce<Better | undefined>((a, x) => !a || x.to > a.to * 1.5 ? x : a, undefined);
}

// ---- The tests ----

const turned = (p: ArrayLike<number>, t: M3) => { const out = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { const [x, y, z] = [p[i], p[i + 1], p[i + 2]]; out[i] = t[0] * x + t[1] * y + t[2] * z; out[i + 1] = t[3] * x + t[4] * y + t[5] * z; out[i + 2] = t[6] * x + t[7] * y + t[8] * z; } return out; };
/** How far outside a turning-left outline a point is; negative inside. */
function outside(foot: number[][], x: number, y: number): { by: number; way: number[]; edge: number[] } {
  let by = -Infinity, way = [1, 0], edge = foot[0];
  foot.forEach((a, i) => { const b = foot[(i + 1) % foot.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) return; const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], d = n[0] * (x - a[0]) + n[1] * (y - a[1]); if (d > by) { by = d; way = n; edge = a; } });
  return { by, way, edge };
}

function* load(m: Model, ask: Extract<Ask, { test: "load" }>, all: Record<string, Matter>): Work<Outcome> {
  const r = yield* scaled(prepare(m), 0, 0.2), h = r.b.size, t = STANDS[ask.stand].turn, back = flip(t), seen = turned(m.points, t), mid = mul(t, r.heft.middle), stood = stance(seen, mid, r.corners.map((c) => mul(t, c)));
  let low = Infinity, tall = -Infinity; const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < seen.length; i += 3) { low = Math.min(low, seen[i + 2]); tall = Math.max(tall, seen[i + 2]); for (const k of [0, 1]) { lo[k] = Math.min(lo[k], seen[i + k]); hi[k] = Math.max(hi[k], seen[i + k]); } }
  const span = Math.max(tall - low, hi[0] - lo[0], hi[1] - lo[1]), corners = r.b.bodies.map((b) => turned(b.at, t));
  // Where it takes hold: the highest place nearest the middle, the top of a side, or what reaches out furthest.
  const thin = hi[0] - lo[0] <= hi[1] - lo[1] ? 0 : 1;
  let g = 0, spot: V3 | undefined, best = Infinity;
  corners.forEach((c, i) => { for (let n = 0; n < c.length; n += 3) {
    const over = ask.where === "end" ? stood.foot.length > 2 ? outside(stood.foot, c[n], c[n + 1]).by : Math.hypot(c[n] - mid[0], c[n + 1] - mid[1]) : 0;
    if (ask.where === "above" && c[n + 2] < tall - 0.8 * h || ask.where === "side" && c[n + 2] < low + 0.8 * (tall - low) || ask.where === "end" && (over < Math.max(0.08 * span, 1.5 * h) || c[n + 2] < low + 1.5 * h)) continue;
    const score = ask.where === "above" ? Math.hypot(c[n] - mid[0], c[n + 1] - mid[1]) : ask.where === "side" ? c[n + thin] * 10 + Math.abs(c[n + 1 - thin] - mid[1 - thin]) - c[n + 2] : -over * 10 - c[n + 2];
    if (score < best) { best = score; g = i; spot = [c[n], c[n + 1], c[n + 2]]; }
  } });
  if (!spot) return { test: "none", why: "Nothing sticks out past its foot this way up." };
  const b = r.b.bodies[g], c = corners[g], n = c.length / 3, push: V3 = ask.where === "side" ? thin ? [0, 1, 0] : [1, 0, 0] : [0, 0, -1], along = mul(back, push), force = new Float64Array(3 * n), held = new Uint8Array(3 * n), wide = Math.max(1.05 * h, 0.05 * span);
  let floor = Infinity; for (let i = 2; i < c.length; i += 3) floor = Math.min(floor, c[i]);
  const patch: number[] = [], near = (i: number, by: number) => Math.hypot(c[i * 3] - spot![0], c[i * 3 + 1] - spot![1], c[i * 3 + 2] - spot![2]) < by;
  for (let i = 0; i < n; i++) { if (c[i * 3 + 2] < floor + 0.3 * h) held.fill(1, i * 3, i * 3 + 3); else if (near(i, wide) && (ask.where === "side" ? c[i * 3 + thin] < spot[thin] + 0.6 * h : c[i * 3 + 2] > spot[2] - 0.6 * h)) patch.push(i); }
  if (!patch.length) return { test: "none", why: "It is too flat this way up to press on." };
  for (const i of patch) for (let k = 0; k < 3; k++) force[i * 3 + k] = along[k] / patch.length;
  const s = yield* scaled(solve(b, r.b, m.matter, force, held), 0.2, 0.6), strain0 = strainOf(r, g, m.matter, s.moved), skip = (i: number) => near(i, wide + 1.6 * h) || c[i * 3 + 2] < floor + 1.1 * h;
  let strain = strain0, w = weakest(b, strain, m.matter, skip), over = skip;
  if (w.node < 0) w = weakest(b, strain, m.matter, over = (i) => near(i, wide + 0.1));
  if (w.node < 0) w = weakest(b, strain, m.matter, over = () => false);
  // Something slender bows out sideways before the plastic itself gives.
  const bow = ask.where === "above" ? yield* scaled(bowing(r, m, g, held, patch, strain, back, 1 / w.most), 0.6, 0.65) : undefined, bows = !!bow && bow.at * w.most < 1, breaks = (bows ? bow!.at : 1 / w.most) / GRAVITY;
  let newtons = Math.min(ask.kg, breaks) * GRAVITY, bent = s.moved, pushed = force, sag = 0;
  if (bows && ask.kg >= breaks) { bent = bow!.moved; pushed = bow!.force; strain = strainOf(r, g, m.matter, bent); w = weakest(b, strain, m.matter, over); newtons = 1 / w.most; }
  for (const i of patch) sag += (pushed === force ? s.moved[i * 3] * along[0] + s.moved[i * 3 + 1] * along[1] + s.moved[i * 3 + 2] * along[2] : Math.hypot(bent[i * 3], bent[i * 3 + 1], bent[i * 3 + 2])) / patch.length * newtons;
  const moved = bent.map((v) => v * newtons), heat = strains(strain, m.matter, over).map((v) => v * newtons);
  let tips: number | undefined;
  if (stood.foot.length > 2 && stood.stands) for (const [i, a] of stood.foot.entries()) {
    const e = stood.foot[(i + 1) % stood.foot.length], l = Math.hypot(e[0] - a[0], e[1] - a[1]); if (l < 1e-6) continue;
    const q = [(e[1] - a[1]) / l, (a[0] - e[0]) / l], own = q[0] * (a[0] - mid[0]) + q[1] * (a[1] - mid[1]), arm = ask.where === "side" ? (push[0] * q[0] + push[1] * q[1]) * (spot[2] - low) : q[0] * (spot[0] - a[0]) + q[1] * (spot[1] - a[1]);
    if (arm > 1e-3) tips = Math.min(tips ?? Infinity, r.heft.mass * own / arm);
  }
  const view = yield* scaled(shown(r, g, moved, heat), 0.65, 0.7), first = crackAt(b, strain.stress, w); lift(view, heat, first.at, w.most * newtons, 2 * h);
  const floppy = sag > 0.22 * span || !!m.matter.rubbery && ask.kg >= breaks;
  let pieces: Shard[] | undefined;
  if (ask.kg >= breaks && !m.matter.rubbery) {
    const broken = yield* scaled(shatter(r, m, g, pushed.map((v) => v * newtons), held, first, moved, over, (of) => { const base = new Set<number>(), top = new Set<number>(); for (let e = 0; e < of.length; e++) for (let k = 0; k < 8; k++) { const i = b.nodes[8 * e + k]; if (held[i * 3]) base.add(of[e]); } const on = new Set(patch); for (let e = 0; e < of.length; e++) for (let k = 0; k < 8; k++) if (on.has(b.nodes[8 * e + k])) top.add(of[e]); return [...top].some((x) => !base.has(x)); }), 0.7, 0.78);
    if (broken.many > 1) pieces = yield* scaled(shards(r, m, g, broken, moved, heat), 0.78, 0.8);
  }
  const better = floppy || bows || breaks > 200 ? undefined : yield* scaled(helped(r, m, g, force, held, s.moved, strain, over, breaks, all), 0.8, 0.9);
  const parts = pieces && (yield* scaled(released({ push: along, stand: ask.stand, where: ask.where }, pieces, homeOf(seen)), 0.9, 1));
  return { test: "load", stand: ask.stand, where: ask.where, kg: ask.kg, breaks, tips: tips !== undefined && tips < breaks ? tips : undefined, sag, spot: mul(back, spot), push: along, weak: { at: first.at, between: w.between, limit: limitAt(strain, m.matter, w) }, mass: r.heft.mass, thin: r.b.thin, floppy, bows, better, shards: pieces, parts, many: r.b.bodies.length > 1, ...view };
}

/** How a part hangs before it falls: with the middle of its weight right above the place that should land first. */
export function hang(corners: V3[], middle: V3, stand: number, lands: Lands): M3 {
  const t = STANDS[stand].turn;
  if (lands === "flat") return t;
  const want = lands === "edge" ? [1, 0, -1] : [1, -1, -1], low = corners.map((c) => mul(t, [c[0] - middle[0], c[1] - middle[1], c[2] - middle[2]])), size = [0, 1, 2].map((k) => Math.max(...low.map((c) => Math.abs(c[k]))) || 1);
  const far = low.reduce((a, c) => c.reduce((s, v, k) => s + v * want[k] / size[k], 0) > a.reduce((s, v, k) => s + v * want[k] / size[k], 0) ? c : a), aim: V3 = lands === "edge" ? [far[0], 0, far[2]] : far;
  // A little off, so that it goes on to fall over instead of balancing.
  return times(around([0.35, 1, 0], 0.05), times(between(aim, [0, 0, -1]), t));
}
/** Up to where the fall is told apart from standing still. */
export function above(corners: V3[], middle: V3, turn: M3, height: number): V3 { let low = Infinity; for (const c of corners) low = Math.min(low, turn[6] * (c[0] - middle[0]) + turn[7] * (c[1] - middle[1]) + turn[8] * (c[2] - middle[2])); return [0, 0, height - low]; }

/** The sideways bow that a press on top ends in: the load in N at which it runs away, and its shape. The press is 1 N in `s`, and what it does to sideways movement is fed back a few times. */
function* bowing(r: Ready, m: Model, g: number, held: Uint8Array, patch: number[], s: Strain, back: M3, gives: number): Work<{ at: number; moved: Float64Array; force: Float64Array<ArrayBuffer> } | undefined> {
  const b = r.b.bodies[g], h = r.b.size, count = b.cells.length, slope = h * h * h / (16 * h * h), start = mul(back, [1, 0.8, 0]), mean = new Float64Array(6 * count);
  for (let e = 0; e < count; e++) for (let c = 0; c < 8; c++) for (let k = 0; k < 6; k++) mean[e * 6 + k] += s.stress[b.nodes[8 * e + c] * 6 + k] / 8 * b.stiff[e] * slope;
  /** What the press adds to a movement that is already there. */
  const fed = (x: Float64Array) => {
    const out = new Float64Array(x.length), d = [0, 0, 0], t = [0, 0, 0];
    for (let e = 0; e < count; e++) for (let k = 0; k < 3; k++) {
      d[0] = d[1] = d[2] = 0; for (let c = 0; c < 8; c++) { const v = x[b.nodes[8 * e + c] * 3 + k]; for (let a = 0; a < 3; a++) d[a] += c >> a & 1 ? v : -v; }
      const o = e * 6; t[0] = mean[o] * d[0] + mean[o + 3] * d[1] + mean[o + 5] * d[2]; t[1] = mean[o + 3] * d[0] + mean[o + 1] * d[1] + mean[o + 4] * d[2]; t[2] = mean[o + 5] * d[0] + mean[o + 4] * d[1] + mean[o + 2] * d[2];
      for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) out[b.nodes[8 * e + c] * 3 + k] -= c >> a & 1 ? t[a] : -t[a];
    }
    for (let i = 0; i < out.length; i++) if (held[i]) out[i] = 0;
    return out;
  }, along = (a: Float64Array, c: Float64Array) => { let v = 0; for (let i = 0; i < a.length; i++) v += a[i] * c[i]; return v; };
  let force: Float64Array<ArrayBuffer> = new Float64Array(3 * s.weight.length), found: { at: number; moved: Float64Array; force: Float64Array<ArrayBuffer> } | undefined;
  for (const i of patch) for (let k = 0; k < 3; k++) force[i * 3 + k] = start[k] / patch.length;
  for (let q = 0; q < 3; q++) {
    const { moved } = yield* scaled(solve(b, r.b, m.matter, force, held, b.stiff, undefined, ROUGH), q / 3, (q + 1) / 3), next = fed(moved), work = along(moved, next);
    if (!(work > 0)) return;
    found = { at: along(moved, force) / work, moved, force }; force = next;
    // The first round is close already. If the plastic gives long before, the rest is not needed.
    if (found.at > 2 * gives) return;
  }
  return found;
}

/** What a fall takes: the place that lands is flattened while it pushes back, and the rest bends. */
type Fall = { /** the height in mm it breaks from, if it breaks at some force. `give` is how much it bends against now */ from: (force: number, give: number, x: Matter, more: boolean) => number };
/** How wide the plastic is that carries at each depth from the point that lands, and how much of it there is up to there, in mm² and mm³. */
function* landing(r: Ready, m: Model, g: number, up: V3): Work<{ depth: Float64Array; area: Float64Array; volume: Float64Array; more: { area: Float64Array; volume: Float64Array } }> {
  const STEPS = 72, b = r.b.bodies[g], h = r.b.size, p = m.points, high = (i: number) => p[i] * up[0] + p[i + 1] * up[1] + p[i + 2] * up[2];
  let low = Infinity, top = -Infinity; for (let i = 0; i < p.length; i += 3) if (r.mine[Math.floor(i / 9)] === g) { const z = high(i); low = Math.min(low, z); top = Math.max(top, z); }
  const depth = Float64Array.from({ length: STEPS }, (_, i) => 1e-3 + (top - low) * (i / (STEPS - 1)) ** 3), wide = new Float64Array(STEPS), deep = new Float64Array(STEPS);
  for (let t = 0; t < r.mine.length; t++) {
    if ((t & 4095) === 0) yield t / r.mine.length;
    if (r.mine[t] !== g) continue;
    const o = t * 9, u = [p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]], v = [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]], face = -((u[1] * v[2] - u[2] * v[1]) * up[0] + (u[2] * v[0] - u[0] * v[2]) * up[1] + (u[0] * v[1] - u[1] * v[0]) * up[2]) / 2;
    if (Math.abs(face) < 1e-12) continue;
    const [a, c, e] = [high(o) - low, high(o + 3) - low, high(o + 6) - low].sort((x, y) => x - y), mid = (a + c + e) / 3;
    // The share of the triangle below each depth, and the sum of that share on the way there.
    for (let i = STEPS - 1; i >= 0 && depth[i] > a; i--) { const z = depth[i]; if (z >= e) { wide[i] += face; deep[i] += face * (z - mid); } else if (z < c) { const s = (z - a) ** 2 / ((c - a) * (e - a)); wide[i] += face * s; deep[i] += face * s * (z - a) / 3; } else { const s = (e - z) ** 2 / ((e - a) * (e - c)); wide[i] += face * (1 - s); deep[i] += face * (z - mid + s * (e - z) / 3); } }
  }
  // Infill carries less than walls do.
  const carried = (stiff: Float32Array) => {
    const area = new Float64Array(STEPS), volume = new Float64Array(STEPS), sum = new Float64Array(STEPS); let was = 1;
    for (let e = 0; e < stiff.length; e++) { const a = b.nodes[8 * e] * 3, z = (b.at[a] + h / 2) * up[0] + (b.at[a + 1] + h / 2) * up[1] + (b.at[a + 2] + h / 2) * up[2] - low; for (let i = STEPS - 1; i >= 0 && depth[i] > z; i--) sum[i] += stiff[e] * h ** 3; }
    for (let i = 0; i < STEPS; i++) { const share = depth[i] <= Math.max(m.inner.wall, 1.5 * h) || !(deep[i] > 0) ? 1 : Math.min(1, sum[i] / deep[i]); area[i] = Math.max(0, wide[i]) * share; volume[i] = i ? volume[i - 1] + (deep[i] - deep[i - 1]) * (share + was) / 2 : 0; was = share; }
    return { area, volume };
  };
  return { depth, ...carried(b.stiff), more: carried(b.more) };
}

/** What it takes to break the part as it lands. */
function* strike(m: Model, ask: Extract<Ask, { test: "drop" }>) {
  const r = yield* scaled(prepare(m), 0, 0.2), h = r.b.size, turn = hang(r.corners, r.heft.middle, ask.stand, ask.lands), fall = new Rigid(r.heft, r.corners, turn, above(r.corners, r.heft.middle, turn, ask.height));
  for (let i = 0; i < 60 / STEP && !fall.struck; i++) fall.step(STEP);
  const hit = fall.struck ?? { at: r.heft.middle, speed: 0 }, up = [turn[6], turn[7], turn[8]] as V3;
  // The solid that lands first is worked out with its own weight.
  let g = 0, near = Infinity;
  r.b.bodies.forEach((b, i) => { for (let n = 0; n < b.at.length; n += 3) { const d = Math.hypot(b.at[n] - hit.at[0], b.at[n + 1] - hit.at[1], b.at[n + 2] - hit.at[2]); if (d < near) { near = d; g = i; } } });
  const b = r.b.bodies[g], n = b.at.length / 3, high = (i: number) => b.at[i * 3] * up[0] + b.at[i * 3 + 1] * up[1] + b.at[i * 3 + 2] * up[2], mass = new Float64Array(n);
  for (let e = 0; e < b.mass.length; e++) for (let c = 0; c < 8; c++) mass[b.nodes[8 * e + c]] += b.mass[e] / 8;
  let low = Infinity; for (let i = 0; i < n; i++) low = Math.min(low, high(i));
  const floor = yield* scaled(landing(r, m, g, up), 0.2, 0.25);
  // At first it only dents and springs back, as Hertz and Sneddon worked out for round and pointed bodies: 4/3 E* a d, with a the radius that touches. Once that is more than the plastic stands, it is crushed at its own strength.
  const dents = (x: Matter, { area } = floor as { area: Float64Array }) => { const n = area.length, push = new Float64Array(n), work = new Float64Array(n), star = x.stiff[0] / (1 - BEND ** 2); for (let i = 0; i < n; i++) { push[i] = Math.max(i ? push[i - 1] : 0, Math.min(x.bend[0] * area[i], 4 / 3 * star * Math.sqrt(area[i] / (2 * Math.PI)) * floor.depth[i])); work[i] = i ? work[i - 1] + (push[i] + push[i - 1]) / 2 * (floor.depth[i] - floor.depth[i - 1]) : 0; } return { push, work }; };
  /** How deep the place that lands is pressed in before it pushes back this hard, and the work that takes in N·mm. */
  const flattened = (force: number, x: Matter, shape = floor as { area: Float64Array }) => { const { push, work } = dents(x, shape); for (let i = 0; i < push.length; i++) if (push[i] >= force) { const s = i ? (force - push[i - 1]) / (push[i] - push[i - 1]) : 0; return i ? { deep: floor.depth[i - 1] + s * (floor.depth[i] - floor.depth[i - 1]), work: work[i - 1] + s * (work[i] - work[i - 1]) } : { deep: 0, work: 0 }; } return { deep: floor.depth.at(-1)!, work: work.at(-1)! }; };
  // The floor pushes with 1 N, and every bit of the part pushes back by its own weight as it slows down and turns.
  const own = heft([{ at: b.at, mass }]), inverse = invert(own.inertia), free = new Uint8Array(3 * n);
  let patch: number[] = [], force = new Float64Array(3 * n), torque: V3 = [0, 0, 0], real = 1, give = 0, moved1: Float64Array = new Float64Array(3 * n), strain!: Strain, over = (_: number) => false as boolean, w = { most: 0, node: -1, between: false }, deep = 0;
  // It is worked out at the moment it breaks: first as if only the tip touched, then with as much of it on the floor as is flat by then.
  for (let q = 0; q < 3; q++) {
    const reach = Math.max(0.6 * h, deep); let load = 0; patch = []; force = new Float64Array(3 * n); torque = [0, 0, 0];
    for (let i = 0; i < n; i++) if (high(i) < low + reach) { patch.push(i); load += mass[i]; }
    for (const i of patch) { const f = mass[i] / load, p = [0, 1, 2].map((k) => b.at[i * 3 + k] - own.middle[k]); for (let k = 0; k < 3; k++) force[i * 3 + k] += f * up[k]; torque[0] += f * (p[1] * up[2] - p[2] * up[1]); torque[1] += f * (p[2] * up[0] - p[0] * up[2]); torque[2] += f * (p[0] * up[1] - p[1] * up[0]); }
    const spin = mul(inverse, torque);
    for (let i = 0; i < n; i++) { const p = [0, 1, 2].map((k) => b.at[i * 3 + k] - own.middle[k]), a = [up[0] / own.mass + spin[1] * p[2] - spin[2] * p[1], up[1] / own.mass + spin[2] * p[0] - spin[0] * p[2], up[2] / own.mass + spin[0] * p[1] - spin[1] * p[0]]; for (let k = 0; k < 3; k++) force[i * 3 + k] -= mass[i] * a[k]; }
    real = 1 / (1 / own.mass + torque[0] * spin[0] + torque[1] * spin[1] + torque[2] * spin[2]);
    moved1 = (yield* scaled(solve(b, r.b, m.matter, force, free, b.stiff, q ? moved1 : undefined, q ? 1e-3 : ROUGH), 0.25 + 0.35 * [0, 0.6, 0.8][q], 0.25 + 0.35 * [0.6, 0.8, 1][q])).moved; strain = strainOf(r, g, m.matter, moved1, b.stiff, true);
    give = 0; for (let i = 0; i < force.length; i++) give += force[i] * moved1[i];
    // The cubes dent there as well, and how much hangs on their size. The dent is worked out above, so only what is stored further away counts here, less what a dent alone would store there (Boussinesq).
    let on = 0; while (on < floor.depth.length - 1 && floor.depth[on] < reach) on++; const ring = Math.max(2 * Math.sqrt(floor.area[on] / Math.PI), 2 * h), spot = [0, 1, 2].map((k) => patch.reduce((a, i) => a + b.at[i * 3 + k], 0) / patch.length);
    let near = 0, all = 0; for (let i = 0; i < n; i++) { const t = strain.stress.subarray(i * 6, i * 6 + 6), u = strain.weight[i] * (t[0] ** 2 + t[1] ** 2 + t[2] ** 2 - 2 * BEND * (t[0] * t[1] + t[1] * t[2] + t[2] * t[0]) + 2 * (1 + BEND) * (t[3] ** 2 + t[4] ** 2 + t[5] ** 2)); all += u; if (Math.hypot(b.at[i * 3] - spot[0], b.at[i * 3 + 1] - spot[1], b.at[i * 3 + 2] - spot[2]) < ring) near += u; }
    give = Math.max(0.02 * give, give * (1 - near / (all || 1)) - 3 / (2 * Math.PI * m.matter.stiff[0] * ring));
    // Around the flattened place the push is still spreading out, over about its own width. What gives way there is a dent and not a break.
    const away = Math.min(Math.max(2.2 * h, LENGTH, 3 * deep), 0.4 * floor.depth.at(-1)!); w = weakest(b, strain, m.matter, over = (i) => high(i) < low + away); if (w.node < 0) w = weakest(b, strain, m.matter, over = () => false);
    const next = flattened(1 / w.most, m.matter).deep; if (Math.abs(Math.max(0.6 * h, next) - reach) < 0.3 * h) break;
    deep = next;
  }
  // The fall's energy flattens the place that lands and bends the rest: m g h = work + ½ F² × give, in N·mm.
  const fall1: Fall = { from: (f, bends, x, more) => (flattened(f, x, more ? floor.more : floor).work + f * f * give * bends / 2) / (real * GRAVITY * x.density / m.matter.density * (more ? b.moreMass.reduce((a, v) => a + v, 0) / own.mass : 1)) };
  const breaks = fall1.from(1 / w.most, 1, m.matter, false);
  return { r, g, turn, b, n, patch, force, free, moved1, strain, over, w, fall1, breaks };
}
/** How far off the height may be. With three to twelve times as many cubes it came out 1.3 to 2.8 times lower, because thin walls and corners need cubes smaller than there is time for. docs/PLAY.md has the cases. So the answer is a range. */
const ROUGHLY = 3;

function* drop(m: Model, ask: Extract<Ask, { test: "drop" }>, all: Record<string, Matter>): Work<Outcome> {
  const { r, g, turn, b, n, patch, force, free, moved1, strain, over, w, fall1, breaks: surely } = yield* strike(m, ask), breaks = surely / ROUGHLY;
  let hits = 1 / w.most; if (ask.height < surely) { let a = 0, c = hits; for (let i = 0; i < 40; i++) { hits = (a + c) / 2; if (fall1.from(hits, 1, m.matter, false) < ask.height) a = hits; else c = hits; } }
  // Where it may break, the picture is of the moment that it does.
  const newtons = ask.height < breaks ? hits : 1 / w.most;
  // How far it moves is counted from the place that touches the floor, or the whole part would seem to float.
  const at = [0, 1, 2].map((k) => patch.reduce((a, i) => a + moved1[i * 3 + k], 0) / patch.length), moved = moved1.map((v, i) => (v - at[i % 3]) * newtons), heat = strains(strain, m.matter, over).map((v) => v * newtons);
  const view = yield* scaled(shown(r, g, moved, heat), 0.6, 0.7), first = crackAt(b, strain.stress, w); lift(view, heat, first.at, w.most * newtons, 2 * r.b.size);
  let pieces: Shard[] | undefined;
  if (ask.height >= breaks && !m.matter.rubbery) {
    const broken = yield* scaled(shatter(r, m, g, force, free, first, moved1, over, () => true, true), 0.7, 0.78);
    if (broken.many > 1) pieces = yield* scaled(shards(r, m, g, broken, moved, heat), 0.78, 0.8);
  }
  const help = m.matter.rubbery || breaks > 5000 ? undefined : yield* scaled(helped(r, m, g, force, free, moved1, strain, over, surely, all, fall1), 0.8, 0.9), better = help && { ...help, from: help.to / ROUGHLY };
  const fall = yield* scaled(dropped({ heft: r.heft, corners: r.corners, turn, height: ask.height, shards: pieces }, m.points), 0.9, 1);
  return { test: "drop", stand: ask.stand, lands: ask.lands, height: ask.height, breaks, surely, force: hits, turn, heft: r.heft, corners: r.corners, weak: { at: first.at, between: w.between, limit: limitAt(strain, m.matter, w, true) }, mass: r.heft.mass, thin: r.b.thin, better, shards: pieces, fall, many: r.b.bodies.length > 1, ...view };
}

function* tip(m: Model, ask: Extract<Ask, { test: "tip" }>): Work<Outcome> {
  const r = yield* prepare(m), all: Stance[] = [];
  for (const { turn } of STANDS) { yield 0.5; all.push(stance(turned(m.points, turn), mul(turn, r.heft.middle), r.corners.map((c) => mul(turn, c)))); }
  const mine = all[ask.stand], angle = (s: Stance) => s.stands ? s.angle : 0, best = all.map(angle).indexOf(Math.max(...all.map(angle)));
  return { test: "tip", slides: Math.atan(GRIP) * 180 / Math.PI, stand: ask.stand, stance: mine, heft: r.heft, corners: r.corners, hull: outer(m.points), ...(angle(mine) < 25 && angle(all[best]) > angle(mine) * 1.5 + 3 ? { steadier: { stand: best, angle: all[best].angle } } : {}) };
}
/** How far a part has to be moved to stand in the middle of the plate. */
export function homeOf(p: ArrayLike<number>): V3 {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { const k = i % 3; low[k] = Math.min(low[k], p[i]); high[k] = Math.max(high[k], p[i]); }
  return [-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2]];
}
/** Runs one test. `all` is every plastic there are numbers for. */
export function* trial(m: Model, ask: Ask, all: Record<string, Matter>): Work<Outcome> {
  if (ask.test === "load") return yield* load(m, ask, all);
  if (ask.test === "drop") return yield* drop(m, ask, all);
  if (ask.test === "tip") return yield* tip(m, ask);
  return { test: "moves", stand: ask.stand, ...yield* moves(m.points, m.counts, !m.built) };
}
