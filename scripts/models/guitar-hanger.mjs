// Guitar wall hanger: a tuning-fork yoke. x along the wall, y out of the wall, z up. Printed the way it hangs, so the arms bend along the layers.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, save } from "./kit.mjs";
import { box, disc, ease, slab, soft } from "./music.mjs";

export const ARM = 21, WEB = 24, REACH = 116, TALL = 46, SEAT = 24, SCREW_Z = 32;
/** Height of the upper side: high at the wall, low where the headstock sits, up again at the tips. */
const top = (x, y) => TALL - (TALL - SEAT) * ease(14, 76, y) + 13 * ease(88, REACH - 5, y);
export function yoke(gap) {
  const r = gap / 2, R = r + ARM, c = WEB + r, end = REACH - ARM / 2;
  const B = 24; // round corners at the wall
  let s = CrossSection.hull([disc(B, -R + B, B, 192), disc(B, R - B, B, 192), box(-R, c, R, c + 1)]).add(box(-R, c, R, end)).add(disc(ARM / 2, r + ARM / 2, end)).add(disc(ARM / 2, -r - ARM / 2, end));
  s = s.subtract(disc(r, 0, c, 192)).subtract(box(-r, c, r, 200));
  const body = slab(soft(s, 2, 2.5), TALL, { low: 1, high: 2.4, top });
  // Two 5 mm countersunk wood screws, driven from the front through the opening.
  const hole = (x) => Manifold.cylinder(60, 2.75, 2.75, 48).add(Manifold.cylinder(2.8, 2.75, 5.4, 48).translate([0, 0, 9])).add(Manifold.cylinder(60, 5.4, 5.4, 64).translate([0, 0, 11.8])).rotate([-90, 0, 0]).translate([x, -0.01, SCREW_Z]);
  return body.subtract(hole(-15)).subtract(hole(15)).simplify(0.015);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  save("guitar-hanger", yoke(50)); save("guitar-hanger-wide", yoke(58)); save("../whole/guitar-hanger", yoke(50));
  const kg = 5, g = 9.81, at = 82, F = kg * g, root = WEB + 25, h = top(0, root), Z = ARM * h * h / 6, Zmin = ARM * SEAT ** 2 / 6;
  console.log({ rootStress_MPa: +(F / 2 * (at - root) / Z).toFixed(3), worstIfAllOnOneTip_MPa: +(F * (REACH - 76) / Zmin).toFixed(2), wallMoment_Nm: +(F * at / 1000).toFixed(2), pullPerScrew_N: +(F * at / SCREW_Z / 2 * 1).toFixed(0), sagShare: "shear between layers MPa " + (1.5 * F / 2 / (ARM * SEAT)).toFixed(3) });
}
