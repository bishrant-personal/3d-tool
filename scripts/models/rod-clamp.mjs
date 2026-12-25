// Clamp for two 15 mm rods, 60 mm apart, with 1/4-20 nuts on both sides. Drawn from the front (x across, y up) and printed flat, so the layers run round the rods.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, hex, hits, smooth, soft } from "./camera.mjs";

const N = NUT.quarter, M = NUT.m4;
export const DEEP = 20, HIGH = 29, ROD = 15.2, SLIT = 2, END = 35.5, SX = 42.6; // END: middle of the round ends, SX: clamp screws
export function clamp() {
  const pill = CrossSection.hull([disc(HIGH / 2, 256).translate([-END, 0]), disc(HIGH / 2, 256).translate([END, 0])]);
  const rods = [-30, 30].map((x) => disc(ROD / 2, 192).translate([x, 0])), slits = [-1, 1].map((s) => box2(40, SLIT).translate([s * 50, 0]));
  const flat = smooth(pill.subtract(CrossSection.union([...rods, ...slits])), 0, 0.6);
  let s = soft(flat, DEEP, { top: 1.4, bottom: 0.8 });
  const trap = hex(N.af + 0.2, N.t + 0.35).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(box(-(N.af + 0.2) / 2, (N.af + 0.2) / 2, 0, N.t + 0.35, 0, DEEP)).add(cyl(N.hole / 2, 24).rotate([-90, 0, 0]).translate([0, -12, 0])).translate([0, -HIGH / 2 + 1.6, DEEP / 2]);
  s = s.subtract(trap).subtract(trap.mirror([0, 1, 0]));
  // M4 x 16 socket screws from above, nuts from below.
  const pull = cyl(M.hole / 2, 40).rotate([-90, 0, 0]).translate([0, -20, 0]).add(cyl(3.9, 20).rotate([-90, 0, 0]).translate([0, 7.5, 0])).add(hex(M.af + 0.25, 20).rotate([0, 0, 30]).rotate([-90, 0, 0]).translate([0, -25.2, 0]));
  return s.subtract(Manifold.union([-SX, SX].map((x) => pull.translate([x, 0, DEEP / 2]))));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const c = clamp(); save("rod-clamp", c.simplify(0.008));
  const rods = [-30, 30].map((x) => cyl(7.5, 200).translate([x, 0, -90])), bolt = cyl(2, 16).rotate([-90, 0, 0]).translate([0, -8.5, 0]).add(cyl(3.5, 4).rotate([-90, 0, 0]).translate([0, 7.55, 0])).add(hex(M.af, M.t).rotate([0, 0, 30]).rotate([-90, 0, 0]).translate([0, -5.25 - M.t, 0]));
  const nut = hex(N.af, N.t).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(cyl(3.175, 5.5).rotate([-90, 0, 0]).translate([0, -1.6, 0])).translate([0, -HIGH / 2 + 1.62, DEEP / 2]);
  save("../whole/rod-clamp", Manifold.union([c, ...rods.map((r) => r.intersect(box(-99, 99, -99, 99, -35, 55))), ...[-SX, SX].map((x) => bolt.translate([x, 0, DEEP / 2])), nut, nut.mirror([0, 1, 0])]).rotate([90, 0, 0]).simplify(0.01));
  const pre = 150, g = 9.81;
  console.log({ rods: rods.map((r) => hits(c, r)), bolts: [-SX, SX].map((x) => hits(c, bolt.translate([x, 0, DEEP / 2]))), nut: hits(c, nut), boltTipInside: Math.sqrt((HIGH / 2) ** 2 - (SX - END) ** 2) - 8.5, thinnestAtRod_mm: HIGH / 2 - ROD / 2,
    gripPerRod_N: 0.2 * 2 * pre * (SX - 22) / 8, armStress_MPa: pre * 12.6 / (DEEP * 6.9 ** 2 / 6), tilt_Nmm: 1 * g * 80 * 3 });
}
