// Cradle for a round tube light of 38 or 42 mm on a table or a low wall. A hook-and-loop strap goes over the light. Tube along z here, open side up in y. Prints with the ring flat, so the layers run round the tube.
import { CrossSection, Manifold, PAD, box2, cyl, disc, poly, smooth, soft } from "./camera.mjs";
import { along, bar, cut, mesh } from "./measure.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

export const TUBES = [38, 42];
// PLAY: the 38 mm light is sold as 38 to 39 mm. LIP: how far the walls reach over the middle; higher and the light no longer drops in from above.
const H = 26, WALL = 4.5, PLAY = { 38: 1.4, 42: 1 }, LIP = 2.5, BASE = 5, W = 84; // ours
export function cradle(d) {
  const r = (d + PLAY[d]) / 2, R = r + WALL, y = BASE + 2.5 + r, half = CrossSection.hull([disc(R, 256).translate([0, y]), box2(2 * R - 8, 2).translate([0, 1])]).intersect(box2(200, 100).translate([0, y + LIP - 50]));
  let cs = smooth(half.add(CrossSection.hull([box2(W, BASE - 1.5, 1).translate([0, (BASE - 1.5) / 2]), box2(W - 6, BASE, 1).translate([0, BASE / 2])])), 5, 1.2).subtract(disc(r, 256).translate([0, y]));
  let s = soft(smooth(cs, 0, 0.8), H, { top: 1.2, bottom: 0.8 });
  // The strap runs under the light, through both walls, and closes over the top.
  // Its roof slopes, so nothing hangs in the print.
  s = s.subtract(poly([[BASE + 1.6, 1.6], [BASE + 4.8, 1.6], [BASE + 4.8, 25], [BASE + 1.6, 21.8]]).extrude(2 * R + 20).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -R - 10, 0, 0, 1]));
  for (const k of [-1, 1]) s = s.subtract(cyl(PAD.hole / 2, 20).rotate([-90, 0, 0]).translate([k * 34, -2, H / 2])).subtract(cyl(2.2, 2.41, 48, 4.5).rotate([-90, 0, 0]).translate([k * 34, BASE - 2.4, H / 2]));
  return s;
}
if (process.argv[1].endsWith("tube-light-cradle.mjs")) {
  for (const d of TUBES) {
    const c = cradle(d), y = BASE + 2.5 + (d + PLAY[d]) / 2; build("x", [{ file: `tube-light-cradle-${d}`, at: c }], { whole: false });
    clear(`${d}: light`, c, cyl(d / 2, 60, 128).translate([0, y, -10])); stops(`${d}: light can't roll out`, cyl(d / 2, 60, 128).translate([0, y, -10]), c, [3, 0, 0], 20); const file = cut(mesh(`tube-light-cradle-${d}`), 13), b0 = file.bounds(); let way = 99, big = 0; for (let v = b0.min[1] + 12; v < b0.max[1]; v += 0.1) big = Math.max(big, bar(file, 0, v, d + 4)); for (let v = b0.max[1] - LIP; v < b0.max[1] - 1.3; v += 0.1) { const q = along(file, -60, v, 0); way = Math.min(way, q.at(-1)[0] - q[0][1]); }
    within(`${d}: seat in the file, larger than the light`, big - d, 0.9, 1.5); within(`${d}: way in from above, after 0.15 mm of print error`, way - 0.15 - d, 0, 1.5);
    holds(`${d}: one wall pushed by the whole light of 1.2 kg, three times over`, 3 * 1.2 * G * (d / 2) / (H * (WALL + 0.4) ** 2 / 6), PETG.pull[0], "MPa", 4); within(`${d}: tips when it leans`, Math.atan(W / 2 / y) * 180 / Math.PI, 45, 80, "degrees");
  }
  build("tube-light-cradle", [{ file: "x", at: cradle(38).translate([0, 0, -13]).rotate([90, 0, 0]) }], { only: true }); done();
}
