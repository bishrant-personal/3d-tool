// Saddle for camera cables: three channels and a hook-and-loop strap over them. Screws to the pad of a stand clip. x across, z out from the pad; the cables run along y. Prints flat on its back.
import { CrossSection, Manifold, PAD, box2, cyl, disc, poly, smooth, soft } from "./camera.mjs";
import { build, clear, done, holds, PETG, within } from "./set.mjs";

/** SDI 4.0 mm, XLR 6.0 mm and thick SDI 7.0 mm, each with a little room. */
export const CABLES = [[-18.6, 4.2, 4], [0, 7.3, 7], [18.6, 6.3, 6]];
const W = 66, L = 27, H = 11, STRAP = [3.2, 21.5], EDGE = 27.6; // ours. STRAP: slot for a strap of 20 mm
export function saddle() {
  const plan = smooth(CrossSection.hull([box2(W, L - 6, 4), box2(W - 12, L, 4)]), 0, 3); let s = soft(plan, H, { top: 1.6, bottom: 0.7 }); const cut = [];
  for (const [x, wide] of CABLES) { // a round floor, straight sides and a mouth that opens softly to both ends
    const r = wide / 2, deep = wide * 0.72, one = (g) => CrossSection.hull([disc(r + g, 64).translate([x, H - deep + r]), box2(2 * r + 2 * g, 1).translate([x, H + 3])]);
    cut.push(one(0).extrude(L + 4).rotate([90, 0, 0]).translate([0, L / 2 + 2, 0]));
    for (const k of [-1, 1]) cut.push(Manifold.hull([one(0).extrude(0.01).rotate([90, 0, 0]).translate([0, k * (L / 2 - 2.2), 0]), one(1.3).extrude(0.01).rotate([90, 0, 0]).translate([0, k * (L / 2 + 0.05), 0])]));
  }
  // Slots for the strap, their edges rounded where it turns.
  for (const k of [-1, 1]) { const c = box2(...STRAP, 1.4).translate([k * EDGE, 0]); cut.push(c.extrude(40).translate([0, 0, -5])); for (let i = 0; i < 5; i++) { const g = 1.1 * (1 - Math.cos((i + 1) / 5 * Math.PI / 2)); cut.push(c.offset(g, "Round", 2, 48).extrude(6).translate([0, 0, H - 1.1 + 1.1 * Math.sin(i / 5 * Math.PI / 2)])); } }
  // Screws M4 with a button or pan head (up to 8 mm wide) sit well below the cables. Not countersunk: the seat is flat and such a head would split it.
  for (const k of [-1, 1]) cut.push(cyl(PAD.hole / 2, 30).translate([k * PAD.apart / 2, 0, -1]), cyl(4.2, 20).translate([k * PAD.apart / 2, 0, 5]));
  return s.subtract(Manifold.union(cut));
}
if (process.argv[1].endsWith("cable-saddle.mjs")) {
  const s = saddle(); build("cable-saddle", [{ file: "cable-saddle", at: s }]);
  for (const [x, wide, real] of CABLES) { clear(`cable of ${real} mm`, s, cyl(real / 2, 60).rotate([90, 0, 0]).translate([x, 30, H - wide * 0.72 + wide / 2])); within(`cable of ${real} mm stands out for the strap`, H - wide * 0.72 + wide / 2 + real / 2 - H, 0.8, 3); }
  for (const k of [-1, 1]) clear("M4 x 12 screw", s, cyl(2, 20).translate([k * PAD.apart / 2, 0, -8]).add(cyl(3.9, 2.8).translate([k * PAD.apart / 2, 0, 5.02])));
  // Pad nut of our stand clip: 2.8 to 6 mm behind its face.
  within("M4 x 12 reaches past the nut in the pad", 12 - 5 - 6, 0.5, 3); within("M4 x 12 stays inside the pad, which has 9.6 mm of room", 9.6 - 7, 0.5, 5);
  const pull = 60; holds("bar beside the strap slot, strap pulled with 60 N", pull / 2 * STRAP[1] / 8 * 2 / (H * (W / 2 - EDGE - STRAP[0] / 2) ** 2 / 6), PETG.pull[0], "MPa", 2);
  within("bar beside the strap slot", W / 2 - EDGE - STRAP[0] / 2, 3.5, 6); holds("under the screw heads, cables pulled down with 30 N", 30 * H / 2 / 20 / 20, PETG.steady[0], "MPa", 5); done();
}
