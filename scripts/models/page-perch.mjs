// Page Perch: a little gull for the thumb that holds a book open with one hand. Drawn from the front, printed flat on its back.
import { pathToFileURL } from "node:url";
import { curve, PLA } from "./house.mjs";
import { disc, pen, prism, smooth } from "./soft.mjs";
import { build, done, holds, within } from "./set.mjs";

export const D = { t: 13, sizes: [19, 21, 23, 25] };
const d = D;
export function perch(size) {
  const r = size / 2, c = r + 3.2, wing = (s) => pen(curve([[s * 2, c, 3.6], [s * (r + 5), c - 1.5, 4.4], [s * 31, 3.2 + 3.4, 3.4], [s * 41, 3.3, 2.9], [s * 47, 5.2, 2.2]], 24), 96);
  const body = smooth(disc(r + 3.6, 0, c + 0.6, 192).add(wing(1)).add(wing(-1)), 22, 1);
  const all = body, hole = disc(r, 0, c + 1.2, 192);
  return prism(all, [[0, 1.2], [0.4, 0.55], [1.2, 0], [d.t - 3, 0], [d.t - 1.6, 0.5], [d.t - 0.5, 1.4], [d.t, 2.2]]).subtract(prism(hole, [[-0.01, -1.6], [0.6, -0.7], [1.8, 0], [d.t - 2.2, 0], [d.t - 0.8, -0.8], [d.t + 0.01, -2]]));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const s of d.sizes) build(`page-perch-${s}`, [{ file: `page-perch-${s}`, at: perch(s) }], { whole: false });
  // The pages push back with a few newtons at the tips of the wings.
  holds("wing, 5 N at its tip", 5 * 34 / (d.t * 6.8 ** 2 / 6), PLA.steady[0]); within("span over the pages", 98, 70, 110); done();
}
