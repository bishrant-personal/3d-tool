// The tests of the Play tab, one function each. The arithmetic behind them is in src/play.ts.
import { STANDS, STEP, Rigid, GRAVITY, around, between, blocks, flip, heft, invert, mul, scaled, outline, pull, solve, stance, stressOf, times, used, type Blocks, type Body, type Heft, type Inside, type M3, type Stance, type V3, type Work } from "./play.ts";
import type { Matter } from "./matter.ts";
import { moves, type Moves } from "./moves.ts";

/** `points` has nine numbers for each triangle, in mm, the way the part is printed. `counts` is the number of triangles in each shell. */
export type Model = { points: Float32Array; counts: number[]; inner: Inside; matter: Matter; /** put together from parts that may overlap a little */ built?: boolean };
export type Where = "above" | "side" | "end";
export type Lands = "flat" | "edge" | "corner";
export type Ask = { stand: number } & ({ test: "load"; where: Where; kg: number } | { test: "drop"; lands: Lands; /** mm */ height: number } | { test: "tip" } | { test: "moves" });
/** A piece of a broken part. */
export type Shard = { /** part of the solid that broke, and not another one that came loose */ broke: boolean; points: Float32Array; /** per corner */ shell: Uint8Array; bend: Float32Array; heat: Float32Array; heft: Heft; corners: V3[] };
/** What a corner of the picture does: how far it moves in mm and how much of its strength it uses, at the full load of the test. */
type Shown = { bend: Float32Array; heat: Float32Array };
export type Better = { how: "turn" | "walls" | "filament"; /** what the number becomes */ to: number; filament?: string };
export type Weak = { at: V3; between: boolean };
type Common = { stand: number; mass: number; thin: boolean; better?: Better };
export type Loaded = Common & Shown & { test: "load"; where: Where; kg: number; /** kg */ breaks: number; /** kg at which it tips over if nobody holds it */ tips?: number; /** mm at the load, or where it breaks */ sag: number; spot: V3; push: V3; weak: Weak; /** it bends so far that the numbers stop meaning much */ floppy: boolean; shards?: Shard[]; many: boolean };
export type Dropped = Common & Shown & { test: "drop"; lands: Lands; height: number; /** mm: from here it cracks */ breaks: number; /** N */ force: number; /** how it hangs before the fall */ turn: M3; heft: Heft; corners: V3[]; weak: Weak; shards?: Shard[]; many: boolean };
export type Tipped = { test: "tip"; stand: number; stance: Stance; heft: Heft; corners: V3[]; /** a side it stands much better on */ steadier?: { stand: number; angle: number } };
export type Moved = { test: "moves"; stand: number } & Moves;
export type Outcome = Loaded | Dropped | Tipped | Moved | { test: "none"; why: string };

type Ready = { b: Blocks; /** cube by its place in the grid, for each solid */ find: Int32Array[]; mine: Uint8Array /** solid of each triangle */; heft: Heft; corners: V3[] };
const ready = new WeakMap<Float32Array, { key: string; made: Ready }>();
const middles = (b: Body, h: number) => { const at = new Float32Array(3 * b.cells.length); for (let e = 0; e < b.cells.length; e++) for (let k = 0; k < 3; k++) at[e * 3 + k] = b.at[b.nodes[8 * e] * 3 + k] + h / 2; return at; };
function* prepare(m: Model): Work<Ready> {
  const key = JSON.stringify([m.inner, m.matter.name]), had = ready.get(m.points);
  if (had?.key === key) return had.made;
  const b = yield* blocks(m.points, m.counts, m.inner, m.matter.density), total = b.n[0] * b.n[1] * b.n[2];
  const mine = new Uint8Array(m.points.length / 9); { let t = 0; m.counts.forEach((n, s) => { mine.fill(b.of[s], t, t += n); }); }
  const find = b.bodies.map((x) => { const f = new Int32Array(total).fill(-1); x.cells.forEach((c, e) => { f[c] = e; }); return f; });
  const made = { b, find, mine, heft: heft(b.bodies.map((x) => ({ at: middles(x, b.size), mass: x.mass })), b.size), corners: outline(m.points) };
  ready.set(m.points, { key, made });
  return made;
}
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
function* shown(r: Ready, m: Model, g: number, moved: Float64Array, heat: Float32Array): Work<Shown> {
  const n = m.points.length / 3, bend = new Float32Array(3 * n), hot = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if ((i & 8191) === 0) yield i / n;
    if (r.mine[Math.floor(i / 3)] !== g) continue;
    const e = cubeAt(r, g, m.points[i * 3], m.points[i * 3 + 1], m.points[i * 3 + 2]);
    if (e >= 0) sample(r, g, e, m.points, i * 3, moved, heat, bend, hot, i);
  }
  return { bend, heat: hot };
}

