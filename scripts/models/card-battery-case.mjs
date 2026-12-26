// Case for two camera batteries and the memory cards of a shoot. Closed on the table: z up, base below, lid on top.
import { pathToFileURL } from "node:url";
import { build, clear, done, holds, PETG, within } from "./set.mjs";
import { CrossSection, Manifold, box, box2, cyl, disc, soft } from "./camera.mjs";

export const BAT = [39.6, 57.8], SD = [33.2, 2.8], CFA = 3.5, CFB = [39.4, 30.6], GAP = 2.4, WALL = 3.6, FLOOR = 2, ROOM = 24.8, SEAM = 18, LAP = 5, R = 9;
const inW = 2 * BAT[0] + GAP, inL = BAT[1] + GAP + CFB[1], W = inW + 2 * WALL, L = inL + 2 * WALL, H = FLOOR + ROOM + 2.2;
const y0 = -inL / 2, x0 = -inW / 2, cardY = y0 + BAT[1] + GAP + CFB[1] / 2, lipIn = 1.5, FIT = 0.22;
const at = (cs, x, y) => cs.translate([x, y]), up = (cs, z0, z1) => cs.extrude(z1 - z0).translate([0, 0, z0]);
const cfX = x0 + inW - CFB[0] / 2, sdX = x0 + SD[0] / 2 + 1.5, pitch = 4.9, sdY = [0, 1, 2, 3, 4, 5].map((i) => cardY + (i - 2.5) * pitch), cfFloor = SEAM + LAP - 4 - 9;
/** A line of small ridges just under the rim: they click into a groove in the lid. */
const bead = (grow) => [-1, 1].flatMap((s) => [Manifold.cylinder(26 + 2 * grow, 0.9 + grow / 2, 0.9 + grow / 2, 32, true).rotate([90, 0, 0]).translate([s * (W / 2 - lipIn - 0.55), 0, SEAM + 2.6]), Manifold.cylinder(26 + 2 * grow, 0.9 + grow / 2, 0.9 + grow / 2, 32, true).rotate([0, 90, 0]).translate([0, s * (L / 2 - lipIn - 0.55), SEAM + 2.6])]);
export function base() {
  let s = soft(box2(W, L, R), SEAM, { top: 0.4, round: false, bottom: 1.6 }).add(soft(box2(W - 2 * lipIn, L - 2 * lipIn, R - lipIn), SEAM + LAP - 1, { top: 0.6, bottom: 0 }));
  s = s.add(Manifold.union(bead(0)));
  const cut = [], top = SEAM + LAP + 1, chamfer = (cs) => { const d = 0.7; return Manifold.union([0, 1, 2, 3].map((i) => up(cs.offset(d * (i + 1) / 4, "Round", 2, 48), SEAM + LAP - 1 - d + d * i / 4, top))); };
  const hole = (cs, z) => { cut.push(up(cs, z, top), chamfer(cs)); };
  for (const x of [x0 + BAT[0] / 2, -x0 - BAT[0] / 2]) hole(at(box2(...BAT, 3.2), x, y0 + BAT[1] / 2), FLOOR);
  sdY.forEach((y, i) => hole(at(box2(SD[0], i < 4 ? SD[1] : CFA, 0.6), sdX, y), FLOOR)); // four for SD, two for the thicker CFexpress Type A
  hole(at(box2(...CFB, 2), cfX, cardY), cfFloor);
  // A thumb hollow, so flat cards slide out.
  cut.push(Manifold.sphere(13, 128).scale([1, 1, 1]).translate([cfX - CFB[0] / 2 + 5, cardY, SEAM + 9]));
  return s.subtract(Manifold.union(cut));
}
/** Fills the pocket behind a battery that is 51.7 mm long, so it doesn't rattle. */
export const SPACER = 5.4, spacer = () => soft(box2(38.2, SPACER, 2.6), 19, { top: 0.8, bottom: 0.4 }).subtract(cyl(9, 20, 128).rotate([90, 0, 0]).translate([0, 10, 23]));
export function lid() {
  const h = H - SEAM; // drawn upside down: its top on the plate at z = 0
  let s = soft(box2(W, L, R), h, { top: 0.4, round: false, bottom: 2.2 });
  s = s.subtract(up(box2(W - 2 * lipIn + 2 * FIT, L - 2 * lipIn + 2 * FIT, R - lipIn + FIT), h - LAP + 0.5, h + 1)).subtract(up(box2(inW, inL, 3.4), 2.2, h + 1));
  // Two ribs keep the flat cards in their pocket.
  s = s.add(Manifold.union([-9, 9].map((d) => up(box2(26, 2, 0.9).translate([cfX + 4, cardY + d]), 1.5, H - (cfFloor + 8.4)))));
  s = s.subtract(Manifold.union(bead(0.35)).mirror([0, 0, 1]).translate([0, 0, H]));
  // An iris drawn with fine grooves.
  const r = 21, hexR = 9, w = 1.1, lines = [];
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, p = [hexR * Math.cos(a), hexR * Math.sin(a)], q = [Math.cos(a + 2 * Math.PI / 3), Math.sin(a + 2 * Math.PI / 3)]; lines.push(CrossSection.hull([disc(w / 2, 32).translate(p), disc(w / 2, 32).translate([p[0] - q[0] * 40, p[1] - q[1] * 40])])); }
  const iris = CrossSection.union(lines).intersect(disc(r)).add(disc(r + w / 2, 192).subtract(disc(r - w / 2, 192)));
  s = s.subtract(iris.extrude(0.6).translate([0, 0, -0.001]));
  // Thumb notch at the front.
  return s.subtract(cyl(11, 12, 160).rotate([90, 0, 0]).translate([0, -L / 2 + 1.55, h + 7.5]));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = base(), l = lid(), closed = l.mirror([0, 0, 1]).translate([0, 0, H]);
  const put = (cs, h, x, y, z) => up(at(cs, x, y), z, z + h);
  const things = [put(box2(38.4, 56.8, 3), 21, x0 + BAT[0] / 2, y0 + BAT[1] / 2, FLOOR), put(box2(38.7, 51.7, 3), 22.7, -x0 - BAT[0] / 2, y0 + BAT[1] / 2 - 2.9, FLOOR), ...sdY.map((y, i) => (i < 4 ? put(box2(32, 2.1), 24, sdX, y, FLOOR) : put(box2(28, 2.8), 20, sdX, y, FLOOR))), put(box2(38.5, 29.8, 1), 3.8, cfX, cardY, cfFloor), put(box2(38.5, 29.8, 1), 3.8, cfX, cardY, cfFloor + 3.85)];
  const fill = [-1, 1].map((k) => spacer().translate([k * (x0 + BAT[0] / 2), y0 + BAT[1] - SPACER / 2 - 0.2, FLOOR]));
  build("card-battery-case", [{ file: "card-battery-case-base", at: b }, ...fill.map((at) => ({ file: "card-battery-case-spacer", at, way: [[0, 0, 24]] })), { file: "card-battery-case-lid", at: closed.translate([W + 14, 0, -SEAM]), lay: [0, 180, 0], way: [[0, 0, 12]] }]);
  clear("base and lid, closed", b, closed, 0.5); things.forEach((t, i) => clear(`thing ${i + 1}`, b.add(closed), t)); clear("battery with its spacer", things[1], fill[0].add(fill[1])); clear("lid over the spacers", closed, fill[0].add(fill[1]));
  within("play of an SD card", SD[1] - 2.1, 0.4, 0.8); within("play of a CFexpress Type A card", CFA - 2.8, 0.4, 0.8); within("wall between cards", pitch - CFA, 1.2, 3); within("play of a battery with its spacer", BAT[1] - SPACER - 0.2 - 51.7, 0.3, 1); holds("click of the lid, wall bent", 100 * 1.5 * 1.5 * 0.35 / LAP ** 2 / 4, 100 * PETG.bend, "%", 2); done();
}
