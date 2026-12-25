// Shape Cups: a round, a square and a three-sided cup, each in its own colour, standing in one long base.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, edge, rect, disc, smooth, cog } from "./soft.mjs";

const WALL = 2, FLOOR = 2.4, PLAY = 0.25, BASE = 15, DEEP = 9, RIM = 1;
const tri = (() => { const R = 26, r = 7, p = [90, 210, 330].map((a) => disc(r, R * Math.cos(a * Math.PI / 180), R * Math.sin(a * Math.PI / 180) - 6.5)); return CrossSection.hull(p); })();
export const CUPS = [
  { id: "round", name: "Round cup", color: "#2b5c9e", cs: disc(28, 0, 0, 256), h: 104, x: -62, y: 0 },
  { id: "square", name: "Square cup", color: "#c8402f", cs: rect(48, 48, 4), h: 78, x: -2, y: 0 },
  { id: "triangle", name: "Three-sided cup", color: "#e0a92e", cs: tri, h: 52, x: 59.5, y: 0 },
];
export function cup({ cs, h }) {
  const rim = Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return [h - RIM + RIM * Math.sin(a), RIM * (1 - Math.cos(a))]; });
  const out = prism(cs, [[0, 0.6], [0.6, 0], [h - RIM, 0], ...rim.slice(1, 5)]);
  const r = 3, low = Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI / 2; return [FLOOR + r * (1 - Math.cos(a)), r * (1 - Math.sin(a))]; });
  const top = rim.slice(4, 8).reverse().map(([z, d]) => [z, d - WALL]);
  return out.subtract(prism(cs.offset(-WALL, "Round", 2, 192), [...low, ...top, [h + 0.5, -RIM]]));
}
export function base() {
  const plan = CrossSection.hull([disc(37, -62, 0, 256), disc(37, 65, 0, 256)]);
  let m = prism(plan, edge(BASE, 0.8, 3, 12));
  for (const c of CUPS) { const p = c.cs.offset(PLAY, "Round", 2, 256).translate([c.x, c.y]), z = BASE - DEEP; m = m.subtract(prism(p, [[z, 0], [BASE - 0.8, 0], [BASE + 0.01, -0.8], [BASE + 1, -0.8]])); }
  return m;
}
const place = (c) => cup(c).translate([c.x, c.y, BASE - DEEP]);
export const assembled = () => [["#26282b", base()], ...CUPS.map((c) => [c.color, place(c)])];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = base(), all = CUPS.map(place); save("shape-cups-base", b.simplify(0.01)); CUPS.forEach((c) => save(`shape-cups-${c.id}`, cup(c).simplify(0.01)));
  save("../whole/shape-cups", Manifold.union([b, ...all]).simplify(0.02));
  // One side of the round cup full of long pens, 150 g at the back edge: does it stay up?
  const own = cog(Manifold.union([b, ...all])); console.log({ hits: b.intersect(Manifold.union(all)).volume(), cog: own, solidGrams: own.cm3 * 1.24, cupsApart: all[0].intersect(all[1]).volume() + all[1].intersect(all[2]).volume() });
}