// ---- Cracks ----

/** Enough for where the next crack goes and for how much something helps. */
const ROUGH = 3e-3, MOST_CRACKS = 9;
type Crack = { at: V3; way: V3 };
/** Corners that count when looking for the weakest place: not the ones where the test itself takes hold. */
type Strain = { stress: Float32Array; weight: Float32Array };
function weakest(b: Body, s: Strain, m: Matter, skip: (n: number) => boolean, up = 2) {
  let most = 0, node = -1, between = false;
  for (let n = 0; n < s.weight.length; n++) { if (s.weight[n] < 0.3 || skip(n)) continue; const u = used(s.stress, n * 6, m, up); if (u.most > most) { most = u.most; node = n; between = u.between; } }
  return { most, node, between };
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
function* shatter(r: Ready, m: Model, g: number, force: Float64Array, held: Uint8Array, first: { at: V3; way: V3 }, moved: Float64Array, skip: (n: number) => boolean, enough: (of: Int32Array) => boolean): Work<{ of: Int32Array; many: number; cracks: Crack[] }> {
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
    const s = yield* scaled(solve(b, r.b, m.matter, force, held, stiff, last, ROUGH), q / MOST_CRACKS, (q + 1) / MOST_CRACKS), next = stressOf(b, r.b.size, m.matter, last = s.moved, stiff), w = weakest(b, next, m.matter, skip);
    if (w.node < 0 || !(w.most > 0)) return { ...state, cracks };
    cracks.push(now = crackAt(b, next.stress, w));
  }
}
const crackAt = (b: Body, stress: Float32Array, w: { node: number; between: boolean }): Crack => ({ at: [0, 1, 2].map((k) => b.at[w.node * 3 + k]) as V3, way: w.between ? [0, 0, 1] : pull(stress, w.node * 6).along });

