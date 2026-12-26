// Step Shims: a wedge cut as a small stair. Every tread lies level, so the weight on it can't push it out. Two of them, one turned over, lock and give up to 15 mm. x runs from the thin end to the grip, printed flat.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { disc, prism, smooth } from "./soft.mjs";
import { poly } from "./house.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

export const D = { n: 14, step: 4.6, rise: 0.6, low: 1.4, wide: 34, play: 0.12 };
const d = D, L = d.n * d.step, high = d.low + d.n * d.rise;
/** Each step is three layers of 0.2 mm, so the treads come out flat and all alike. The grip is a round end with an eye for a string or a nail. */
export function shim() {
  const plan = smooth(CrossSection.hull([disc(6, 6, 11), disc(6, 6, -11), disc(d.wide / 2, L - 2, 0, 192), disc(13, L + 13, 0, 192)]), 0, 4), p = [[-1, -1], [L + 30, -1], [L + 30, high]];
  for (let i = d.n; i > 0; i--) p.push([i * d.step, d.low + i * d.rise], [i * d.step, d.low + (i - 1) * d.rise]);
  const side = poly([...p, [-1, d.low]]).extrude(100).rotate([90, 0, 0]).translate([0, 50, 0]);
  return prism(plan, [[0, 0.4], [0.4, 0], [high - 0.8, 0], [high, 0.8]]).intersect(side).subtract(Manifold.cylinder(40, 5.5, 5.5, 96, true).translate([L + 14, 0, 0]));
}
/** Two of them, the second turned over on the first and pushed in by so many steps. */
export const pair = (k) => [shim(), shim().rotate([0, 180, 0]).translate([k * d.step, 0, d.low * 2 + (k - 1) * d.rise + d.play])];
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  build("step-shims", [{ file: "step-shims", at: shim() }], { whole: false });
  for (const k of [6, 10, 14, 18, 22]) { const [p, q] = pair(k), h = q.boundingBox().max[2]; clear(`two together, step ${k}, ${h.toFixed(1)} mm high`, p, q); stops("  the steps lock", q, p, [1, 0, 0], 20); }
  holds("a leg of a full bookcase, 80 kg on 30 x 30 mm", 80 * G / 900, PETG.crush); within("one step is", d.rise, 0.3, 0.8); done();
}
