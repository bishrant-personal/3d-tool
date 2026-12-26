// Follow focus gear for a photo lens: a hard ring with module 0.8 teeth, and a soft TPU grip inside whose fins lie down on the lens. Both print flat. The first version had hard PETG blades, which hardly held a small lens.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, box, box2, cyl, disc, hits, poly, smooth, soft } from "./camera.mjs";
import { part } from "./gauge.mjs";
import { build, clear, done, holds, stops, TPU, within } from "./set.mjs";

const M = 0.8, ALPHA = 20 * Math.PI / 180, FINS = 28, THIN = 1.75, LEAN = 46 * Math.PI / 180, RIBS = 14, RIB = 1, SLEEVE = 1.9, UNDER = 0.8; // UNDER: how far the fins stand inside the smallest lens, per side
export const FACE = 11, SIZES = [[60, 65.5, 98], [66, 71.5, 106], [72, 77.5, 114], [78, 83.5, 122]]; // lens from, to, teeth
/** One standard involute gear, with 0.1 mm of play for the printed teeth. */
export function gear(n) {
  const r = M * n / 2, rb = r * Math.cos(ALPHA), ra = r + M, rf = r - 1.25 * M, inv = (a) => Math.tan(a) - a, half = Math.PI / 2 / n - 0.05 / r + inv(ALPHA), pts = [];
  for (let i = 0; i < n; i++) {
    const c = i / n * 2 * Math.PI, side = []; const lo = Math.max(rb, rf + 0.15);
    for (let k = 0; k <= 5; k++) { const q = lo + (ra - 0.05 - lo) * k / 5; side.push([q, half - inv(Math.acos(Math.min(1, rb / q)))]); }
    const at = (q, a) => [q * Math.cos(c + a), q * Math.sin(c + a)];
    pts.push(at(rf, -Math.PI / n + 0.0001), at(rf, -side[0][1] - 0.15 / rf), ...side.map(([q, a]) => at(q, -a)), ...[...side].reverse().map(([q, a]) => at(q, a)), at(rf, side[0][1] + 0.15 / rf));
  }
  return poly(pts);
}
const bore = (n) => M * n / 2 - 1.25 * M - 1.8, tip = (from) => from / 2 - UNDER;
/** The hard part. Short ribs inside turn the grip with it and keep it from sliding out. */
export function ring([, , n]) {
  const b = bore(n), teeth = soft(gear(n).subtract(disc(b, 288)), FACE, { top: 0.5, bottom: 0.5, round: false, simplify: 0.002 });
  const rib = Manifold.hull([[0.5, 1.6], [-RIB, 1.6 + RIB], [-RIB, FACE - 1.6 - RIB], [0.5, FACE - 1.6]].flatMap(([r, z]) => [-1, 1].map((k) => [b + r, k * (1.3 + r * 0.25), z])));
  return teeth.add(Manifold.union(Array.from({ length: RIBS }, (_, i) => rib.rotate([0, 0, i / RIBS * 360]))));
}
/** The soft part, in TPU 95A. */
export function grip([from, , n]) {
  const b = bore(n), in0 = b - SLEEVE, end = tip(from) + THIN / 2, reach = in0 - end, fins = [];
  for (let i = 0; i < FINS; i++) {
    // Each fin leaves the sleeve and leans over, always the same way.
    const a = i / FINS * 2 * Math.PI, line = Array.from({ length: 9 }, (_, k) => { const t = k / 8, r = in0 + 0.6 - (reach + 0.6) * t, w = a + Math.tan(LEAN) * (reach + 0.6) * t ** 1.2 / in0; return [r * Math.cos(w), r * Math.sin(w)]; });
    for (let k = 0; k < 8; k++) fins.push(CrossSection.hull([disc(THIN / 2, 24).translate(line[k]), disc(THIN / 2, 24).translate(line[k + 1])]));
  }
  let s = soft(smooth(CrossSection.union(fins).add(disc(b + 0.05, 288).subtract(disc(in0, 288))), 0.6, 0.3), FACE, { top: 0.4, bottom: 0.4, round: false, simplify: 0.01 });
  const slot = Manifold.hull([[0.5, 1.4], [-RIB - 0.15, 1.45 + RIB], [-RIB - 0.15, FACE - 1.45 - RIB], [0.5, FACE - 1.4]].flatMap(([r, z]) => [-1, 1].map((k) => [b + r, k * (1.42 + r * 0.25), z])));
  return s.subtract(Manifold.union(Array.from({ length: RIBS }, (_, i) => slot.rotate([0, 0, i / RIBS * 360]))));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const all = SIZES.map((s) => ring(s));
  SIZES.forEach((z, i) => {
    const [from, to, n] = z, r = all[i], g = grip(z);
    build(`lens-gear-ring~${from}`, [{ file: `lens-gear-ring-${from}`, at: r, fine: 0.008 }, { file: `lens-gear-ring-${from}-grip`, at: g, way: [[0, 0, 16]], rest: 160, snap: 1500 }], { whole: false });
    clear(`${from}: the grip in its ring`, r, g.scale([(bore(n) - 0.02) / (bore(n) + 0.05), (bore(n) - 0.02) / (bore(n) + 0.05), 1]), 0.5); stops(`${from}: the grip can't slide out`, g, r, [0, 0, 0.8], 5); stops(`${from}: the grip can't turn in it`, g.rotate([0, 0, 1]), r, [0, 0, 0], 5);
    const L = (bore(n) - SLEEVE - tip(from)) / Math.cos(LEAN), k = 3 * TPU.E[0] * (FACE * THIN ** 3 / 12) / L ** 3 / Math.sin(LEAN) ** 2, turn = (d) => k * (d / 2 - tip(from)) * FINS * 0.6 * d / 2000;
    const rim = part(`lens-gear-ring-${from}`).solid.slice(FACE / 2).toPolygons().flat().map((p) => Math.hypot(...p)), inner = part(`lens-gear-ring-${from}-grip`).solid.slice(FACE / 2).toPolygons().flat().map((p) => Math.hypot(...p));
    within(`${from}: file, over the teeth against module 0.8`, 2 * Math.max(...rim) - M * (n + 2), -0.2, 0.05); within(`${from}: file, how far the grip is smaller than the smallest lens`, from - 2 * Math.min(...inner), 1.2, 2);
    console.log(`  teeth ${n}, outside ${(M * n + 2 * M).toFixed(1)} mm, fins ${L.toFixed(1)} mm`); within(`${from}: turns the smallest lens before it slips`, turn(from), 0.2, 3, "Nm"); within(`${from}: turns the largest`, turn(to), 0.2, 3, "Nm");
    within(`${from}: room for a fin lying flat on the largest lens`, bore(n) - SLEEVE - to / 2, THIN, 9);
  });
  // The drive gear of a follow focus, 40 teeth, in mesh.
  // 26 teeth is what the small motors have.
  const n = SIZES[2][2]; for (const z of [40, 26]) clear(`in mesh with a gear of ${z} teeth`, all[2], gear(z).extrude(8).rotate([0, 0, 180 + (z % 2 ? 0 : 180 / z)]).translate([M * (n + z) / 2, 0, 1]));
  { const t = part(`lens-gear-ring-${SIZES[2][0]}`).solid.slice(FACE / 2), r = M * n / 2, arc = t.intersect(disc(r + 0.01, 1440).subtract(disc(r - 0.01, 1440))).area() / 0.02 / n; within("file: tooth, how thick on the pitch circle (1.257 less the play)", arc, 1.13, 1.2); }
  build("lens-gear-ring", [{ file: "x", at: all[2] }, { file: "x", at: grip(SIZES[2]) }], { only: true, order: false }); done();
}
