// Stretch Divider: a drawer divider that slides to length. The holes in the two halves are spaced 9 and 8 mm, so together they stop almost every millimetre.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, rect, smooth, disc, pen } from "./soft.mjs";
import { curve, poly } from "./stand-kit.mjs";

export const V = { l: 215, h: 56, blade: 4, play: 0.3, wall: 2.4, foot: 44, peg: 3, pitchOut: 9, pitchIn: 8, n: 9 }; 
const tOut = V.blade + 2 * V.play + 2 * V.wall, Z = 16; // height of the row of holes
/** Foot at the end: a wide curved T, so it stands by itself and presses on the drawer over a large face. */
const foot = (t) => smooth(poly([[0, -V.foot / 2], [2.4, -V.foot / 2], [4, -V.foot / 2 + 5], [5.4, -10], [16, -t / 2], [16, t / 2], [5.4, 10], [4, V.foot / 2 - 5], [2.4, V.foot / 2], [0, V.foot / 2]]), 6, 0.6);
/** The sleeve, as it stands: a channel, open at the top, with lips that keep the blade down. */
export function sleeve() {
  const w = V.blade / 2 + V.play, side = poly([[-tOut / 2, 0], [tOut / 2, 0], [tOut / 2, V.h - 1], [tOut / 2 - 1, V.h], [w - 1.1, V.h], [w - 1.1, V.h - 1.2], [w, V.h - 3], [w, 2.4], [-w, 2.4], [-w, V.h - 3], [-w + 1.1, V.h - 1.2], [-w + 1.1, V.h], [-tOut / 2 + 1, V.h], [-tOut / 2, V.h - 1]]);
  let m = side.extrude(V.l - 10).rotate([90, 0, 90]).translate([10, 0, 0]).add(prism(foot(tOut), edge(V.h, 0.5, 1, 4)));
  for (let i = 0; i < V.n; i++) m = m.subtract(hole(V.l - 8 - i * V.pitchOut));
  // Leaf windows in both walls: light, and they show how far the blade reaches in.
  const leaf = disc(30, 0, 24, 128).intersect(disc(30, 0, -24, 128)); for (let i = 0; i < 5; i++) m = m.subtract(leaf.rotate(90).extrude(40).translate([0, 0, -20]).rotate([90, 0, 0]).translate([40 + i * 19, 0, 34]));
  return m.subtract(Manifold.cube([1, 60, 60]).translate([V.l, -30, 0]));
}
const hole = (x) => Manifold.cylinder(40, V.peg + 0.15, V.peg + 0.15, 48).translate([0, 0, -20]).rotate([90, 0, 0]).translate([x, 0, Z]);
const TOP = V.h - 2.4 - 3.2; // blade height, below the lips
/** The blade, as it stands, with its foot at x = 0 and reaching to +x. It prints lying on its side, the foot apart. */
export function blade() {
  const plan = smooth(poly([[10, 0], [V.l, 0], [V.l, TOP], [10, TOP]]), 0, 2.4); let m = prism(plan, edge(V.blade, 0.4, 0.4, 1));
  for (let i = 0; i < 20; i++) m = m.subtract(Manifold.cylinder(20, V.peg + 0.15, V.peg + 0.15, 48).translate([V.l - 8 - i * V.pitchIn, Z - 2.5, -5]));
  // The end is a tenon for the foot.
  return m.add(Manifold.cube([10, TOP - 16, V.blade]).translate([1.6, 8, 0]));
}
export function bladeFoot() { return prism(foot(tOut), edge(V.h, 0.5, 1, 4)).subtract(Manifold.cube([20, V.blade + 0.24, TOP - 16 + 0.3]).translate([1.4, -(V.blade + 0.24) / 2, 2.5 + 8 - 0.15])).subtract(Manifold.cube([10, V.blade + 0.6, V.h]).translate([10 - 0.2, -(V.blade + 0.6) / 2, 2.3])); }
export const peg = () => Manifold.cylinder(tOut + 1.5, V.peg - 0.05, V.peg - 0.05, 64).add(prism(smooth(disc(6.5, 0, 0, 96).subtract(disc(3, 8.2, 0)).subtract(disc(3, -8.2, 0)), 0.8, 0.8), edge(3.4, 0.5, 0.9, 4)).translate([0, 0, -3.4])).subtract(Manifold.cube([1, 20, 7]).translate([-0.5, -10, tOut - 4]));
/** In place at total length L. Returns the overlap of a hole in each half, or undefined when no holes meet. */
export const meet = (L) => { for (let i = 0; i < V.n; i++) for (let j = 0; j < 20; j++) { const a = V.l - 8 - i * V.pitchOut, b = L - (V.l - 8 - j * V.pitchIn); if (Math.abs(a - b) < 0.01) return a; } };
export const pieces = (L = 300) => { const bl = (m) => m.rotate([0, 0, 180]).translate([L, 0, 0]); return [sleeve(), bl(blade().rotate([90, 0, 0]).translate([0, V.blade / 2, 2.5])), bl(bladeFoot()), peg().rotate([90, 0, 0]).translate([meet(L), tOut / 2, Z])]; };
export const assembled = () => pieces().map((m, i) => [["#4c555d", "#f1e6cf", "#4c555d", "#ee7b22"][i], m.rotate([0, 0, 90])]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = pieces(); save("stretch-divider-sleeve", sleeve()); save("stretch-divider-blade", blade()); save("stretch-divider-foot", bladeFoot()); save("stretch-divider-peg", peg()); save("../whole/stretch-divider", Manifold.union(p));
  let ov = []; p.forEach((a, i) => p.slice(i + 1).forEach((b, j) => ov.push(`${i}-${i + 1 + j} ${a.intersect(b).volume().toFixed(2)}`))); let lo = 0, hi = 0, miss = []; for (let L = 200; L < 420; L++) { if (meet(L) !== undefined && L >= 2 * V.l - V.l + 12) { lo ||= L; hi = L; } } for (let L = lo; L <= hi; L++) if (meet(L) === undefined) miss.push(L); console.log(ov.join(" "), "lengths", lo, hi, "missing", miss.join(","));
}
