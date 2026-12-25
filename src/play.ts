// What the Play tab works out: how a printed part bends, where it breaks, how it falls and when it tips over.
// Runs in the panel, in a worker or in slices of the page's own time, so everything long is a generator that says how far it is.
// docs/PLAY.md has the methods, the sources of the numbers and how far off they were in tests.
import { MATTER, type Matter } from "./matter.ts";

export type V3 = [number, number, number];
export type Work<T> = Generator<number, T, void>;
/** What the slicer puts inside: thickness of the walls and of the bottom in mm, of the top where that differs, and how full the rest is, from 0 to 1. */
export type Inside = { wall: number; skin: number; top?: number; fill: number };
/** Slicers fill a spot of infill smaller than this, in mm². */
const TINY = 15;
export const GRAVITY = 9.81;

const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: ArrayLike<number>): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Runs a long job to its end at once. */
export function finish<T>(w: Work<T>): T { for (;;) { const r = w.next(); if (r.done) return r.value; } }

// Small matrices, by rows
export type M3 = number[];
export const mul = (m: M3, v: ArrayLike<number>): V3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export const flip = (m: M3): M3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
export const times = (a: M3, b: M3): M3 => [0, 3, 6].flatMap((r) => [0, 1, 2].map((c) => a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]));
export function invert(m: M3): M3 {
  const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((x) => x / k);
}
export function around(axis: ArrayLike<number>, angle: number): M3 {
  const [x, y, z] = unit(axis), c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
/** The turn that takes one direction to another by the shortest way. */
export function between(a: ArrayLike<number>, b: ArrayLike<number>): M3 {
  const u = unit(a), v = unit(b), n = cross(u, v), s = Math.hypot(...n), c = dot(u, v);
  if (s < 1e-9) return c > 0 ? [1, 0, 0, 0, 1, 0, 0, 0, 1] : around(Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 1, 0]), Math.PI);
  return around(n, Math.atan2(s, c));
}

/** Which side a part stands on while it is tested, as rows of a rotation. It is always printed the first way. */
export const STANDS: { name: string; turn: M3 }[] = [
  { name: "As printed", turn: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
  { name: "Upside down", turn: [1, 0, 0, 0, -1, 0, 0, 0, -1] },
  { name: "Front down", turn: [1, 0, 0, 0, 0, -1, 0, 1, 0] },
  { name: "Back down", turn: [1, 0, 0, 0, 0, 1, 0, -1, 0] },
  { name: "Left side down", turn: [0, 0, -1, 0, 1, 0, 1, 0, 0] },
  { name: "Right side down", turn: [0, 0, 1, 0, 1, 0, -1, 0, 0] },
];

// ---- From triangles to blocks ----

/** One solid made of small cubes, each as stiff and heavy as what the slicer puts there. */
export type Body = {
  /** the cubes: their place in the grid */ cells: Int32Array; /** eight corners for each cube */ nodes: Int32Array; /** corners in mm */ at: Float32Array;
  /** 0 to 1 */ stiff: Float32Array; /** the same with two more walls and 40% infill */ more: Float32Array; /** kg in each cube */ mass: Float32Array;
};
export type Blocks = { size: number; low: V3; n: V3; bodies: Body[]; /** the solid each shell of the file ended up in */ of: number[]; /** walls thinner than a cube, where bending is rough */ thin: boolean };

type Lines = { /** where each column's crossings begin */ from: Int32Array; z: Float32Array; /** shell, and +1 or -1 for going in or out */ who: Int32Array; nx: number; ny: number; low: V3; step: number };
/** Where upright lines through the middle of each column go in and out of the shells. */
export function* lines(points: Float32Array, counts: number[], low: V3, step: number, nx: number, ny: number): Work<Lines> {
  let cap = 1 << 16, n = 0, col = new Int32Array(cap), z = new Float32Array(cap), who = new Int32Array(cap), left = 0, shell = -1;
  // A hair off the round numbers that corners of models like to sit on.
  const ox = low[0] + step * 0.500317, oy = low[1] + step * 0.500713;
  for (let i = 0, t = 0; i + 8 < points.length; i += 9, t++) {
    while (left === 0) { shell++; left = counts[shell]; }
    left--;
    if ((t & 8191) === 0) yield i / points.length;
    const ax = points[i] - ox, ay = points[i + 1] - oy, bx = points[i + 3] - ox, by = points[i + 4] - oy, cx = points[i + 6] - ox, cy = points[i + 7] - oy, area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-12) continue;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) / step)), x1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) / step)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) / step)), y1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy) / step));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x * step, py = y * step, u = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area, v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area, w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      if (n === cap) { cap *= 2; const c = new Int32Array(cap), f = new Float32Array(cap), g = new Int32Array(cap); c.set(col); f.set(z); g.set(who); col = c; z = f; who = g; }
      col[n] = y * nx + x; z[n] = u * points[i + 2] + v * points[i + 5] + w * points[i + 8]; who[n++] = area < 0 ? shell + 1 : -(shell + 1); // the underside is where a line going up enters
    }
  }
  const from = new Int32Array(nx * ny + 1);
  for (let i = 0; i < n; i++) from[col[i] + 1]++;
  for (let i = 0; i < nx * ny; i++) from[i + 1] += from[i];
  const next = from.slice(), oz = new Float32Array(n), ow = new Int32Array(n);
  for (let i = 0; i < n; i++) { let k = next[col[i]]++; const first = from[col[i]]; while (k > first && oz[k - 1] > z[i]) { oz[k] = oz[k - 1]; ow[k] = ow[k - 1]; k--; } oz[k] = z[i]; ow[k] = who[i]; }
  return { from, z: oz, who: ow, nx, ny, low, step };
}
/** Calls back for each stretch of a column that lies inside something, with the shells it is inside of. */
export function* inside(l: Lines, shells: number, found: (col: number, from: number, to: number, first: number, second: number) => void): Work<void> {
  const deep = new Int32Array(shells);
  for (let c = 0; c < l.nx * l.ny; c++) {
    if ((c & 4095) === 0) yield c / (l.nx * l.ny);
    const a = l.from[c], b = l.from[c + 1];
    if (b - a < 2) continue;
    deep.fill(0);
    for (let i = a; i < b - 1; i++) {
      const s = Math.abs(l.who[i]) - 1; deep[s] += Math.sign(l.who[i]);
      if (l.z[i + 1] - l.z[i] < 1e-5) continue;
      let first = -1, second = -1, sum = 0;
      for (let k = 0; k < shells; k++) if (deep[k]) { sum += deep[k]; if (first < 0) first = k; else if (second < 0) second = k; }
      if (sum > 0) found(c, l.z[i], l.z[i + 1], first, second); else if (first >= 0 && second >= 0) found(c, 0, 0, first, second);
    }
  }
}
const extent = (p: Float32Array) => { const low: V3 = [Infinity, Infinity, Infinity], high: V3 = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]; if (v < low[k]) low[k] = v; if (v > high[k]) high[k] = v; } return { low, high }; };

