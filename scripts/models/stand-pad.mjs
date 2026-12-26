// Two-piece collar for the tube of a light stand, with a flat pad: two M4 holes 20 mm apart, the joint all our stand parts share. Seen from above: tube along z, pad towards -y. Both halves print the way they stand, so the layers run round the tube.
import { CrossSection, Manifold, NUT, PAD, box2, cyl, disc, hex, poly, smooth, soft } from "./camera.mjs";
import { X, gap } from "./gauge.mjs";
import { build, clear, done, G, holds, PETG, stops, TPU, within } from "./set.mjs";

/** Outside of the tube. Stands of different makers use other tubes, so people measure. */
export const TUBES = [16, 19, 22, 25, 28, 30, 35];
const H = 22, LINE = 1, WALL = 4.6, SLIT = 1.6, M = NUT.m4, DEEP = 9.6; // ours. DEEP: room for the pad screws behind the face
const shape = (d) => { const R = d / 2 + LINE, ear = R + 6.2, face = -Math.max(R + WALL, Math.sqrt(Math.max(0, R * R - 59)) + DEEP + 1); return { R, ear, face }; };
/** Ridge that keeps the soft liner from sliding out. */
const ridge = (r, h, grow) => Manifold.revolve(poly([[r - 0.5, H / 2 - h - 0.5 - grow], [r, H / 2 - h - grow], [r + h, H / 2 - 0.4], [r + h, H / 2 + 0.4], [r, H / 2 + h + grow], [r - 0.5, H / 2 + h + 0.5 + grow]]), 192);
const slot = (af, t) => hex(af, t).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(box2(af, t).extrude(H).translate([0, t / 2, 0])); // nut lying in y, open to the top
export function halves(d) {
  const { R, ear, face } = shape(d), EY = 7.2, wide = ear + 5.6;
  const pad = box2(PAD.w, 12, 3).translate([0, face + 6]), ring = disc(R + WALL, 192), ears = box2(2 * wide, EY + 13, 3.4).translate([0, (EY - 13) / 2]);
  const all = smooth(CrossSection.union([ring, ears, CrossSection.hull([pad, box2(PAD.w - 4, 4).translate([0, -2])])]), 3, 1), flat = box2(PAD.w - 1, 8).translate([0, face + 4]);
  const halfOf = (k) => soft(smooth(all.add(flat).intersect(box2(200, 100).translate([0, k * (50 + SLIT / 2)])).subtract(disc(R, 192)), 0, 1.3), H, { top: 1, bottom: 0.7 }).subtract(ridge(R, 0.9, 0.15));
  let front = halfOf(-1), back = halfOf(1); const cut = [], cutBack = [];
  for (const s of [-1, 1]) {
    cut.push(cyl(PAD.hole / 2, DEEP).rotate([-90, 0, 0]).translate([s * PAD.apart / 2, face - 0.01, H / 2]), slot(M.af + 0.25, M.t + 0.3).translate([s * PAD.apart / 2, face + 2.8, H / 2]));
    cut.push(cyl(M.hole / 2, 13.9).rotate([90, 0, 0]).translate([s * ear, 0.5, H / 2]), slot(M.af + 0.25, M.t + 0.3).translate([s * ear, -7.4 + 0.1 - 0.3, H / 2]));
    cutBack.push(cyl(M.hole / 2, 30).rotate([-90, 0, 0]).translate([s * ear, 0, H / 2]), cyl(4.7, 20).rotate([-90, 0, 0]).translate([s * ear, 5.9, H / 2]));
  }
  return { front: front.subtract(Manifold.union(cut)), back: back.subtract(Manifold.union(cutBack)) };
}
/** Soft sleeve with a slit, so it goes round the tube. In TPU. */
export const liner = (d) => soft(disc(d / 2 + LINE - 0.05, 192).subtract(disc(d / 2, 192)), H, { top: 0.25, bottom: 0.25, round: false }).add(ridge(d / 2 + LINE - 0.05, 0.75, 0).subtract(cyl(d / 2 + LINE / 2, H * 3, 192).translate([0, 0, -H]))).subtract(box2(2.4, 99).extrude(H * 3).translate([0, 49.5, -H]));
if (process.argv[1].endsWith("stand-pad.mjs")) {
  for (const d of TUBES) {
    const { front, back } = halves(d), l = liner(d), { ear, face, R } = shape(d);
    build(`stand-pad~${d}`, [{ file: `stand-pad-${d}`, at: front }, { file: `stand-pad-${d}-liner`, at: l, way: [[0, R + 14, 0]], snap: 400 }, { file: `stand-pad-${d}-back`, at: back, way: [[0, 24, 0]] }], { whole: false });
    clear(`${d}: tube`, front.add(back).add(l), cyl(d / 2 - 0.01, 99).translate([0, 0, -20])); stops(`${d}: liner can't slide out`, l, front.add(back), [0, 0, 1.6], 2);
    const bolt = Manifold.union([cyl(2, 20).rotate([90, 0, 0]).translate([0, 6.74, 0]), cyl(4.5, 0.8).rotate([-90, 0, 0]).translate([0, 5.94, 0]), hex(M.af, M.t).rotate([0, 0, 30]).rotate([-90, 0, 0]).translate([0, -7.5, 0])]), acc = Manifold.union([cyl(2, 9).rotate([-90, 0, 0]).translate([0, face, 0]), hex(M.af, M.t).rotate([0, 0, 30]).rotate([-90, 0, 0]).translate([0, face + 2.85, 0])]);
    for (const s of [-1, 1]) { clear(`${d}: M4 x 20, washer and nut`, front.add(back), bolt.translate([s * ear, 0, H / 2])); clear(`${d}: pad screw and nut`, front, acc.translate([s * PAD.apart / 2, 0, H / 2])); }
    within(`${d}: file, liner for the tube`, gap(`stand-pad-${d}-liner`, [0, 0, 5], X), d - 0.05, d + 0.1);
    // 300 g with its weight 60 mm in front of the pad. A screw may keep only 40 N once the plastic has settled.
    const kg = 0.3, keep = 40, mu = 0.35, N = 4 * keep; holds(`${d}: slides down the tube`, kg * G, mu * N, "N", 4); holds(`${d}: turns round the tube, pushed sideways with its own weight at 60 mm`, kg * G * (60 - face), mu * N * d / 2, "N mm", 1.4);
    holds(`${d}: tips on the tube`, kg * G * (60 - face), 2 * keep * H / 2, "N mm", 2.5); holds(`${d}: ears bent while tight, 150 N`, 150 * 6.2 / (H * 6.1 ** 2 / 6), PETG.pull[0], "MPa", 3); holds(`${d}: ears bent for good, 60 N`, 60 * 6.2 / (H * 6.1 ** 2 / 6), PETG.steady[0], "MPa", 2);
    holds(`${d}: plastic in front of the pad nut, pulled by the load`, kg * G * 60 / 14 / (3 * M.af * 2.8), PETG.steady[1], "MPa", 5);
  }
  const { front, back } = halves(25); build("stand-pad", [{ file: "x", at: front }, { file: "x", at: back }, { file: "x", at: liner(25) }], { only: true, order: false }); done();
}
