// Ribbon cat: one endless-looking band drawn in space that folds into a cat sitting tall, printed standing in one piece.
// The rule that lets it print without supports: every strand only climbs from the plate to an ear tip, so nothing starts in the air.
// Order of the band: right haunch, back, cheek, ear, down through the face, front leg, round the paws, other front leg,
// through the face again, other ear, cheek, back, haunch, and round the foot as the tail.
import { pathToFileURL } from "node:url";
import { Manifold, loft, save } from "./kit.mjs";

const { hull, union } = Manifold, lerp = (a, b, t) => a + (b - a) * t, ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k), dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0), unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], xyz = (p) => p.slice(0, 3);

/** Even steps along a line of points, softened so the bend changes gently. Extra numbers after x, y, z travel along. */
function even(p, step, soft) {
  const walk = (q) => { const l = [0]; for (let i = 1; i < q.length; i++) l.push(l[i - 1] + Math.hypot(...add(xyz(q[i]), xyz(q[i - 1]), -1))); const n = Math.round(l.at(-1) / step), out = []; let k = 0; for (let i = 0; i <= n; i++) { const s = l.at(-1) * i / n; while (k < q.length - 2 && l[k + 1] < s) k++; const t = (s - l[k]) / (l[k + 1] - l[k] || 1); out.push(q[k].map((x, j) => lerp(x, q[k + 1][j], t))); } return out; };
  const q = walk(p), w = Math.round(soft * 2.5 / step), at = (i) => i < 0 ? add(q[0].map((x) => 2 * x), q[-i], -1) : i >= q.length ? add(q.at(-1).map((x) => 2 * x), q[2 * q.length - 2 - i], -1) : q[i];
  return walk(q.map((_, i) => { let s = 0, c = q[0].map(() => 0); for (let k = -w; k <= w; k++) { const g = Math.exp(-((k * step / soft) ** 2) / 2); s += g; c = add(c, at(i + k), g); } return c.map((x) => x / s); }));
}
/** Centripetal Catmull-Rom through points. */
function curve(p) {
  const e = [add(p[0].map((x) => 2 * x), p[1], -1), ...p, add(p.at(-1).map((x) => 2 * x), p.at(-2), -1)], out = [];
  for (let i = 1; i + 2 < e.length; i++) { const [a, b, c, d] = e.slice(i - 1, i + 3), k = (u, v) => Math.sqrt(Math.hypot(...add(xyz(u), xyz(v), -1))) || 1e-6, t1 = k(a, b), t2 = t1 + k(b, c), t3 = t2 + k(c, d), m = (u, v, s, r, t) => u.map((x, j) => (x * (r - t) + v[j] * (t - s)) / (r - s));
    for (let q = 0; q < 24; q++) { const t = lerp(t1, t2, q / 24), A = m(a, b, 0, t1, t), B = m(b, c, t1, t2, t), C = m(c, d, t2, t3, t); out.push(m(m(A, B, 0, t2, t), m(B, C, t1, t3, t), t1, t2, t)); } }
  return [...out, p.at(-1)];
}

export const P = { thick: 6.5, edge: 1, step: .8, soft: 1.9, groove: 1 };
// x to the side, y to the back, z up, the way the face of the band looks (3 numbers), width of the band.
const first = [
  [24, 42, 8, .5, 1, 0, 17], [2, 48, 8, 0, 1, 0, 17], [-24, 43, 8, -.5, 1, 0, 17], [-39, 28, 12, -1, .6, 0, 18], [-46, 20, 32, -1, .4, 0, 19], [-43, 20, 52, -1, .5, 0, 19], [-26, 14, 77, -.8, .8, 0, 16], [-2, 3, 101, 0, 1, 0, 13, 2.2], [20, 1.5, 121, .8, .5, 0, 11], [33.5, 1, 141, 1, 0, 0, 11], [32, 1, 159, 1, 0, 0, 10], [29, 1, 179, 1, 0, .3, 9],
  [27, 1, 180, 0, 0, 1, 9], [14, -3, 168, -.7, -.2, .7, 10], [0, -8, 154.5, -.6, -.7, .4, 11, -2.2], [-13.5, -14.5, 136, -.4, -1, 0, 11], [-9, -8, 114, 0, -1, 0, 12, 1.2], [3, -5, 95, .2, -1, 0, 14, 2.2], [12.5, -15, 66, .6, -1, 0, 14], [12.5, -27, 36, 1, -.3, 0, 13], [11, -33, 16, 1, 0, 0, 13], [10, -41, 6.1, 1, 0, 0, 13], [6.5, -50, 6.1, .8, -.8, 0, 13],
];
// The last number moves a crossing forward on one side and back on the other, so the band passes over, then under itself.
const weave = (list, k) => list.map((p) => [p[0], p[1] + k * (p[7] ?? 0), ...p.slice(2, 7)]);
const mirror = weave(first.slice(4), -1).reverse().map((p) => p.map((x, i) => i === 0 || i === 3 ? -x : x));
// Down the haunch, round the back on the plate, then up again as the tail.
const tail = [[39, 28, 12, 1, .6, 0, 18], [24, 42, 8, .5, 1, 0, 17], [2, 48, 8, 0, 1, 0, 17], [-26, 47, 8, -.2, 1, 0, 17], [-52, 38, 10, -.6, 1, 0, 16], [-69, 26, 28, -1, .6, 0, 15], [-75, 17, 52, -1, .2, 0, 14], [-69, 11, 78, -1, -.4, 0, 12.5], [-60, 6, 102, -1, -.8, 0, 11], [-59, 3, 122, -.8, -1, 0, 9], [-68, 1, 139, -.5, -1, 0, 6], [-74, 0, 145, -.5, -1, 0, 3.5]];