/** Cuts the picture along the cracks and sorts it into the pieces. Other solids of the model stay whole and become pieces of their own. */
function* shards(r: Ready, m: Model, g: number, { of, many, cracks }: { of: Int32Array; many: number; cracks: Crack[] }, moved: Float64Array, heat: Float32Array): Work<Shard[]> {
  const b = r.b.bodies[g], h = r.b.size, others = r.b.bodies.map((_, i) => i).filter((i) => i !== g), total = many + others.length;
  const out = Array.from({ length: total }, () => ({ p: [] as number[], s: [] as number[] })), side = (x: number, y: number, z: number, c: Crack) => (x - c.at[0]) * c.way[0] + (y - c.at[1]) * c.way[1] + (z - c.at[2]) * c.way[2];
  const middle = (e: number) => { const a = b.nodes[8 * e] * 3; return [b.at[a] + h / 2, b.at[a + 1] + h / 2, b.at[a + 2] + h / 2]; };
  const sides = Array.from({ length: b.cells.length }, (_, e) => { const c = middle(e); return cracks.reduce((s, k, i) => s | (side(c[0], c[1], c[2], k) > 0 ? 1 << i : 0), 0); });
  let shell = 0, left = m.counts[0];
  for (let t = 0; t < r.mine.length; t++) {
    while (left === 0) left = m.counts[++shell];
    left--;
    if ((t & 4095) === 0) yield t / r.mine.length;
    const o = t * 9;
    if (r.mine[t] !== g) { const s = out[many + others.indexOf(r.mine[t])]; for (let i = 0; i < 9; i++) s.p.push(m.points[o + i]); s.s.push(shell); continue; }
    let polys: { p: number[]; mask: number }[] = [{ p: Array.from(m.points.subarray(o, o + 9)), mask: 0 }];
    cracks.forEach((c, i) => {
      polys = polys.flatMap(({ p, mask }) => {
        const d: number[] = []; for (let k = 0; k < p.length; k += 3) d.push(side(p[k], p[k + 1], p[k + 2], c));
        if (d.every((v) => v <= 0)) return [{ p, mask }]; if (d.every((v) => v > 0)) return [{ p, mask: mask | 1 << i }];
        const under: number[] = [], over: number[] = [];
        for (let k = 0; k < d.length; k++) { const n = (k + 1) % d.length; (d[k] <= 0 ? under : over).push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); if (d[k] <= 0 !== d[n] <= 0) { const q = d[k] / (d[k] - d[n]); for (const to of [under, over]) for (let x = 0; x < 3; x++) to.push(p[k * 3 + x] + (p[n * 3 + x] - p[k * 3 + x]) * q); } }
        return [{ p: under, mask }, { p: over, mask: mask | 1 << i }];
      });
    });
    for (const { p, mask } of polys) {
      if (p.length < 9) continue;
      let x = 0, y = 0, z = 0; for (let k = 0; k < p.length; k += 3) { x += p[k]; y += p[k + 1]; z += p[k + 2]; }
      const n = p.length / 3, e = polys.length > 1 ? Math.max(cubeAt(r, g, x / n, y / n, z / n, (e) => sides[e] === mask), -1) : cubeAt(r, g, x / n, y / n, z / n), s = out[e < 0 ? 0 : of[e]];
      for (let k = 3; k + 5 < p.length; k += 3) { s.p.push(p[0], p[1], p[2], p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4], p[k + 5]); s.s.push(shell); }
    }
  }
  const at = middles(b, h), made: Shard[] = [];
  for (const [i, { p, s }] of out.entries()) {
    if (!p.length) continue;
    const points = Float32Array.from(p), n = points.length / 3, bend = new Float32Array(points.length), hot = new Float32Array(n), shell = new Uint8Array(n);
    for (let k = 0; k < n; k++) shell[k] = s[Math.floor(k / 3)];
    let h2: Heft;
    if (i < many) {
      for (let k = 0; k < n; k++) { const e = cubeAt(r, g, points[k * 3], points[k * 3 + 1], points[k * 3 + 2], (e) => of[e] === i); if (e >= 0) sample(r, g, e, points, k * 3, moved, heat, bend, hot, k); }
      const list = [...of.keys()].filter((e) => of[e] === i);
      h2 = heft([{ at: list.flatMap((e) => [at[e * 3], at[e * 3 + 1], at[e * 3 + 2]]), mass: list.map((e) => b.mass[e]) }], h);
    } else { const x = r.b.bodies[others[i - many]]; h2 = heft([{ at: middles(x, h), mass: x.mass }], h); }
    made.push({ broke: i < many, points, shell, bend, heat: hot, heft: h2, corners: outline(points, 80) });
    yield 1;
  }
  return made;
}

// ---- What would help ----

