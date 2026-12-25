// A two-part skull cover for earbud charging cases, for resin printers. Unofficial accessory. node scripts/models/skull-case.mjs [model]
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { MeshoptSimplifier } from "meshoptimizer";
import { Manifold, Mesh, READY, save } from "./kit.mjs";
import { MODELS, FIT, earbud, smin, smax } from "./earbuds.mjs";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hyp = Math.hypot;

// ---- The skull. Seen from the front: x across (0 in the middle, mirrored), z up from the brow, f forward from the front face of the charging case. mm at the size of an AirPods Pro case.
// Proportions after craniometry: orbit 40 x 34 mm, nasal opening 24 x 33, cheekbones 130 wide, brow to upper teeth 87, at about a third. The eyes are a little larger. ----
const egg = (x, z, f, cx, cz, cf, rx, rz, rf) => { const a = (x - cx) / rx, b = (z - cz) / rz, c = (f - cf) / rf, k0 = hyp(a, b, c), k1 = hyp(a / rx, b / rz, c / rf); return k1 < 1e-9 ? -Math.min(rx, rz, rf) : k0 * (k0 - 1) / k1; };
/** A bone: a smooth curve through points [x, z, f, r], thick by its own radius at each point. Returns a distance; `d` is what is already there, so far away bones cost nothing. */
export function curve(points, n = 7) {
  const P = [], N = points.length, at = (i) => points[clamp(i, 0, N - 1)];
  for (let i = 0; i + 1 < N; i++) for (let j = 0; j < (i + 2 === N ? n + 1 : n); j++) { const t = j / n, [p, q, r, s] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; P.push(q.map((v, k) => .5 * (2 * v + (r[k] - p[k]) * t + (2 * p[k] - 5 * v + 4 * r[k] - s[k]) * t * t + (3 * v - p[k] - 3 * r[k] + s[k]) * t ** 3))); }
  const F = new Float64Array(P.length * 9); P.forEach((q, i) => { const r = P[Math.min(i + 1, P.length - 1)], e = [r[0] - q[0], r[1] - q[1], r[2] - q[2]]; F.set([...q, ...e, r[3] - q[3], 1 / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 || 1)], i * 9); });
  const lo = [0, 1, 2].map((k) => Math.min(...P.map((q) => q[k] - q[3]))), hi = [0, 1, 2].map((k) => Math.max(...P.map((q) => q[k] + q[3])));
  return (x, z, f, k, d) => {
    if (hyp(Math.max(lo[0] - x, 0, x - hi[0]), Math.max(lo[1] - z, 0, z - hi[1]), Math.max(lo[2] - f, 0, f - hi[2])) > d + k) return d;
    let m = 1e3; for (let o = 0; o < F.length - 9; o += 9) { const a = x - F[o], b = z - F[o + 1], c = f - F[o + 2], u = clamp((a * F[o + 4] + b * F[o + 5] + c * F[o + 6]) * F[o + 8], 0, 1), p = a - F[o + 4] * u, q = b - F[o + 5] * u, r = c - F[o + 6] * u, e = Math.sqrt(p * p + q * q + r * r) - F[o + 3] - F[o + 7] * u; if (e < m) m = e; }
    return smin(d, m, k);
  };
}

