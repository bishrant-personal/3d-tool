// Slide whistle, C5 to C6: a pipe closed by a piston, blown through a recorder mouthpiece. z runs along the pipe: 0 is the block face, the mouth is above, the piston below. +y is the side with the window.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, save } from "./kit.mjs";
import { box, disc, slab, soft } from "./music.mjs";

export const BORE = 7.5, OUT = 10.5, MOUTH = 28, END = 166;        // pipe radii, mouthpiece length, pipe below the block
const FLOOR = 5.7, WIND = 1.2, HALF = 4.5, CUT = 5, EDGE = 6, LIP = 0.45; // windway floor and height, half its width, window length, inner side and thickness of the sharp edge
// Closed pipe: f = c / 4 (L + e). c for breath-warm air in mm/s, e for the mouth: 2.3 R2 / sqrt(width x height), a known rule for flue pipes.
const C = 346000, MOUTH_END = 2.3 * BORE ** 2 / Math.sqrt(2 * HALF * CUT);
export const NOTES = [["C", 523.25], ["D", 587.33], ["E", 659.26], ["F", 698.46], ["G", 783.99], ["A", 880], ["B", 987.77], ["C", 1046.5]].map(([n, f]) => [n, f, C / 4 / f - MOUTH_END]);
const turned = (pts) => Manifold.revolve(new CrossSection([pts]), 160);
/** The curve that is cut away under the mouthpiece, for the lips. */
const beak = Manifold.cylinder(60, 34, 34, 256, true).rotate([0, 90, 0]).translate([0, -32.6, 34]);

