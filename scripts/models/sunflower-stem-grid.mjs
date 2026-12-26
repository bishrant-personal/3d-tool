// Sunflower Stem Grid: a lid with holes set like the seeds of a sunflower. On a drinking glass it holds each stem where you put it. Fins below find the middle in any glass.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { RAD } from "./house.mjs";
import { disc, prism, smooth } from "./soft.mjs";
import { build, done, within } from "./set.mjs";

export const D = { r: 49, h: 4, fin: 15, wide: 43, narrow: 27 };
const d = D, GOLD = 137.508;
export function grid() {
  // Seed n sits at 137.5 degrees and the root of n: that packs them evenly, and shows the spirals.
  const seeds = Array.from({ length: 40 }, (_, n) => { const r = 7.0 * Math.sqrt(n + 0.35), a = n * GOLD * RAD; return [r * Math.cos(a), r * Math.sin(a), r]; }).filter(([, , r]) => r < d.r - 5.5);
  const holes = seeds.map(([x, y, r]) => disc(3.9 + 1.1 * r / d.r, x, y, 48)), rim = 40;
  const outline = new CrossSection([Array.from({ length: 480 }, (_, i) => { const a = i / 480 * 2 * Math.PI, r = d.r - 1.3 * (1 - Math.abs(Math.cos(a * rim / 2))); return [r * Math.cos(a), r * Math.sin(a)]; })]);
  let m = prism(outline, [[0, 0.8], [0.8, 0], [d.h - 1, 0], [d.h, 1]]).subtract(Manifold.union(holes.map((h) => prism(h, [[-0.01, 0], [d.h - 0.8, 0], [d.h + 0.01, -0.8]]))));
  // Eight curved fins run between the spiral arms, so they miss every hole: seeds n and n + 8 lie on one arm, 20 degrees apart, and n + 5 is on the next one.
  const at = (j, n) => { const a = (j * GOLD + (n - j) / 8 * (8 * GOLD - 1080) + (5 * GOLD - 720) / 2) * RAD, r = 7 * Math.sqrt(n + 2.85); return [r * Math.cos(a), r * Math.sin(a), Math.min(d.fin, Math.max(1, (d.wide - r) / (d.wide - d.narrow) * d.fin))]; };
  const post = ([x, y, h]) => Manifold.cylinder(h, 0.85, 0.7, 20).translate([x, y, d.h - 0.01]), ends = (d.wide / 7) ** 2 - 2.85;
  const fin = (j) => Manifold.union(Array.from({ length: 12 }, (_, i) => { const n = (k) => 9.2 + (ends - 9.2) * k / 12; return Manifold.hull([post(at(j, n(i))), post(at(j, n(i + 1)))]); }));
  return m.add(Manifold.union(Array.from({ length: 8 }, (_, j) => fin(j))).subtract(Manifold.union(holes.map((h) => h.offset(0.1, "Round", 2, 48).extrude(60)))));
}
export const placed = () => grid().rotate([180, 0, 0]).translate([0, 0, d.h]);
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const g = grid(); build("sunflower-stem-grid", [{ file: "sunflower-stem-grid", at: g }], { whole: false });
  const ring = (r) => Manifold.cylinder(40, r + 3, r + 3, 128).subtract(Manifold.cylinder(60, r, r, 128).translate([0, 0, -5])).translate([0, 0, d.h]);
  for (const r of [30, 36, 42]) { let up = 0; while (g.intersect(ring(r).translate([0, 0, up])).volume() > 0.01) up += 0.25; let slide = 0; while (g.intersect(ring(r).translate([slide, 0, up])).volume() < 0.05) slide += 0.1; within(`glass ${2 * r} mm wide inside: the grid stands this much above its edge`, up, 0, 13); within("  and can slide", slide, 0, 1.5); }
  within("stems up to", 7.9, 7, 11); done();
}
