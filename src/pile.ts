// Pieces that fall together. They meet on their real triangles, kept in a tree so that only the few that are close are looked at.
import { BufferAttribute, BufferGeometry, Box3, Line3, Matrix4, Vector3 } from "three";
import { ConvexHull } from "three/addons/math/ConvexHull.js";
import { MeshBVH, ExtendedTriangle } from "three-mesh-bvh";
import { cross, dot, GRAVITY, mul, type Rigid, type V3 } from "./play.ts";

/** A closed solid with its tree. */
export type Shape = { tree: MeshBVH; at: ArrayLike<number>; box: Box3; /** the plane of each triangle, as a normal and how far along it */ planes: Float64Array; /** points spread over its skin. Two faces that lie flat on each other cross nowhere, and only these tell that one has sunk in. */ spots: Float64Array; sight: Sight; /** the box around each triangle */ boxes: Float64Array; /** and around those of each leaf of the tree, once it was asked for */ leaves: Float64Array; moved?: Float64Array };
export const shape = (points: Float32Array): Shape => { const g = new BufferGeometry(); g.setAttribute("position", new BufferAttribute(points, 3)); const tree = new MeshBVH(g, { indirect: true }); const planes = new Float64Array(points.length / 9 * 4); for (let o = 0, q = 0; o < points.length; o += 9, q += 4) { const n = facing(points, o); planes.set(n, q); planes[q + 3] = dot(n, [points[o], points[o + 1], points[o + 2]]); } const boxes = new Float64Array(points.length / 9 * 6); for (let o = 0, q = 0; o < points.length; o += 9, q += 6) around(points, o, boxes, q); return { tree, at: points, box: tree.getBoundingBox(new Box3()), planes, spots: spread(points), sight: sight(points), boxes, leaves: new Float64Array(boxes.length).fill(NaN) }; };
const around = (p: ArrayLike<number>, o: number, to: Float64Array, q: number) => { for (let k = 0; k < 3; k++) { const a = p[o + k], b = p[o + 3 + k], c = p[o + 6 + k]; to[q + k] = Math.min(a, b, c); to[q + 3 + k] = Math.max(a, b, c); } };
/** Only the corners that can ever touch a flat floor: those of the hull around it. */
export function outer(p: ArrayLike<number>): Float32Array {
  const once = new Map<string, Vector3>(); for (let i = 0; i < p.length; i += 3) once.set(`${p[i]},${p[i + 1]},${p[i + 2]}`, new Vector3(p[i], p[i + 1], p[i + 2])); const all = [...once.values()], out = new Set<Vector3>(); if (all.length < 5) return Float32Array.from(p);
  const h = new ConvexHull().setFromPoints(all); for (const f of h.faces) { let e = f.edge; do { out.add(e.head().point); e = e.next; } while (e !== f.edge); } return Float32Array.from([...out].flatMap((v) => v.toArray()));
}
/** As many on every part of the skin for its size, and the same every time. */
function spread(p: ArrayLike<number>, many = 160) {
  const n = p.length / 9, size = new Float64Array(n), out = new Float64Array(3 * many); let all = 0, sum = 0, k = 0; for (let t = 0; t < n; t++) { const o = t * 9; all += size[t] = Math.hypot(...cross([p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]], [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]])); }
  for (let t = 0; t < n; t++) for (sum += size[t]; k < many && (k + 0.5) / many * all < sum; k++) { let u = k * 0.7548777 % 1, v = k * 0.5698403 % 1; if (u + v > 1) { u = 1 - u; v = 1 - v; } for (let i = 0; i < 3; i++) out[k * 3 + i] = p[t * 9 + i] * (1 - u - v) + p[t * 9 + 3 + i] * u + p[t * 9 + 6 + i] * v; }
  return out.subarray(0, 3 * k);
}
export type Touch = { p: V3; /** out of the second one */ n: V3; deep: number; /** two edges that cross in a spot too small to matter */ guess?: boolean };
const SAME = new Matrix4(), AWAY = new Vector3(0.4871, 0.3129, 0.8154).normalize(), P = new Vector3(), Q = new Vector3(), L = new Line3(), near = { point: new Vector3(), distance: 0, faceIndex: 0 };
const one = new ExtendedTriangle(), two = new ExtendedTriangle(); let count = 0; const stack = new Float64Array(9 * 200);
const facing = (p: ArrayLike<number>, o: number): V3 => { const u: V3 = [p[o + 3] - p[o], p[o + 4] - p[o + 1], p[o + 5] - p[o + 2]], v: V3 = [p[o + 6] - p[o], p[o + 7] - p[o + 1], p[o + 8] - p[o + 2]], n = cross(u, v), l = Math.hypot(...n) || 1; return n.map((x) => x / l) as V3; };
const normal = (s: Shape, face: number): V3 => [s.planes[face * 4], s.planes[face * 4 + 1], s.planes[face * 4 + 2]];
/** The triangles as seen along one slanted way, sorted into small squares: which ones are ahead of a point is then known at once. */
type Sight = { low: number[]; size: number; n: number[]; from: Int32Array; list: Int32Array; flat: Float64Array };
const SIDE = cross(AWAY.toArray() as V3, [0, 0, 1]).map((v, _, a) => v / Math.hypot(...a)) as V3, RISE = cross(AWAY.toArray() as V3, SIDE);
function sight(at: ArrayLike<number>): Sight {
  const many = at.length / 9, flat = new Float64Array(6 * many), low = [Infinity, Infinity], high = [-Infinity, -Infinity];
  for (let i = 0, k = 0; i < at.length; i += 3) for (const way of [SIDE, RISE]) { const v = flat[k] = way[0] * at[i] + way[1] * at[i + 1] + way[2] * at[i + 2], o = k++ & 1; low[o] = Math.min(low[o], v); high[o] = Math.max(high[o], v); }
  const size = Math.max(1e-6, Math.sqrt((high[0] - low[0]) * (high[1] - low[1]) / Math.max(64, many * 2)), (high[0] - low[0]) / 1000, (high[1] - low[1]) / 1000), n = [0, 1].map((o) => Math.floor((high[o] - low[o]) / size) + 1), from = new Int32Array(n[0] * n[1] + 1);
  // Row by row, as wide as the triangle is in that row. Needles would fill whole rows of squares otherwise.
  const each = (see: (c: number, t: number) => void) => { for (let t = 0, k = 0; t < many; t++, k += 6) {
    const top = Math.max(flat[k + 1], flat[k + 3], flat[k + 5]), end = Math.floor((top - low[1]) / size); for (let y = Math.floor((Math.min(flat[k + 1], flat[k + 3], flat[k + 5]) - low[1]) / size); y <= end; y++) {
      const a = low[1] + (y - 1e-6) * size, b = low[1] + (y + 1 + 1e-6) * size; let left = Infinity, right = -Infinity;
      for (let e = 0; e < 6; e += 2) { const u = flat[k + e], v = flat[k + e + 1], du = flat[k + (e + 2) % 6] - u, dv = flat[k + (e + 2) % 6 + 1] - v; if (v >= a && v <= b) { left = Math.min(left, u); right = Math.max(right, u); } for (const h of [a, b]) { const q = (h - v) / dv; if (q > 0 && q < 1) { left = Math.min(left, u + q * du); right = Math.max(right, u + q * du); } } }
      for (let x = Math.max(0, Math.floor((left - low[0]) / size - 1e-6)), last = Math.min(n[0] - 1, Math.floor((right - low[0]) / size + 1e-6)); x <= last; x++) see(y * n[0] + x, t);
    }
  } };
  each((c) => { from[c + 1]++; }); for (let c = 0; c < n[0] * n[1]; c++) from[c + 1] += from[c];
  const list = new Int32Array(from[n[0] * n[1]]), next = from.slice(); each((c, t) => { list[next[c]++] = t; });
  return { low, size, n, from, list, flat };
}
/** How far a point in a closed solid is from its skin along that way, or -1 outside. The first thing seen from inside is the back of a triangle. */
function inside(s: Shape, p: Vector3): number {
  if (!s.box.containsPoint(p)) return -1;
  const { low, size, n, from, list, flat } = s.sight, u = SIDE[0] * p.x + SIDE[1] * p.y + SIDE[2] * p.z, v = RISE[0] * p.x + RISE[1] * p.y + RISE[2] * p.z, x = Math.floor((u - low[0]) / size), y = Math.floor((v - low[1]) / size), N = s.planes; let first = Infinity, back = false;
  if (x < 0 || y < 0 || x >= n[0] || y >= n[1]) return -1;
  for (let q = from[y * n[0] + x], end = from[y * n[0] + x + 1]; q < end; q++) {
    const t = list[q], k = t * 6, au = flat[k] - u, av = flat[k + 1] - v, bu = flat[k + 2] - u, bv = flat[k + 3] - v, cu = flat[k + 4] - u, cv = flat[k + 5] - v, A = au * bv - av * bu, B = bu * cv - bv * cu, C = cu * av - cv * au;
    if (!(A >= 0 && B >= 0 && C >= 0 || A <= 0 && B <= 0 && C <= 0)) continue;
    const o = t * 4, along = N[o] * AWAY.x + N[o + 1] * AWAY.y + N[o + 2] * AWAY.z; if (Math.abs(along) < 1e-12) continue;
    const far = (N[o + 3] - N[o] * p.x - N[o + 1] * p.y - N[o + 2] * p.z) / along; if (far >= 0 && far < first) { first = far; back = along > 0; }
  }
  return back ? first : -1;
}