/** Which shells belong together: those that overlap get printed as one, and a hollow belongs to what it is in. */
export function* fused(l: Lines, shells: number, fuse: boolean, volumes: number[]): Work<number[]> {
  const up = Array.from({ length: shells }, (_, i) => i), root = (i: number): number => up[i] === i ? i : up[i] = root(up[i]), shared = new Map<number, number>();
  yield* inside(l, shells, (_, from, to, a, b) => { if (b >= 0) shared.set(a * shells + b, (shared.get(a * shells + b) ?? 0) + (to > from ? to - from : l.step)); });
  for (const [k, long] of shared) { const a = Math.floor(k / shells), b = k % shells; if (volumes[a] < 0 || volumes[b] < 0 || fuse && long > 8 * l.step) up[root(a)] = root(b); }
  const names = new Map<number, number>();
  return up.map((_, i) => { const r = root(i); if (!names.has(r)) names.set(r, names.size); return names.get(r)!; });
}
export function volumesOf(points: Float32Array, counts: number[]) {
  const out: number[] = []; let area = 0, i = 0;
  for (const n of counts) {
    let v = 0;
    for (const end = i + n * 9; i < end; i += 9) {
      const a = points.subarray(i, i + 3), b = points.subarray(i + 3, i + 6), c = points.subarray(i + 6, i + 9), x = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
      v += dot(x, a) / 6; area += Math.hypot(...x) / 2;
    }
    out.push(v);
  }
  return { volumes: out, area };
}