/** The band cut across, every step of the way: middle, across, out of the face, width. */
function frames() {
  const q = even(curve([...weave(first, 1), [0, -53, 6.1, 0, -1, 0, 13], ...mirror, ...tail]), P.step, P.soft), n = q.length;
  return q.map((p, i) => { const c = xyz(p), t = unit(add(xyz(q[Math.min(i + 1, n - 1)]), xyz(q[Math.max(i - 1, 0)]), -1)), f = p.slice(3, 6), u = unit(add(f, t, -dot(f, t))); return { c, t, u, v: cross(t, u), w: p[6] }; });
}
const wrap = (secs) => union(secs.slice(1).map((s, i) => hull([...secs[i], ...s])));
export function build() {
  const all = frames(), n = all.length, put = ({ c, u, v }, list) => list.map(([a, b]) => add(add(c, v, a), u, b)), size = (f) => [f.w / 2, Math.min(P.thick, f.w * .85) / 2];
  const plain = (f, less = 0) => { const [W, T] = size(f).map((x) => x - less), e = P.edge; return put(f, [[W - e, T], [W, T - e], [W, e - T], [W - e, -T], [e - W, -T], [-W, e - T], [-W, T - e], [e - W, T]]); };
  // Two fine lines run along both faces, so the eye can follow every twist.
  const lined = (f) => { const [W, T] = size(f), e = P.edge, g = Math.min(P.groove, f.w / 13), k = f.w / 6, face = [[W - e, T], [k + g, T], [k, T - g], [k - g, T], [g - k, T], [-k, T - g], [-k - g, T], [e - W, T], [-W, T - e], [-W, e - T]]; return put(f, [...face, ...face.map(([a, b]) => [-a, -b])].reverse()); };
  const half = Math.round(n / 2), top = [1, -1].map((side) => all.reduce((b, f, i) => f.c[0] * side > 0 && f.c[2] > (b < 0 ? 0 : all[b].c[2]) ? i : b, -1)).sort((a, b) => a - b), near = 5;
  const paw = all.reduce((b, f, i) => f.c[1] < all[b].c[1] ? i : b, half);
  const band = union([[0, top[0] - near], [top[0] + near, paw + 2], [paw - 2, top[1] - near], [top[1] + near, n - 1]].map(([a, b]) => loft(all.slice(a, b + 1).map(lined))));
  // Ear tips: the fold in the band, drawn out to a point.
  const ears = union(top.map((t) => { const { c } = all[t], s = Math.sign(c[0]), tip = [[s * 30.5, c[1] - 2.5, 188], [s * 30.5, c[1] + 2.5, 188]]; return union(all.slice(t - near - 1, t + near + 1).map((f, i) => hull([...plain(f), ...plain(all[t - near + i]), ...tip]))); }));
  // Where the band leaves the plate too gently it gets a heel below it: a 45 degree line from the plate to the point where the band is steep enough.
  const low = all.map((f) => Math.min(...plain(f).map((p) => p[2]))), gentle = all.map((f, i) => low[i] < 14 && Math.abs(f.t[2]) < .74), foot = low.map(() => 0), heels = [];
  for (const way of [1, -1]) { let run = 0, from = 0; for (let i = way > 0 ? 0 : n - 1; i >= 0 && i < n; i += way) { if (!gentle[i]) { run = 0; from = low[i]; } else { run += P.step * Math.hypot(all[i].t[0], all[i].t[1]); foot[i] = Math.max(foot[i], from - run); } } }
  const heel = (i) => { const s = plain(all[i], P.groove); return [...s, ...s.map(([x, y]) => [x, y, Math.min(foot[i], low[i] + P.groove)])]; };
  for (let i = 1; i < n; i++) if (gentle[i] && gentle[i - 1]) heels.push(hull([...heel(i - 1), ...heel(i)]));
  return union([band, ears, ...heels]).intersect(Manifold.cube([400, 400, 400]).translate([-200, -200, 0]));
}
/** Steps where the inside of a bend is tighter than the band is wide (should be none outside the ear folds). */
export const pinched = () => { const a = frames(); return a.slice(1).flatMap((f, i) => { const g = a[i], bad = [[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([p, q]) => dot(add(add(add(f.c, f.v, p * f.w / 2), f.u, q * P.thick / 2), add(add(g.c, g.v, p * g.w / 2), g.u, q * P.thick / 2), -1), g.t) <= 0); return bad ? [f.c.map(Math.round).join()] : []; }); };
if (import.meta.url === pathToFileURL(process.argv[1]).href) save("ribbon-cat", build());
