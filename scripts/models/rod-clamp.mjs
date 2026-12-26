// Clamp for two 15 mm rods, 60 mm apart, with 1/4-20 nuts on both sides. Drawn from the front (x across, y up) and printed flat, so the layers run round the rods.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { X, Y, gap } from "./gauge.mjs";
import { clear, done, holds, PETG, within } from "./set.mjs";
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, hex, hits, smooth, soft } from "./camera.mjs";

const N = NUT.quarter, M = NUT.m4;
export const DEEP = 20, HIGH = 29, ROD = 15.3, SLIT = 2, END = 35.5, SX = 42.6; // END: middle of the round ends, SX: clamp screws
export function clamp() {
  const pill = CrossSection.hull([disc(HIGH / 2, 256).translate([-END, 0]), disc(HIGH / 2, 256).translate([END, 0])]);
  const rods = [-30, 30].map((x) => disc(ROD / 2, 192).translate([x, 0])), slits = [-1, 1].map((s) => box2(40, SLIT).translate([s * 50, 0]));
  const flat = smooth(pill.subtract(CrossSection.union([...rods, ...slits])), 0, 0.6);
  let s = soft(flat, DEEP, { top: 1.4, bottom: 0.8 });
  const trap = hex(N.af + 0.3, N.t + 0.35).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(box(-(N.af + 0.3) / 2, (N.af + 0.3) / 2, 0, N.t + 0.35, 0, DEEP)).add(cyl(N.hole / 2, 24).rotate([-90, 0, 0]).translate([0, -12, 0])).translate([0, -HIGH / 2 + 1.6, DEEP / 2]);
  s = s.subtract(trap).subtract(trap.mirror([0, 1, 0]));
  // M4 x 16 socket screws from above with a washer of 9 x 0.8 mm that spreads the pressure, nuts from below.
  const pull = cyl(M.hole / 2, 40).rotate([-90, 0, 0]).translate([0, -20, 0]).add(cyl(4.65, 20).rotate([-90, 0, 0]).translate([0, 6.7, 0])).add(hex(M.af + 0.25, 20).rotate([0, 0, 30]).rotate([-90, 0, 0]).translate([0, -25.2, 0]));
  return s.subtract(Manifold.union([-SX, SX].map((x) => pull.translate([x, 0, DEEP / 2]))));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const c = clamp(); save("rod-clamp", c.simplify(0.008));
  const rods = [-30, 30].map((x) => cyl(7.5, 200).translate([x, 0, -90])), bolt = cyl(2, 16).rotate([-90, 0, 0]).translate([0, -8.5, 0]).add(cyl(4.5, 0.8).rotate([-90, 0, 0]).translate([0, 6.72, 0])).add(cyl(3.5, 4).rotate([-90, 0, 0]).translate([0, 7.52, 0])).add(hex(M.af, M.t).rotate([0, 0, 30]).rotate([-90, 0, 0]).translate([0, -5.25 - M.t, 0]));
  const nut = hex(N.af, N.t).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(cyl(3.175, 5.5).rotate([-90, 0, 0]).translate([0, -1.6, 0])).translate([0, -HIGH / 2 + 1.62, DEEP / 2]);
  save("../whole/rod-clamp", c.rotate([90, 0, 0]).simplify(0.01));
  within("file: bore for a rod of 15 mm, before it shrinks by 0.1 to 0.4", gap("rod-clamp", [-30, 0, 10], Y), 15.2, 15.4); within("file: rods apart", 2 * (30 + (gap("rod-clamp", [30, 3, 10], X) - gap("rod-clamp", [-30, 3, 10], X)) / 4), 59.95, 60.05); within("file: slot for the 1/4-20 nut, 11.13 mm at most", gap("rod-clamp", [0, -11, 10], X), 11.35, 11.45);
  holds("1.6 mm of plastic in front of a 1/4-20 nut, pulled with 500 N", 500 / (Math.PI * N.af * 1.6), PETG.pull[0] * 0.58, "MPa", 2);
  const pre = 150, g = 9.81;
  rods.forEach((r) => clear("rod", c, r)); for (const x of [-SX, SX]) clear("bolt, washer and nut", c, bolt.translate([x, 0, DEEP / 2])); clear("tripod nut", c, nut); within("plastic left over a rod", HIGH / 2 - ROD / 2, 5, 9); within("thread in the nut", 8.5 - 5.25, 3, 3.5);
  holds("arms, 150 N on each screw", pre * 12.6 / (DEEP * 5.7 ** 2 / 6), PETG.pull[0], "MPa", 1.7); holds("under the washers, for as long as it is tight", pre / (Math.PI * (4.5 ** 2 - 2.2 ** 2)), PETG.steady[0], "MPa", 2); holds("under a bare screw head, for comparison", pre / (Math.PI * (3.5 ** 2 - 2.2 ** 2)), PETG.steady[0], "MPa", 1);
  holds("1 kg, 80 mm out, against the grip on the rods", 1 * g * 80, 0.2 * 2 * pre * (SX - 22) / 8 * 60 / 1, "N mm", 3); done();
}