/** How many cubes to use. More is closer, and slower. */
const CUBES = 7000, FINE = 26e6;
/** Fills the part with cubes. Each is sampled in finer steps, so walls thinner than a cube still count for what they are. */
export function* blocks(points: Float32Array, counts: number[], inner: Inside, density: number, cubes = CUBES, size?: number): Work<Blocks> {
  const { low, high } = extent(points), { volumes, area } = volumesOf(points, counts), volume = volumes.reduce((a, v) => a + v, 0), span = low.map((l, k) => high[k] - l);
  let h = size ?? 0;
  if (!h) { let a = 0.05, b = 100; for (let i = 0; i < 50; i++) { h = (a + b) / 2; if (volume / h ** 3 + 0.35 * area / h ** 2 > cubes) a = h; else b = h; } h = Math.max(0.3, h, Math.max(...span) / 250); const least = Math.min(...span); h = least / Math.max(1, Math.round(least / h)); }
  let part = 3;
  const grid = () => span.map((s) => Math.max(1, Math.ceil(s / h - 1e-4))) as V3;
  while (grid().reduce((a, n) => a * n * part, 1) > FINE) if (part > 2) part = 2; else h *= 1.1;
  const n = grid(), f = h / part, [fx, fy, fz] = n.map((x) => x * part), start = low.map((l, k) => l - (n[k] * h - span[k]) / 2) as V3;
  const l = yield* scaled(lines(points, counts, start, f, fx, fy), 0, 0.35), of = yield* scaled(fused(l, counts.length, true, volumes), 0.35, 0.45);
  const label = new Uint8Array(fx * fy * fz), solids = Math.max(...of) + 1;
  yield* scaled(inside(l, counts.length, (c, from, to, a) => { for (let z = Math.max(0, Math.ceil((from - start[2]) / f - 0.5)), end = Math.min(fz - 1, Math.floor((to - start[2]) / f - 0.5)); z <= end; z++) label[z * fx * fy + c] = 1 + Math.min(254, of[a]); }), 0.45, 0.6);
  // How deep each point lies: sideways for the walls, and up or down for the top and bottom.
  const flat = fx * fy, solid = inner.fill >= 0.995, side = new Float32Array(solid ? 0 : flat), total = n[0] * n[1] * n[2], sum = Array.from({ length: solids }, () => new Map<number, [number, number, number]>()), share = 1 / part ** 3;
  const more: Inside = { wall: inner.wall + 0.9, skin: inner.skin + 0.4, top: (inner.top ?? inner.skin) + 0.4, fill: Math.max(inner.fill, 0.4) }, loose = (x: number) => x ** 1.5; // see docs/PLAY.md
  const spot = new Uint8Array(solid ? 0 : flat), queue = new Int32Array(solid ? 0 : flat), tiny = Math.ceil(TINY / f / f);
  const up = new Int32Array(solid ? 0 : flat), down = new Int32Array(solid ? 0 : flat);
  for (let z = 0; z < fz; z++) {
    if ((z & 3) === 0) yield 0.6 + 0.4 * z / fz;
    const at = z * flat;
    if (!solid) {
      depth(label, at, fx, fy, side);
      for (let i = 0; i < flat; i++) {
        const me = label[at + i];
        if (!me) { up[i] = down[i] = 0; continue; }
        down[i] = z && label[at - flat + i] === me ? down[i] + 1 : 1;
        if (z && label[at - flat + i] === me) up[i]--; else { let k = 1; while (z + k < fz && label[at + k * flat + i] === me) k++; up[i] = k; }
      }
      // 1 is infill, 2 has been seen, and 3 is a spot so small that it gets filled.
      for (let i = 0; i < flat; i++) spot[i] = label[at + i] && (side[i] - 0.5) * f > inner.wall && (up[i] - 0.5) * f > (inner.top ?? inner.skin) && (down[i] - 0.5) * f > inner.skin ? 1 : 0;
      for (let i = 0; i < flat; i++) {
        if (spot[i] !== 1) continue;
        let n = 0, end = 0; queue[end++] = i; spot[i] = 2;
        while (n < end) { const o = queue[n++], x = o % fx; for (const q of [x ? o - 1 : -1, x < fx - 1 ? o + 1 : -1, o - fx, o + fx]) if (q >= 0 && q < flat && spot[q] === 1) { spot[q] = 2; queue[end++] = q; } }
        if (end < tiny) for (let q = 0; q < end; q++) spot[queue[q]] = 3;
      }
    }
    const cz = Math.floor(z / part) * n[0] * n[1];
    for (let y = 0; y < fy; y++) for (let x = 0; x < fx; x++) {
      const i = y * fx + x, me = label[at + i];
      if (!me) continue;
      const cell = cz + Math.floor(y / part) * n[0] + Math.floor(x / part);
      let w = 1, w2 = 1;
      if (!solid) {
        const across = (side[i] - 0.5) * f, over = (up[i] - 0.5) * f, under = (down[i] - 0.5) * f, held = (s: Inside) => spot[i] === 3 ? 1 : Math.max(0, Math.min(1, Math.max(s.wall - across, s.skin - under, (s.top ?? s.skin) - over) / f + 0.5));
        w = held(inner); w2 = held(more);
      }
      let s = sum[me - 1].get(cell);
      if (!s) sum[me - 1].set(cell, s = [0, 0, 0]);
      s[0] += (w + (1 - w) * loose(inner.fill)) * share; s[1] += (w2 + (1 - w2) * loose(more.fill)) * share; s[2] += (w + (1 - w) * inner.fill) * share;
    }
  }
  const [nx, ny] = n, wide = nx + 1, deep = ny + 1, seen = new Int32Array((nx + 1) * (ny + 1) * (n[2] + 1)).fill(-1);
  let slim = 0, all = 0;
  const bodies = sum.map((cells): Body => {
    const list = [...cells].filter(([, s]) => s[2] > 0.03).sort((a, b) => a[0] - b[0]), m = list.length, b: Body = { cells: new Int32Array(m), nodes: new Int32Array(8 * m), at: new Float32Array(0), stiff: new Float32Array(m), more: new Float32Array(m), mass: new Float32Array(m) }, at: number[] = [], used: number[] = [];
    list.forEach(([cell, s], e) => {
      const x = cell % nx, y = Math.floor(cell / nx) % ny, z = Math.floor(cell / nx / ny);
      b.cells[e] = cell; b.stiff[e] = Math.max(0.01, s[0]); b.more[e] = Math.max(0.01, s[1]); b.mass[e] = s[2] * h ** 3 * density * 1e-6;
      all++; if (s[0] < 0.6 && s[1] < 0.75) slim++;
      for (let c = 0; c < 8; c++) {
        const i = x + (c & 1), j = y + (c >> 1 & 1), k = z + (c >> 2), id = (k * deep + j) * wide + i;
        if (seen[id] < 0) { seen[id] = at.length / 3; used.push(id); at.push(start[0] + i * h, start[1] + j * h, start[2] + k * h); }
        b.nodes[8 * e + c] = seen[id];
      }
    });
    for (const id of used) seen[id] = -1;
    b.at = Float32Array.from(at);
    return b;
  });
  return { size: h, low: start, n, bodies, of, thin: slim > 0.55 * all };
}
export function* scaled<T>(w: Work<T>, from: number, to: number): Work<T> { for (;;) { const r = w.next(); if (r.done) return r.value; yield from + (to - from) * r.value; } }