/** Where solid `a` is in solid `b`. The matrices put each in the world. */
export function touches(a: Shape, b: Shape, A: Matrix4, B: Matrix4, most = 600): Touch[] {
  const back = B.clone().invert(), to = back.clone().multiply(A), box = a.box.clone().applyMatrix4(to); if (!box.intersectsBox(b.box)) return [];
  const met = new Box3(), mine = new Set<number>(), theirs = new Set<number>(), cross2: { p: Vector3; face: number; long: number }[] = []; let n = 0;
  // Most triangles whose boxes overlap lie wholly on one side of each other. That is told from their planes, before the full test.
  const m = to.elements, v = new Float64Array(9), p = b.at, side = (n: ArrayLike<number>, o: number, w: ArrayLike<number>, i = 0) => { let over = 0, under = 0; for (let k = i; k < i + 9; k += 3) { const d = n[o] * w[k] + n[o + 1] * w[k + 1] + n[o + 2] * w[k + 2] - n[o + 3]; if (d > -1e-5) over++; if (d < 1e-5) under++; } return over < 3 && under < 3; }, plane = [0, 0, 0, 0], B6 = b.boxes;
  // What has been moved once is kept, because the same triangle meets many leaves of the other tree.
  const moved = (a.moved ??= new Float64Array(a.at.length / 9 * 19)), turn = ++count;
  b.tree.bvhcast(a.tree, to, { intersectsRanges: (o1: number, c1: number, o2: number, c2: number) => {
    const L6 = o1 * 6, leaf = b.leaves; if (Number.isNaN(leaf[L6])) { for (let k = 0; k < 3; k++) { leaf[L6 + k] = Infinity; leaf[L6 + 3 + k] = -Infinity; } for (let i = o1; i < o1 + c1; i++) { const h = b.tree.resolveTriangleIndex(i) * 6; for (let k = 0; k < 3; k++) { leaf[L6 + k] = Math.min(leaf[L6 + k], B6[h + k]); leaf[L6 + 3 + k] = Math.max(leaf[L6 + 3 + k], B6[h + 3 + k]); } } }
    for (let j = o2; j < o2 + c2; j++) {
      const f = a.tree.resolveTriangleIndex(j), M = f * 19;
      if (moved[M + 18] !== turn) { moved[M + 18] = turn; const q = f * 9, x = a.at; for (let k = 0; k < 9; k += 3) { const X = x[q + k], Y = x[q + k + 1], Z = x[q + k + 2]; moved[M + k] = m[0] * X + m[4] * Y + m[8] * Z + m[12]; moved[M + k + 1] = m[1] * X + m[5] * Y + m[9] * Z + m[13]; moved[M + k + 2] = m[2] * X + m[6] * Y + m[10] * Z + m[14]; } around(moved, M, moved, M + 9); }
      const x0 = moved[M + 9], y0 = moved[M + 10], z0 = moved[M + 11], x1 = moved[M + 12], y1 = moved[M + 13], z1 = moved[M + 14]; if (leaf[L6] > x1 || leaf[L6 + 3] < x0 || leaf[L6 + 1] > y1 || leaf[L6 + 4] < y0 || leaf[L6 + 2] > z1 || leaf[L6 + 5] < z0) continue;
      let set = false;
      for (let i = o1; i < o1 + c1; i++) {
        const g = b.tree.resolveTriangleIndex(i), w = g * 9, h = g * 6; if (B6[h] > x1 || B6[h + 3] < x0 || B6[h + 1] > y1 || B6[h + 4] < y0 || B6[h + 2] > z1 || B6[h + 5] < z0) continue;
        if (!set) { set = true; const r = f * 4, N = a.planes; for (let k = 0; k < 9; k++) v[k] = moved[M + k]; plane[0] = m[0] * N[r] + m[4] * N[r + 1] + m[8] * N[r + 2]; plane[1] = m[1] * N[r] + m[5] * N[r + 1] + m[9] * N[r + 2]; plane[2] = m[2] * N[r] + m[6] * N[r + 1] + m[10] * N[r + 2]; plane[3] = plane[0] * v[0] + plane[1] * v[1] + plane[2] * v[2]; two.a.fromArray(v, 0); two.b.fromArray(v, 3); two.c.fromArray(v, 6); two.needsUpdate = true; }
        if (!side(b.planes, g * 4, v) || !side(plane, 0, p, w)) continue;
        one.a.fromArray(p, w); one.b.fromArray(p, w + 3); one.c.fromArray(p, w + 6); one.needsUpdate = true;
        if (!one.intersectsTriangle(two, L, true) || L.distanceSq() < 1e-12) continue;
        met.expandByPoint(L.start).expandByPoint(L.end); mine.add(f); theirs.add(g); if (n < 8) cross2.push({ p: L.getCenter(new Vector3()), face: g, long: L.distance() }); if (++n >= most) return true;
      }
    }
    return false;
  } });
  const out: Touch[] = [], from = to.clone().invert(), seen = new Set<string>();
  const look = (faces: Set<number>, s: Shape, o: Shape, into: Matrix4, world: Matrix4, sign: number) => {
    seen.clear(); for (const f of faces) for (let k = 0; k < 9; k += 3) { const i = f * 9 + k, id = `${s.at[i]},${s.at[i + 1]},${s.at[i + 2]}`; if (seen.has(id)) continue; seen.add(id); point(s.at, i, o, into, world, sign); }
    // A large triangle can go in without any corner of it. It is looked at in small steps, where the two cross.
    if (n) {
      const zone = sign > 0 ? met : met.clone().applyMatrix4(from), fine = Math.max(0.3, zone.getSize(Q).length() / 6), low = zone.min.toArray().map((v) => v - 0.01), high = zone.max.toArray().map((v) => v + 0.01), t = new Float64Array(9), c = [0, 0, 0]; let left = 300;
      for (const f of faces) {
        let top = 0; for (let k = 0; k < 9; k += 3) { P.set(s.at[f * 9 + k], s.at[f * 9 + k + 1], s.at[f * 9 + k + 2]).applyMatrix4(into); stack[top++] = P.x; stack[top++] = P.y; stack[top++] = P.z; }
        while (top && left > 0) {
          top -= 9; for (let k = 0; k < 9; k++) t[k] = stack[top + k];
          if (Math.max(t[0], t[3], t[6]) < low[0] || Math.min(t[0], t[3], t[6]) > high[0] || Math.max(t[1], t[4], t[7]) < low[1] || Math.min(t[1], t[4], t[7]) > high[1] || Math.max(t[2], t[5], t[8]) < low[2] || Math.min(t[2], t[5], t[8]) > high[2]) continue;
          const u = Math.hypot(t[0] - t[3], t[1] - t[4], t[2] - t[5]), v = Math.hypot(t[3] - t[6], t[4] - t[7], t[5] - t[8]), w = Math.hypot(t[6] - t[0], t[7] - t[1], t[8] - t[2]), long = Math.max(u, v, w);
          const A = long === u ? 0 : long === v ? 3 : 6, B = (A + 3) % 9, C = (A + 6) % 9; if (long > fine && top < stack.length - 18) { for (let k = 0; k < 3; k++) { const mid = (t[A + k] + t[B + k]) / 2; stack[top + k] = t[A + k]; stack[top + 3 + k] = mid; stack[top + 6 + k] = t[C + k]; stack[top + 9 + k] = mid; stack[top + 12 + k] = t[B + k]; stack[top + 15 + k] = t[C + k]; } top += 18; continue; }
          left--; for (let k = 0; k < 3; k++) c[k] = (t[A + k] + t[B + k] + t[C + k]) / 3; point(c, 0, o, SAME, world, sign);
        }
      }
    }
    for (let i = 0; i < s.spots.length; i += 3) point(s.spots, i, o, into, world, sign);
  }, point = (at: ArrayLike<number>, i: number, o: Shape, into: Matrix4, world: Matrix4, sign: number) => {
    P.set(at[i], at[i + 1], at[i + 2]).applyMatrix4(into); const far = inside(o, P); if (far < 0) return;
    o.tree.closestPointToPoint(P, near, 0, far * 1.001 + 1e-6); const d = near.distance; Q.copy(near.point).sub(P); const way: V3 = d > 1e-4 ? [Q.x / d, Q.y / d, Q.z / d] : normal(o, near.faceIndex); Q.set(...way).transformDirection(world); P.applyMatrix4(world);
    out.push({ p: P.toArray() as V3, n: [Q.x * sign, Q.y * sign, Q.z * sign], deep: d });
  };
  look(mine, a, b, to, B, 1); look(theirs, b, a, from, A, -1);
  // Two edges can cross with no corner inside. Then the faces that meet say which way is out.
  if (!out.length) for (const c of cross2) { Q.set(...normal(b, c.face)).transformDirection(B); out.push({ p: c.p.applyMatrix4(B).toArray() as V3, n: Q.toArray() as V3, deep: Math.min(0.05, c.long / 2), guess: true }); }
  return out;
}

