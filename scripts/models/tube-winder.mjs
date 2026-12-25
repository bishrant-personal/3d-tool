// Tube Winder: a stand and a flat key that wind a toothpaste tube up from its end.
// In place: x along the key, y across, z up. The tube comes up through the slit in the stand and into the slit in the key.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { slab, prism, edge, rect, disc, smooth } from "./soft.mjs";

export const D = { slit: 66, gap: 2.4, base: 7, ear: 7, axis: 23, rod: 13, flat: 9.6, play: 0.35, w: 30 };
const NECK = 7.6; // the grip stands clear of the end of the stand, so it can turn all the way
const d = D, half = d.slit / 2 + 1.5, len = 2 * (half + d.ear); // the ears stand just outside the slit
export function stand() {
  let m = slab(rect(len + 14, d.w, d.w / 2 - 0.01, 192), d.base, 0.8, 2, 10);
  // An ear on each side, round at the top, with a hole for the key.
  const ear = CrossSection.hull([disc(12, 0, d.axis, 192), CrossSection.square([26, 1]).translate([-13, d.base - 2])]).add(new CrossSection([[[-13, d.base - 2], [13, d.base - 2], [13, d.base - 1], [-13, d.base - 1]]]));
  const plate = slab(ear, d.ear, 1, 1, 6).rotate([90, 0, 90]);
  for (const x of [-half - d.ear, half]) m = m.add(plate.translate([x, 0, 0]));
  const hole = Manifold.cylinder(200, d.rod / 2 + d.play, d.rod / 2 + d.play, 192, true).rotate([0, 90, 0]).translate([0, 0, d.axis]);
  // A wide mouth below and a soft edge above, so the tube slides in and doesn't tear.
  const mouth = prism(rect(d.slit, d.gap, d.gap / 2 - 0.01, 64), [[-0.1, -2.6], [2.5, 0], [d.base - 1, 0], [d.base + 0.1, -1.1]]);
  return m.subtract(hole).subtract(mouth);
}
/** Printed flat: x along the key, z is its thickness. The rod is a round bar with two flats. */
export function key() {
  const L = len + NECK + 4, rod = Manifold.cylinder(L + 5, d.rod / 2, d.rod / 2, 192).translate([0, 0, -5]).intersect(Manifold.cube([40, d.flat, 400], true)).rotate([90, 0, 0]).rotate([0, 0, 90]).translate([0, 0, 0]);
  const tip = Manifold.hull([Manifold.cylinder(40, d.rod / 2, d.rod / 2, 128, true).translate([L - d.rod / 2, 0, 0]), Manifold.cube([1, d.rod, 40], true).translate([-5, 0, 0])]);
  const bar = rod.intersect(tip), W = 23, grip = smooth(CrossSection.hull([disc(11, -14, W - 11, 192), disc(11, -14, -W + 11, 192), disc(3, -4, 9, 96), disc(3, -4, -9, 96)]), 0, 3);
  const wing = slab(grip.subtract(disc(6.5, -14, 0, 192)), d.flat, 1.2, 1.2, 8).translate([0, 0, -d.flat / 2]);
  const slit = CrossSection.hull([CrossSection.square([1, 1.8], true).translate([L + 5, 0]), disc(0.9, NECK + d.ear + 1.2, 0, 48)]).extrude(60).translate([0, 0, -30]);
  return bar.add(wing).subtract(slit);
}
/** In place, slit upright, wing just outside the left ear. */
export const placed = (a = 0) => key().rotate([a, 0, 0]).translate([-half - d.ear - NECK, 0, d.axis]);
export const assembled = () => [["#e9e4d8", stand()], ["#2f5d73", placed(35)]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = stand(), k = key(); save("tube-winder-stand", s); save("tube-winder-key", k); save("../whole/tube-winder", Manifold.union(assembled().map((x) => x[1])).simplify(0.02));
  const b = d.flat, t = (d.rod - 1.8) / 2, F = 60; console.log({ hits: [0, 30, 60, 90].map((a) => s.intersect(placed(a)).volume()), prongBend_MPa: F / 2 * len / 8 / (b * (t * 0.85) ** 2 / 6), torqueAt_1Nm_MPa: 500 / (0.25 * b * (t * 0.85) ** 2), keyBox: k.boundingBox() });
}
