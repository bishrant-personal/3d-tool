// Clamp that takes the tug of an HDMI or USB cable, held on a cage or a plate by one steel screw 1/4-20. x across, z up from the cage; the cable runs along y. Both halves print flat.
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, smooth, soft } from "./camera.mjs";
import { bar, cut, loops, mesh } from "./measure.mjs";
import { build, clear, done, holds, PETG, TPU, within } from "./set.mjs";

/** Real cables each size takes: slim HDMI 3.6, USB and slim HDMI 2.1 4.0, HDMI 2.1 5.8 to 6.1 mm (Eaton, StarTech, Cisco, Delock data sheets). */
export const TAKES = { 3.4: [3, 3.8], 4: [3.6, 4.6], 5.5: [4.8, 6.1] };
export const SIZES = [3.4, 4, 5.5]; // cables of 3.6 mm go in the 3.4: the soft sleeve gives
const W = 40, L = 22, STACK = 12.9, SOFT = 1, CX = 11.5, SX = -3.5, HEEL = -15, GAP = 0.8, N = NUT.quarter; // ours. STACK: with a washer of 1.6 mm a screw of 3/4 inch stands out 4.5 mm
const levels = (d) => { const c = d + 2 * SOFT, low = 2.4 + c / 2; return { c, low, split: low }; };
const plan = () => smooth(CrossSection.hull([disc(7, 128).translate([W / 2 - 7, L / 2 - 7]), disc(7, 128).translate([W / 2 - 7, 7 - L / 2]), disc(9, 128).translate([-W / 2 + 9, L / 2 - 9]), disc(9, 128).translate([-W / 2 + 9, 9 - L / 2])]), 0, 2);
const groove = (d) => { const { c, split } = levels(d), r = c / 2, long = cyl(r, 60, 96).rotate([90, 0, 0]).translate([CX, 30, split]), ends = [-1, 1].map((k) => Manifold.cylinder(1.6, r, r + 1.4, 96).rotate([-90 * k, 0, 0]).translate([CX, k * (L / 2 - 1.55), split])); return Manifold.union([long, ...ends]); };
export function halves(d) {
  const { split } = levels(d), up = STACK - split, hole = cyl(N.hole / 2, 40).translate([SX, 0, -5]);
  let low = soft(plan(), split - GAP / 2, { top: 0.4, bottom: 0.8, round: false }), top = soft(plan(), up - GAP / 2, { top: 0.4, bottom: 1.4, round: false }).rotate([180, 0, 0]).translate([0, 0, STACK]);
  // The heel on the other side keeps the halves level, so the screw presses on the cable. It drops into a hollow and stops them from turning.
  const heel = (g) => Manifold.hull([box2(3.4 + 2 * g, 13 + 2 * g, 0.8).extrude(0.01).translate([HEEL, 0, split - 1]), box2(2 + 2 * g, 11.6 + 2 * g, 0.8).extrude(0.01).translate([HEEL, 0, split + 1.6 + g])]);
  low = low.add(heel(0)); top = top.subtract(heel(0.2).translate([0, 0, 0.55 - 0.2]));
  // Three low ribs across the cable bite into the sleeve.
  const ribs = Manifold.union([-6, 0, 6].map((y) => Manifold.revolve(CrossSection.square([1, 0.9], true).rotate(45).translate([levels(d).c / 2 + 0.25, 0]), 96).rotate([90, 0, 0]).translate([CX, y, split])));
  low = low.subtract(groove(d)).add(ribs.intersect(box(-99, 99, -99, 99, 1, split - GAP / 2 - 0.4))).subtract(hole); top = top.subtract(groove(d)).add(ribs.intersect(box(-99, 99, -99, 99, split + GAP / 2 + 0.4, STACK - 1))).subtract(hole);
  return { low, top };
}
/** A soft sleeve that lies round the cable, open on one side. In TPU. */
export const sleeve = (d) => soft(disc(d / 2 + SOFT - 0.05, 96).subtract(disc(d / 2 - 0.1, 96)).subtract(box2(1.2, 20).translate([0, 10])), L - 3, { top: 0.25, bottom: 0.25, round: false }).translate([0, 0, -(L - 3) / 2]).rotate([90, 0, 0]);
if (process.argv[1].endsWith("port-cable-clamp.mjs")) {
  for (const d of SIZES) {
    const { low, top } = halves(d), { split } = levels(d), id = `${d}`.replace(".", ""), s = sleeve(d).translate([CX, 0, split]);
    build(`port-cable-clamp~${id}`, [{ file: `port-cable-clamp-${id}-base`, at: low }, { file: `port-cable-clamp-${id}-sleeve`, at: s, lay: [90, 0, 0], way: [[0, 0, 14]], rest: 14, snap: 30 }, { file: `port-cable-clamp-${id}-top`, at: top, lay: [180, 0, 0], way: [[0, 0, 20]], rest: 14, snap: 30 }], { whole: false });
    clear(`${id}: cable`, low.add(top), cyl(d / 2, 60).rotate([90, 0, 0]).translate([CX, 30, split])); clear(`${id}: screw 1/4-20`, low.add(top), cyl(3.175, 40).translate([SX, 0, -8]));
    within(`${id}: halves apart`, GAP, 0.5, 1); within(`${id}: screw of 3/4 inch stands out`, 19.05 - STACK - 1.6, 4.3, 4.7);
    // The finished files. When the halves touch, the ribs leave this much room for cable and sleeve; the thinnest cable must still be squeezed.
    const b = mesh(`port-cable-clamp-${id}-base`), s0 = mesh(`port-cable-clamp-${id}-sleeve`); within(`${id}: screw hole in the file`, 2 * loops(cut(b, 1.5)).filter((q) => q.area < 0).map((q) => q.r).at(-1), 6.6, 6.8);
    const bore = bar(cut(s0, 9), 0, 0), skin = 2 * SOFT - 0.1, shut = levels(d).c - GAP - 0.76; within(`${id}: sleeve in the file, smaller than the cable by`, d - bore, 0.1, 0.4);
    const [thin, thick] = TAKES[d]; within(`${id}: thinnest cable, ${thin} mm, squeezed before the halves touch`, thin + skin - shut, 0.5, 3); within(`${id}: thickest cable, ${thick} mm, lifts the halves by at most`, Math.max(0, thick + skin - levels(d).c), 0, 0.6);
    // Of the pull of the screw, the lever gives the cable this part.
    const F = 100, on = F * (SX - HEEL) / (CX - HEEL); holds(`${id}: a tug of 15 N on the cable`, 15, 2 * 0.35 * on, "N", 2); holds(`${id}: top half bent between heel and cable, tight for good`, F * (SX - HEEL) * (CX - SX) / (CX - HEEL) / ((L - N.hole) * (STACK - split) ** 2 / 6), PETG.steady[0], "MPa", 1.3); holds(`${id}: under the washer`, F / (Math.PI * (8 ** 2 - 3.35 ** 2)), PETG.steady[0], "MPa", 4);
  }
  const { low, top } = halves(5.5); build("port-cable-clamp", [{ file: "x", at: low }, { file: "x", at: top }, { file: "x", at: sleeve(5.5).translate([CX, 0, levels(5.5).split]) }], { only: true, order: false }); done();
}
