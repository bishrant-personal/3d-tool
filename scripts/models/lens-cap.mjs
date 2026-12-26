// Centre pinch lens cap in five pieces: body, two sliding jaws, one round spring and a back that clicks in. The spring is a ring of its own, so it can be replaced.
// Drawn as it lies on its face: z = 0 is the front, the lens is above. The jaws slide along x. The rim of the filter ring rests at z = RIM.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, PITCH, box, box2, cyl, disc, filterThread, poly, smooth, soft } from "./camera.mjs";
import { SIZES } from "./lens-hood.mjs";
import { LENS, load, rays } from "./measure-optics.mjs";
import { build, clear, done, holds, PETG, stops, within } from "./set.mjs";

const FACE = 3, RIM = 6.8, FLOOR = [3.2, 4.6], SPRING = [4.8, 7.2], BACK = [7.4, 8.8], IN = 0.95, FIT = 0.2; // ours. Only 2 mm go behind the rim: a B+W filter is 2.9 to 4.4 mm thick with its glass. IN: how far each jaw slides in
const TAB = [4.7, 6.9], LIP = [15.8, 17.1], DEEP = 0.54 * PITCH, E = 0.35; // finger tab and the lip that stops the jaw, along x at rest
const half = (d) => d < 60 ? 11 : 13;
/** Everything that depends on the thread: the spring's radius and thickness, the wall that goes inside the filter ring. */
const make = (d) => { const wall = d / 2 - 0.8, r = d / 2 - 6.8, t = Math.min(2.4, 0.0032 * r * r); return { wall, r, t, w: half(d), OUT: d / 2 + 1.3 }; };
const side = (m, w) => m.rotate([90, 0, 0]).translate([0, w, 0]); // a shape in x and z, w to -w wide
export function body(d) {
  const { wall, w, OUT, r, t } = make(d), n = Math.round(d * 0.9);
  const flutes = CrossSection.union(Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * 2 * Math.PI; return disc(0.8, 20).translate([(OUT + 0.4) * Math.cos(a), (OUT + 0.4) * Math.sin(a)]); }));
  let s = soft(disc(OUT, 256), RIM, { top: 0.5, bottom: 1, round: false }).subtract(flutes.extrude(RIM + 2).translate([0, 0, 1.4])).add(cyl(wall, BACK[1] + 0.1, 256));
  s = s.subtract(cyl(wall - 1.5, 20, 256).translate([0, 0, FACE]));
  // The groove the back clicks into.
  const groove = Manifold.revolve(poly([[wall - 2, BACK[0] + 0.1], [wall - 1.5, BACK[0] + 0.1], [wall - 0.95, BACK[0] + 0.7], [wall - 1.5, BACK[0] + 1.3], [wall - 2, BACK[0] + 1.3]]), 256); s = s.subtract(groove);
  // The way of the jaws: open to both sides above the face, and a window for each finger.
  s = s.subtract(box(-99, 99, -w - FIT, w + FIT, FACE, 20).intersect(cyl(d / 2 + 0.25, 40, 256))).add(Manifold.union([-1, 1].flatMap((k) => [-1, 1].map((q) => box(4, r - 4, 0, 1.6, FACE - 0.2, FLOOR[1]).translate([0, w + FIT, 0]).scale([k, q, 1])))).intersect(cyl(wall - 1, 20)));
  const win = [-1, 1].map((k) => { const a = 3.4, b = LIP[1]; return soft(box2(b - a, 2 * w + 2 * FIT, 0.5), FACE + 1, { top: 0, bottom: 0 }).translate([k * (a + b) / 2, 0, -0.4]).add(soft(box2(b - a + 1.4, 2 * w + 1.4, 1).translate([k * (a + b) / 2, 0]), 1.4, { top: 0.7, bottom: 0, round: false }).translate([0, 0, -0.7])); });
  return s.subtract(Manifold.union(win));
}
/** The jaw on the right. Its shape is one outline from the side, so it prints on its side and the thread is drawn by the nozzle. */
export function jaw(d) {
  const { r, t, w } = make(d), crest = d / 2 + 0.1, inner = r + t / 2 + 0.05, thread = [];
  // Two ridges of the filter thread, starting just behind the rim.
  for (const z of [RIM + 0.7, RIM + 0.7 + PITCH]) thread.push([crest - DEEP, z - DEEP * 0.9], [crest, z - 0.05], [crest, z + 0.05], [crest - DEEP, z + DEEP * 0.9]);
  const out = crest - DEEP, outline = (ridges) => poly([[TAB[0], E], [TAB[1], E], [TAB[1], FLOOR[0] - 0.05], [LIP[0], FLOOR[0] - 0.05], [LIP[0] + 0.3, 1.2], [LIP[1], 1.2], [LIP[1], FLOOR[0]], [d / 2 - 1.35, FLOOR[0]], [out, FLOOR[0] + 1], ...ridges, [out, 8.65], [out - 0.3, BACK[1]], [inner, BACK[1]], [inner, FLOOR[1]], [TAB[0], FLOOR[1]]]);
  // Round towards the lens: the same outline, held back by the circle of the ring.
  let s = side(soft(outline([]), 2 * w, { top: 0.35, bottom: 0.35, round: false }), w).add(side(outline(thread).intersect(box2(DEEP + 0.4, 3).translate([crest - DEEP / 2, RIM + 1.2])).extrude(2 * w - 0.8), w - 0.4)); const round = Manifold.revolve(poly([[0, 0], ...[[LIP[1] + 0.8, 0], [LIP[1] + 0.8, FLOOR[0]], [d / 2 - 1.35, FLOOR[0]], [out, FLOOR[0] + 1], ...thread, [out, 8.65], [out - 0.3, 9]], [0, 9]]), 360);
  s = s.intersect(round.add(box(0, LIP[1] + 0.5, -w, w, 0, FLOOR[0]))); // the spring lies against a flat face, so it always presses in the middle
  s = s.subtract(box(0, inner, -99, 99, FLOOR[1], 20));
  const ends = Manifold.union([-1, 1].map((q) => side(poly([[-1, -1], [99, -1], [99, 99], [-1, 99]]).extrude(1), 0.5).translate([0, q * (w + 0.5), 0]))); return s.subtract(ends);
}
/** A plain ring; pressed flat it pushes the jaws apart. Free, it is wider than its room by `more`. */
export const MORE = 1.9;
export const spring = (d) => { const { r, t } = make(d), h = SPRING[1] - SPRING[0]; return soft(disc(r + t / 2, 256).subtract(disc(r - t / 2, 256)), h, { top: 0.25, bottom: 0.25, round: false }).translate([0, 0, SPRING[0]]); };
export function back(d) {
  const { wall, w, r, t } = make(d), R = wall - 1.5 - 0.15, X = r - t / 2 - IN - 1.2, h = BACK[1] - BACK[0], plan = disc(R, 256).intersect(box2(2 * X, 200));
  let s = soft(smooth(plan, 0, 0.8), h, { top: 0.3, bottom: 0.4, round: false }).rotate([180, 0, 0]).translate([0, 0, BACK[1]]);
  // At each end a leaf that gives way, with a ridge that clicks into the wall. Ridges underneath keep the jaws down.
  const span = Math.min(X - 2.5, 13), slit = CrossSection.union([-1, 1].map((q) => { const ring = disc(R - 1.35, 256).subtract(disc(R - 2.35, 256)).intersect(box2(2 * span, 60).translate([0, q * (30 + R / 2)])); return ring; })); s = s.subtract(slit.extrude(20));
  const ridge = Manifold.revolve(poly([[R - 0.4, BACK[0] + 0.25], [R + 0.05, BACK[0] + 0.25], [R + 0.5, BACK[0] + 0.7], [R + 0.05, BACK[0] + 1.15], [R - 0.4, BACK[0] + 1.15]]), 256).intersect(box(-span + 6, span - 6, -99, 99, 0, 20)); s = s.add(ridge);
  const keep = Manifold.union([-1, 1].map((q) => soft(box2(2 * Math.min(X - 1, 12.5), 1.8, 0.8), BACK[0] - FLOOR[1] - 0.15 + 0.3, { top: 0, bottom: 0.3 }).translate([0, q * (w - 4), FLOOR[1] + 0.15])));
  return s.add(keep);
}
/** Spring sums: a ring pressed at two sides (Roark). Gives force and the most strain for a change of width. */
export const press = (d, by) => { const { r, t } = make(d), h = SPRING[1] - SPRING[0] - 0.1, F = by * PETG.E[0] * (h * t ** 3 / 12) / (0.149 * r ** 3); return { F, strain: 0.318 * F * r * (t / 2) / (PETG.E[0] * h * t ** 3 / 12) }; };
const free = (d) => { const { r } = make(d); return spring(d).scale([1 + MORE / 2 / r, 1 + MORE / 2 / r, 1]); };
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const d of process.argv[2] ? [Number(process.argv[2])] : SIZES) {
    const b = body(d), j = jaw(d), k = j.rotate([0, 0, 180]), s = spring(d), c = back(d), { wall, r, t } = make(d), near = 0.03, mv = (x) => x.translate([-near, 0, 0]);
    build(`lens-cap~${d}`, [
      { file: `lens-cap-${d}-body`, at: b, fine: 0.012 },
      { file: `lens-cap-${d}-jaw`, at: j.translate([-near, 0, 0]), lay: [90, 0, 0], way: [[0, 0, 10]], fine: 0.012 }, { file: `lens-cap-${d}-jaw`, at: k.translate([near, 0, 0]), lay: [90, 0, 0], way: [[0, 0, 10]] },
      { file: `lens-cap-${d}-spring`, at: s, way: [[0, 0, 12]] }, { file: `lens-cap-${d}-back`, at: c, lay: [180, 0, 0], way: [[0, 0, 12]], snap: 9 }], { whole: false });
    save2(`lens-cap-${d}-spring`, free(d));
    const all = Manifold.union([b, s, c]), in1 = j.translate([-IN, 0, 0]);
    clear(`${d}: jaw pressed in`, in1, b.add(c)); clear(`${d}: both jaws pressed in`, in1, k.translate([IN, 0, 0]));
    stops(`${d}: jaw can't leave the body`, j, b, [0.4, 0, 0], 1); stops(`${d}: jaw can't lift out`, j, c, [0, 0, 0.4], 1); stops(`${d}: back can't lift out`, c, b, [0, 0, 0.45], 0.5);
    const lens = cyl(d / 2 + 1.5, 8, 180).subtract(filterThread(d, 8.6, { male: false, play: 0 }).translate([0, 0, -0.3])).translate([0, 0, RIM + 0.02]);
    clear(`${d}: body in the lens`, b.add(c).add(s), lens); clear(`${d}: jaws let go of the lens`, in1, lens); let grip = 0; for (let a = 0; a < 360; a += 30) grip = Math.max(grip, j.intersect(lens.rotate([0, 0, a])).volume()); within(`${d}: the jaw presses into the thread`, grip, 0.5, 40, "mm3");
    // Pressed at two sides, a ring gets longer the other way by 0.92 of what it loses.
    const oval = (by) => s.scale([1 + (MORE - by) / 2 / r, 1 + (MORE + 0.92 * by) / 2 / r, 1]); clear(`${d}: spring at rest in its room`, oval(MORE), b.add(c), 0.3); clear(`${d}: spring pressed in`, oval(MORE + 2 * IN), Manifold.union([b, c, in1.translate([-0.05, 0, 0])]), 0.3);
    const rest = press(d, MORE), hard = press(d, MORE + 2 * IN); console.log(`  spring ${t.toFixed(2)} mm thick: ${rest.F.toFixed(1)} N shut, ${hard.F.toFixed(1)} N to pinch open`); within(`${d}: force to pinch it`, hard.F, 1.5, 8, "N");
    holds(`${d}: strain of the spring at rest`, 100 * rest.strain, 100 * PETG.bend / 2, "%", 1.5); holds(`${d}: strain while you pinch`, 100 * hard.strain, 100 * PETG.bend, "%", 1.3);
    if (d === SIZES[0] || d === 82) { const L = 2 * Math.min(make(d).r - t / 2 - IN - 1.2 - 2.5, 13); holds(`${d}: leaf of the back as it clicks in`, 100 * 12 * 0.3 * 1.35 / L ** 2, 100 * PETG.bend, "%", 1.5); }
    // The files that print, against the ISO thread of a lens.
    const mb = load(`lens-cap-${d}-body`), mj = load(`lens-cap-${d}-jaw`), L = LENS(d), wide = mj.boundingBox(); within(`${d}: body in the file goes through the thread`, L.minor[0] - 2 * rays(mb, RIM + 1, 91).at(-1), 0.4, 1); within(`${d}: reach behind the rim`, Math.max(mb.boundingBox().max[2], BACK[1]) - RIM, 1.8, 2.2);
    within(`${d}: jaw as long as from the tab to the thread`, wide.max[0] - wide.min[0], d / 2 + 0.05 - TAB[0], d / 2 + 0.12 - TAB[0]);
    if (process.argv[3]) console.log("behind the rim", BACK[1] - RIM);
  }
  if (!process.argv[2] || process.argv[2] === "67") picture(67);
  done();
}
import { save } from "./kit.mjs";
function save2(f, m) { save(f, m); }
/** The finished cap, standing with its front to us, and one seen from behind beside it. */
function picture(d) { const j = jaw(d), parts = [body(d), j, j.rotate([0, 0, 180]), spring(d), back(d)].map((m) => m.rotate([-90, 0, 0]).rotate([0, 0, 0])); build("lens-cap", parts.map((at, i) => ({ file: "x", at, show: true })).map((p, i) => p), { order: false, only: true }); }