/** Distance in steps from each filled point of one level to the nearest place outside, by Felzenszwalb and Huttenlocher's method. */
function depth(label: Uint8Array, at: number, w: number, d: number, out: Float32Array) {
  const FAR = 1e9, long = Math.max(w, d) + 2, f = new Float64Array(long), v = new Int32Array(long), z = new Float64Array(long + 1);
  const pass = (n: number) => {
    let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
    for (let q = 1; q < n; q++) { let s: number; while ((s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])) <= z[k]) k--; v[++k] = q; z[k] = s; z[k + 1] = FAR; }
  };
  for (let y = 0; y < d; y++) for (let x = 0; x < w; x++) {
    const i = at + y * w + x, me = label[i], other = (o: number) => label[o] !== 0 && label[o] !== me;
    // Another solid that nearly touches is outside too.
    out[y * w + x] = !me ? 0 : x && other(i - 1) || x < w - 1 && other(i + 1) || y && other(i - w) || y < d - 1 && other(i + w) ? 1 : FAR;
  }
  for (let y = 0; y < d; y++) { for (let x = 0; x < w; x++) f[x] = out[y * w + x]; pass(w); for (let x = 0, k = 0; x < w; x++) { while (z[k + 1] < x) k++; out[y * w + x] = (x - v[k]) ** 2 + f[v[k]]; } }
  for (let x = 0; x < w; x++) { for (let y = 0; y < d; y++) f[y] = out[y * w + x]; pass(d); for (let y = 0, k = 0; y < d; y++) { while (z[k + 1] < y) k++; out[y * w + x] = Math.min(Math.sqrt((y - v[k]) ** 2 + f[v[k]]), x + 1, w - x, y + 1, d - y); } } // beyond the grid is outside
}

// ---- The cube as a finite element ----

/** A cube of side 1 with extra bending shapes inside (Wilson's incompatible modes), so that a wall one cube thick still bends as it should. */
export type Element = { /** 24 × 24 */ k: Float64Array; /** stress at each corner from the corners' movement: 8 × 6 × 24 */ stress: Float64Array };
const BEND = 0.35; // Poisson's ratio, usual for these plastics
const known = new Map<number, Element>();
/** `ratio` is the stiffness between layers against that along them. */
export function element(ratio: number): Element {
  const had = known.get(ratio);
  if (had) return had;
  const g = 1 / (2 * (1 + BEND)), gz = g * ratio, s = [[1, -BEND, -BEND], [-BEND, 1, -BEND], [-BEND, -BEND, 1 / ratio]], c3 = invert(s.flat());
  const C = Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => i < 3 && j < 3 ? c3[i * 3 + j] : i !== j ? 0 : i === 3 ? g : gz)); // xx yy zz xy yz zx
  /** Strain from the eight corners and the three inner shapes, 6 × 33, at a point from -1 to 1. */
  const strain = (p: number[]) => {
    const B = Array.from({ length: 6 }, () => new Float64Array(33));
    for (let a = 0; a < 11; a++) {
      const d = [0, 0, 0];
      if (a < 8) { const q = [a & 1, a >> 1 & 1, a >> 2].map((b) => b ? 1 : -1); for (let k = 0; k < 3; k++) d[k] = q[k] / 4 * (1 + p[(k + 1) % 3] * q[(k + 1) % 3]) * (1 + p[(k + 2) % 3] * q[(k + 2) % 3]); }
      else d[a - 8] = -4 * p[a - 8];
      const o = a * 3; B[0][o] = d[0]; B[1][o + 1] = d[1]; B[2][o + 2] = d[2]; B[3][o] = d[1]; B[3][o + 1] = d[0]; B[4][o + 1] = d[2]; B[4][o + 2] = d[1]; B[5][o] = d[2]; B[5][o + 2] = d[0];
    }
    return B;
  };
  const K = Array.from({ length: 33 }, () => new Float64Array(33)), q = 1 / Math.sqrt(3);
  for (let i = 0; i < 8; i++) {
    const B = strain([i & 1 ? q : -q, i & 2 ? q : -q, i & 4 ? q : -q]);
    for (let r = 0; r < 33; r++) for (let m = 0; m < 6; m++) { let cb = 0; for (let n = 0; n < 6; n++) cb += C[m][n] * B[n][r]; if (cb) for (let c = 0; c < 33; c++) K[c][r] += B[m][c] * cb / 8; }
  }
  // The inner shapes follow from the corners: x = -Kaa⁻¹ Kau u.
  const A = Array.from({ length: 9 }, (_, i) => [...K[24 + i].slice(24), ...K[24 + i].slice(0, 24)]);
  for (let i = 0; i < 9; i++) { const p = A[i][i]; for (let j = 0; j < 33; j++) A[i][j] /= p; for (let r = 0; r < 9; r++) if (r !== i) { const m = A[r][i]; if (m) for (let j = 0; j < 33; j++) A[r][j] -= m * A[i][j]; } }
  const k = new Float64Array(576), stress = new Float64Array(8 * 6 * 24);
  for (let r = 0; r < 24; r++) for (let c = 0; c < 24; c++) { let v = K[r][c]; for (let a = 0; a < 9; a++) v -= K[r][24 + a] * A[a][9 + c]; k[r * 24 + c] = v; }
  for (let p = 0; p < 8; p++) {
    const B = strain([p & 1 ? 1 : -1, p & 2 ? 1 : -1, p & 4 ? 1 : -1]);
    for (let c = 0; c < 24; c++) { const e = B.map((row) => { let v = row[c]; for (let a = 0; a < 9; a++) v -= row[24 + a] * A[a][9 + c]; return v; }); for (let m = 0; m < 6; m++) stress[(p * 6 + m) * 24 + c] = C[m].reduce((x, y, n) => x + y * e[n], 0); }
  }
  const made = { k, stress };
  known.set(ratio, made);
  return made;
}

