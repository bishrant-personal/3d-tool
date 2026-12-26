// Which parts of a model can move, found by trying: each part is turned or pushed a little at a time until it runs into another.
import { around, flip, fused, inside, lines, mul, scaled, times, volumesOf, type M3, type V3, type Work } from "./play.ts";
import { Matrix4 } from "three";
import { shape, touches, type Shape } from "./pile.ts";

export type Swing = { /** what it hangs on */ on: number; part: number; at: V3; axis: V3; /** how far it goes each way, in radians. Half a turn both ways is all the way round. */ from: number; to: number; /** how much of that the picture uses, so that parts further along don't run into each other when all move at once */ share: number };
export type Gears = { /** turns of each part for one of the first, seen from between them. Zero for parts that aren't gears. */ rates: number[]; at: V3[]; teeth: number[]; /** the one that stays still when they roll around in it */ ring?: number };
export type Leaves = { part: number; way: V3; /** mm that show it well clear */ far: number; /** past a small lip */ snaps?: boolean; /** mm for each turn, for a screw */ pitch?: number };
export type Moves = { parts: number; /** the part each shell of the file belongs to */ of: number[]; middles: V3[]; /** the largest, which stays where it is */ base: number; gears?: Gears; swings: Swing[]; leaves: Leaves[]; /** parts that touch others but found no way to move */ stuck: number; /** none is close to another */ loose: boolean };

export type Place = { turn: M3; shift: V3 };
/** Where each part on a joint is when all of them swing, after `t` seconds. `soft` starts and ends it gently. */
export function swung(swings: Swing[], t: number, soft: number): Map<number, Place> {
  const to = new Map<number, Place>(), deep = new Map<number, number>();
  for (const s of swings) {
    const on = to.get(s.on), d = (deep.get(s.on) ?? 0) + 1, round = s.to - s.from > 6.2, angle = round ? t * 1.6 : soft * s.share * ((s.to + s.from) / 2 + (s.to - s.from) / 2 * 0.94 * Math.sin(t * 2.4 - d * 0.75));
    const m = around(s.axis, angle), c = mul(m, s.at), own = s.at.map((v, k) => v - c[k]) as V3;
    to.set(s.part, on ? { turn: times(on.turn, m), shift: mul(on.turn, own).map((v, k) => v + on.shift[k]) as V3 } : { turn: m, shift: own }); deep.set(s.part, d);
  }
  return to;
}

/** Smallest step in mm, and most steps in all. Gaps between printed parts are 0.3 mm or more. */
const STEP = 0.18, ROOM = 30e6;
type Space = { label: Uint8Array; low: V3; step: number; n: V3 };
const at = (s: Space, x: number, y: number, z: number) => { const i = Math.floor((x - s.low[0]) / s.step), j = Math.floor((y - s.low[1]) / s.step), k = Math.floor((z - s.low[2]) / s.step); return i < 0 || j < 0 || k < 0 || i >= s.n[0] || j >= s.n[1] || k >= s.n[2] ? 0 : s.label[(k * s.n[1] + j) * s.n[0] + i]; };