/** A piece among others. One that isn't loose is held where it is. */
export type Piece = { r: Rigid; loose: boolean; shapes: Shape[] };
export const place = (r: Rigid, m = new Matrix4()) => { const t = r.turn, c = r.heft.middle, w = mul(t, c); return m.set(t[0], t[1], t[2], r.middle[0] - w[0], t[3], t[4], t[5], r.middle[1] - w[1], t[6], t[7], t[8], r.middle[2] - w[2], 0, 0, 0, 1); };
/** What a piece has in it, of moving and turning and, with `all`, of its height. */
const energy = (r: Rigid, all = true) => r.heft.mass * ((all ? GRAVITY * 1000 * r.middle[2] : 0) + dot(r.speed, r.speed) / 2) + dot(r.spin, mul(r.easy(true), r.spin)) / 2;
/** So little is left of an overlap that it can't be seen, in mm, and how far apart they are put, so that they don't touch again at once. */
const CLOSE = 0.008, GAP = 0.004;
export class Pile {
  private readonly pieces: Piece[]; /** seconds since each last got anywhere, and where that was */ private readonly rest: number[]; private readonly spot: { middle: V3; turn: Rigid["turn"] }[] = []; /** seconds since each last lay against another */ private readonly free: number[];
  /** Pairs that were made into each other. They are left alone until they are apart. */
  private readonly wed = new Set<string>();
  /** How each pair lay when it was last seen to be apart. Until one has moved against the other there is nothing new to see. */
  private readonly clear = new Map<string, number[]>(); private readonly wide: number[];
  /** How far in a pair still was after the last step, if it was too much. */
  private last = new Map<string, number>();
  private lies(a: Piece, b: Piece) { const t = b.r.turn, d = [0, 1, 2].map((k) => a.r.middle[k] - b.r.middle[k]), back = (v: ArrayLike<number>) => [0, 1, 2].map((k) => t[k] * v[0] + t[k + 3] * v[1] + t[k + 6] * v[2]), u = a.r.turn; return [...back(d), ...back([u[0], u[3], u[6]]), ...back([u[1], u[4], u[7]]), ...back([u[2], u[5], u[8]])]; }
  private same(was: number[], now: number[], i: number) { return Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]) + this.wide[i] * Math.hypot(...now.slice(3).map((v, k) => v - was[k + 3])) < 0.006; }
  constructor(pieces: Piece[]) {
    this.pieces = pieces; this.rest = pieces.map(() => 0); this.free = pieces.map(() => 1);
    this.wide = pieces.map((p) => { let far = 0; const m = p.r.heft.middle; for (const { at } of p.shapes) for (let i = 0; i < at.length; i += 3) far = Math.max(far, Math.hypot(at[i] - m[0], at[i + 1] - m[1], at[i + 2] - m[2])); return far; });
    this.pairs((a, b, i, j) => { if (this.meet(a, b).some((t) => !t.guess && t.deep > 0.1)) this.wed.add(`${i},${j}`); });
  }
  private pairs(see: (a: Piece, b: Piece, i: number, j: number) => void) { for (let i = 0; i < this.pieces.length; i++) for (let j = i + 1; j < this.pieces.length; j++) if (this.pieces[i].loose || this.pieces[j].loose) see(this.pieces[i], this.pieces[j], i, j); }
  private meet(a: Piece, b: Piece) { const A = place(a.r), B = place(b.r), found = a.shapes.flatMap((s) => b.shapes.flatMap((o) => touches(s, o, A, B))); let seen = this.seen.get(a)?.get(b); if (!seen) { if (!this.seen.has(a)) this.seen.set(a, new Map()); this.seen.get(a)!.set(b, seen = []); } seen.unshift({ at: this.where(a, b), touch: !!found.length, deep: found.reduce((x, t) => t.guess ? x : Math.max(x, t.deep), 0) }); seen.length = Math.min(4, seen.length); return found; }
  /** What was last found for a pair, and where the two were then. Many end a step just where they were already looked at. */
  private readonly seen = new Map<Piece, Map<Piece, { at: number[]; touch: boolean; deep: number }[]>>();
  private where(a: Piece, b: Piece) { return [...a.r.middle, ...a.r.turn, ...b.r.middle, ...b.r.turn]; }
  /** How far a pair is in each other, without the places. */
  private depth(a: Piece, b: Piece) { const at = this.where(a, b), had = this.seen.get(a)?.get(b)?.find((s) => s.at.every((v, k) => v === at[k])); if (had) return had; this.meet(a, b); return this.seen.get(a)!.get(b)![0]; }
  /** Time that has gone by and isn't worked out yet. A slow heap of many pieces takes two steps in one. */
  private owed = 0;
  step(dt: number) {
    // Never further than a wall is thick in one go.
    let fast = 0; for (const { r, loose } of this.pieces) if (loose && r.still <= 0.35) fast = Math.max(fast, Math.hypot(...r.speed)); this.owed += dt; if (this.pieces.length > 3 && fast < 200 && this.owed < 1.5 * dt) return; dt = this.owed; this.owed = 0; const parts = this.pieces.length > 1 ? Math.min(8, Math.max(1, Math.ceil(fast * dt / 1.5))) : 1;
    for (let q = 0; q < parts; q++) this.go(dt / parts);
  }
  private go(dt: number) {
    const were = this.pieces.map(({ r }) => ({ middle: [...r.middle] as V3, turn: r.turn }));
    for (const p of this.pieces) if (p.loose) p.r.step(dt);
    const had = this.pieces.map((p) => p.loose ? energy(p.r) : 0);
    for (const i of this.free.keys()) this.free[i] += dt;
    /** Those that found no way out, and go back to where they were a moment ago, which was clear. Only their new speeds stay. */
    const back = new Set<number>(), undo = (i: number) => { if (!this.pieces[i].loose || back.has(i)) return; back.add(i); const { r } = this.pieces[i]; r.middle = were[i].middle; r.turn = were[i].turn; for (let k = 0; k < 3; k++) { r.speed[k] *= 0.9; r.spin[k] *= 0.9; } };
    /** Too far in, and not on its way out: those may go on. */
    const deep = (now: number, id: string) => { const was = this.last.get(id) ?? 0; if (now > 3 * CLOSE && now > was - 1e-4) return true; if (now > 3 * CLOSE) next.set(id, now); return false; }, next = new Map<string, number>();
    /** Which ones touch each other now. */
    const group = this.pieces.map((_, i) => i);
    this.pairs((a, b, i, j) => {
      const asleep = (p: Piece) => !p.loose || p.r.still > 0.35; if (asleep(a) && asleep(b)) return;
      const id = `${i},${j}`, now = this.lies(a, b), was = this.clear.get(id);
      if (Math.hypot(now[0], now[1], now[2]) > this.wide[i] + this.wide[j] || was && this.same(was, now, i)) return;
      let found = this.meet(a, b); this.clear.delete(id); if (!found.length) this.clear.set(id, now); if (this.wed.has(id)) { if (!found.length) this.wed.delete(id); return; } if (!found.length) return;
      this.hit(a, b, found); this.free[i] = this.free[j] = 0; { const from = group[j], to = group[i]; group.forEach((g, k) => { if (g === from) group[k] = to; }); }
      // One that went back stays there for the rest of this step, or it would be neither where it was clear nor looked at again.
      const free = (p: Piece, k: number) => p.loose && !back.has(k);
      for (let look = 0; look < 3 && found.length && (free(a, i) || free(b, j)); look++) {
        // Each push is taken off what the others still are in, and then the triangles are asked again.
        let done = true;
        for (let q = 0; q < 16; q++) {
          const t = found.reduce((x, y) => y.deep > x.deep ? y : x); if (t.deep < (look || q ? CLOSE : 0)) break; done = t.deep < 2 * CLOSE && done;
          // The heavier one gives way less, and one that would be pushed into the floor not at all.
          const down = (r: Rigid, by: number) => by * t.n[2] < -0.3 && r.lowest() < 0.02; let ma = free(a, i) ? 1 / a.r.heft.mass : 0, mb = free(b, j) ? 1 / b.r.heft.mass : 0; if (ma && mb) { if (down(a.r, 1)) ma = 0; else if (down(b.r, -1)) mb = 0; }
          const by = (t.deep + GAP) / (ma + mb), up = [0, 0]; for (let k = 0; k < 3; k++) { a.r.middle[k] += t.n[k] * by * ma; b.r.middle[k] -= t.n[k] * by * mb; }
          for (const [i, r] of [ma && a.r, mb && b.r].entries()) if (r && (i ? -1 : 1) * t.n[2] < 0) { const low = r.lowest(); if (low < 0) { r.middle[2] -= low; up[i] = -low; } }
          for (const o of found) o.deep -= dot(o.n, t.n) * (t.deep + GAP) + o.n[2] * (up[0] - up[1]);
        }
        found = this.meet(a, b); if (done && found.every((t) => t.guess || t.deep < 3 * CLOSE)) break;
      }
      if (deep(this.depth(a, b).deep, id)) { undo(i); undo(j); }
    });
    // Moving them out of each other may have lifted one. That height is paid for with their speed, so together they never gain anything. Too much of it and the way out was the wrong one.
    for (const g of new Set(group)) {
      const near = group.flatMap((x, i) => x === g && this.pieces[i].loose && this.free[i] === 0 && !back.has(i) ? [i] : []), sum = (all: boolean) => near.reduce((a, i) => a + energy(this.pieces[i].r, all), 0), over = sum(true) - near.reduce((a, i) => a + had[i], 0), moving = sum(false);
      if (over > moving) near.forEach(undo); else if (over > 0) { const keep = Math.sqrt(1 - over / moving); for (const i of near) for (let k = 0; k < 3; k++) { this.pieces[i].r.speed[k] *= keep; this.pieces[i].r.spin[k] *= keep; } }
    }
    // One that was moved may have come into a third. Those go back too, until all of them are clear.
    const still = (i: number) => this.pieces[i].r.still > 0.35 && this.pieces[i].r.middle.every((v, k) => v === were[i].middle[k]);
    if (this.pieces.length > 2 || back.size) for (let more = true; more;) { more = false; this.pairs((a, b, i, j) => {
      const id = `${i},${j}`; if (this.wed.has(id) || (back.has(i) || !a.loose) && (back.has(j) || !b.loose) || still(i) && still(j)) return;
      const now = this.lies(a, b), was = this.clear.get(id); if (Math.hypot(now[0], now[1], now[2]) > this.wide[i] + this.wide[j] || was && this.same(was, now, i)) return;
      const found = this.depth(a, b); if (deep(found.deep, id)) { undo(i); undo(j); more = true; } else if (!found.touch) this.clear.set(id, now);
    }); }
    for (const [id, d] of this.last) if (id.split(",").every((k) => back.has(+k) || !this.pieces[+k].loose)) next.set(id, d);
    this.last = next;
    // One that lies on another has no floor to come to rest on. What counts is how far it really gets: in a heap on the floor, one that hasn't moved half a millimetre in a fifth of a second is at rest.
    const lies = new Map<number, boolean>(), low = (g: number) => { let l = lies.get(g); if (l === undefined) lies.set(g, l = this.pieces.some((p, i) => group[i] === g && (!p.loose || p.r.still > 0.35 || p.r.lowest() < 0.5))); return l; };
    this.pieces.forEach(({ r, loose }, i) => {
      const was = this.spot[i], far = was ? Math.hypot(...was.middle.map((v, k) => v - r.middle[k])) + this.wide[i] * Math.hypot(...was.turn.map((v, k) => v - r.turn[k])) : Infinity;
      if (!loose || this.free[i] > 0.05 || far > 0.5) { this.spot[i] = { middle: [...r.middle], turn: r.turn }; this.rest[i] = 0; return; }
      this.rest[i] += dt; if (this.rest[i] > 0.2 && low(group[i])) r.still = Math.max(r.still, 0.36);
    });
  }
  /** Pushes that stop them from going further into each other, with some grip. */
  private hit(a: Piece, b: Piece, found: Touch[]) {
    const A = a.r, B = b.r, few = found.length > 24 ? found.sort((x, y) => y.deep - x.deep).filter((_, i) => i < 8 || i % Math.ceil(found.length / 16) === 0) : found, ma = a.loose ? 1 / A.heft.mass : 0, mb = b.loose ? 1 / B.heft.mass : 0, ia = A.easy(), ib = B.easy(), all = few.map(({ p, n }) => ({ n, ra: [0, 1, 2].map((k) => p[k] - A.middle[k]) as V3, rb: [0, 1, 2].map((k) => p[k] - B.middle[k]) as V3, sum: 0, aim: 0 })); let hard = 0;
    const speed = (ra: V3, rb: V3) => { const va = cross(A.spin, ra), vb = cross(B.spin, rb); return [0, 1, 2].map((k) => (a.loose ? A.speed[k] + va[k] : 0) - (b.loose ? B.speed[k] + vb[k] : 0)) as V3; };
    const ease = (u: V3, ra: V3, rb: V3) => ma + mb + (a.loose ? dot(u, cross(mul(ia, cross(ra, u)), ra)) : 0) + (b.loose ? dot(u, cross(mul(ib, cross(rb, u)), rb)) : 0);
    const kick = (j: V3, ra: V3, rb: V3) => { if (a.loose) { const t = mul(ia, cross(ra, j)); for (let k = 0; k < 3; k++) { A.speed[k] += j[k] * ma; A.spin[k] += t[k]; } } if (b.loose) { const t = mul(ib, cross(rb, j)); for (let k = 0; k < 3; k++) { B.speed[k] -= j[k] * mb; B.spin[k] -= t[k]; } } };
    for (const c of all) { const v = dot(speed(c.ra, c.rb), c.n); hard = Math.max(hard, -v); c.aim = v < -60 ? -0.2 * v : 0; }
    for (let q = 0; q < 8; q++) for (const c of all) {
      const v = speed(c.ra, c.rb), out = dot(v, c.n), j = Math.max(-c.sum, (c.aim - out) / ease(c.n, c.ra, c.rb)); c.sum += j; if (j) kick(c.n.map((x) => x * j) as V3, c.ra, c.rb);
      const now = speed(c.ra, c.rb), o = dot(now, c.n), slip = now.map((x, k) => x - o * c.n[k]) as V3, s = Math.hypot(...slip); if (s < 1e-6 || j <= 0) continue;
      const way = slip.map((x) => -x / s) as V3, f = Math.min(A.grip * j, s / ease(way, c.ra, c.rb)); kick(way.map((x) => x * f) as V3, c.ra, c.rb);
    }
    if (hard > 30) for (const p of [a, b]) p.r.still = 0;
  }
}