// ---- Solving ----

type Level = { nodes: Int32Array; stiff: Float64Array; held: Uint8Array; /** inverse of each corner's own 3 × 3 */ own: Float64Array };
const yieldEvery = 3000;
/**
 * The cube looks the same in three mirrors, so in sums and differences of its corners its 24 × 24 numbers fall into eight blocks of 3 × 3.
 * That makes the product, which nearly all the time goes into, several times shorter.
 */
function mirrored(k: Float64Array): Float64Array {
  const out = new Float64Array(72), sign = (a: number, b: number) => { let n = a & b, s = 1; while (n) { s = -s; n &= n - 1; } return s; };
  for (let j = 0; j < 8; j++) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { let v = 0; for (let c = 0; c < 8; c++) for (let d = 0; d < 8; d++) v += sign(c, j ^ 1 << a) * sign(d, j ^ 1 << b) * k[(c * 3 + a) * 24 + d * 3 + b]; out[j * 9 + a * 3 + b] = v / 64; }
  return out;
}
const own8 = new Float64Array(24), out8 = new Float64Array(24);
/** Sums and differences over the eight corners, for each of the three directions. */
function mix(v: Float64Array) {
  for (let o = 0; o < 24; o += 8) {
    const a = v[o] + v[o + 1], b = v[o] - v[o + 1], c = v[o + 2] + v[o + 3], d = v[o + 2] - v[o + 3], e = v[o + 4] + v[o + 5], f = v[o + 4] - v[o + 5], g = v[o + 6] + v[o + 7], h = v[o + 6] - v[o + 7];
    const A = a + c, B = b + d, C = a - c, D = b - d, E = e + g, F = f + h, G = e - g, H = f - h;
    v[o] = A + E; v[o + 1] = B + F; v[o + 2] = C + G; v[o + 3] = D + H; v[o + 4] = A - E; v[o + 5] = B - F; v[o + 6] = C - G; v[o + 7] = D - H;
  }
}
function apply(k: Float64Array, l: Level, x: Float64Array, out: Float64Array, from: number, to: number) {
  const { nodes, stiff } = l, v = own8, w = out8;
  for (let e = from; e < to; e++) {
    const s = stiff[e], o = e * 8;
    if (!s) continue;
    for (let c = 0; c < 8; c++) { const n = nodes[o + c] * 3; v[c] = x[n] * s; v[8 + c] = x[n + 1] * s; v[16 + c] = x[n + 2] * s; }
    mix(v);
    for (let j = 0, p = 0; j < 8; j++, p += 9) { const X = j ^ 1, Y = 8 + (j ^ 2), Z = 16 + (j ^ 4), a = v[X], b = v[Y], c = v[Z]; w[X] = k[p] * a + k[p + 1] * b + k[p + 2] * c; w[Y] = k[p + 3] * a + k[p + 4] * b + k[p + 5] * c; w[Z] = k[p + 6] * a + k[p + 7] * b + k[p + 8] * c; }
    mix(w);
    for (let c = 0; c < 8; c++) { const n = nodes[o + c] * 3; out[n] += w[c]; out[n + 1] += w[8 + c]; out[n + 2] += w[16 + c]; }
  }
}
function* product(k: Float64Array, l: Level, x: Float64Array, out: Float64Array, done: number): Work<void> {
  out.fill(0);
  const n = l.stiff.length;
  for (let e = 0; e < n; e += yieldEvery) { apply(k, l, x, out, e, Math.min(n, e + yieldEvery)); yield done; }
  for (let i = 0; i < out.length; i++) if (l.held[i]) out[i] = 0;
}
function level(k: Float64Array, nodes: Int32Array, stiff: Float64Array, count: number, held: Uint8Array): Level {
  const sum = new Float64Array(9 * count), own = new Float64Array(9 * count);
  for (let e = 0; e < stiff.length; e++) for (let c = 0; c < 8; c++) { const o = nodes[8 * e + c] * 9, d = c * 3; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) sum[o + i * 3 + j] += k[(d + i) * 24 + d + j] * stiff[e]; }
  for (let n = 0; n < count; n++) {
    const m = [...sum.subarray(n * 9, n * 9 + 9)];
    for (let i = 0; i < 3; i++) if (held[n * 3 + i] || m[i * 4] < 1e-12) for (let j = 0; j < 3; j++) m[i * 3 + j] = m[j * 3 + i] = i === j ? 1 : 0;
    own.set(invert(m), n * 9);
  }
  return { nodes, stiff, held, own };
}
/** How far every corner moves under some forces in N, in mm. Held corners stay. It stops when what is left over is `close` times the force. Conjugate gradients helped by each corner's own stiffness. */
export function* solve(b: Body, blocks: Pick<Blocks, "size" | "n">, matter: Matter, force: Float64Array, held: Uint8Array, stiff: Float32Array = b.stiff, start?: Float64Array, close = 5e-4): Work<{ moved: Float64Array; rounds: number; left: number }> {
  const { k: whole } = element(matter.stiff[1] / matter.stiff[0]), k = mirrored(whole), scale = matter.stiff[0] * blocks.size, l = level(whole, b.nodes, Float64Array.from(stiff, (s) => s * scale), b.at.length / 3, held), { own } = l, n = force.length;
  const x = start ? start.slice() : new Float64Array(n), r = force.slice(), p = new Float64Array(n), q = new Float64Array(n);
  for (let i = 0; i < n; i++) if (held[i]) r[i] = x[i] = 0;
  const size = (v: Float64Array) => { let s = 0; for (let i = 0; i < n; i++) s += v[i] * v[i]; return Math.sqrt(s); }, whole0 = size(r) || 1;
  if (start) { yield* product(k, l, x, q, 0); for (let i = 0; i < n; i++) r[i] -= q[i]; }
  let rz = 0, rounds = 0, left = size(r) / whole0, best = left, done = 0;
  const first = left, MOST = 2500;
  for (; rounds < MOST && left > close; rounds++) {
    let next = 0;
    // p takes the part of the next direction that comes from the last one, and q holds the new part for a moment.
    for (let i = 0, o = 0; i < n; i += 3, o += 9) {
      const a = r[i], b = r[i + 1], c = r[i + 2];
      q[i] = own[o] * a + own[o + 1] * b + own[o + 2] * c; q[i + 1] = own[o + 3] * a + own[o + 4] * b + own[o + 5] * c; q[i + 2] = own[o + 6] * a + own[o + 7] * b + own[o + 8] * c;
      next += a * q[i] + b * q[i + 1] + c * q[i + 2];
    }
    const beta = rounds ? next / rz : 0; rz = next;
    for (let i = 0; i < n; i++) p[i] = q[i] + beta * p[i];
    yield* product(k, l, p, q, done);
    let pq = 0; for (let i = 0; i < n; i++) pq += p[i] * q[i];
    if (!(pq > 0)) break;
    const a = rz / pq;
    for (let i = 0; i < n; i++) { x[i] += a * p[i]; r[i] -= a * q[i]; }
    left = size(r) / whole0; best = Math.min(best, left);
    done = Math.max(done, Math.min(0.99, Math.max(rounds / MOST, Math.log(best / first) / Math.log(close / first))));
  }
  return { moved: x, rounds, left };
}

