// Drum for one roll of gaffer tape with a 76 mm core. Its flange screws to two stand clips, one above the other. Drum along z, away from the stand; y up. Prints standing on its flange.
import { CrossSection, Manifold, PAD, box, box2, cyl, disc, poly, smooth, soft } from "./camera.mjs";
import { cut, loops, mesh } from "./measure.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

const OD = 70, WALL = 4.5, WIDE = 63, PLATE = 5, APART = 42, LIP = 4; // ours; for rolls 48 to 50.8 mm (2 inch) wide
export function hanger() {
  const plate = smooth(CrossSection.hull([disc(46, 256), box2(50, 70, 8)]), 0, 2), tube = disc(OD / 2, 256).subtract(disc(OD / 2 - WALL, 256));
  let s = soft(plate, PLATE, { top: 1.2, bottom: 0.8 }).add(tube.extrude(PLATE + WIDE));
  // Foot of the drum, thicker, and a thicker end: thin ends cracked on other hangers.
  s = s.add(Manifold.revolve(poly([[OD / 2 - 0.5, PLATE - 0.5], [OD / 2 + 2, PLATE - 0.5], [OD / 2, PLATE + 1.5], [OD / 2 - 0.5, PLATE + 1.5]]), 256));
  const z = PLATE + WIDE; s = s.add(Manifold.revolve(poly([[OD / 2 - WALL + 0.01, z - 6], [OD / 2 - WALL + 0.01, z], [OD / 2 - WALL - 1.5, z - 1], [OD / 2 - WALL - 1.5, z - 4]]), 256));
  // A lip over the top third keeps the roll on; lift the roll over it.
  const rim = Manifold.revolve(poly([[OD / 2 - 1, z - LIP - 4.5], [OD / 2, z - LIP - 3.5], [OD / 2 + LIP, z - 3], [OD / 2 + LIP, z - 1.5], [OD / 2 + LIP - 1.5, z], [OD / 2 - 1, z]]), 256);
  s = s.add(rim.intersect(CrossSection.hull([poly([[0, 0], [-60, 60], [60, 60]])]).extrude(200))).subtract(cyl(OD / 2 - WALL, 99, 256).translate([0, 0, PLATE]).subtract(Manifold.revolve(poly([[OD / 2 - WALL + 0.02, z - 6], [OD / 2 - WALL + 0.02, z], [OD / 2 - WALL - 1.5, z - 1], [OD / 2 - WALL - 1.5, z - 4]]), 256)));
  for (const x of [-1, 1]) for (const y of [-1, 1]) s = s.subtract(cyl(PAD.hole / 2, 20).translate([x * PAD.apart / 2, y * APART / 2, -1]));
  return s.subtract(cyl(9, 20, 128).translate([0, 0, -1]));
}
if (process.argv[1].endsWith("tape-hanger.mjs")) {
  const s = hanger(); build("tape-hanger", [{ file: "tape-hanger", at: s.rotate([90, 0, 0]), lay: [-90, 0, 0] }]);
  clear("washers and screw heads inside the drum", s, Manifold.union([-1, 1].flatMap((x) => [-1, 1].map((y) => cyl(4.5, 5).translate([x * PAD.apart / 2, y * APART / 2, PLATE + 0.02])))));
  within("a core of 76 mm goes over the lip", 76 - (OD + LIP), 1, 4); clear("roll, hanging", s, Manifold.revolve(poly([[38, PLATE + 2], [80, PLATE + 2], [80, PLATE + 52.8], [38, PLATE + 52.8]]), 128).translate([0, -(38 - OD / 2) + 0.03, 0]), 0.5);
  const file = mesh("tape-hanger"); let full = 0; for (let z = PLATE + 2.1; z < PLATE + WIDE; z += 0.1) { const o = loops(cut(file, z))[0]; if (o.h < OD + 0.05) full += 0.1; else break; }
  within("straight part of the drum in the file, for a roll of 50.8 mm", full, 51.5, 54); const over = Math.max(...[62, 64, 66].map((z) => loops(cut(file, z))[0].h)); within("tightest core, 75.7, over the lip printed 0.2 large", 75.7 - over - 0.2, 1, 3);
  const kg = 1, m = kg * G * (PLATE + 28), ri = OD / 2 - WALL; holds("root of the drum, for good", m * OD / 2 / (Math.PI / 4 * ((OD / 2) ** 4 - ri ** 4)), PETG.steady[1], "MPa", 5);
  holds("upper clip pulled off, for good: grip of its screws in the clip", m / APART, 2 * 40, "N", 3); holds("both clips slide down the tube", kg * G, 2 * 0.35 * 160, "N", 4); done();
}