/** Points spread evenly over the surface of each part, the same every time, and which way the surface faces there. */
function spread(points: Float32Array, counts: number[], of: number[], parts: number, many: number) {
  const area = new Float64Array(parts), each: { t: number; a: number }[][] = Array.from({ length: parts }, () => []);
  let t = 0; counts.forEach((n, s) => { for (const end = t + n; t < end; t++) { const o = t * 9, u = [0, 1, 2].map((k) => points[o + 3 + k] - points[o + k]), v = [0, 1, 2].map((k) => points[o + 6 + k] - points[o + k]), a = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; area[of[s]] += a; each[of[s]].push({ t, a }); } });
  let seed = 7; const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  return each.map((list, p) => {
    const out = new Float32Array(3 * many), face = new Float32Array(3 * many), gap = area[p] / many; let sum = 0, n = 0, want = gap / 2;
    for (const { t, a } of list) { sum += a; while (n < many && want < sum) { let u = next(), v = next(); if (u + v > 1) { u = 1 - u; v = 1 - v; } for (let k = 0; k < 3; k++) { const o = t * 9 + k; out[n * 3 + k] = points[o] + u * (points[o + 3] - points[o]) + v * (points[o + 6] - points[o]); } const o = t * 9, e = [0, 1, 2].map((k) => points[o + 3 + k] - points[o + k]), f = [0, 1, 2].map((k) => points[o + 6 + k] - points[o + k]); face.set([(e[1] * f[2] - e[2] * f[1]) / 2 / a, (e[2] * f[0] - e[0] * f[2]) / 2 / a, (e[0] * f[1] - e[1] * f[0]) / 2 / a], n * 3); n++; want += gap; } }
    return { out: out.subarray(0, 3 * n), face: face.subarray(0, 3 * n) };
  });
}
/** How many points would be inside another part after a turn around a place. It gives up past `most`. */
function hits(s: Space, p: Float32Array, m: M3 | undefined, c: V3, shift: V3, into: (label: number) => boolean, most: number): number {
  let n = 0;
  for (let i = 0; i < p.length; i += 3) {
    let x = p[i] - c[0], y = p[i + 1] - c[1], z = p[i + 2] - c[2];
    if (m) { const a = m[0] * x + m[1] * y + m[2] * z, b = m[3] * x + m[4] * y + m[5] * z; z = m[6] * x + m[7] * y + m[8] * z; x = a; y = b; }
    const l = at(s, x + c[0] + shift[0], y + c[1] + shift[1], z + c[2] + shift[2]);
    if (l && into(l) && ++n > most) return n;
  }
  return n;
}
const near = (p: Float32Array, c: V3, r: number, most: number) => { const out: number[] = []; for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2]) < r) out.push(p[i], p[i + 1], p[i + 2]); const skip = Math.max(1, Math.ceil(out.length / 3 / most)); return Float32Array.from(out.filter((_, i) => Math.floor(i / 3) % skip === 0)); };

/**
 * The axis of a round joint. A pin, cone or ball turns in its seat because every normal of its skin goes through one line, so that line is where the normals pass closest, by least squares.
 * The flat faces around the joint have normals that miss it, and lose their say step by step. The same idea finds how any surface can slide: Gelfand and Guibas, Shape Segmentation Using Local Slippage Analysis, 2004.
 */
function pin(points: number[], faces: number[], from: V3, u: number, v: number): V3 {
  const at = from.slice() as V3;
  for (let q = 0; q < 40; q++) {
    const loose = Math.max(0.05, 0.6 * 0.88 ** q); let a = 1e-9, b = 0, c = 1e-9, x = 0, y = 0;
    for (let i = 0; i < points.length; i += 3) {
      const l = Math.hypot(faces[i + u], faces[i + v]); if (l < 0.5) continue; const nu = faces[i + u] / l, nv = faces[i + v] / l, miss = nu * (at[v] - points[i + v]) - nv * (at[u] - points[i + u]), w = l / (1 + (miss / loose) ** 2) ** 2;
      a += w * nv * nv; b -= w * nu * nv; c += w * nu * nu; x += w * miss * nv; y -= w * miss * nu;
    }
    const d = a * c - b * b; if (d < 1e-6 * (a + c) ** 2) return from; at[u] += (c * x - b * y) / d; at[v] += (a * y - b * x) / d;
  }
  return Math.hypot(at[u] - from[u], at[v] - from[v]) < 2 ? at : from;
}
const length = (p: Float32Array, way: V3) => { let a = Infinity, b = -Infinity; for (let i = 0; i < p.length; i += 3) { const v = p[i] * way[0] + p[i + 1] * way[1] + p[i + 2] * way[2]; a = Math.min(a, v); b = Math.max(b, v); } return b - a; };

