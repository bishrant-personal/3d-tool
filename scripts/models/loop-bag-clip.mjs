// Loop Bag Clip: two waved jaws on one round spring, with a snap at the other end. One piece, printed flat and open.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { slab, disc, smooth, pen, arc } from "./soft.mjs";

export const D = { len: 112, wide: 12, jaw: 5.6, belly: 2.2, wave: 1.1, waves: 7, loop: 11, spring: 2.6, open: 22, join: 32, arm: 1.8, barb: 1.5 };
const d = D, CX = -d.loop + 1, N = 240, S = (t) => Math.sin(Math.PI * t), wave = (t) => d.wave * Math.sin(2 * Math.PI * d.waves * t) * Math.min(1, 8 * t, 8 * (1 - t));
const solid = (p) => new CrossSection([p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0) > 0 ? p : [...p].reverse()]);
/** A smooth line through points [x, y, radius]. */
const curve = (p, n = 14) => { const out = []; for (let i = 0; i + 1 < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n; out.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t ** 3))); } } out.push(p.at(-1)); return out; };
/** Bag room at the ends 0.5 mm, and the jaws press into each other 0.7 mm in the middle, so they grip along their whole length. */
const upperEdge = (t) => wave(t) + 0.5 - 1.2 * S(t);
const jaw = (s, edge) => { const p = []; for (let i = 0; i <= N; i++) p.push([i / N * d.len, edge(i / N)]); for (let i = N; i >= 0; i--) p.push([i / N * d.len, s * (d.jaw + d.belly * S(i / N))]); return solid(p); };
const turn = (cs, a) => cs.translate([-CX, 0]).rotate(a).translate([CX, 0]);
export function parts(open = d.open) {
  const r = d.spring / 2, from = (a) => { const q = a * Math.PI / 180; return [CX + d.loop * Math.cos(q), d.loop * Math.sin(q)]; }, neck = (s) => pen([[...from(s * d.join), r], [3, s * d.jaw / 2 + s * 0.6, 2.4], [8, s * 3.2, 2.4]]);
  const L = d.len, top = d.jaw + 0.3, x = L + 0.4 + d.arm / 2, loop = pen(arc(CX, 0, d.loop, d.join + open, 360 - d.join, r, 96));
  const low = smooth(jaw(-1, wave).add(neck(-1)), 2.5, 1.2).subtract(CrossSection.square([12, 5]).translate([-8, -0.2])), high = smooth(jaw(1, upperEdge).add(neck(1)), 2.5, 0.5).subtract(CrossSection.square([12, 5]).translate([-8, -4.6]));
  // The snap: a slim arm that bends outwards, a barb over the end of the upper jaw, and a tab to pull.
  const arm = pen(curve([[L - 18, -d.jaw + 0.9, 1.3], [L - 7, -d.jaw + 0.3, 1.4], [x - 1.4, -d.jaw, 1.5], [x + 0.9, -d.jaw + 3, d.arm / 2 + 0.1], [x, 1.5, d.arm / 2], [x, top + 1.5, d.arm / 2 + 0.1], [x + 1.6, top + 5.5, 1.3], [x + 6, top + 8.6, 1.5]]));
  const barb = solid([[x, top], [L - d.barb, top + 0.1], [L - d.barb, top + 0.8], [x + 0.6, top + 4.4], [x + 1, top + 2]]);
  return { low: low.add(arm).add(barb), high: turn(high, open), loop };
}
export function clip() {
  const p = parts(), all = smooth(p.low.add(p.loop).add(p.high), 0.7, 0.35, 64);
  return slab(all, d.wide, 0.5, 0.5, 1);
}
/** Closed, as a drawing: the upper jaw turned back round the middle of the loop. */
export const closed = () => { const p = parts(0.01); return [p.low.add(p.loop), p.high]; };
export const assembled = () => { const [a, b] = closed(), up = (cs) => slab(smooth(cs, 0.7, 0.35, 64), d.wide, 0.5, 0.5, 1).translate([0, 74, 0]); return [["#d9a441", clip()], ["#c4472f", up(a)], ["#c4472f", up(b)]]; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  save("loop-bag-clip", clip());
  const [a, b] = closed(), L = d.loop * (360 - 2 * d.join - d.open) * Math.PI / 180, I = d.wide * d.spring ** 3 / 12, th = d.open * Math.PI / 180;
  const inside = a.intersect(b), t = inside.toPolygons().flat();
  console.log({ springStrain: d.spring * th / 2 / L, springTorque_Nmm: 1600 * I * th / L, jawPress_N: 0.7 * 48 * 1600 * d.wide * 7 ** 3 / 12 / d.len ** 3, snapStrain: 1.5 * d.arm * d.barb / 13 ** 2, overlapClosed_mm2: inside.area(), overlapX: [Math.min(...t.map((p) => p[0])), Math.max(...t.map((p) => p[0]))] });
}
