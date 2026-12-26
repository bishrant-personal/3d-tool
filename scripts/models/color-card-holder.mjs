// Holder for a mini colour card of 63.5 x 109 mm. It touches only the edges, 2 mm at the sides. Screws to the pad of a stand clip, or to a tripod with a steel nut. Seen from the front: x across, y up, z towards the camera. Prints on its back.
import { CrossSection, Manifold, NUT, PAD, box, box2, cyl, disc, hex, poly, smooth, soft } from "./camera.mjs";
import { gap, load } from "./measure-optics.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

export const CARD = [63.5, 109];
const PLAY = 1, SLOT = 2.6, EDGE = 2, WALL = 3, BACK = 3.4, H = 96, FOOT = 13.5, THICK = 16, N = NUT.quarter, IN = CARD[0] + PLAY, W = IN + 2 * WALL, TOP = BACK + SLOT + EDGE + 0.8; // ours. The card stands out 13 mm at the top to take it by
export function holder() {
  let s = soft(box2(W, H + FOOT, 6).translate([0, (H - FOOT) / 2]), TOP, { top: 1, bottom: 0.7 });
  // Room for the card, in from the top; its front lips grow out at 45 degrees, so nothing hangs.
  const h = IN / 2, room = poly([[-h, BACK], [h, BACK], [h, BACK + SLOT - 0.6], [h - EDGE, BACK + SLOT - 0.6 + EDGE], [h - EDGE, 40], [-h + EDGE, 40], [-h + EDGE, BACK + SLOT - 0.6 + EDGE], [-h, BACK + SLOT - 0.6]]);
  s = s.subtract(room.extrude(H + 20).rotate([90, 0, 0]).translate([0, H + 20, 0]));
  s = s.add(Manifold.hull([box(-h - 0.5, h + 0.5, -1, 0, BACK + SLOT - 0.6, TOP - 1), box(-h - 0.5, h + 0.5, -1, EDGE, TOP - 1.01, TOP - 1)]).intersect(box(-h - 1, h + 1, -9, 9, 0, TOP - 1)));
  // Two springs in the back press the card lightly to the front lips.
  for (const k of [-1, 1]) { const c = box2(9, 34, 2).translate([k * 19, 74]); s = s.subtract(c.offset(1, "Round", 2, 48).subtract(c.add(box2(9, 8).translate([k * 19, 56]))).extrude(9).translate([0, 0, -1])).add(Manifold.hull([[-5, BACK - 0.5], [-1.5, BACK + 1.7], [1.5, BACK + 1.7], [5, BACK - 0.5]].flatMap(([y, z]) => [-3, 3].map((x) => [k * 19 + x, 85 + y, z])))); }
  for (const k of [-1, 1]) s = s.subtract(cyl(PAD.hole / 2, 20).translate([k * PAD.apart / 2, 30, -2])).subtract(cyl(2.2, 2.41, 64, 4.4).translate([k * PAD.apart / 2, 30, BACK - 2.4]));
  // A thicker foot with the tripod nut, in from behind. Its room ends in a point, so it prints clean.
  s = s.add(soft(smooth(poly([[-W / 2 + 2, -FOOT], [W / 2 - 2, -FOOT], [W / 2 - 2, -FOOT + 5], [18, -1.2], [-18, -1.2], [-W / 2 + 2, -FOOT + 5]]), 0, 2.4), THICK, { top: 1.6, bottom: 0.7 }));
  const af = N.af + 0.3, y = -FOOT + 2, nut = hex(af, N.t + 0.4).rotate([0, 0, 30]).rotate([-90, 0, 0]).translate([0, y, THICK / 2]);
  return s.subtract(nut).subtract(box(-af / 2, af / 2, y, y + N.t + 0.4, -1, THICK / 2)).subtract(cyl(N.hole / 2, 10.4).rotate([-90, 0, 0]).translate([0, -FOOT - 1, THICK / 2]));
}
if (process.argv[1].endsWith("color-card-holder.mjs")) {
  const s = holder(); 
  build("color-card-holder", [{ file: "color-card-holder", at: s.rotate([90, 0, 0]), lay: [-90, 0, 0] }]);
  const card = box(-CARD[0] / 2, CARD[0] / 2, 0.1, CARD[1], BACK + 0.85, BACK + 1.95); clear("card, up to the springs", s, card.subtract(Manifold.union([-1, 1].map((k) => box(k * 19 - 5, k * 19 + 5, 79, 91, 0, BACK + 1.72)))));
  // The file: room for the card, and how far a card of 1 mm pushes the two springs back once it touches the front lips.
  const m = load("color-card-holder"), low = m.boundingBox().min[1] + FOOT, room = gap(m, BACK + 0.9, 0, 0, low + 30), up = (z) => m.slice(z).toPolygons().some((p) => p.every(([x, y]) => Math.abs(Math.abs(x) - 19) < 4 && Math.abs(y - low - 85) < 5)); let top = BACK; for (let z = BACK + 0.2; z < BACK + 2.4; z += 0.05) if (up(z)) top = z;
  within("card in the file, across", room - CARD[0], 0.8, 1.2); const lip = BACK + SLOT - 0.6 + PLAY / 2; within("springs pushed back by a card of 1 mm", top + 1 - lip, 0.1, 0.5); holds("spring bent by a card of 1.6 mm", 100 * 1.5 * BACK * (top + 1.6 - lip) / 25 ** 2, 100 * PETG.bend, "%", 2);
  stops("card can't fall out to the front", card, s, [0, 0, 1.5], 5); within("play of the card", PLAY, 0.8, 1.2); done();
}
