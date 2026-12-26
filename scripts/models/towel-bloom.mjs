// Towel Bloom: a soft flower in a hard ring. Push the corner of a towel into its middle and the petals hold it. Sticks to a door with tape.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { cyl, curve, poly, RAD, reeds, turned } from "./house.mjs";
import { disc, pen, prism } from "./soft.mjs";
import { build, clear, done, G, holds, PETG, stops, TPU, within } from "./set.mjs";

export const D = { r: 33, h: 26, seat: 25, petal: 2.2, hole: 5, slit: 1.2, n: 6 };
const d = D, BACK = 2.4, SIT = 20.4; // height at which the flower sits
/** The hard cup: flat back for the tape, reeds outside. The flower clicks under a small lip. */
export function cup() {
  const line = [[d.r - 0.8, 0], [d.r, 0.8]]; for (let i = 1; i <= 8; i++) line.push([d.r - 1.2 * (i / 8) ** 2, 0.8 + (d.h - 5) * i / 8]); for (let i = 1; i <= 9; i++) { const a = i / 9 * 90 * RAD; line.push([d.r - 1.2 - 4.2 * (1 - Math.cos(a)), d.h - 4.2 + 4.2 * Math.sin(a)]); }
  const R = d.seat, bore = Manifold.revolve(poly([[0, BACK], [R - 2.2, BACK], [R - 2.2, SIT - 2.2], [R, SIT], [R, SIT + 3.1], [R - 0.7, SIT + 3.8], [R - 0.7, SIT + 4.3], [R + 1.2, d.h + 1], [0, d.h + 1]]), 192);
  return turned(line, reeds(44, 1.1), 528).subtract(bore);
}
/** The flower of TPU, printed face down: six petals that meet round a small hole. */
export function flower() {
  const R = d.seat - 0.15, slits = Array.from({ length: d.n }, (_, i) => pen(curve([[0, 0, d.slit / 2], [9, 4.6, d.slit / 2], [18.6, 0, d.slit / 2]], 10), 32).rotate(i * 360 / d.n));
  const ends = Array.from({ length: d.n }, (_, i) => disc(1.5, 18.6 * Math.cos(i * 2 * Math.PI / d.n), 18.6 * Math.sin(i * 2 * Math.PI / d.n), 32)), plan = disc(R, 0, 0, 192).subtract(CrossSection.union([disc(d.hole, 0, 0, 96), ...slits, ...ends]));
  return prism(disc(R, 0, 0, 192), [[0, 0.5], [0.5, 0], [2.5, 0], [3, 0.5]]).intersect(plan.extrude(3));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const c = cup(), f = flower(), at = f.translate([0, 0, SIT + 0.05]);
  build("towel-bloom", [{ file: "towel-bloom-cup", at: c }, { file: "towel-bloom-flower", at, way: [[0, 0, 14]], snap: 160 }]);
  stops("the flower can't fall out", at, c, [0, 0, 1.4], 20); clear("room behind the petals for the towel", c, cyl(20, 10).translate([0, 0, BACK + 1]));
  // A corner of towel pushed in opens the petals by 8 mm and more: strain in the TPU.
  const L = 18.6 - d.hole; within("petals bend", 1.5 * 3 * 9 / L ** 2 * 100, 1, 40, "% strain"); const EI = TPU.E[0] * 13 * 27 / 12, grip = 6 * 3 * EI * 8 / L ** 3; console.log(`  six petals press with about ${grip.toFixed(1)} N, enough for a dry towel of ${(grip * 0.7 / G).toFixed(2)} kg at friction 0.7`);
  const tape = Math.PI * 30 ** 2; holds("foam tape over the back, 1 kg hanging", 1 * G / tape, 0.03, "MPa", 3); done();
}