export function pipe() {
  let s = turned([[BORE + 0.5, -END], [OUT - 0.6, -END], [OUT, -END + 0.6], ...Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI / 2; return [OUT - 2.2 * (1 - Math.cos(a)), MOUTH - 11 + 11 * Math.sin(a)]; }), [BORE, MOUTH], [BORE, -END + 0.5]]);
  // A flat inside the bore, so the sharp edge is straight. It grows out of the wall at 45 degrees.
  const pad = Manifold.hull([box(-HALF, EDGE, HALF, 8).extrude(6).translate([0, 0, -CUT - 6]), box(-HALF, 7.6, HALF, 8).extrude(0.1).translate([0, 0, -CUT - 7.8])]);
  s = s.add(pad.intersect(Manifold.cylinder(40, BORE + 1, BORE + 1, 96).translate([0, 0, -30])));
  const cuts = [
    box(-HALF, FLOOR, HALF, FLOOR + WIND).extrude(MOUTH + 2),                                // windway
    box(-HALF, EDGE - 0.5, HALF, 20).extrude(CUT).translate([0, 0, -CUT]),                   // window
    new CrossSection([[EDGE + LIP, CUT - 0.01], [20, CUT - 0.01], [20, CUT + 13], [OUT + 0.3, CUT + 13]]).extrude(2 * HALF, 0, 0, [1, 1], true).transform([0, 1, 0, 0, 0, 0, -1, 0, -1, 0, 0, 0, 0, 0, 0, 1]), // ramp
  ];
  return s.subtract(Manifold.union(cuts)).subtract(beak).simplify(0.008);
}
export const block = () => { const s = disc(BORE - 0.06, 0, 0, 160).intersect(box(-9, -9, 9, FLOOR)).extrude(MOUTH); return s.subtract(beak).simplify(0.008); };
export const FACE = END + 5 + 3; // the outer face of the cap, where the notes are read, with the cap in its middle position
export const cap = () => {
  const r = OUT + 0.12, R = r + 2.4, sleeve = 21, floor = 3;
  const s = turned([[0, 0], [R - 1.6, 0], [R - 0.5, 0.45], [R, 1.6], [R, sleeve + floor - 1], [R - 0.8, sleeve + floor], [r + 0.5, sleeve + floor], [r, sleeve + floor - 0.6], [r, floor], [0, floor]]);
  return s.subtract(rodShape(0.25).extrude(10).translate([0, 0, -3])).translate([0, 0, -FACE]);
};
const rodShape = (d = 0) => disc(4.5 + d, 0, 0, 96).intersect(box(-9, -3 - d, 9, 3 + d));
export const PISTON = 14, RINGS = 4.6;
/** Face at 0, open end below. */
export const piston = () => {
  const r = BORE - 0.25, g = 5.7, a = RINGS, b = RINGS + 2.4;
  return turned([[0, 0], [r - 0.4, 0], [r, -0.4], [r, -a], [g, -a], [g, -b], [r, -b - 0], [r, -PISTON + 0.4], [r - 0.4, -PISTON], [0, -PISTON]].reverse()).subtract(peg(0.12).extrude(20).translate([0, 0, -20 - 4]));
};
const peg = (d = 0) => disc(3.6 + d, 0, 0, 64).intersect(box(-9, -3 - d, 9, 3 + d));
// Letters as pen strokes in a box 2.4 wide and 3.2 high.
const PEN = { A: [[0, 0, 1.2, 3.2, 2.4, 0], [0.5, 1.1, 1.9, 1.1]], B: [[0, 0, 0, 3.2, 1.5, 3.2, 2.1, 2.5, 1.5, 1.7, 0, 1.7], [1.5, 1.7, 2.3, 0.9, 1.5, 0, 0, 0]], C: [[2.4, 2.6, 1.7, 3.2, 0.7, 3.2, 0, 2.4, 0, 0.8, 0.7, 0, 1.7, 0, 2.4, 0.6]], D: [[0, 0, 0, 3.2, 1.3, 3.2, 2.4, 2.2, 2.4, 1, 1.3, 0, 0, 0]], E: [[2.2, 3.2, 0, 3.2, 0, 0, 2.2, 0], [0, 1.6, 1.7, 1.6]], F: [[2.2, 3.2, 0, 3.2, 0, 0], [0, 1.6, 1.7, 1.6]], G: [[2.4, 2.6, 1.7, 3.2, 0.7, 3.2, 0, 2.4, 0, 0.8, 0.7, 0, 1.7, 0, 2.4, 0.6, 2.4, 1.5, 1.4, 1.5]] };
const line = (p) => { const o = []; for (let i = 0; i + 3 < p.length; i += 2) o.push(CrossSection.hull([disc(0.36, p[i], p[i + 1], 24), disc(0.36, p[i + 2], p[i + 3], 24)])); return CrossSection.union(o); };
/** The rod with its ring, seen from the front: x across, y = -distance from the piston face. Lies flat for printing. */
export function rod() {
  const last = FACE - NOTES.at(-1)[2], stop = last + 8, ring = stop + 15;
  const bar = rodShape().extrude(stop + 4 - PISTON).rotate([90, 0, 0]).translate([0, -PISTON, 3]);
  const tenon = peg().extrude(9.5).rotate([90, 0, 0]).translate([0, -PISTON + 9.4, 3]);
  const handle = slab(soft(disc(16, 0, -ring, 160).add(box(-4.5, -ring + 8, 4.5, -stop + 3)).subtract(disc(9.5, 0, -ring, 160)), 4, 0.3), 6, { low: 0.8, high: 1.6 });
  const marks = NOTES.map(([n, , L]) => { const y = -(FACE - L); return box(-5, y - 0.3, 5, y + 0.3).add(CrossSection.union(PEN[n].map(line)).translate([-1.2, y - 4.2])); });
  return bar.add(tenon).add(handle).subtract(CrossSection.union(marks).extrude(2).translate([0, 0, 5.4])).simplify(0.01);
}
/** The slide in place, for a pipe length L. */
export const slide = (L) => ({ piston: piston().translate([0, 0, -L]), rod: rod().translate([0, 0, -3]).rotate([90, 0, 0]).rotate([0, 0, 180]).translate([0, 0, -L]) });
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const p = pipe(), b = block(), c = cap(), at = slide(NOTES[4][2]);
  save("slide-whistle-pipe", p); save("slide-whistle-block", b); save("slide-whistle-cap", c); save("slide-whistle-piston", piston().rotate([180, 0, 0])); save("slide-whistle-rod", rod());
  save("../whole/slide-whistle", Manifold.union([p, b, c, at.piston, at.rod]).rotate([-90, 0, 0]).rotate([0, 0, 90]));
  console.log({ mouthCorrection_mm: +MOUTH_END.toFixed(1), notes: NOTES.map(([n, f, L]) => `${n} ${f} Hz: ${L.toFixed(1)} mm`).join(", "), rodBox: at.rod.boundingBox() });
  for (const [, , L] of [NOTES[0], NOTES[4], NOTES[7]]) { const s = slide(L); console.log("collisions mm3", [p.intersect(s.piston), p.intersect(s.rod), c.intersect(s.rod), c.intersect(p), b.intersect(p), s.piston.intersect(s.rod)].map((m) => +m.volume().toFixed(3))); }
  // Breath needed for the best tone: Ising number 2 to 2.5, jet 1.2 mm thick, window 5 mm.
  for (const f of [523.25, 1046.5]) console.log(f, "Pa for I = 2 and 2.5:", [2, 2.5].map((I) => Math.round((I * f) ** 2 * 1.2 * (CUT / 1000) ** 3 / (2 * WIND / 1000))));
}
