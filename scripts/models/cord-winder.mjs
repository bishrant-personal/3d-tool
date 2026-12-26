// Winder for thin HDMI and USB cables: a round drum wide enough for the bend their makers allow, with a bowl inside for the plugs. One piece; the upper rim spreads at 45 degrees, so nothing hangs.
import { CrossSection, Manifold, cyl, disc, poly } from "./camera.mjs";
import { along, cut, mesh } from "./measure.mjs";
import { build, clear, done, holds, PETG, within } from "./set.mjs";

/** Radius of the drum, of the rim, and height of the straight part of the groove. */
export const SIZES = { small: [34.5, 50, 11], large: [34.5, 56, 11] };
/** Bend radius asked by makers of 3.6 mm HDMI cables: C2G 25.4, Eaton Tripp Lite 36, measured at the middle of the cable. */
const CORD = 3.6, BEND = 36, WALL = 2.8, BASE = 2.4, NECK = 3.1, WAY = 6; // ours
export function winder(id) {
  const [rc, ro, flat] = SIZES[id], z1 = BASE + flat, z2 = z1 + ro - rc, k = WALL * Math.SQRT2;
  // Half the cut through the drum: floor, drum and spreading rim in one line.
  const side = poly([[13, 0], [ro - 0.6, 0], [ro, 0.6], [ro, BASE - 0.6], [ro - 0.6, BASE], [rc + 1.5, BASE], [rc, BASE + 1.5], [rc, z1], [ro - 0.6, z2 - 0.6], [ro - 0.6, z2 + 0.4], [ro - 1.4, z2 + 1.2], [ro - k + 0.4, z2 + 1.2], [rc - WALL, z2 + 1.2 - (ro - k + 0.4 - rc + WALL)], [rc - WALL, BASE + 2], [rc - WALL - 2, BASE], [13.6, BASE], [13, BASE - 0.6]]);
  let s = Manifold.revolve(side, 256); const cuts = [];
  // Three ways out of the bowl. Each runs at a slant, so the cable goes round the drum without a corner.
  const o = rc - 12.5; for (const a of [0, 120, 240]) {
    const run = CrossSection.square([80, WAY]).translate([rc * 0.45, o - WAY / 2]); // seen from above
    cuts.push(run.extrude(80).translate([0, 0, BASE + 1.6]).rotate([0, 0, a]));
    // Seats for the ends: in from the rim, past a narrow neck, into a round seat.
    const seat = CrossSection.union([disc(CORD / 2 + 0.05, 64).translate([ro - 8, 0]), CrossSection.square([12, NECK]).translate([ro - 8, -NECK / 2]), poly([[ro + 1, 3.4], [ro - 3, NECK / 2], [ro - 3, -NECK / 2], [ro + 1, -3.4]])]);
    cuts.push(seat.extrude(80).translate([0, 0, z1]).rotate([0, 0, a - 25]));
  }
  return s.subtract(Manifold.union(cuts));
}
if (process.argv[1].endsWith("cord-winder.mjs")) {
  for (const [id, [rc, ro, flat]] of Object.entries(SIZES)) {
    build("x", [{ file: `cord-winder-${id}`, at: winder(id) }], { whole: false }); const file = mesh(`cord-winder-${id}`), ring = cut(file, BASE + flat / 2), r = Math.max(...along(ring, 0, 0, 100, 80).map((q) => q[1]));
    within(`${id}: bend at the middle of a cable of ${CORD} mm, in the file`, r + CORD / 2, BEND, 45); within(`${id}: bowl for the plugs, across`, 2 * (rc - WALL), 45, 80);
    clear(`${id}: cable in its seat`, file, cyl(1.6, 60).translate([(ro - 8) * Math.cos(-25 * Math.PI / 180), (ro - 8) * Math.sin(-25 * Math.PI / 180), BASE + flat]), 0.05);
    // Room in the groove up to 2 mm below the rim. Round cable laid by hand fills about 0.65 of it.
    const deep = ro - rc - 2, area = deep * flat + deep ** 2 / 2, turns = Math.floor(0.65 * area / CORD ** 2), long = turns * 2 * Math.PI * (rc + deep / 2) / 1000; within(`${id}: ${turns} turns, metres of ${CORD} mm cable`, long, id === "small" ? 2 : 5, 7, "m");
    holds(`${id}: rim, pushed by a hand with 20 N, between the layers`, 20 * (ro - rc) / (40 * WALL ** 2 / 6), PETG.pull[1], "MPa", 2);
  }
  build("cord-winder", [{ file: "x", at: winder("large") }], { only: true }); done();
}
