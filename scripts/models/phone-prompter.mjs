// Teleprompter for a phone: the phone lies flat, a sheet of picture frame glass of 13 x 18 cm or 5 x 7 inch stands over it at 45 degrees, the camera looks through from behind. z up, the speaker is towards -y. Four flat plates and eight screws.
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, hex, poly, smooth, soft } from "./camera.mjs";
import { about, along, cut, loops, mesh } from "./measure.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

export const GLASS = [180, 130], INCH = [177.8, 127]; // picture frame glass, 2 mm thick; frames of 5 x 7 inch have the smaller one, and glass is often cut 1 mm small
const SLOT = 3.2, IN = 4.7, SIDE = 8, INNER = 172, W = INNER + 2 * SIDE, FLOOR = 7.6, LID = 3, N = NUT.quarter, HOLE = 1.3; // ours
// The slots run from corner to corner of the sides. Screws further out than 31 mm would come out in them.
const rise = GLASS[1] / Math.SQRT2, HIGH = rise + SLOT / Math.SQRT2 + 0.6, DEEP = HIGH + 6, holesY = [-31, 31], sx = INNER / 2 + SIDE / 2;
/** A side: a plate with the slot for the glass, a gap for the charging cable below. Its inner face is at x = 0. */
export function side() {
  const face = smooth(box2(DEEP, HIGH), 0, 0.8), cable = CrossSection.hull([disc(7, 96).translate([-9, -HIGH / 2 + 5]), disc(7, 96).translate([13, -HIGH / 2 + 5]), box2(36, 2).translate([2, -HIGH / 2 - 1])]);
  let s = soft(smooth(face.subtract(cable), 0, 0.8), SIDE, { top: 0.8, bottom: 0.8, round: false });
  s = s.subtract(box2(2 * HIGH, SLOT).rotate(-45).extrude(IN).translate([0, 0, SIDE - IN]));
  for (const y of holesY) for (const k of [-1, 1]) s = s.subtract(cyl(HOLE, 11.5, 32).rotate([-90 * k, 0, 0]).translate([y, k * (HIGH / 2 - 11), SIDE / 2]));
  return s; // drawn flat: x = depth, y = height, z = from outside to inside
}
/** The outline from above, its corners cut at 45 degrees; the sides get the same cut, which prints clean. */
const corner = () => { const x = W / 2, y = DEEP / 2, c = 4.5; return smooth(poly([[-x, c - y], [c - x, -y], [x - c, -y], [x, c - y], [x, y - c], [x - c, y], [c - x, y], [-x, y - c]]), 0, 2); };
const screws = (h, deep) => Manifold.union([-1, 1].flatMap((k) => holesY.map((y) => cyl(1.7, 30, 32).translate([k * sx, y, -9]).add(cyl(3.4, 30, 48).translate([k * sx, y, -30 + deep])))));
/** The floor, with a trapped nut for a tripod and a low rim that keeps the phone in place. */
export function floor() {
  let s = soft(corner(), FLOOR, { top: 0.8, bottom: 1 }); const rim = (y) => soft(CrossSection.hull([disc(1.2, 32).translate([-INNER / 2 + 14, y]), disc(1.2, 32).translate([INNER / 2 - 14, y])]), 2.4, { top: 0.9, bottom: 0 }).translate([0, 0, FLOOR - 0.4]);
  s = s.add(rim(-DEEP / 2 + 2.6));
  return s.subtract(screws(FLOOR, FLOOR - 3)).subtract(hex(N.af + 0.25, 20).translate([0, 0, 1.8])).subtract(cyl(N.hole / 2, 20).translate([0, 0, -5]));
}
/** The lid keeps light from above off the glass. Screws from above. */
export const lid = () => soft(corner(), LID, { top: 0.8, bottom: 0.4 }).subtract(Manifold.union([-1, 1].flatMap((k) => holesY.map((y) => cyl(1.7, 20, 32).translate([k * sx, y, -5])))));
if (process.argv[1].endsWith("phone-prompter.mjs")) {
  const put = (m) => m.translate([0, 0, -SIDE]).rotate([90, 0, 0]).rotate([0, 0, 90]).translate([-INNER / 2, 0, FLOOR + HIGH / 2]); // outer face at -x
  const left = put(side()).intersect(corner().extrude(400)), right = left.mirror([1, 0, 0]), f = floor(), l = lid().translate([0, 0, FLOOR + HIGH]);
  build("phone-prompter", [{ file: "phone-prompter-floor", at: f }, { file: "phone-prompter-left", at: left, lay: [-90, -90, 0], way: [[0, 0, 24]] }, { file: "phone-prompter-right", at: right, lay: [-90, 90, 0], way: [[0, 0, 24]] }, { file: "phone-prompter-lid", at: l, way: [[0, 0, 24]] }]);
  const glass = box(-GLASS[0] / 2, GLASS[0] / 2, -GLASS[1] / 2, GLASS[1] / 2, -1, 1).rotate([-45, 0, 0]).translate([0, 0, FLOOR + HIGH / 2]), all = Manifold.union([f, left, right, l]);
  clear("glass in its slots", all, glass); for (const [t, by] of [["down", [0, 1.4, -1.4]], ["up", [0, -1.4, 1.4]], ["sideways", [1.2, 0, 0]], ["out of the slot", [0, 1, 1]]]) stops(`glass can't slide ${t}`, glass, all, by, 0.5);
  clear("phone of 170 x 80 x 12 mm", all.add(glass), box(-85, 85, -DEEP / 2 + 4, -DEEP / 2 + 84, FLOOR + 0.05, FLOOR + 12));
  clear("nut", f, hex(N.af, N.t).translate([0, 0, 1.85])); within("nut lies below the phone", FLOOR - 1.8 - N.t, 0.02, 1);
  within("height the camera sees through", rise, 85, 95);
  // The finished files: angle, width and depth of the slot, and what is left round the screws.
  const file = mesh("phone-prompter-left"), at = cut(file, SIDE - 1), gap = (deg) => along(at, 0, 0, deg)[0]?.[0] ?? 99, mid = (x) => { const c = along(at, x, -60, 90, 120); let g = 0, y = 0; for (let i = 1; i < c.length; i++) if (c[i][0] - c[i - 1][1] > g && Math.abs((c[i][0] + c[i - 1][1]) / 2 - 60) < 45) { g = c[i][0] - c[i - 1][1]; y = (c[i][0] + c[i - 1][1]) / 2 - 60; } return y; };
  within("slot in the file, angle", Math.abs(Math.atan((mid(30) - mid(-30)) / 60) * 180 / Math.PI), 44.95, 45.05, "degrees"); within("slot in the file, width", 2 * Math.min(...[45, 135, -45, -135].map(gap).filter((x) => x > 0.5)), 3, 3.3);
  let deep = 0; for (let z = SIDE - 0.2; z > 1; z -= 0.1) if (cut(file, z).intersect(disc(0.5, 16)).isEmpty()) deep = SIDE - z; within("slot in the file, depth", deep, 4.5, 4.8);
  const slot = box2(2 * HIGH, SLOT).rotate(-45), hole = (y, k) => box2(3, 11.5).translate([y, k * (HIGH / 2 - 5.75)]); for (const y of holesY) for (const k of [-1, 1]) clear("thread of a screw M3 and the slot", slot.extrude(1), hole(y, k).extrude(1));
  for (const w of [176.8, 177.8, 179, 180.5]) { within(`glass ${w} mm long, pushed to one side, still in the other slot`, w - INNER - IN, 0, IN); within(`glass ${w} mm long, play`, INNER + 2 * IN - w, 0.5, 5); }
  // What the lens sees: a pyramid from its entrance pupil, about 30 mm behind the box, through a full frame sensor in 16:9.
  const seen = (f, wide = 36, high = 20.25, back = 30) => { const eye = [0, DEEP / 2 + back, FLOOR + HIGH / 2 + 5], far = DEEP + back + 1, x = wide / 2 / f * far, z = high / 2 / f * far; return Manifold.hull([eye, ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [a * x, eye[1] - far, eye[2] + b * z]))]); };
  const phone = box(-82, 82, -DEEP / 2 + 4, -DEEP / 2 + 82, FLOOR, FLOOR + 9), rest = Manifold.union([f, left, right, l, phone]), least = (back) => { let q = 80; while (q > 12 && seen(q - 1, 36, 20.25, back).intersect(rest).volume() < 0.05) q--; return q; };
  for (const b of [15, 30, 50]) console.log(`  pupil ${b} mm behind the box: from ${least(b)} mm on full frame, ${Math.ceil(least(b) / 1.53)} mm on APS-C`); within("shortest lens, full frame, pupil 30 mm behind the box", least(30), 20, 35);
   const kg = 0.9; holds("floor under the nut, a weight of 0.9 kg shaken three times over", 3 * kg * G * 60 / 20 / (Math.PI * N.af * 1.8), PETG.steady[1], "MPa", 3); holds("screw M3 in a side, pulled out", 3 * kg * G / 4 / (Math.PI * 3 * 7), PETG.steady[0], "MPa", 5); done();
}