/** Stress at every corner in MPa, xx yy zz xy yz zx: the mean of the cubes that meet there. It is that of the plastic itself, also where a cube is partly empty. */
export function stressOf(b: Body, size: number, matter: Matter, moved: Float64Array, stiff: Float32Array = b.stiff) {
  const { stress } = element(matter.stiff[1] / matter.stiff[0]), n = b.at.length / 3, out = new Float32Array(6 * n), weight = new Float32Array(n), u = new Float64Array(24), scale = matter.stiff[0] / size;
  for (let e = 0; e < b.cells.length; e++) {
    const w = stiff[e];
    if (!w) continue;
    for (let c = 0; c < 8; c++) for (let i = 0; i < 3; i++) u[c * 3 + i] = moved[b.nodes[8 * e + c] * 3 + i];
    for (let c = 0; c < 8; c++) { const at = b.nodes[8 * e + c]; weight[at] += w; for (let m = 0; m < 6; m++) { let v = 0; for (let i = 0, o = (c * 6 + m) * 24; i < 24; i++) v += stress[o + i] * u[i]; out[at * 6 + m] += v * w * scale; } }
  }
  for (let i = 0; i < n; i++) if (weight[i]) for (let m = 0; m < 6; m++) out[i * 6 + m] /= weight[i];
  return { stress: out, weight };
}
/** The strongest pull and its direction. */
export function pull(s: ArrayLike<number>, o = 0): { most: number; along: V3 } {
  const [a, b, c, d, e, f] = [s[o], s[o + 1], s[o + 2], s[o + 3], s[o + 4], s[o + 5]], q = (a + b + c) / 3, p2 = (a - q) ** 2 + (b - q) ** 2 + (c - q) ** 2 + 2 * (d * d + e * e + f * f), p = Math.sqrt(p2 / 6);
  if (p < 1e-12) return { most: q, along: [0, 0, 1] };
  const A = (a - q) / p, B = (b - q) / p, C = (c - q) / p, D = d / p, E = e / p, F = f / p, det = (A * (B * C - E * E) - D * (D * C - E * F) + F * (D * E - B * F)) / 2, most = q + 2 * p * Math.cos(Math.acos(Math.max(-1, Math.min(1, det))) / 3);
  const rows: V3[] = [[a - most, d, f], [d, b - most, e], [f, e, c - most]], tries = [cross(rows[0], rows[1]), cross(rows[1], rows[2]), cross(rows[2], rows[0])].sort((x, y) => Math.hypot(...y) - Math.hypot(...x));
  return { most, along: Math.hypot(...tries[0]) > 1e-12 ? unit(tries[0]) : [0, 0, 1] };
}
/** How much of its strength a place uses, 1 being all of it: torn along the layers, pulled or slid apart between them, or crushed. `up` is the axis the layers are stacked along. */
export function used(s: ArrayLike<number>, o: number, m: Matter, up = 2): { most: number; between: boolean } {
  const a = s[o], b = s[o + 1], c = s[o + 2], d = s[o + 3], e = s[o + 4], f = s[o + 5], q = (a + b + c) / 3, j = ((a - b) ** 2 + (b - c) ** 2 + (c - a) ** 2) / 2 + 3 * (d * d + e * e + f * f);
  const p = Math.sqrt(j) / 3, A = a - q, B = b - q, C = c - q, det = p > 1e-12 ? (A * (B * C - e * e) - d * (d * C - e * f) + f * (d * e - B * f)) / (2 * p ** 3) : 0, along = (q + 2 * p * Math.cos(Math.acos(Math.max(-1, Math.min(1, det))) / 3)) / m.pull[0];
  const [n, t1, t2] = up === 2 ? [c, e, f] : up === 1 ? [b, d, e] : [a, d, f], slide = Math.hypot(t1, t2) * Math.sqrt(3), across = Math.hypot(Math.max(0, n), slide) / m.pull[1], crush = Math.sqrt(j) / m.bend[0];
  return { most: Math.max(along, across, crush), between: across >= along && across >= crush };
}