const BITE = -23.9;
/** Width and crown height of each tooth from the middle outwards. */
const UPPER = [[3.5, 4.5], [2.8, 4], [3.1, 4.7], [2.8, 3.8], [2.8, 3.5], [3.6, 3.2]], LOWER = [[2.4, 3.1], [2.6, 3.2], [3, 3.5], [2.9, 3.1], [2.9, 2.9], [3.8, 2.7]];
const place = (l) => { let s = 0; return l.map(([w, h]) => { s += w; return [s - w / 2, w, h]; }); }, UP = place(UPPER), LOW = place(LOWER);
/** The row of teeth stands on a curve: its front, and how far along it a point is. */
const front = (x) => 7.4 - .021 * x * x - .00006 * x ** 4, along = (x) => x + .0003 * x * x * x;
function teeth(x, z, f, smile) {
  if (x > 19 || z > BITE + 7 || z < BITE - 6) return 9;
  const s = along(x), curve = smile * x * x; let d = 9;
  for (const [row, dir, out] of [[UP, 1, 0], [LOW, -1, -.45]]) for (const [m, w, h] of row) {
    const u = s - m; if (Math.abs(u) > w) continue;
    const v = (z - BITE - curve) * dir - .12, n = u / (w / 2), t = clamp(v / h, 0, 1), hw = w / 2 - .1 - .16 * w * step(.35, 1.1, t), r = Math.min(1.1, hw * .8), qx = Math.abs(u) - hw + r, qz = Math.abs(v - h / 2) - h / 2 - .25 + r;
    const flat = Math.min(Math.max(qx, qz), 0) + hyp(Math.max(qx, 0), Math.max(qz, 0)) - r, face = f - (front(x) + out + .75 - .55 * n * n - .5 * (1 - t) ** 2 - .25 * t);
    const R = .7; d = Math.min(d, Math.min(Math.max(flat, face), -R) + hyp(Math.max(flat + R, 0), Math.max(face + R, 0)));
  }
  return d;
}
const BROW = curve([[0, -.9, 5.6, 2], [4, -.2, 6, 2.3], [10, .9, 5.9, 2.3], [16, .6, 3.8, 2.2], [21, -2.4, .9, 2.2], [21.9, -7.6, 0, 2.1], [21.4, -11.6, .4, 2.6], [18.6, -14.8, 2, 3.1], [14, -16, 3.2, 2.7], [9, -14.9, 4, 2.1], [5.6, -11, 4.6, 1.7], [4.2, -6, 5, 1.4], [4, -2, 5.4, 1.4]]);
const NOSE = curve([[0, -1.5, 5, 1.9], [0, -5, 6, 2], [0, -9.2, 7.9, 1.9]]), BUTTRESS = curve([[18.6, -15, 2.2, 2.6], [16.4, -17.4, 2, 2.2], [14.6, -20, 1.8, 1.8]]);
const CHIN = curve([[0, -30, 6, 2.6], [4.4, -31, 5.8, 2.5], [9.5, -30.4, 4, 2.4], [15, -28.4, 1.6, 2.5], [20, -25.8, -1.2, 2.7]]);
/** Bone before the openings are cut. */
function bones(x, z, f, tuck) {
  let d = egg(x, z, f, 0, 4, -14, 30, 17.5, 20.6); // forehead
  d = smin(d, egg(x, z, f, 0, 8.5, -2.4, 18, 8, 7.6), 6);
  d = smin(d, egg(x, z, f, 0, -10, -1.5, 9, 10, 5), 2); // the bone behind the nose, between the eyes
  d = BROW(x, z, f, 3.4, d); d = NOSE(x, z, f + tuck * step(-1, -9, z), 3, d);
  d = smin(d, egg(x, z, f, 19.6, -13, -2, 7, 6, 6.2), 3); // cheekbone
  d = smin(d, egg(x, z, f, 0, -17.5, -6, 17.5, 10.5, 12.6), 2.4); // upper jaw
  d = BUTTRESS(x, z, f, 2.4, d);
  const root = Math.cos(along(x) * 2.05), arch = f - front(x) + .6 - .35 * root, band = Math.max(Math.abs(z + 24.6) - 5.4, x - 16.4, -5 - f); d = smin(d, smax(arch, band, 2.5), 2); // the bone the teeth stand in
  d = CHIN(x, z, f, 2.6, d); return smin(d, egg(x, z, f, 0, -29.8, 4.9, 4.4, 2.8, 4.4), 1.5);
}
function openings(x, z, f, top, hollow, lamp) {
  // eye: a soft square, drooping outwards, narrowing inwards towards the nose
  const a = .07, ex = (x - 11.9) * Math.cos(a) - (z + 7.2) * Math.sin(a), ez = (x - 11.9) * Math.sin(a) + (z + 7.2) * Math.cos(a), deep = clamp(6 - f, 0, 8), rx = 7 + .1 * deep, rz = 6.1 + .06 * deep, n = 2.7;
  const eye = ((Math.abs((ex - .04 * deep) / rx) ** n + Math.abs(ez / rz) ** n) ** (1 / n) - 1) * 5.8, bowl = 1.6 + hollow * ((ex + 2.4) ** 2 + ez * ez) - f; // it ends in a bowl, deepest towards the nose
  // nose: an upside down heart with the thin wall of bone in the middle
  const wide = (z) => 4.5 * Math.sqrt(Math.max(0, 1 - clamp((z + 19.6) / (top + 19), 0, 1) ** 1.7)) * (.55 + .45 * step(-20.6, -17.6, z + .5 * Math.max(0, 1.5 - x))), half = wide(z), low = -19.7 + .9 * Math.exp(-x * x / 1.6);
  const nose = smax(smax(x - half + .05 * clamp(7 - f, 0, 6), z - top, 1), low - z, 1.2), septum = smax(nose, -smax(Math.abs(x) - .62, f - 4.2, .6), .4);
  const wall = 1.5 - Math.min(smax(x - wide(z - 1.6), z - top, 1), hyp(x, z - lamp[0]) - lamp[1]); // bone left between the eye and the nose or the light
  return Math.min(smax(smax(eye, bowl, 1), wall, .4), septum);
}
/** `nose` is the top of the nasal opening, `jaw` makes the lower jaw that much higher, `smile` is how much the row of teeth curves up. */
export function skull(x, z, f, { nose = -9.2, jaw = 0, smile = .012, tuck = 0, hollow = .008, lamp = [99, 0] } = {}) {
  x = Math.abs(x); if (z < -28) z = -28 + (z + 28) * 4 / (4 + jaw); let d = bones(x, z, f, tuck); if (d > 6) return d;
  d = smin(d, teeth(x, z, f, smile), .5);
  return smax(d, -openings(x, z, f, nose, hollow, lamp), .9);
}

