// Reed Door Wedge: a soft wedge with round reeds above and a grooved sole, and an eye to hang it on the handle. Side view [x, z], printed on its flat sole.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { clamp, dish, poly, RAD, smooth01 } from "./house.mjs";
import { disc, pen, smooth, prism, rect } from "./soft.mjs";
import { build, done, TPU, within } from "./set.mjs";

export const D = { len: 118, wide: 44, low: 3, high: 27, reed: 5.2 };
const d = D, slope = (d.high - d.low) / 96;
export function wedge() {
  // Seen from above: a drop, narrow in front and round behind, with the eye at the end.
  const plan = smooth(CrossSection.hull([disc(15, 15, 0, 160), disc(d.wide / 2, 82, 0, 256)]).add(pen([[92, 0, 14], [d.len - 4, 0, 13]], 160)), 14, 0).subtract(disc(6.5, d.len - 5, 0, 128));
  const P = [], N = 560; for (let i = 0; i <= N; i++) { const x = -4 + (d.len + 12) * i / N, base = d.low + slope * clamp(x, 0, 90), after = smooth01((x - 90) / 16), k = 1 - after; P.push([x, base * k + 9 * after - 0.9 * k * (1 - Math.abs(Math.cos(Math.PI * x / d.reed))) * smooth01(x / 6)]); }
  const side = poly([[-6, -1], ...P, [d.len + 9, -1]]).extrude(120).rotate([90, 0, 0]).translate([0, 60, 0]);
  const body = prism(plan, [[0, 0.7], [0.7, 0], [60, 0]]).intersect(side);
  // Grooves in the sole let dust out and give the edges a grip.
  const grooves = Manifold.union(Array.from({ length: 13 }, (_, i) => poly([[-0.9, -0.1], [0.9, -0.1], [0, 0.9]]).extrude(100).rotate([90, 0, 0]).translate([8 + i * 7, 50, 0])));
  return body.subtract(grooves);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const w = wedge(); build("reed-door-wedge", [{ file: "reed-door-wedge", at: w }], { whole: false });
  const a = Math.atan(slope) / RAD; within("angle of the wedge", a, 6, 15, "degrees"); within("gaps under the door from", d.low, 2, 4); within("to", d.high, 20, 30);
  // It holds itself when the door can't push it out: the sole has to grip better than tan(angle) minus the slip above. TPU on wood or tile is 0.5 or more.
  within("grip it needs under the sole when the door is slippery (0.15)", Math.tan(a * RAD) + 0.15, 0, 0.45, ""); done();
}
