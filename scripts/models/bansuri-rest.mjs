// Bansuri rest: a wave that climbs like hills and carries four bamboo flutes. Drawn from the side (x to the back, y up) and printed on that side, so the curves run along the layers.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, save } from "./kit.mjs";
import { box, centre, disc, slab, soft } from "./music.mjs";

export const WIDE = 120, T = 2.5, VALLEY = 17.5, PITCH = 40, FIRST = 24.5, RISE = 15, COUNT = 4;
export const flutes = Array.from({ length: COUNT }, (_, i) => [i * PITCH, FIRST + i * RISE]);
export function rest() {
  const [xe, ye] = flutes.at(-1), slope = RISE / PITCH, line = (x) => FIRST - 2 + x * slope, x0 = -PITCH / 2 - 3, x1 = xe + PITCH / 2 + 3;
  const hill = new CrossSection([[x0, 0], [x1 + 12, 0], [x1, line(x1)], [x0, line(x0)]]);
  const wave = soft(hill.subtract(CrossSection.union(flutes.map(([x, y]) => disc(VALLEY, x, y, 192)))), 0.5, 2.5);
  // Hollow inside: one closed band. The hollow's corners are round, so the band is thicker where it bends.
  const hollow = soft(wave.offset(-T, "Round", 2, 128), 0, 4);
  return slab(wave.subtract(hollow), WIDE, { low: 0.6, high: 1, step: 1 }).simplify(0.012);
}
export const flute = (i, d, len = 740) => Manifold.cylinder(len, d / 2, d / 2, 96, true).translate([flutes[i][0], flutes[i][1] - VALLEY + d / 2 + 0.05, WIDE / 2]);
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const s = rest(); save("bansuri-rest", s); save("../whole/bansuri-rest", s.rotate([90, 0, 0]));
  const b = s.boundingBox(), c = centre(s), own = 0.17;
  for (const [n, m, set] of [["four bass flutes", 0.15, [0, 1, 2, 3]], ["only the top one", 0.15, [3]], ["only the front one", 0.15, [0]]]) {
    const M = own + m * set.length, x = (own * c[0] + set.reduce((a, i) => a + m * flutes[i][0], 0)) / M; console.log(n, { toFront: +(x - b.min[0]).toFixed(0), toBack: +(b.max[0] - x).toFixed(0) }); }
  console.log({ hits: flutes.map((_, i) => [20, 25, 30, 34].map((d) => +s.intersect(flute(i, d)).volume().toFixed(1))), gapBetween30mm: +(Math.hypot(PITCH, RISE) - 30).toFixed(1), grams: s.volume() / 1000 * 1.24, pushAtFluteEndToTip_N: +(0.15 * 9.81 * 60 / (370 - 60)).toFixed(2) });
}
