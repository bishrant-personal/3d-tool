// Holds a sheet of card as a curved backdrop on a table: two feet, two round uprights and a crossbar of 15 mm rod, clips that snap on the bar. x along the bar, y towards the camera, z up. Any length of rod makes any size.
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, drop, hex, poly, smooth, soft } from "./camera.mjs";
import { bar, cut, loops, mesh } from "./measure.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

export const ROD = 15; // the same rods as a camera rig; wooden dowel of 15 mm works too
// PLAY: wooden dowels are sold within 0.4 mm, and round holes print 0.1 to 0.3 mm small.
const PLAY = 0.7, RIB = 0.55, GAP = 0.65, WAVE = 0.65, M = NUT.m4, r = (ROD + PLAY) / 2;
/** Foot: a long low bar with a socket. Prints the way it stands. */
export function foot() {
  const plan = smooth(CrossSection.hull([disc(13, 160).translate([0, 0]), disc(8, 96).translate([0, -62])]).add(CrossSection.hull([disc(13, 160), disc(8, 96).translate([0, 88])])), 6, 0);
  let s = soft(plan, 9, { top: 2, bottom: 0.8 }).add(Manifold.revolve(poly([[0, 0.8], [13, 0.8], [13, 9], [12, 14], [11.6, 40.5], [10.6, 41.5], [0, 41.5]]), 160));
  s = s.subtract(cyl(r, 60, 160).translate([0, 0, 4])).subtract(Manifold.cylinder(1.3, r, r + 1.1, 160).translate([0, 0, 40.4]));
  return s.add(ribs().rotate([0, 0, 90]).translate([0, 0, 4]));
}
/** Three thin ribs that are pressed flat by the rod and hold it. */
const ribs = () => Manifold.union([0, 120, 240].map((a) => Manifold.hull([[0.4, 0], [0.4, 33], [-RIB, 0], [-RIB, 27]].flatMap(([o, z]) => [-1, 1].map((k) => [r + o, k * (o > 0 ? 1 : 0.2), z]))).rotate([0, 0, a])));
/** Elbow: an upright goes in from below, the crossbar from the side. Prints lying down; the holes have a roof with a point, so nothing hangs. */
export function elbow() {
  const w = 12, leg = 38, plan = smooth(poly([[-w, w], [leg, w], [leg, -w], [w, -w], [w, -leg], [-w, -leg]]), 9, 9), hole = drop(r).extrude(60);
  return soft(plan, 2 * w, { top: 2.4, bottom: 1.6 }).subtract(hole.transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, r - 3, 0, w - 0.6, 1])).subtract(hole.rotate([90, 0, 0]).translate([0, 3 - r, w - 0.6]));
}
/** Clip: snaps on the bar and holds the edge of the card in a springy mouth. Prints on its side. */
export function clip() {
  const t = 2, R = ROD / 2 + 0.05, open = 140, ring = disc(R + t, 160).subtract(disc(R, 160)).subtract(poly([[0, 0], ...[-open / 2, -open / 4, 0, open / 4, open / 2].map((a) => [40 * Math.sin(a * Math.PI / 180), 40 * Math.cos(a * Math.PI / 180)])]));
  const e = open / 2 * Math.PI / 180, lips = CrossSection.union([-1, 1].map((k) => disc(t / 2, 48).translate([k * (R + t / 2) * Math.sin(e), (R + t / 2) * Math.cos(e)])));
  // Two jaws hang down behind the bar. The way between them is a small wave, always as wide, so it prints open; a card that goes up it straight has to push the jaws apart, and that holds it. Straight jaws could only touch, and let go.
  const jaw = (k) => { const x = (y) => WAVE * Math.sin((y - 18.5) / 9 * 2 * Math.PI) + k * (GAP / 2 + 1.2 + 0.02), pts = [[k * 3.4, 1.5], [k * 3.6, 12], ...Array.from({ length: 19 }, (_, i) => [x(18.5 + i / 2), 18.5 + i / 2]), [k * 4.2, 33.5]]; return CrossSection.union(pts.slice(1).map((q, i) => CrossSection.hull([pts[i], q].map(([a, b]) => disc(1.2, 32).translate([a, -R - b]))))); };
  return soft(smooth(CrossSection.union([ring, lips, jaw(-1), jaw(1)]), 0.1, 0.35), 18, { top: 0.6, bottom: 0.4, round: false }); // drawn: x across the bar, y up
}
if (process.argv[1].endsWith("backdrop-stand.mjs")) {
  const f = foot(), e = elbow().translate([0, 0, -11.4]).rotate([90, 0, 0]), stood = (k) => (k > 0 ? e.rotate([0, 0, 180]) : e), c = clip(), top = 200, span = 190, at = (k) => f.translate([k * span / 2, 0, 0]);
  const el = (k) => stood(k).translate([k * span / 2, 0, top]), cl = (x) => c.translate([0, 0, -9]).rotate([90, 0, 0]).rotate([0, 0, 90]).translate([x, 0, top]);
  const rods = [cyl(ROD / 2, top - 6 - 5, 96).translate([-span / 2, 0, 4]), cyl(ROD / 2, top - 6 - 5, 96).translate([span / 2, 0, 4]), cyl(ROD / 2, span - 2 * r + 1, 96).rotate([0, 90, 0]).translate([-span / 2 + r - 0.5, 0, top])];
  build("backdrop-stand", [{ file: "backdrop-stand-foot", at: at(-1) }, { file: "backdrop-stand-foot", at: at(1), way: [[0, 0, 30]] }, { file: "backdrop-stand-elbow", at: el(-1), lay: [-90, 0, 0], way: [[0, 0, 60]] }, { file: "backdrop-stand-elbow", at: el(1), way: [[0, 0, 60]] }, { file: "backdrop-stand-clip", at: cl(-34), lay: [0, 90, 0], way: [[0, 0, -40]] }, { file: "backdrop-stand-clip", at: cl(34), way: [[0, 0, -40]] }]);
  clear("rods", Manifold.union([at(-1), at(1), el(-1), el(1), cl(-34), cl(34)]), Manifold.union(rods), 40); within("of that, ribs that are pressed flat in the two feet", at(-1).add(at(1)).intersect(Manifold.union(rods)).volume(), 5, 40, "mm3"); clear("rods in the elbows", el(-1).add(el(1)), Manifold.union(rods)); clear("bar in the clips", cl(-34).add(cl(34)), rods[2]);
  const t = 2, R = ROD / 2 + t / 2, need = ROD / 2 - (ROD / 2 + 0.05) * Math.sin(70 * Math.PI / 180); within("clip goes round the rod, more than half", 360 - 140, 200, 260, "degrees"); holds("clip opened over the rod", 100 * 1.6 * t / 2 * need / (R * R * 1.4), 100 * PETG.bend, "%", 1.5);
  // The finished files, against rods and dowels of 14.6 to 15.4 mm.
  const hole = Math.abs(loops(cut(mesh("backdrop-stand-foot"), 39)).find((q) => q.area < 0).r) * 2; within("hole of the foot in the file", hole, 15.65, 15.75); within("thickest dowel, 15.4, in a hole that printed 0.2 small", hole - 0.2 - 15.4, 0.05, 0.4);
  // The jaws, cut half way up the print: open everywhere, and too crooked for a straight card.
  const flat = cut(mesh("backdrop-stand-clip"), 9), b = flat.bounds(), turnedClip = b.max[0] - b.min[0] > b.max[1] - b.min[1]; const q = turnedClip ? flat.rotate(90) : flat, bb = q.bounds(); const up = bar(q, 0, bb.max[1] - ROD / 2 - 1) > bar(q, 0, bb.min[1] + ROD / 2 + 1) ? q : q.rotate(180), low = up.bounds().min[1];
  const pressed = (thick) => up.intersect(box2(thick, 20).translate([0, low + 10])).area(), wide = (() => { let g = 9; for (let y = low + 5; y < low + 14; y += 0.25) { const row = up.intersect(box2(20, 0.02).translate([0, y])).decompose().map((c) => c.bounds()).sort((u, v) => u.min[0] - v.min[0]); g = Math.min(g, row.length > 1 ? row[1].min[0] - row[0].max[0] : 0); } return g; })();
  within("jaws in the file, narrowest", wide, 0.4, 0.7); if (pressed(0.3) < 0.5) holds("a straight card meets the jaws", 1, 0, "mm2");
  const I = 18 * 2.4 ** 3 / 12, L = 25, open = (thick) => (2 * WAVE + thick - GAP) / 2, push = (thick) => 3 * PETG.E[0] * I * open(thick) / L ** 3;
  for (const [thick, gsm] of [[0.4, 300], [0.5, 350], [1, 700]]) holds(`A2 card of ${thick} mm pulls out of two clips`, 0.42 * 0.594 * gsm / 1000 * G, 2 * 2 * 0.3 * push(thick), "N", 2);
  const card = 0.18, high = 0.6; holds("tips over: a sheet of A2 card of 1 mm pulls 60 mm in front of the bar", card * G * 60, 2 * 0.07 * G * 55 + 0.3 * G * 40, "N mm", 1.5); holds("jaw of the clip, open for a card of 1.5 mm", 100 * 1.5 * 2.4 * open(1.5) / L ** 2, 100 * PETG.bend, "%", 3); done();
}