// ---- Weight, middle and falling ----

export type Heft = { mass: number; middle: V3; /** kg·mm², by rows */ inertia: M3 };
/** `size` is the side of the cubes, so that a crumb of one cube can still turn. */
export function heft(parts: { at: ArrayLike<number>; mass: ArrayLike<number> }[], size = 0): Heft {
  let mass = 0; const m: V3 = [0, 0, 0];
  for (const p of parts) for (let i = 0; i < p.mass.length; i++) { mass += p.mass[i]; for (let k = 0; k < 3; k++) m[k] += p.mass[i] * p.at[i * 3 + k]; }
  const middle = m.map((v) => v / mass) as V3, own = mass * size * size / 6, I = [own, 0, 0, 0, own, 0, 0, 0, own];
  for (const p of parts) for (let i = 0; i < p.mass.length; i++) { const r = [0, 1, 2].map((k) => p.at[i * 3 + k] - middle[k]), rr = dot(r, r); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) I[a * 3 + b] += p.mass[i] * ((a === b ? rr : 0) - r[a] * r[b]); }
  return { mass, middle, inertia: I };
}
/** The outermost points in many directions, which are all that can touch a floor. */
export function outline(points: ArrayLike<number>, many = 160): V3[] {
  const dirs: V3[] = Array.from({ length: many }, (_, i) => { const z = 1 - (2 * i + 1) / many, r = Math.sqrt(1 - z * z), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), z]; });
  for (const z of [-1, 1]) for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12; dirs.push([Math.cos(a) * 0.02, Math.sin(a) * 0.02, z]); dirs.push([z * 0.9998, Math.cos(a) * 0.02, Math.sin(a) * 0.02], [Math.cos(a) * 0.02, z * 0.9998, Math.sin(a) * 0.02]); }
  const best = dirs.map(() => -Infinity), at = dirs.map(() => 0), n = points.length / 3, skip = Math.max(1, Math.floor(n / 60_000));
  for (let i = 0; i < n; i += skip) { const x = points[i * 3], y = points[i * 3 + 1], z = points[i * 3 + 2]; for (let d = 0; d < dirs.length; d++) { const v = dirs[d][0] * x + dirs[d][1] * y + dirs[d][2] * z; if (v > best[d]) { best[d] = v; at[d] = i; } } }
  return [...new Set(at)].map((i) => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]]);
}

