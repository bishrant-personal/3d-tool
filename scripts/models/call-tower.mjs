// Call Tower: a fluted column from sections that plug together, so the camera of the phone comes up towards the eyes.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save, loft } from "./kit.mjs";
import { prism, edge, pen, smooth, rect } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, mouth, poly, slot } from "./stand-kit.mjs";

export const H = 70, PLUG = 13, A = 17, R = 18, FOOT = 74, PLAY = 0.2; // section height, plug length and its side, column radius
const DEG = 76, GRAMS = 135;
const peg = (g, h) => loft([[0, 0], [h - 1.5, 0.35], [h, 1.6]].map(([z, d]) => rect(A + 2 * g - 2 * d, A + 2 * g - 2 * d, 3, 32).toPolygons()[0].map(([x, y]) => [x, y, z])));
const socket = () => peg(PLAY, PLUG + 1.4).add(Manifold.hull([Manifold.cube([A + 1.6, A + 1.6, 0.02], true), Manifold.cube([A, A, 0.02], true).translate([0, 0, 0.8])])); // funnel at the mouth
/** One section: flutes that wind a sixth of a turn, with a plain ring at both ends. */
export function section() {
  const n = 144, K = 40, rows = []; for (let i = 0; i <= K; i++) { const t = i / K, z = t * H, end = Math.min(1, Math.min(z, H - z) / 7), e = end * end * (3 - 2 * end), rim = Math.max(0, 0.8 - Math.min(z, H - z)); rows.push(Array.from({ length: n }, (_, j) => { const a = j / n * 2 * Math.PI, q = R - rim - e * (0.6 + 1.5 * (0.5 - 0.5 * Math.cos(12 * (a - t * Math.PI / 3))) ** 0.7); return [q * Math.cos(a), q * Math.sin(a), z]; })); }
  return loft(rows).add(peg(0, PLUG).translate([0, 0, H - 0.01])).subtract(socket());
}
/** A round foot that is also a dish: what lies in it holds the tower down. */
export function foot() {
  const wall = [[0, 0], [FOOT - 3, 0], [FOOT - 1.4, 0.6], [FOOT, 14], [FOOT - 1.2, 15.4], [FOOT - 2.4, 14], [FOOT - 5, 5.6], [FOOT - 9, 3], [27, 3], [21.5, 5.5], [R + 0.4, 12], [R, 15], [0, 15]];
  return Manifold.revolve(new CrossSection([wall]), 180).add(peg(0, PLUG).translate([0, 0, 14.99]));
}
const F = frame([-15, 30], DEG);
/** The head, printed on its side: the phone's middle is over the middle of the column. */
export function head() {
  const s = pen(curve([[...F.at(10, GAP + 3), 2.2], [...F.at(2, GAP + 3), 3], [...F.at(-4, GAP - 1), 3.6], [...F.at(-4, 4), 4], [...F.at(4, -4.4), 4.4], [...F.at(30, -3.6), 3.6], [...F.at(62, -3), 3], [...F.at(84, -2.6), 2.6]], 12), 48);
  const stem = pen(curve([[0, 9, 15], [1, 18, 10], [-3, 27, 6], [-10, 40, 4]], 10), 64).add(poly([[-14.5, 0], [14.5, 0], [14.5, 12], [-14.5, 12]]));
  const side = smooth(s.add(stem), 5, 0, 96).subtract(slot(F)).intersect(poly([[-90, 0], [90, 0], [90, 200], [-90, 200]]));
  let m = across(prism(smooth(side, 0, 0.6, 48), edge(58, 0.9, 0.9, 1)), 58);
  // Slimmer at the stem than at the phone.
  const cut = Manifold.hull([Manifold.cube([60, 40, 0.1]).translate([-30, 14.5, -0.1]), Manifold.cube([60, 26, 0.1]).translate([-30, 29.2, 17])]); m = m.subtract(cut).subtract(cut.mirror([0, 1, 0]));
  return m.subtract(mouth(38, 12, 14).transform(F.m)).subtract(socket());
}
export const pieces = (n = 2) => [foot(), ...Array.from({ length: n }, (_, i) => section().translate([0, 0, 15 + H * i])), head().translate([0, 0, 15 + H * n])];
export const STAND = (n = 2) => ({ solid: Manifold.union(pieces(n)), seat: [F.seat[0], F.seat[1] + 15 + H * n], deg: DEG, grams: GRAMS });
export const assembled = () => pieces().map((m, i) => [["#4c555d", "#f1e6cf", "#f1e6cf", "#4c555d"][i], m]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = pieces(); console.log("overlap", p.slice(1).map((m, i) => m.intersect(p[i]).volume().toFixed(3))); save("call-tower-foot", foot()); save("call-tower-section", section()); save("call-tower-head", head().rotate([-90, 0, 0])); save("../whole/call-tower", facing(Manifold.union(p)));
  checkStand("call-tower", STAND()); 
}