/** How far a part really turns before its triangles meet the other's. The map has steps of 0.18 mm, which near a small pin is some degrees, so `about` is only where it starts to look. */
function limit(on: Shape[], part: Shape[], at: V3, axis: V3, way: number, about: number): number {
  const still = new Matrix4(), m = new Matrix4(), free = (angle: number) => { const t = around(axis, way * angle), c = mul(t, at); m.set(t[0], t[1], t[2], at[0] - c[0], t[3], t[4], t[5], at[1] - c[1], t[6], t[7], t[8], at[2] - c[2], 0, 0, 0, 1); return part.every((x) => on.every((y) => !touches(x, y, m, still, 1).length)); };
  if (!free(0)) return about;
  const step = Math.PI / 180; let a = 0; while (a < Math.PI && free(a + step)) a += step; if (a >= Math.PI - step) return Math.PI;
  let b = a + step; for (let q = 0; q < 6; q++) { const c = (a + b) / 2; if (free(c)) a = c; else b = c; } return a;
}

/** Evenly spaced teeth on a circle around a part's middle, or 0. */
function teeth(s: Space, part: number, c: V3, r: number, z: number): number {
  const found = new Map<number, number>();
  for (let q = -4; q <= 4; q++) {
    const rr = r * (1 + q * 0.012), n = Math.min(4000, Math.ceil(2 * Math.PI * rr / s.step)), rise: number[] = []; let was = at(s, c[0] + rr * Math.cos(-2 * Math.PI / n), c[1] + rr * Math.sin(-2 * Math.PI / n), z) === part + 1, on = 0;
    for (let i = 0; i < n; i++) { const a = 2 * Math.PI * i / n, now = at(s, c[0] + rr * Math.cos(a), c[1] + rr * Math.sin(a), z) === part + 1; if (now) on++; if (now && !was) rise.push(i); was = now; }
    if (rise.length < 6 || on < 0.12 * n || on > 0.88 * n) continue;
    const gaps = rise.map((v, i) => i ? v - rise[i - 1] : v + n - rise.at(-1)!), mean = n / rise.length;
    if (gaps.every((g) => Math.abs(g - mean) < Math.max(2.5, 0.2 * mean))) found.set(rise.length, (found.get(rise.length) ?? 0) + 1);
  }
  return [...found].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** `fuse` treats shells that overlap as one part, as the slicer does. An assembled model has parts that overlap on purpose. */
export function* moves(points: Float32Array, counts: number[], fuse = true): Work<Moves> {
  const low: V3 = [Infinity, Infinity, Infinity], high: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < points.length; i++) { const k = i % 3; low[k] = Math.min(low[k], points[i]); high[k] = Math.max(high[k], points[i]); }
  const span = low.map((l, k) => high[k] - l), one = { parts: 1, of: counts.map(() => 0), middles: [low.map((l, k) => l + span[k] / 2) as V3], base: 0, swings: [], leaves: [], stuck: 0, loose: false };
  if (counts.length < 2) return one;
  const step = Math.max(STEP, Math.cbrt(span[0] * span[1] * span[2] / ROOM)), n = span.map((s) => Math.ceil(s / step) + 2) as V3, start = low.map((l) => l - step) as V3;
  const l = yield* scaled(lines(points, counts, start, step, n[0], n[1]), 0, 0.15), of = yield* scaled(fused(l, counts.length, fuse, volumesOf(points, counts).volumes), 0.15, 0.2), parts = Math.max(...of) + 1;
  if (parts < 2) return one;
  const s: Space = { label: new Uint8Array(n[0] * n[1] * n[2]), low: start, step, n }, size = new Float64Array(parts), sum = Array.from({ length: parts }, () => [0, 0, 0]);
  yield* scaled(inside(l, counts.length, (c, a, b, shell) => {
    const x = c % n[0], y = Math.floor(c / n[0]), p = of[shell], long = b - a;
    size[p] += long; sum[p][0] += long * (start[0] + (x + 0.5) * step); sum[p][1] += long * (start[1] + (y + 0.5) * step); sum[p][2] += long * (a + b) / 2;
    for (let z = Math.max(0, Math.ceil((a - start[2]) / step - 0.5)), end = Math.min(n[2] - 1, Math.floor((b - start[2]) / step - 0.5)); z <= end; z++) s.label[z * n[0] * n[1] + c] = p + 1;
  }), 0.2, 0.3);
  const middles = sum.map((v, p) => v.map((x) => x / size[p]) as V3), base = size.indexOf(Math.max(...size)), dots = spread(points, counts, of, parts, 5000), skin = dots.map((x) => x.out), out: Moves = { parts, of, middles, base, swings: [], leaves: [], stuck: 0, loose: false };

  // Which parts are next to each other, and where.
  const reach = [0.35, 0.75], touch = new Map<number, number[]>(), facing = new Map<number, number[]>();
  for (let p = 0; p < parts; p++) {
    yield 0.3 + 0.1 * p / parts;
    for (let i = 0; i < skin[p].length; i += 3) { const [x, y, z] = [skin[p][i], skin[p][i + 1], skin[p][i + 2]], seen = new Set<number>(); for (const d of reach) for (let q = 0; q < 10; q++) { const o = q < 8 ? [Math.cos(q * Math.PI / 4) * d, Math.sin(q * Math.PI / 4) * d, 0] : [0, 0, q === 8 ? d : -d], b = at(s, x + o[0], y + o[1], z + o[2]) - 1; if (b >= 0 && b !== p) seen.add(b); } for (const b of seen) { const key = p * parts + b, list = touch.get(key); const way = dots[p].face.subarray(i, i + 3); if (list) { list.push(x, y, z); facing.get(key)!.push(...way); } else { touch.set(key, [x, y, z]); facing.set(key, [...way]); } } }
  }
  const pairs: [number, number][] = [];
  for (let a = 0; a < parts; a++) for (let b = a + 1; b < parts; b++) if ((touch.get(a * parts + b)?.length ?? 0) + (touch.get(b * parts + a)?.length ?? 0) >= 18) pairs.push([a, b]);
  out.loose = !pairs.length;
  const mean = (p: ArrayLike<number>) => { const m: V3 = [0, 0, 0]; for (let i = 0; i < p.length; i++) m[i % 3] += p[i] / (p.length / 3); return m; };
  const done = new Set<number>();

  // Gears: teeth of the same pitch that mesh, and stay clear of each other through a whole tooth.
  const mesh: { a: number; b: number; ratio: number }[] = [], count = new Array(parts).fill(0);
  for (const [a, b] of pairs) {
    const pa = touch.get(a * parts + b) ?? [], pb = touch.get(b * parts + a) ?? []; if (pa.length < 9 || pb.length < 9) continue;
    const far = (p: number[], c: V3) => { let r = 0; for (let i = 0; i < p.length; i += 3) r += Math.hypot(p[i] - c[0], p[i + 1] - c[1]) / (p.length / 3); return r; }, ra = far(pa, middles[a]), rb = far(pb, middles[b]), z = (mean(pa)[2] + mean(pb)[2]) / 2;
    const ta = teeth(s, a, middles[a], ra, z), tb = teeth(s, b, middles[b], rb, z); if (!ta || !tb || Math.abs(ra / ta - rb / tb) > 0.16 * ra / ta) continue;
    const d = Math.hypot(middles[a][0] - middles[b][0], middles[a][1] - middles[b][1]), within = Math.abs(d - Math.abs(ra - rb)) < Math.abs(d - ra - rb);
    mesh.push({ a, b, ratio: (within ? 1 : -1) * ta / tb }); count[a] = ta; count[b] = tb;
  }
  yield 0.45;
  if (mesh.length) {
    const rates = new Array(parts).fill(0); rates[mesh[0].a] = 1; let sound = true;
    for (let q = 0; q < parts; q++) for (const { a, b, ratio } of mesh) { if (rates[a] && !rates[b]) rates[b] = rates[a] * ratio; else if (rates[b] && !rates[a]) rates[a] = rates[b] / ratio; else if (rates[a] && Math.abs(rates[b] - rates[a] * ratio) > 1e-6) sound = false; }
    for (let q = 1; q <= 6 && sound; q++) for (const { a, b } of mesh) {
      yield 0.45 + 0.02 * q;
      const turn = q / 6 * 2 * Math.PI / count[mesh[0].a], ta = around([0, 0, 1], turn * rates[a]), back = around([0, 0, 1], -turn * rates[b]), ca = middles[a], cb = middles[b], p = skin[a].slice();
      for (let i = 0; i < p.length; i += 3) { const v = mul(ta, [p[i] - ca[0], p[i + 1] - ca[1], p[i + 2] - ca[2]]); for (let k = 0; k < 3; k++) p[i + k] = v[k] + ca[k]; }
      if (hits(s, p, back, cb, [0, 0, 0], (l) => l === b + 1, 25) > 25) sound = false;
    }
    if (sound) {
      const inner = mesh.filter((m) => m.ratio > 0), ring = inner.length ? [...new Set(inner.flatMap((m) => [m.a, m.b]))].sort((a, b) => count[b] - count[a])[0] : undefined;
      out.gears = { rates, at: middles, teeth: count, ring }; rates.forEach((r, i) => { if (r) done.add(i); });
    }
  }

  const made = new Map<number, Shape[]>(), solids = (part: number) => { let l = made.get(part); if (!l) { l = []; let i = 0; counts.forEach((n, x) => { if (of[x] === part) l!.push(shape(points.slice(i, i + n * 9))); i += n * 9; }); made.set(part, l); } return l; };
  // Joints: the place and direction around which one part turns furthest before it hits the other.
  const axes: V3[] = [[0, 0, 1], [1, 0, 0], [0, 1, 0]], joints: { a: number; b: number; at: V3; axis: V3; from: number; to: number }[] = [];
  for (const [i, [a, b]] of pairs.entries()) {
    if (done.has(a) && done.has(b)) continue;
    const both = [...touch.get(a * parts + b) ?? [], ...touch.get(b * parts + a) ?? []], c = mean(both), min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    both.forEach((v, k) => { min[k % 3] = Math.min(min[k % 3], v); max[k % 3] = Math.max(max[k % 3], v); });
    const wide = Math.hypot(...min.map((v, k) => max[k] - v)) / 2 + 4, pa: Float32Array = near(skin[a], c, wide, 700), pb: Float32Array = near(skin[b], c, wide, 700);
    const push = (d: V3) => { const far = 2.5, most = 3; let n = 0; for (let q = 1; q <= 5; q++) { const v = d.map((x) => x * far * q / 5) as V3; n = Math.max(n, hits(s, pb, undefined, c, v, (l) => l === a + 1, most) + hits(s, pa, undefined, c, v.map((x) => -x) as V3, (l) => l === b + 1, most)); } return n > most; };
    const reach = (p: V3, axis: V3, way: number, most: number, fine: number, A = pa, B = pb) => { let t = 0; for (let q = fine; q <= most + 1e-9; q += fine) { const m = around(axis, way * q), k = around(axis, -way * q); if (hits(s, B, m, p, [0, 0, 0], (l) => l === a + 1, 1) > 1 || hits(s, A, k, p, [0, 0, 0], (l) => l === b + 1, 1) > 1) break; t = q; } return t; };
    let best: typeof joints[number] | undefined, score = 0;
    for (const axis of axes) {
      yield 0.6 + 0.3 * i / pairs.length;
      const [u, v] = axes.filter((x) => x !== axis);
      // Something that just lifts away isn't on a joint: a joint holds it across its axis.
      if ([u, v].some((d) => !push(d) || !push(d.map((x) => -x) as V3))) continue;
      const ku = u.indexOf(1), kv = v.indexOf(1); let p = c.slice() as V3, wu = (max[ku] - min[ku]) / 2 + 1, wv = (max[kv] - min[kv]) / 2 + 1, top = -1;
      for (let round = 0; round < 4; round++) {
        const from = p.slice() as V3, N = round ? 2 : 5; let here = p;
        for (let x = -N; x <= N; x++) for (let y = -N; y <= N; y++) { const q = from.slice() as V3; q[ku] += wu * x / N; q[kv] += wv * y / N; const f = 4 * Math.PI / 180, r = Math.min(reach(q, axis, 1, 0.8, f), 0.8) + Math.min(reach(q, axis, -1, 0.8, f), 0.8) - 1e-4 * Math.hypot(x, y); if (r > top) { top = r; here = q; } }
        p = here; wu /= round ? 2 : 4; wv /= round ? 2 : 4;
        yield 0.6 + 0.3 * i / pairs.length;
      }
      if (top <= score || top < 0.12) continue;
      score = top; best = { a, b, at: p, axis, from: 0, to: 0 };
    }
    if (!best) continue;
    const fine = Math.PI / 180, ku = best.axis[0] ? 1 : 0, kv = best.axis[2] ? 1 : 2, range = (p: V3) => [1, -1].map((way) => reach(p, best!.axis, way, Math.PI, fine, skin[a], skin[b])), was = range(best.at);
    // The search takes any place that lets it turn far, and with some play in the joint that can be beside its middle.
    const middle = pin(both, [...facing.get(a * parts + b) ?? [], ...facing.get(b * parts + a) ?? []], best.at, ku, kv), then = range(middle), better = then[0] + then[1] > 0.8 * (was[0] + was[1]), p = better ? middle : best.at, [to, from] = (better ? then : was).map((far, i) => limit(solids(a), solids(b), p, best!.axis, i ? -1 : 1, far));
    if (to + from > 0.1) joints.push({ ...best, at: p, to, from: -from });
  }
  if (joints.length) {
    // From the largest part outwards, each joint carries what hangs on it.
    const seen = new Set<number>();
    for (const root of [base, ...size.keys()]) { if (seen.has(root) || !joints.some((j) => j.a === root || j.b === root)) continue; seen.add(root); done.add(root); const queue = [root]; while (queue.length) { const on = queue.shift()!; for (const j of joints) { const p = j.a === on ? j.b : j.b === on ? j.a : -1; if (p < 0 || seen.has(p)) continue; seen.add(p); done.add(p); queue.push(p); out.swings.push({ on, part: p, at: j.at, axis: j.axis, ...(j.a === on ? { from: j.from, to: j.to } : { from: -j.to, to: -j.from }), share: 1 }); } } }
  }

  // Each joint was tried alone. With all of them moving, parts that aren't on one joint can meet, and then the joints between them swing less.
  if (out.swings.length > 1) {
    const over = new Map(out.swings.map((x) => [x.part, x])), all = [...new Set(out.swings.flatMap((x) => [x.on, x.part]))], few = all.map((p) => near(skin[p], [0, 0, 0], Infinity, 1500)), NONE: Place = { turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], shift: [0, 0, 0] }, zero: V3 = [0, 0, 0];
    const up = (p: number) => { const l: Swing[] = []; for (let x = over.get(p); x; x = over.get(x.on)) l.push(x); return l; };
    const ball = few.map((p) => { const c = mean(p); let r = 0; for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2])); return { c, r }; }), put = (m: Place, c: V3) => mul(m.turn, c).map((v, k) => v + m.shift[k]);
    const into = (a: number, b: number, A: Place, B: Place) => { const back = flip(B.turn); return hits(s, few[a], times(back, A.turn), zero, mul(back, A.shift.map((v, k) => v - B.shift[k])), (l) => l === all[b] + 1, 400); };
    const rest = all.map((_, a) => all.map((_, b) => a === b ? 0 : into(a, b, NONE, NONE)));
    for (let t = 0; t < 9; t += 0.05) for (let tries = 0; tries < 12; tries++) {
      const now = swung(out.swings, t, 1), at = all.map((p) => now.get(p) ?? NONE), less = new Set<Swing>();
      for (let a = 0; a < all.length; a++) for (let b = 0; b < all.length; b++) {
        if (a === b || over.get(all[a])?.on === all[b] || over.get(all[b])?.on === all[a]) continue;
        const u = put(at[a], ball[a].c), v = put(at[b], ball[b].c); if (Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) > ball[a].r + ball[b].r || into(a, b, at[a], at[b]) <= rest[a][b]) continue;
        const one = up(all[a]), two = up(all[b]); for (const x of [...one, ...two]) if (one.includes(x) !== two.includes(x) && x.to - x.from <= 6.2) less.add(x);
      }
      if (!less.size) break;
      for (const x of less) x.share *= 0.85;
    }
    yield 0.9;
  }

  // The rest: which come away in a straight line, one after another.
  const rest = [...size.keys()].filter((p) => !done.has(p) && p !== base).sort((a, b) => size[a] - size[b]), there = new Set(size.keys()), whole = Math.hypot(...span), ways: V3[] = [[0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, -1]], few = skin.map((p) => near(p, middles[0], Infinity, 1500));
  const gone = (p: number, way: V3, more: Partial<Leaves>) => {
    out.leaves.push({ part: p, way, far: length(few[p], way) * 0.5 + whole * 0.12, ...more }); rest.splice(rest.indexOf(p), 1); if (!more.pitch) there.delete(p);
  };
  // First what slides free, then what snaps past a small lip, then what unscrews. After each one, others may have come free.
  const tries: ((p: number, into: (l: number) => boolean, start: number) => [V3, Partial<Leaves>] | undefined)[] = [6, 45].map((lip) => (p, into, start) => {
    const most = start * 1.15 + lip, way = ways.find((d) => { for (let t = 0.4; t < whole; t += t < 4 ? 0.4 : 1.5) if (hits(s, few[p], undefined, middles[p], d.map((x) => x * t) as V3, into, most) > most) return false; return true; });
    return way && [way, lip > 6 ? { snaps: true } : {}];
  });
  tries.push((p, into, start) => {
    // It has to be held when it doesn't turn, and to follow the same thread for almost two turns when it does.
    const most = start * 1.3 + 15; let best: [V3, Partial<Leaves>] | undefined, score = 0;
    for (const d of ways) {
      const long = length(few[p], d);
      for (let pitch = 1; pitch <= 8; pitch += 0.25) for (const hand of [1, -1]) {
        if ([0.25, 0.5, 0.75].every((x) => hits(s, few[p], undefined, middles[p], d.map((v) => v * pitch * x) as V3, into, most) <= most)) continue;
        let worst = 0, got = 0;
        for (let t = pitch / 8; t <= long; t += pitch * (t < 2 * pitch ? 1 / 8 : 3 / 8)) { const n = hits(s, few[p], around(d, hand * t / pitch * 2 * Math.PI), middles[p], d.map((x) => x * t) as V3, into, most); if (n > most) break; worst = Math.max(worst, n); got = t; }
        const now = got / long - worst / most * 0.2;
        if (got >= 1.75 * pitch && now > score) { score = now; best = [d, { pitch: pitch * hand, far: got }]; }
      }
    }
    return best;
  });
  for (let q = 0; q < tries.length && rest.length;) {
    let found = false;
    for (const p of [...rest]) {
      yield 0.9 + 0.1 * (1 - rest.length / parts);
      const into = (l: number) => l !== p + 1 && there.has(l - 1), way = tries[q](p, into, hits(s, few[p], undefined, middles[p], [0, 0, 0], into, Infinity));
      if (way) { gone(p, ...way); found = true; }
    }
    q = found ? 0 : q + 1;
  }
  out.stuck = rest.length;
  return out;
}
