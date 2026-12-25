// Drop Hook Rail: a wall rail with four hooks that drop into it from above and hide the screws.
// Axes in place: x along the wall, y away from the wall (wall at 0), z up (bottom of the rail at 0).
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, slab, rect, pen, arc, smooth, cog } from "./soft.mjs";

export const D = { w: 212, h: 36, t: 14, back: 5.2, wide: 18, neck: 12, seat: 7, play: 0.2, pitch: 52 };
const d = D, X = [-1.5, -0.5, 0.5, 1.5].map((i) => i * d.pitch);
/** Seen from above, [x, y]: wide at the wall, 45 degree sides, then the neck. g is how much bigger the socket is. */
const tongue = (g, out) => { const a = d.wide / 2 + g, n = d.neck / 2 + g, y0 = d.back + (g ? 0 : d.play), y1 = d.back + 3.2 + g, y2 = y1 + (a - n); return new CrossSection([[[-a, y0], [a, y0], [a, y1], [n, y2], [n, out], [-n, out], [-n, y2], [-a, y1]]]); };
const screw = () => Manifold.revolve(new CrossSection([[[0, -1], [2.25, -1], [2.25, d.back - 2.5], [4.2, d.back - 0.5], [4.2, 30], [0, 30]]]), 96).rotate([-90, 0, 0]);
export function rail() {
  // Printed lying on its back, so draw it flat first: y of the drawing is up the wall.
  let m = slab(rect(d.w, d.h, d.h / 2 - 0.01, 256).translate([0, d.h / 2]), d.t, 0.6, 3.5, 14).rotate([90, 0, 0]).mirror([0, 1, 0]);
  for (const x of X) {
    m = m.subtract(tongue(d.play, d.t + 5).extrude(d.h).translate([x, 0, d.seat]));
    m = m.subtract(screw().translate([x, 0, d.h / 2 + 2]));
  }
  return m;
}
const F = d.t + 0.4; // the back of the arm, just clear of the rail
/** Side view [y, z]. The arm leaves the rail low, runs out and turns up; the tongue fills the socket. */
export function hook() {
  const path = [[F + 4.5, d.h - 5.5, 4.5], [F + 5, 14, 5], ...arc(F + 21, 12, 16, 180, 335, (t) => 5 + 0.2 * Math.sin(t * Math.PI), 60), [F + 40.5, 16, 4.6]];
  const arm = smooth(pen(path), 5, 0), inside = CrossSection.square([F + 6 - d.back - d.play, d.h - d.seat - 1.2]).translate([d.back + d.play, d.seat + 0.2]);
  const side = smooth(arm.add(inside), 1.5, 0.8), W = d.wide;
  // x runs up while it prints. The grooves at both sides are cut at 45 degrees, so nothing hangs in the air.
  let m = slab(side, W, 1.2, 1.2, 1).translate([0, 0, -W / 2]);
  const y0 = d.back + 3.2, k = (d.wide - d.neck) / 2, y1 = d.t + 0.4, cut = new CrossSection([[[y0, W / 2 + 0.01], [y0 + k, W / 2 - k], [y1 - 0.4, W / 2 - k], [y1 + k - 0.4, W / 2 + 0.01]]], "EvenOdd");
  const groove = (cs) => cs.extrude(200).rotate([90, 0, 0]).translate([0, 100, 0]);
  const flip = new CrossSection([[[y0, -W / 2 - 0.01], [y1 + k - 0.4, -W / 2 - 0.01], [y1 - 0.4, -W / 2 + k], [y0 + k, -W / 2 + k]]], "EvenOdd");
  const top = groove(new CrossSection([[[y0, W / 2 + 0.01], [y1 + k - 0.4, W / 2 + 0.01], [y1 - 0.4, W / 2 - k], [y0 + k, W / 2 - k]].reverse()], "EvenOdd"));
  return m.subtract(top).subtract(groove(flip));
}
/** From the printing position to its place: drawing [y, z] by thickness x. */
export const hung = () => hook().transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
export const assembled = () => [["#e9e4d8", rail()], ...X.map((x) => ["#26282b", hung().translate([x, 0, 0])])].map(([c, m]) => [c, m.rotate([0, 0, 180])]); // front towards the viewer
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = rail(), h = hung(); save("drop-hook-rail-rail", r.rotate([90, 0, 0])); save("drop-hook-rail-hook", hook());
  save("../whole/drop-hook-rail", Manifold.union(assembled().map((a) => a[1])).simplify(0.02));
  const one = h.translate([X[0], 0, 0]); console.log({ hits: r.intersect(one).volume(), up10: r.intersect(one.translate([0, 0, 10])).volume(), out1: r.intersect(one.translate([0, 1.5, 0])).volume(), box: h.boundingBox() });
  const N = 30, armAt = F + 21, M = N * (armAt - F - 5); console.log({ rootBend_MPa: M / (d.wide * 100 / 6), neckBend_MPa: N * (armAt - d.back) / (d.neck * 28 ** 2 / 6), lipTear_MPa: N * (armAt - d.back) / 18 / (2 * 14 * 5) });
}
