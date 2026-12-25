// Under-Desk Anchor: one ribbon in the shape of an anchor, screwed under the desk. Two wide cradles for headphones or game controllers.
// Drawn from the front, [x, z], desk at z = 0, everything below it. Printed standing on its front edge, so every bend runs along the layers.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { slab, disc, smooth, pen, arc } from "./soft.mjs";

export const D = { w: 40, t: 7, in: 27, low: -80, plate: 5.5, half: 40, screw: 29 };
const d = D, R = d.in + d.t / 2, cx = R; // each cradle's middle line is an arc round (cx, low)
const wide = (t) => d.t / 2 - 0.4 * Math.max(0, t - 0.75);
export function plan() {
  const arm = pen([[0, -8, d.t / 2 + 1], [0, d.low, d.t / 2]]), cup = pen([...arc(cx, d.low, R, 180, 348, wide, 72), [cx + R + 1.4, d.low + 9, 3]]);
  const one = arm.add(cup), both = one.add(one.mirror([1, 0]));
  const top = CrossSection.hull([disc(d.plate / 2, d.half - d.plate / 2, -d.plate / 2), disc(d.plate / 2, -d.half + d.plate / 2, -d.plate / 2)]).add(CrossSection.square([2 * d.half - 6, 3], true).translate([0, -1.5]));
  return smooth(both.add(top), 9, 0.8).intersect(CrossSection.square([400, 300], true).translate([0, -150]));
}
export function anchor() {
  let m = slab(plan(), d.w, 1.2, 1.2, 1);
  for (const x of [-d.screw, d.screw]) {
    // The screw goes up through the plate, the driver comes through the cradle right below it.
    const s = Manifold.revolve(new CrossSection([[[0, -1], [2.25, -1], [2.25, d.plate - 2.8], [4.1, d.plate - 0.9], [4.1, 200], [0, 200]]]), 96).rotate([90, 0, 0]);
    m = m.subtract(s.translate([x, 0, d.w / 2]));
  }
  return m;
}
const hang = (m) => m.rotate([90, 0, 0]);
export const assembled = () => [["#2f5d73", hang(anchor())]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = anchor(); save("under-desk-anchor", m); save("../whole/under-desk-anchor", hang(m).simplify(0.02));
  const N = 50, arm = R, Z = (d.w - 8.2) * d.t ** 2 / 6; console.log({ gapUnderPlate_mm: -(d.low + 9 + 3) - d.plate, cradle_mm: 2 * d.in, bendAtBottom_MPa: N * arm / Z, stemBend_MPa: N * R / (d.w * d.t ** 2 / 6), screwPull_N: N * (R + d.half) / (d.screw + d.half) });
}