/** One stiff thing above a floor at height 0. Lengths in mm, time in s. */
export class Rigid {
  readonly heft: Heft; private readonly corners: V3[]; private readonly inverse: M3;
  turn: M3; middle: V3; speed: V3 = [0, 0, 0]; spin: V3 = [0, 0, 0];
  still = 0; hits = 0;
  /** How much of its speed it keeps when it bounces, and how well it grips. Usual for hard plastic on a hard floor, not measured. */
  bounce = 0.35; grip = 0.4;
  /** The first time it touches: which point of it, and how fast it came down there. */
  struck?: { at: V3; speed: number };
  constructor(heft: Heft, corners: V3[], turn: M3, middle: V3) { this.heft = heft; this.inverse = invert(heft.inertia); this.corners = corners.map((c) => [c[0] - heft.middle[0], c[1] - heft.middle[1], c[2] - heft.middle[2]]); this.turn = turn; this.middle = middle; }
  lowest() { let low = Infinity; for (const c of this.corners) low = Math.min(low, this.turn[6] * c[0] + this.turn[7] * c[1] + this.turn[8] * c[2]); return this.middle[2] + low; }
  step(dt: number) {
    if (this.still > 0.35) return;
    const { speed: v, spin: w } = this, back = flip(this.turn), world = times(times(this.turn, this.inverse), back), m = this.heft.mass;
    // Half of gravity's push before the move and half after, so a free fall is exact.
    v[2] -= GRAVITY * 500 * dt;
    for (let k = 0; k < 3; k++) this.middle[k] += v[k] * dt;
    const fast = Math.hypot(...w); if (fast > 1e-9) this.turn = square(times(around(w, fast * dt), this.turn));
    v[2] -= GRAVITY * 500 * dt;
    const touching: V3[] = []; let deep = 0;
    for (const c of this.corners) { const r = mul(this.turn, c), z = this.middle[2] + r[2]; if (z < 0.02) { touching.push(r); deep = Math.min(deep, z); } }
    if (!touching.length) { this.still = 0; return; }
    const fall = touching.map((r) => v[2] + cross(w, r)[2]), worst = fall.indexOf(Math.min(...fall));
    if (!this.struck && fall[worst] < -1) { const near = touching.filter((r) => r[2] < touching[worst][2] + 0.6), at = [0, 1, 2].map((k) => near.reduce((s, r) => s + r[k], 0) / near.length) as V3; this.struck = { at: mul(back, at).map((x, k) => x + this.heft.middle[k]) as V3, speed: -fall[worst] }; }
    const aim = fall.map((f) => f < -60 ? -this.bounce * f : 0), push = touching.map(() => 0), rub = touching.map((): V3 => [0, 0, 0]);
    if (fall[worst] < -60) this.hits++;
    const kick = (r: V3, p: V3) => { const t = mul(world, cross(r, p)); for (let k = 0; k < 3; k++) { v[k] += p[k] / m; w[k] += t[k]; } };
    const ease = (r: V3, n: V3) => 1 / m + dot(n, cross(mul(world, cross(r, n)), r));
    for (let q = 0; q < 12; q++) touching.forEach((r, i) => {
      const now = v[2] + cross(w, r)[2], want = Math.max(-push[i], (aim[i] - now) / ease(r, [0, 0, 1])); push[i] += want; if (want) kick(r, [0, 0, want]);
      const s = cross(w, r), slip: V3 = [v[0] + s[0], v[1] + s[1], 0], f = Math.hypot(...slip); if (f < 1e-6) return;
      const n: V3 = [slip[0] / f, slip[1] / f, 0], j = f / ease(r, n), was = rub[i], next: V3 = [was[0] - n[0] * j, was[1] - n[1] * j, 0], big = Math.hypot(...next), top = this.grip * push[i];
      if (big > top) { next[0] *= top / (big || 1); next[1] *= top / (big || 1); }
      kick(r, [next[0] - was[0], next[1] - was[1], 0]); rub[i] = next;
    });
    if (deep < -0.01) this.middle[2] -= deep * 0.4;
    const slow = 1 - 1.2 * dt; for (let k = 0; k < 3; k++) w[k] *= slow;
    // What is left of its movement, against the little that gravity feeds it on every step.
    this.still = Math.hypot(...v) < 14 && Math.hypot(...w) < 0.6 ? this.still + dt : 0;
  }
}
const square = (m: M3): M3 => { const x = unit(m.slice(0, 3)), y0 = m.slice(3, 6), d = dot(x, y0), y = unit([y0[0] - d * x[0], y0[1] - d * x[1], y0[2] - d * x[2]]); return [...x, ...y, ...cross(x, y)]; };
export const STEP = 1 / 480;

// ---- Standing ----

/** The outline of flat points, turning left. */
export function hull(p: number[][]): number[][] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (all: number[][]) => { const h: number[][] = []; for (const q of all) { while (h.length > 1 && turn(h.at(-2)!, h.at(-1)!, q) <= 1e-9) h.pop(); h.push(q); } h.pop(); return h; };
  return s.length < 3 ? s : [...half(s), ...half([...s].reverse())];
}
export type Stance = { /** what touches the floor, seen from above */ foot: number[][]; /** height of the middle of the weight */ high: number; /** degrees it can lean before it falls, and towards where */ angle: number; way: V3; /** the edge it turns over */ over: V3; stands: boolean; /** the width it stands on at its narrowest */ narrow: number };
/** `points` and `middle` as the part stands, in mm. */
export function stance(points: ArrayLike<number>, middle: V3): Stance {
  let low = Infinity, tall = -Infinity; for (let i = 2; i < points.length; i += 3) { low = Math.min(low, points[i]); tall = Math.max(tall, points[i]); }
  const near: number[][] = [], keep = new Set<string>(), slack = Math.max(0.15, (tall - low) * 0.002);
  for (let i = 0; i < points.length; i += 3) if (points[i + 2] < low + slack) { const key = `${Math.round(points[i] * 10)},${Math.round(points[i + 1] * 10)}`; if (!keep.has(key)) { keep.add(key); near.push([points[i], points[i + 1]]); } }
  const foot = hull(near), high = middle[2] - low;
  let least = Infinity, way: V3 = [1, 0, 0], over: V3 = [near[0][0], near[0][1], low], narrow = Infinity;
  foot.forEach((a, i) => {
    const b = foot[(i + 1) % foot.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) return;
    const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], d = n[0] * (a[0] - middle[0]) + n[1] * (a[1] - middle[1]);
    narrow = Math.min(narrow, Math.max(...foot.map((p) => n[0] * (a[0] - p[0]) + n[1] * (a[1] - p[1]))));
    if (d < least) { least = d; way = [n[0], n[1], 0]; over = [middle[0] + n[0] * d, middle[1] + n[1] * d, low]; }
  });
  if (foot.length < 3) { narrow = 0; const a = foot[0], b = foot[1] ?? a, l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 1e-6) { const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l], d = n[0] * (a[0] - middle[0]) + n[1] * (a[1] - middle[1]); least = -Math.abs(d); way = [-n[0] * Math.sign(d || 1), -n[1] * Math.sign(d || 1), 0]; } else least = 0; }
  return { foot, high, angle: Math.atan2(least, high) * 180 / Math.PI, way, over, stands: least > 0.05 && foot.length > 2, narrow };
}

export { MATTER };
