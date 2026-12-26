// Coin Cell Tin: nine flat batteries stand apart from each other like petals. The lid is held by a screw, so small hands need a tool.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { disc, smooth, prism, edge } from "./soft.mjs";

export const C = { n: 9, cell: [20, 3.2], r: 33.5, in: 9.4, h: 15, lidH: 12.6, wall: 2.2, post: 6 };
const lathe = (p) => Manifold.revolve(new CrossSection([p]), 192);
/** The outside is softly fluted, one flute between two batteries. */
const flute = (h0, h1) => Manifold.union(Array.from({ length: C.n * 2 }, (_, i) => Manifold.cylinder(h1 - h0, 5, 5, 64).translate([C.r + 4.1, 0, h0]).rotate([0, 0, 360 / C.n / 2 * i])));
export function tin() {
  const R = C.r; let m = lathe([[0, 0], [R - 1.2, 0], [R, 1.2], [R, C.h], [R - C.wall, C.h], [R - C.wall, C.h + 2.4], [R - C.wall - 0.5, C.h + 2.9], [0, C.h + 2.9]]).subtract(flute(-1, C.h));
  const w = C.cell[0] + 0.8, slot = Manifold.cylinder(C.cell[1] + 0.5, w / 2, w / 2, 96).rotate([90, 0, 0]).translate([0, (C.cell[1] + 0.5) / 2, w / 2]).add(Manifold.cube([w, C.cell[1] + 0.5, 30]).translate([-w / 2, -(C.cell[1] + 0.5) / 2, w / 2]));
  for (let i = 0; i < C.n; i++) m = m.subtract(slot.translate([C.in + w / 2, 0, 1.8]).rotate([0, 0, 360 / C.n * i]));
  // A post in the middle takes the M3 screw.
  return m.add(Manifold.cylinder(C.h + 2.9, C.post, C.post, 96)).subtract(Manifold.cylinder(40, 1.3, 1.3, 32).translate([0, 0, 2.4]));
}
/** The lid stands on the tin's shoulder; drawn in place, z = 0 on the plate of the tin. */
export function lid() {
  const R = C.r, top = C.h + C.lidH; let m = lathe([[0, C.h + 3.1], [C.post, C.h + 3.1], [C.post, top - 2.2], [R - C.wall + 0.15, top - 2.2], [R - C.wall + 0.15, C.h + 0.15], [R, C.h + 0.15], [R, top - 2], [R - 2, top], [0, top]]).subtract(flute(C.h - 1, top + 1));
  // A battery sign of three rings, and the screw sunk in the middle.
  for (const r of [12, 18, 24]) m = m.subtract(prism(disc(r + 0.7, 0, 0, 160).subtract(disc(r - 0.7, 0, 0, 160)), edge(2, 0, 0)).translate([0, 0, top - 0.8]));
  return m.subtract(Manifold.cylinder(60, 1.7, 1.7, 48)).subtract(Manifold.cylinder(1.7, 1.7, 3.2, 64).translate([0, 0, top - 2.6])).subtract(Manifold.cylinder(5, 3.2, 3.2, 64).translate([0, 0, top - 0.92]));
}
const cells = () => Array.from({ length: C.n }, (_, i) => Manifold.cylinder(3.2, 10, 10, 96).rotate([90, 0, 0]).translate([C.in + 10.4, 1.6, 12.2]).rotate([0, 0, 40 * i]));
export const assembled = () => [["#1e8c98", tin()], ["#f4c81e", lid().translate([0, 0, 34])], ...cells().map((c) => ["#c9cdd0", c])];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const t = tin(), l = lid(), c = cells(); save("coin-cell-tin-tin", t); save("coin-cell-tin-lid", l.rotate([180, 0, 0])); save("../whole/coin-cell-tin", t.add(l)); console.log("overlap", t.intersect(l).volume().toFixed(3), "cells hit", c.reduce((s, x) => s + x.intersect(t).volume() + x.intersect(l).volume(), 0).toFixed(3), "cells apart", c[0].minGap(c[1], 20).toFixed(2), "room over cells", (C.h + C.lidH - 2.2 - 22.2).toFixed(2)); }