const grid = (field, lo, hi, g) => {
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / g) + 1), G = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0, o = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++, o++) G[o] = field(lo[0] + i * g, lo[1] + j * g, lo[2] + k * g);
  return { G, n };
};
const lookup = (G, n, lo, g) => (x, y, z) => {
  const X = n[0], Y = X * n[1], a = clamp((x - lo[0]) / g, 0, n[0] - 1.001), b = clamp((y - lo[1]) / g, 0, n[1] - 1.001), c = clamp((z - lo[2]) / g, 0, n[2] - 1.001), i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, o = i + j * X + k * Y;
  const l = (q) => (G[q] * (1 - u) + G[q + 1] * u) * (1 - v) + (G[q + X] * (1 - u) + G[q + X + 1] * u) * v; return l(o) * (1 - w) + l(o + Y) * w;
};
/** A field with its small steps blurred away. */
function smooth(field, lo, hi, g = .7) {
  let { G, n } = grid(field, lo, hi, g);
  for (let pass = 0; pass < 4; pass++) for (const o of [1, n[0], n[0] * n[1]]) { const q = G.slice(); for (let i = o; i < G.length - o; i++) q[i] = (G[i - o] + 2 * G[i] + G[i + o]) / 4; G = q; }
  return lookup(G, n, lo, g);
}
/** The same field, worked out in full only near the surface; further away a coarse grid is good enough. */
function quick(field, lo, hi, g = 1.5) {
  const { G, n } = grid(field, lo, hi, g), rough = lookup(G, n, lo, g);
  return ([x, y, z]) => { const d = rough(x, y, z); return Math.abs(d) > 2.4 ? -d : -field(x, y, z); };
}
/** The wiggle of a suture, by its length so far. */
const wiggle = (s) => .75 * Math.sin(s * 2.05) + .5 * Math.sin(s * 4.7 + 1) + .3 * Math.sin(s * .9 + 2);
export const THIN = 1.28, FLOOR = -FIT.gap - FIT.wall;
/** How the skull sits on a case. A standing case has the face on its front, split at the brow like the cap of a real specimen. A flat one has the face wrapped over its front edge, split at the bite, so the lid opens like a mouth. Scaled as a whole, never stretched. */
function pose(c) {
  const half = c.d / 2, W = c.w / 2;
  if (c.flat) {
    const s = .98, R = 12.5, turn = R + 3, y0 = -half + R, z0 = c.h - R, mid = (c.seam + c.lidSeam) / 2, brow = mid - z0 - Math.PI / 2 * turn - BITE * s, deep = .95;
    return {
      s, deep, half, W, view: { smile: 0, jaw: 3.6, tuck: 2.6, hollow: .006 },
      face(x, y, z) { const a = y0 - y, b = z - z0; let u, f; if (a <= 0) { u = -a; f = b - R; } else if (b <= 0) { u = b - Math.PI / 2 * turn; f = a - R; } else { u = -Math.atan2(a, b) * turn; f = hyp(a, b) - R; } return [Math.abs(x) / s, (u - brow) / s, f / s / deep]; },
      world(x, z, f) { const u = brow + z * s, d = f * s * deep + R; if (u >= 0) return [x * s, y0 + u, z0 + d]; if (u < -Math.PI / 2 * turn) return [x * s, y0 - d, z0 + u + Math.PI / 2 * turn]; return [x * s, y0 - d * Math.sin(-u / turn), z0 + d * Math.cos(-u / turn)]; },
      vault: { y: 1, z: mid - 1, rx: W + 3, ry: half + 3, rz: c.h + 4.6 - mid, back: half + 3 },
    };
  }
  const brow = c.seam - 2.6, room = brow - FLOOR + .8, s = Math.min(room / 33, (W + 2.6) / 23.5), light = c.holes.find((h) => h.face === "front"), at = (light.at[1] - brow) / s, r = light.size[0] / 2 / s;
  return {
    s, half, W, view: { jaw: room / s - 33, nose: at - r > -6.4 ? -9.2 : at + r + .3, lamp: [at, r] }, // a low status light shines through the top of the nose
    face: (x, y, z) => [Math.abs(x) / s, (z - brow) / s, (-y - half) / s], world: (x, z, f) => [x * s, -half - f * s, brow + z * s],
    vault: { y: -.5, z: c.seam, rx: W + 3, ry: half + 3, rz: c.h + 3.6 - c.seam, back: half + 1.9 },
  };
}
export function design(c) {
  const p = pose(c), { s, half, W, vault: v } = p, skin = FIT.gap + FIT.wall, light = c.holes.find((h) => h.face === "front");
  const soft = smooth(c.away, [-W - 13, -half - 13, -13], [W + 13, half + 13, c.h + 13]);
  // Bones that run round the side are laid on the case itself, so they keep their size on a wide or a narrow one.
  const F = (x, z, f, r) => [...p.world(x, z, f), r * s], lay = (y, z, out, r) => { let a = 0, b = W + 12; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (soft(m, y, z) > skin + out * s) b = m; else a = m; } return [a, y, z, r * s]; };
  const on = c.flat ? lay : (f, z, out, r) => lay(-half - f * s, p.world(0, z, 0)[2], out, r), up = c.flat && (c.seam + c.lidSeam) / 2, long = p.view.jaw ?? 0, low = (z) => z < -28 ? -28 + (z + 28) * (4 + long) / 4 : z;
  const lift = clamp((25 - W) / 3, 0, 1) * 1.6; // a narrow case is hidden behind the cheekbones, so the arch stands out more
  const ARCH = curve(c.flat ? [F(19.4, -13.8, 1.4, 2.8), F(22.6, -14.6, -1, 2.6), on(-half + 11, up + 5, -1, 2.6), on(-half + 18, up + 4.4, -1.2, 2.5), on(-half + 24, up + 4.4, -1.2, 2.2)]
    : [F(19.4, -13.8, 1.4, 2.8), F(23.8, -13.8, -1, 2.5), on(-5.5, -14, lift - 1, 2.6), on(-10, -14, lift * .6 - 1.3, 2.6), on(-15, -13.4, -1.2, 2.3)]);
  const JAW = curve(c.flat ? [F(15, low(-28.8), 1.6, 2.5), F(20, low(-28), -1.6, 2.7), on(-half + 12, up - 7, -.3, 2.5), on(-half + 18.5, up - 5.6, -.3, 2.5), on(-half + 21.5, up - 1.6, -.4, 2.3), on(-half + 22, up + 1.5, -.7, 1.8)]
    : [F(15, low(-28.4), 1.6, 2.5), F(20, -25.8, -1.2, 2.7), on(-6, -23.4, -.2, 2.4), on(-11.5, -21.6, -.2, 2.5), on(-13, -18, -.4, 2.2), on(-13, -15, -.6, 1.6)]);
  const LINE = curve(c.flat ? [F(21, -2.4, .9, 1.9), F(22.6, 2, -1.6, 1.6), on(-3, c.h - 5, -1.2, 1.7), on(5, c.h - 5.5, -1.5, 1.6)] : [F(21, -2.4, .9, 1.9), F(23, .5, -1.6, 1.6), on(-5, 4.5, -1.2, 1.7), on(-10, 8, -1.3, 1.7), on(-17, 9, -1.6, 1.6)]);
  const MASTOID = curve([on(-17.4, -14.6, -.7, 2), on(-17.4, -18.4, -.5, 2.3), on(-16.6, -21.5, -1.1, 1.6)]);
  const TEMPLE = curve([F(20.5, -8, -3.2, 3.4), F(21, -4, -3.8, 3.4), F(21.4, 0, -4.6, 3.2)]);
  const EAR = c.flat ? on(1.8, up + 4.4, .3, 1.5) : on(-15.6, -15.8, .3, 1.5);
  const skinned = (x, y, z) => {
    const a = soft(x, y, z), X = Math.abs(x), [u, t, f] = p.face(x, y, z); let d = a - skin;
    d = smin(d, smax((((X / v.rx) ** 2.3 + (Math.abs(z - v.z) / v.rz) ** 2.3 + (Math.abs(y - v.y) / v.ry) ** 2.3) ** (1 / 2.3) - 1) * 15, y - v.back, 2), 1);
    d = LINE(X, y, z, c.flat ? 5 : 3, d); d = ARCH(X, y, z, 2.3, d); d = JAW(X, y, z, 1.8, d); d = TEMPLE(X, y, z, 3, d); if (!c.flat) d = MASTOID(X, y, z, 1.6, d);
    if (f > (c.flat ? -11 : -18)) d = smin(d, smax(skull(u, t, f, p.view), -7 - f, 8) * s * (p.deep ?? 1) ** .5, 1.6);
    return smax(d, 1.45 - hyp(X - EAR[0], y - EAR[1], z - EAR[2]), .5);
  };
  // ---- Sutures: fine wavy joints between the bones of the vault, pressed into the skin.
  const cells = new Map(), key = (a, b, d) => a * 10007 + b * 101 + d, put = (p) => { const k = key(...p.map((v) => Math.floor(v / 2))); cells.has(k) ? cells.get(k).push(p) : cells.set(k, [p]); };
  const hit = (o, v) => { let a = 0, b = 60; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (skinned(o[0] + v[0] * m, o[1] + v[1] * m, o[2] + v[2] * m) > 0) b = m; else a = m; } return o.map((q, i) => q + v[i] * a); };
  /** `at` gives a start and a direction for each step t from 0 to 1, over about `long` mm. */
  const seamline = (long, at) => { let last; for (let i = 0; i <= long * 12; i++) { const p = hit(...at(i / long / 12, i / 12)); if (!last || hyp(...p.map((q, k) => q - last[k])) > .16) { put(p); last = p; } } };
  const hub = c.h * .5, front = c.flat ? 1 : -half * .3, w0 = .75, back = c.flat ? .72 : .98, bend = 1.6, from = Math.atan((c.lidSeam + (c.flat ? 9 : 1) - hub) / (W + 2));
  for (const m of [1, -1]) {
    seamline(48, (t, l) => { const a = from + t * (Math.PI / 2 - from), fall = Math.min(1, (1 - t) * 6); return [[0, front - bend * Math.cos(a) ** 2 + w0 * fall * wiggle(l), hub], [m * Math.cos(a), 0, Math.sin(a)]]; }); // coronal
    seamline(29, (t, l) => { const a = t * 1.25, e = back - .5 * back * t ** 1.3 + .036 * Math.min(1, t * 6) * wiggle(l + 7); return [[0, 0, hub], [m * Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)]]; }); // lambdoid
  }
  seamline(12, (t, l) => { const a = Math.PI / 2 - t * (Math.PI / 2 - back), fall = Math.min(1, t * 6, (1 - t) * 6); return [[w0 * fall * wiggle(l + 3), front * (1 - t), hub], [0, Math.cos(a), Math.sin(a)]]; }); // sagittal
  const suture = (x, y, z) => { let e = 9; const a = Math.floor(x / 2), b = Math.floor(y / 2), d = Math.floor(z / 2); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) for (const p of cells.get(key(a + i, b + j, d + k)) ?? []) { const q = (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2; if (q < e) e = q; } return Math.sqrt(e); };
  const field = (x, y, z) => { // minus inside
    const a = c.away(x, y, z); if (a < -1.5) return -1.5;
    let d = skinned(x, y, z) + .2 * Math.exp(-(((z - c.seam - .1) / .5) ** 2));
    if (Math.abs(d) < 1.2) d = smax(d, .46 - suture(x, y, z), .25);
    d = smin(d, a - FIT.gap - THIN, .25); d = smax(d, FLOOR - z, 1);
    if (d > 2) return d; const k = c.keep(x, y, z), eye = y < 0 && light && hyp(x - light.at[0], z - light.at[1]) < 8;
    return smax(d, -(k - (eye ? .02 : .12) * Math.max(0, a - 1)), eye ? .5 : .8);
  };
  return { field, s };
}
/** Fewer triangles: as close to the full shape as 1.5 MB allows, 0.01 to 0.03 mm. */
await MeshoptSimplifier.ready;
export function lighter(solid, most = 29900) {
  const m = solid.getMesh(), k = m.numProp, p = new Float32Array(m.numVert * 3); for (let i = 0; i < m.numVert; i++) for (let j = 0; j < 3; j++) p[i * 3 + j] = m.vertProperties[i * k + j];
  let tri, off = .01; for (; off < .04; off *= 1.15) { [tri] = MeshoptSimplifier.simplify(new Uint32Array(m.triVerts), p, 3, 0, off, ["ErrorAbsolute"]); if (tri.length / 3 <= most) break; }
  const used = new Map(), v = [], t = tri.map((i) => { if (!used.has(i)) { used.set(i, v.length / 3); v.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); } return used.get(i); });
  const full = new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(v), triVerts: t })); if (full.status() !== "NoError") throw new Error(full.status()); const s = biggest(full); s.off = off; return s;
}
const biggest = (s) => s.decompose().sort((a, b) => b.volume() - a.volume())[0];
export function cover(c, cell = .3) {
  const { field } = design(c), W = c.w / 2, half = c.d / 2, lo = [-W - 8, -half - 11.5, -3], hi = [W + 8, half + 4.5, c.h + 9];
  const outer = Manifold.levelSet(quick(field, lo.map((v) => v - .5), hi.map((v) => v + .5)), { min: lo, max: hi }, cell);
  return { body: lighter(biggest(outer.trimByPlane([0, 0, -1], FIT.seam - c.seam).subtract(c.cavity.body))), lid: lighter(biggest(outer.trimByPlane([0, 0, 1], c.lidSeam + FIT.seam).subtract(c.cavity.lid))) };
}
const DEVICES = {
  "airpods-2": "Apple AirPods 1 and AirPods 2", "airpods-3": "Apple AirPods 3", "airpods-4": "Apple AirPods 4", "airpods-pro-1": "Apple AirPods Pro 1", "airpods-pro-2": "Apple AirPods Pro 2", "airpods-pro-3": "Apple AirPods Pro 3",
  "galaxy-buds-2": "Samsung Galaxy Buds2, Buds2 Pro, Buds Pro and Buds FE", "galaxy-buds-3": "Samsung Galaxy Buds3, Buds3 Pro and Buds3 FE", "galaxy-buds-4": "Samsung Galaxy Buds4 and Buds4 Pro",
};
/** How far back the body leans, how far to the side, and how far back the lid leans. Found by slicing: in other positions the eyes, nose or teeth pull on the film like suction cups or start in mid-air. */
const LEAN = { "airpods-2": [5, 15, 25], "airpods-4": [5, 0, 25], "airpods-pro-3": [5, 0, 25], "galaxy-buds-2": [35, 0, 119], "galaxy-buds-4": [35, 0, 123] };
/** Points of a finished cover where the wall is thinner than it should be, away from the split and the openings. */
export const thin = (c, s, least = 1.2) => { const m = s.getMesh(); let n = 0; for (let i = 0; i < m.numVert; i++) { const [x, y, z] = m.vertProperties.subarray(i * m.numProp, i * m.numProp + 3), a = c.away(x, y, z) - FIT.gap; if (a > .3 && a < least && c.keep(x, y, z) > 1.2 && z < c.seam - .6 || a > .3 && a < least && c.keep(x, y, z) > 1.2 && z > c.lidSeam + .6) n++; } return n; };
const main = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href, wanted = process.argv.slice(2);
if (main && wanted.length !== 1) for (const key of wanted.length ? wanted : Object.keys(MODELS)) { if (spawnSync(process.execPath, [process.argv[1], key], { stdio: "inherit" }).status) process.exit(1); } // one process each, or the memory runs out
else if (main) {
  const key = wanted[0], c = earbud(key), parts = cover(c, .28), check = c.check(parts), name = `skull-case-${key}`; if (!check.ok) throw new Error(`${key}: ${JSON.stringify(check)}`);
  console.log(key, JSON.stringify(check), "holes", parts.body.genus(), parts.lid.genus(), "thin", thin(c, parts.body), thin(c, parts.lid)); const [lean, side, cap] = LEAN[key] ?? [15, 0, 25]; save(`${name}-body`, c.turn(parts, lean).body.rotate([0, side, 0])); save(`${name}-lid`, c.turn(parts, cap).lid); if (key === "airpods-pro-2") c.whole("skull", parts); if (c.ring) save(`${name}-fit-ring`, lighter(c.fitRing()).rotate([180, 0, 0]));
  writeFileSync(join(READY, `${name}.json`), JSON.stringify({
    name: `Skull case, ${DEVICES[key]}`, about: c.flat ? "A sculpted skull cover for a flat earbud case. The split is the bite, so the lid opens like a mouth." : "A sculpted skull cover for an earbud case. The lid is the skull cap, split at the brow.", kind: "resin",
    parts: [{ file: `${name}-body.stl`, name: c.flat ? "Lower jaw" : "Face", copies: 1 }, { file: `${name}-lid.stl`, name: c.flat ? "Upper skull" : "Skull cap", copies: 1 }, ...c.ring ? [{ file: `${name}-fit-ring.stl`, name: "Fit ring, print and try this first", copies: 1 }] : []],
    material: "Tough or ABS-like resin, or standard resin with 10 to 20% flexible resin mixed in. Plain standard resin is brittle and can crack when the case is dropped or pushed in.",
    settings: { layer_height: "0.05", ...c.flat && { support_points_density_relative: "160" } }, supports: true,
    needs: ["About " + Math.ceil((check.ml[0] + check.ml[1]) * (c.flat ? 1.75 : 1.5)) + " ml of resin with supports", "Two thin strips of double-sided tape, about 0.1 mm thick, to hold the lid", "Isopropyl alcohol, gloves and a UV lamp"],
    assembly: ["Keep the parts turned as they are. In other positions the eyes and nose can pull on the film like suction cups or start in mid-air.", ...c.ring ? ["Print the fit ring first. It should slide on without force and line up with the split, the light and the port."] : [], "Wash well inside the eyes and teeth, dry, then cure. Stop curing when the surface is no longer sticky, too long makes it brittle.", "Sand the support marks off, then slide the body cover on from below without force.", "Tape the lid cover on and open it slowly once to check that it clears.", "For an old bone look, wash dark brown paint into the teeth and joints and wipe it off the high places."],
    limits: `Only checked on the computer, never on a real case. Room for the case is 0.2 mm all round, walls are at least 1.2 mm. ${c.ring ? "Some sizes of this case were read from photos, so try the fit ring first. " : ""}The lid opened to ${c.opens} degrees without touching. Wireless charging has ${check.charge} mm of resin and may be slower. The fine joints on the skull cap are about 0.5 mm deep. Not made or approved by ${key.startsWith("air") ? "Apple" : "Samsung"}.`,
    sources: c.sources,
  }, null, 2) + "\n");
}