/** Other filaments by how much they change the outcome, the common ones only. */
const COMMON = ["PLA", "PETG", "ASA", "PC"];
function* helped(r: Ready, m: Model, g: number, force: Float64Array, held: Uint8Array, moved: Float64Array, s: Strain, skip: (n: number) => boolean, now: number, drop: boolean, all: Record<string, Matter>): Work<Better | undefined> {
  const b = r.b.bodies[g], base = weakest(b, s, m.matter, skip), gain = (u: number) => drop ? (base.most / u) ** 2 : base.most / u, found: Better[] = [];
  // Standing another way on the plate leaves the same stress, but layers that run another way through it.
  if (!m.matter.resin) { const best = Math.min(...[0, 1].map((k) => weakest(b, s, m.matter, skip, k).most)); if (base.between && gain(best) > 1.12) found.push({ how: "turn", to: now * gain(best) }); }
  if (m.inner.fill < 0.995 && b.more.some((v, i) => v > b.stiff[i] * 1.08)) {
    const x = yield* solve(b, r.b, m.matter, force, held, b.more, moved, ROUGH), t = stressOf(b, r.b.size, m.matter, x.moved, b.more), u = weakest(b, t, m.matter, skip).most;
    let work = 0, was = 0; for (let i = 0; i < force.length; i++) { work += force[i] * x.moved[i]; was += force[i] * moved[i]; }
    // A stiffer part stops sooner, so the same fall pushes harder on it.
    found.push({ how: "walls", to: now * (drop ? gain(u) * work / was : gain(u)) });
  }
  if (!m.matter.resin && !m.matter.rubbery) for (const name of COMMON) {
    const x = all[name]; if (name === m.matter.name) continue;
    const u = weakest(b, s, x, skip).most, to = drop ? gain(u) * m.matter.stiff[0] / x.stiff[0] * m.matter.density / x.density : gain(u);
    found.push({ how: "filament", to: now * to, filament: name });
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
  const r = yield* scaled(prepare(m), 0, 0.2), h = r.b.size, t = STANDS[ask.stand].turn, back = flip(t), seen = turned(m.points, t), mid = mul(t, r.heft.middle), stood = stance(seen, mid);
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
  const s = yield* scaled(solve(b, r.b, m.matter, force, held), 0.2, 0.6), strain = stressOf(b, h, m.matter, s.moved), skip = (i: number) => near(i, wide + 1.6 * h) || c[i * 3 + 2] < floor + 1.1 * h;
  let w = weakest(b, strain, m.matter, skip), over = skip;
  if (w.node < 0) w = weakest(b, strain, m.matter, over = (i) => near(i, wide + 0.1));
  if (w.node < 0) w = weakest(b, strain, m.matter, over = () => false);
  const breaks = 1 / w.most / GRAVITY, kg = Math.min(ask.kg, breaks), newtons = kg * GRAVITY, heat = new Float32Array(n);
  let sag = 0; for (const i of patch) for (let k = 0; k < 3; k++) sag += s.moved[i * 3 + k] * along[k] / patch.length * newtons;
  const moved = s.moved.map((v) => v * newtons); for (let i = 0; i < n; i++) heat[i] = used(strain.stress, i * 6, m.matter).most * newtons;
  let tips: number | undefined;
  if (stood.foot.length > 2 && stood.stands) for (const [i, a] of stood.foot.entries()) {
    const e = stood.foot[(i + 1) % stood.foot.length], l = Math.hypot(e[0] - a[0], e[1] - a[1]); if (l < 1e-6) continue;
    const q = [(e[1] - a[1]) / l, (a[0] - e[0]) / l], own = q[0] * (a[0] - mid[0]) + q[1] * (a[1] - mid[1]), arm = ask.where === "side" ? (push[0] * q[0] + push[1] * q[1]) * (spot[2] - low) : q[0] * (spot[0] - a[0]) + q[1] * (spot[1] - a[1]);
    if (arm > 1e-3) tips = Math.min(tips ?? Infinity, r.heft.mass * own / arm);
  }
  const view = yield* scaled(shown(r, m, g, moved, heat), 0.6, 0.7), first = crackAt(b, strain.stress, w), floppy = sag > 0.22 * span || !!m.matter.rubbery && ask.kg >= breaks;
  let pieces: Shard[] | undefined;
  if (ask.kg >= breaks && !floppy) {
    const broken = yield* scaled(shatter(r, m, g, force.map((v) => v * newtons), held, first, moved, over, (of) => { const base = new Set<number>(), top = new Set<number>(); for (let e = 0; e < of.length; e++) for (let k = 0; k < 8; k++) { const i = b.nodes[8 * e + k]; if (held[i * 3]) base.add(of[e]); } const on = new Set(patch); for (let e = 0; e < of.length; e++) for (let k = 0; k < 8; k++) if (on.has(b.nodes[8 * e + k])) top.add(of[e]); return [...top].some((x) => !base.has(x)); }), 0.7, 0.85);
    if (broken.many > 1) pieces = yield* scaled(shards(r, m, g, broken, moved, heat), 0.85, 0.9);
  }
  const better = floppy || breaks > 200 ? undefined : yield* scaled(helped(r, m, g, force, held, s.moved, strain, over, breaks, false, all), 0.9, 1);
  return { test: "load", stand: ask.stand, where: ask.where, kg: ask.kg, breaks, tips: tips !== undefined && tips < breaks ? tips : undefined, sag, spot: mul(back, spot), push: along, weak: { at: first.at, between: w.between }, mass: r.heft.mass, thin: r.b.thin, floppy, better, shards: pieces, many: r.b.bodies.length > 1, ...view };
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

function* drop(m: Model, ask: Extract<Ask, { test: "drop" }>, all: Record<string, Matter>): Work<Outcome> {
  const r = yield* scaled(prepare(m), 0, 0.2), h = r.b.size, turn = hang(r.corners, r.heft.middle, ask.stand, ask.lands), fall = new Rigid(r.heft, r.corners, turn, above(r.corners, r.heft.middle, turn, ask.height));
  for (let i = 0; i < 60 / STEP && !fall.struck; i++) fall.step(STEP);
  const hit = fall.struck ?? { at: r.heft.middle, speed: 0 }, up = [turn[6], turn[7], turn[8]] as V3;
  // The solid that lands first is worked out with its own weight.
  let g = 0, near = Infinity;
  r.b.bodies.forEach((b, i) => { for (let n = 0; n < b.at.length; n += 3) { const d = Math.hypot(b.at[n] - hit.at[0], b.at[n + 1] - hit.at[1], b.at[n + 2] - hit.at[2]); if (d < near) { near = d; g = i; } } });
  const b = r.b.bodies[g], n = b.at.length / 3, high = (i: number) => b.at[i * 3] * up[0] + b.at[i * 3 + 1] * up[1] + b.at[i * 3 + 2] * up[2], mass = new Float64Array(n);
  for (let e = 0; e < b.mass.length; e++) for (let c = 0; c < 8; c++) mass[b.nodes[8 * e + c]] += b.mass[e] / 8;
  let low = Infinity; for (let i = 0; i < n; i++) low = Math.min(low, high(i));
  const patch: number[] = []; let load = 0; for (let i = 0; i < n; i++) if (high(i) < low + 0.6 * h) { patch.push(i); load += mass[i]; }
  // The floor pushes with 1 N, and every bit of the part pushes back by its own weight as it slows down and turns.
  const own = heft([{ at: b.at, mass }]), inverse = invert(own.inertia), force = new Float64Array(3 * n), torque: V3 = [0, 0, 0];
  for (const i of patch) { const f = mass[i] / load, p = [0, 1, 2].map((k) => b.at[i * 3 + k] - own.middle[k]); for (let k = 0; k < 3; k++) force[i * 3 + k] += f * up[k]; torque[0] += f * (p[1] * up[2] - p[2] * up[1]); torque[1] += f * (p[2] * up[0] - p[0] * up[2]); torque[2] += f * (p[0] * up[1] - p[1] * up[0]); }
  const spin = mul(inverse, torque);
  for (let i = 0; i < n; i++) { const p = [0, 1, 2].map((k) => b.at[i * 3 + k] - own.middle[k]), a = [up[0] / own.mass + spin[1] * p[2] - spin[2] * p[1], up[1] / own.mass + spin[2] * p[0] - spin[0] * p[2], up[2] / own.mass + spin[0] * p[1] - spin[1] * p[0]]; for (let k = 0; k < 3; k++) force[i * 3 + k] -= mass[i] * a[k]; }
  const real = 1 / (1 / own.mass + torque[0] * spin[0] + torque[1] * spin[1] + torque[2] * spin[2]), free = new Uint8Array(3 * n);
  const s = yield* scaled(solve(b, r.b, m.matter, force, free), 0.2, 0.6), strain = stressOf(b, h, m.matter, s.moved);
  let give = 0; for (let i = 0; i < force.length; i++) give += force[i] * s.moved[i];
  // All of the fall's energy goes into bending it: ½ m v² = ½ F² × give. Speed is in mm/s, so m v² is a thousandth of a N·mm.
  const newtons = Math.sqrt(real * hit.speed ** 2 / 1000 / Math.max(give, 1e-12)), skip = (i: number) => high(i) < low + 2.2 * h;
  let over = skip, w = weakest(b, strain, m.matter, skip); if (w.node < 0) w = weakest(b, strain, m.matter, over = () => false);
  const share = w.most * newtons, breaks = ask.height / Math.max(1e-12, share ** 2), heat = new Float32Array(n);
  // How far it moves is counted from the place that touches the floor, or the whole part would seem to float.
  const at = [0, 1, 2].map((k) => patch.reduce((a, i) => a + s.moved[i * 3 + k], 0) / patch.length), size = Math.min(newtons, newtons / Math.max(1, share)), moved = s.moved.map((v, i) => (v - at[i % 3]) * size);
  for (let i = 0; i < n; i++) heat[i] = used(strain.stress, i * 6, m.matter).most * newtons;
  const view = yield* scaled(shown(r, m, g, moved, heat), 0.6, 0.7), first = crackAt(b, strain.stress, w);
  let pieces: Shard[] | undefined;
  if (share >= 1 && !m.matter.rubbery) {
    const broken = yield* scaled(shatter(r, m, g, force, free, first, s.moved, over, () => true), 0.7, 0.85);
    if (broken.many > 1) pieces = yield* scaled(shards(r, m, g, broken, moved, heat), 0.85, 0.9);
  }
  const better = m.matter.rubbery || breaks > 5000 ? undefined : yield* scaled(helped(r, m, g, force, free, s.moved, strain, over, breaks, true, all), 0.9, 1);
  return { test: "drop", stand: ask.stand, lands: ask.lands, height: ask.height, breaks, force: newtons, turn, heft: r.heft, corners: r.corners, weak: { at: first.at, between: w.between }, mass: r.heft.mass, thin: r.b.thin, better, shards: pieces, many: r.b.bodies.length > 1, ...view };
}

function* tip(m: Model, ask: Extract<Ask, { test: "tip" }>): Work<Outcome> {
  const r = yield* prepare(m), all: Stance[] = [];
  for (const { turn } of STANDS) { yield 0.5; all.push(stance(turned(m.points, turn), mul(turn, r.heft.middle))); }
  const mine = all[ask.stand], angle = (s: Stance) => s.stands ? s.angle : 0, best = all.map(angle).indexOf(Math.max(...all.map(angle)));
  return { test: "tip", stand: ask.stand, stance: mine, heft: r.heft, corners: r.corners, ...(angle(mine) < 25 && angle(all[best]) > angle(mine) * 1.5 + 3 ? { steadier: { stand: best, angle: all[best].angle } } : {}) };
}
/** Runs one test. `all` is every plastic there are numbers for. */
export function* trial(m: Model, ask: Ask, all: Record<string, Matter>): Work<Outcome> {
  if (ask.test === "load") return yield* load(m, ask, all);
  if (ask.test === "drop") return yield* drop(m, ask, all);
  if (ask.test === "tip") return yield* tip(m, ask);
  return { test: "moves", stand: ask.stand, ...yield* moves(m.points, m.counts, !m.built) };
}
