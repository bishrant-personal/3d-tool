// Holder that keeps a strip of 35 mm film flat over a light panel, to photograph it with a camera. Film along x, light from below. The path dips on both sides of the frame, which takes the curl out. Only the edges with the holes are touched.
import { Manifold, box, box2, cyl, poly, soft } from "./camera.mjs";
import { build, clear, done, stops, within } from "./set.mjs";

const FILM = 34.98, THICK = 0.14; // ISO 1007: cut 35.00 - 0.05; thickness of base and emulsion together, most kinds
const L = 140, W = 76, UNDER = 9, OVER = 5, WIDE = 35.6, GAP = 0.35, SEEN = 25, LONG = 37, FREE = 25.4, SINK = 1, DIP = 3, FLAT = 22, RUN = 28, MAG = [6.2, 3.1]; // ours
const path = (x) => { const t = Math.min(1, Math.max(0, (Math.abs(x) - FLAT) / RUN)); return -DIP * t * t * t * (10 - 15 * t + 6 * t * t) - 0.9 * Math.max(0, (Math.abs(x) - L / 2 + 6) / 6) ** 2; };
const xs = Array.from({ length: 281 }, (_, i) => -L / 2 - 1 + i * (L + 2) / 280);
/** All below (or above) the path of the film, `up` higher, between two heights across. */
const part = (up, y, to, line = path) => poly([...xs.map((x) => [x, line(x) + up]), [L / 2 + 1, to], [-L / 2 - 1, to]]).extrude(2 * y).rotate([90, 0, 0]).translate([0, y, 0]);
const still = (x) => path(Math.sign(x) * Math.min(Math.abs(x), L / 2 - 6));
const spots = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * (L / 2 - 9), b * (W / 2 - 9)]), pins = [[-12, -W / 2 + 9], [12, W / 2 - 9]];
const gate = (z, grow, h) => Manifold.hull([box2(LONG, SEEN, 0.6).extrude(0.01).translate([0, 0, z]), box2(LONG + 2 * grow, SEEN + 2 * grow, 0.6 + grow).extrude(0.01).translate([0, 0, z + h])]);
export function base() {
  let s = part(GAP, W, -UNDER, still).intersect(soft(box2(L, W, 8), UNDER + 2, { top: 0, bottom: 0.8 }).translate([0, 0, -UNDER]));
  s = s.subtract(part(0, WIDE / 2, 9)).subtract(part(-SINK, FREE / 2, 9)).subtract(gate(-SINK - 0.9, 6.6, -(UNDER - SINK - 0.9) - 0.02)).subtract(box2(LONG, SEEN, 0.6).extrude(4).translate([0, 0, -SINK - 0.92]));
  for (const [x, y] of spots) s = s.subtract(cyl(MAG[0] / 2, 9, 48).translate([x, y, still(x) + GAP - MAG[1]]));
  for (const [x, y] of pins) s = s.add(cyl(3, 1.8, 64).add(cyl(3, 0.8, 64, 2.2).translate([0, 0, 1.8])).translate([x, y, GAP - 0.01]));
  // A place for a fingernail under the lid.
  for (const k of [-1, 1]) s = s.subtract(Manifold.sphere(14, 128).scale([1, 0.5, 0.25]).translate([0, k * (W / 2 + 1.5), GAP + 0.6]));
  return s;
}
export function lid() {
  let s = part(GAP, W, 30, still).intersect(soft(box2(L, W, 8), OVER + DIP + 2, { top: 1.2, bottom: 0 }).translate([0, 0, -DIP - 2]));
  s = s.subtract(part(-9, FREE / 2, SINK + GAP + 0, (x) => 0).intersect(part(GAP + SINK, W, -30))).subtract(gate(SINK + GAP + 0.9, OVER - SINK - GAP - 0.9, OVER - SINK - GAP - 0.88)).subtract(box2(LONG, SEEN, 0.6).extrude(4).translate([0, 0, SINK + GAP - 3.05]));
  // Rounded entry for the film at both ends.
  for (const k of [-1, 1]) s = s.subtract(poly([[L / 2 - 6, -DIP - 5], [L / 2 - 6, -DIP + GAP], [L / 2 - 3, -DIP + GAP + 0.25], [L / 2 + 1, -DIP + GAP + 1.4], [L / 2 + 1, -DIP - 5]]).extrude(WIDE).rotate([90, 0, 0]).translate([0, WIDE / 2, 0]).scale([k, 1, 1]));
  for (const [x, y] of spots) s = s.subtract(cyl(MAG[0] / 2, MAG[1] + 5, 48).translate([x, y, still(x) + GAP - 5]));
  for (const [x, y] of pins) s = s.subtract(cyl(3.2, 9, 64).translate([x, y, GAP - 6.2])).subtract(cyl(3.7, 0.6, 64, 3.2).translate([x, y, GAP - 0.05]));
  return s;
}
if (process.argv[1].endsWith("film-scan-holder.mjs")) {
  const b = base(), l = lid(), film = part(THICK + 0.05, FILM / 2, -30).subtract(part(0.05, W, -30)).intersect(box(-60, 60, -30, 30, -20, 20));
  build("film-scan-holder", [{ file: "film-scan-holder-base", at: b }, { file: "film-scan-holder-lid", at: l, lay: [180, 0, 0], way: [[0, 0, 22]] }]);
  build("film-scan-holder", [{ file: "x", at: b }, { file: "x", at: l.translate([0, 0, 34]) }], { only: true, order: false });
  clear("base on the film", b, film); clear("lid on the film", l, film);
  within("film can move sideways", WIDE - FILM, 0.5, 0.7); within("film can move up and down", GAP - THICK, 0.1, 0.3); within("ledge under each edge, clear of the picture of 24 mm", (WIDE - FREE) / 2, 4, 5.7); within("free space beside the picture on each side", (FREE - 24) / 2, 0.5, 1.5);
  within("tightest bend of the film, radius", RUN ** 2 / DIP / 5.77, 25, 200); within("tightest bend is above", 0.14 / 2 / (RUN ** 2 / DIP / 5.77) * 100, 0, 0.5, "% strain in the film");
  stops("lid can't slide sideways", l, b, [0, 0.6, 0], 0.5); stops("lid can't slide along", l, b, [0.6, 0, 0], 0.5); done();
}
