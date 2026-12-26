// Plier Comb: a row of waves that pliers and cutters stand between, handles up. More combs lock on at the side; two gap sizes mix in one row.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, rect, smooth } from "./soft.mjs";
import { across, checkStand, curve, poly } from "./stand-kit.mjs";

export const G = { narrow: { gap: 16, n: 5 }, wide: { gap: 25, n: 3 } }, D = 96, H = 58, RIB = 4, BASE = 6;
const key = (g) => smooth(rect(8 + 2 * g, 8, 0.4).add(rect(15 + 2 * g, 5 + 2 * g, 2).translate([0, 5])), 0.8, 0);
export function comb(kind) {
  const { gap, n } = G[kind], pitch = gap + RIB, W = pitch * n; // half a rib of room at each end, so the spacing goes on over a joint
  let m = prism(rect(W, D, 3), edge(BASE, 0.5, 1, 4));
  const wave = smooth(poly(curve([[-D / 2 + 3, 0], [-D / 2 + 4, 10], [-28, 26], [-12, 50], [4, H], [17, 53], [21, 42], [27, 33], [D / 2 - 6, 22], [D / 2 - 3, 8], [D / 2 - 3, 0]], 14)), 1, 1.2, 64);
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * pitch - W / 2; m = m.add(prism(wave, edge(RIB, 1.2, 1.2, 5)).rotate([90, 0, 90]).translate([x - RIB / 2, 0, 0]));
    for (const s of [1, -1]) m = m.add(across(prism(poly([[0, BASE - 0.5], [5.5, BASE - 0.5], [1, BASE + 5], [0, BASE + 5]]), edge(D - 12, 0, 0)), D - 12).mirror(s > 0 ? [0, 1, 0] : [1, 0, 0]).translate([x + s * RIB / 2 - s * 0.01, 0, 0])); // a stay at the root on both sides
  }
  const k = key(0), kk = key(0.2);
  for (const y of [-26, 26]) m = m.add(prism(k, [[0, 0.3], [0.3, 0], [4.8, 0]]).rotate([0, 0, -90]).translate([W / 2 - 0.5, y, 0])).subtract(prism(kk, [[-0.1, 0], [5.4, 0]]).rotate([0, 0, -90]).translate([-W / 2 - 0.5, y, 0]));
  return m;
}
const wide = (k) => (G[k].gap + RIB) * G[k].n;
export const pieces = () => [comb("wide").translate([-wide("wide") / 2, 0, 0]), comb("narrow").translate([wide("narrow") / 2, 0, 0])];
export const assembled = () => pieces().map((m, i) => [["#c8312e", "#3a3f44"][i], m]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const p = pieces(); console.log("overlap", p[0].intersect(p[1]).volume().toFixed(3)); save("plier-comb-narrow", comb("narrow")); save("plier-comb-wide", comb("wide")); save("../whole/plier-comb", Manifold.union(p)); }
