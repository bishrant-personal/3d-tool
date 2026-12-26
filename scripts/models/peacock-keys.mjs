// Peacock Keys: nine hex keys spread like a tail, the thickest upright in the middle where they are steady.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, smooth, rect, disc, pen } from "./soft.mjs";
import { across, curve, poly } from "./stand-kit.mjs";
import { cog } from "./soft.mjs";

/** Size across the flats, and the long arm of a usual key. */
export const KEYS = [[2, 52], [3, 66], [5, 85], [8, 108], [10, 122], [6, 96], [4, 74], [2.5, 58.5], [1.5, 46.5]], PLAY = 0.4, DEEP = 24, C = [0, 14], R = 61, T = 24;
const angle = (i) => 90 + (4 - i) * 17;
const hexBar = (af, l) => Manifold.cylinder(l, af / Math.sqrt(3), af / Math.sqrt(3), 6).rotate([0, 0, 30]).rotate([0, 90, 0]);
export function stand() {
  // A scalloped fan: one lobe for each key.
  const lobes = KEYS.map(([s], i) => { const a = angle(i) * Math.PI / 180, r = 8.6; return pen([[C[0], C[1], 14], [C[0] + (R - r) * Math.cos(a), C[1] + (R - r) * Math.sin(a), r]], 96); });
  const fan = smooth(lobes.reduce((s, x) => s.add(x)).add(poly([[-30, 0], [30, 0], [20, 22], [-20, 22]])), 2, 0.6, 64).intersect(poly([[-200, 0], [200, 0], [200, 200], [-200, 200]]));
  let m = across(prism(fan, edge(T, 1.6, 1.6, 6)), T);
  // Fine lines between the lobes, on both faces.
  const line = KEYS.slice(1).map((_, i) => { const a = (angle(i) + angle(i + 1)) / 2 * Math.PI / 180; return pen([[C[0] + 17 * Math.cos(a), C[1] + 17 * Math.sin(a), 0.5], [C[0] + 54 * Math.cos(a), C[1] + 54 * Math.sin(a), 1.1]], 24); }).reduce((s, x) => s.add(x));
  const eye = disc(6, ...C).subtract(disc(4.4, ...C)); m = m.subtract(line.add(eye).extrude(2).translate([0, 0, T / 2 - 1]).add(line.add(eye).extrude(2).translate([0, 0, -T / 2 - 1])).rotate([90, 0, 0]));
  // The foot: a soft oval.
  m = m.add(prism(rect(124, 66, 32), edge(8, 0.8, 4, 10)));
  return m.subtract(holes(PLAY));
}
/** The keys, or with play the holes for them. The end is a cone, so the hole prints with no roof. */
export const holes = (g) => Manifold.union(KEYS.map(([s, l], i) => hexBar(s + g, g ? 100 : l).translate([R - DEEP, 0, 0]).rotate([0, -angle(i), 0]).translate([C[0], 0, C[1]])));
export const keys = () => KEYS.map(([s, l], i) => hexBar(s, l).translate([R - DEEP + 0.2, 0, 0]).add(Manifold.cylinder(l * 0.36, s / Math.sqrt(3), s / Math.sqrt(3), 6).rotate([-90, 0, 0]).translate([R - DEEP + l - s / 2, 0, 0])).rotate([0, -angle(i), 0]).translate([C[0], 0, C[1]]));
export const assembled = () => [["#1e8c98", stand()], ...keys().map((k) => ["#8d9298", k])];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = stand(), k = keys(); save("peacock-keys", m); console.log("keys in body", k.map((x) => x.intersect(m).volume().toFixed(2)).join(" "), "keys touch", k.slice(1).map((x, i) => x.intersect(k[i]).volume().toFixed(2)).join(" "));
  // Full: steel 7.85 g/cm3 in a 95 g stand. The foot reaches 33 mm to the back, where the short arms point.
  let W = 0, y = 0, x = 0, z = 0; for (const [p, d] of [[m, 95 / m.volume()], ...k.map((q) => [q, 0.00785])]) { const g = p.volume() * d, c = cog(p).at; W += g; x += g * c[0]; y += g * c[1]; z += g * c[2]; }
  console.log({ full_g: Math.round(W), cog: [x / W, y / W, z / W].map((v) => +v.toFixed(1)), tipBack: +(Math.atan((33 - 1 - y / W) / (z / W)) * 57.3).toFixed(1), tipFront: +(Math.atan((32 + y / W) / (z / W)) * 57.3).toFixed(1) });
}
