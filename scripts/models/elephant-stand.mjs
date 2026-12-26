// Elephant Stand: the trunk comes straight down behind the phone, turns under it and holds it from the front.
// Side view [x to the back, z up], printed lying on its side.
import { pathToFileURL } from "node:url";
import { CrossSection, save } from "./kit.mjs";
import { prism, edge, pen, smooth, disc } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, mouth, poly, slot } from "./stand-kit.mjs";

const W = 52, DEG = 66, SEAT = [-36, 36], GRAMS = 106, f = frame(SEAT, DEG);
const oval = (x, z, a, b, r = 0) => CrossSection.circle(1, 128).scale([a, b]).rotate(r).translate([x, z]);
export function side() {
  const trunk = curve([[...f.at(13, GAP + 5.4), 2.6], [...f.at(4, GAP + 5), 3.8], [...f.at(-4.6, GAP - 1), 4.6], [...f.at(-5.2, 5), 5], [...f.at(0, -6), 5.6], [...f.at(20, -7), 6.6], [...f.at(45, -9.5), 9], [...f.at(66, -15), 14]], 14);
  let s = smooth(oval(20, 97, 20, 19, 20).add(oval(58, 70, 42, 30, -8)).add(oval(32, 82, 24, 26)), 45, 0, 200).add(pen(trunk, 64));
  s = s.add(pen([[30, 58, 16], [-3, 24, 12], [-16, 8, 11]], 64)).add(pen([[80, 56, 17], [83, 8, 11.5]], 64)).add(pen(curve([[97, 74, 3], [103, 60, 2.6], [104, 44, 2.4], [106, 38, 3.6]], 10), 48));
  s = smooth(s, 6, 0, 128).intersect(poly([[-200, 0], [300, 0], [300, 300], [-200, 300]]));
  return s.subtract(slot(f));
}
/** Lines pressed into both sides: the ear, the eye, the toes. */
const ear = () => { const p = curve([[30, 94], [40, 97], [50, 92], [54, 80], [50, 67], [42, 61], [36, 67], [33, 78]], 14); return pen(p.map(([x, z]) => [x, z, 1.3]), 32).add(disc(2.3, 15, 101)).add(CrossSection.union([[-23, -9], [76, 91]].flatMap(([a, b]) => [0.25, 0.75].map((k) => pen([[a + (b - a) * k, 2.2, 0.9], [a + (b - a) * k, 6.5, 0.9]], 24))))); };
export function stand() {
  let m = across(prism(smooth(side(), 0, 0.8, 64), edge(W, 1.4, 1.4, 6)), W);
  const line = ear().extrude(1.4); m = m.subtract(line.translate([0, 0, W / 2 - 1.2]).add(line.translate([0, 0, -W / 2 - 0.2])).rotate([90, 0, 0]));
  return m.subtract(mouth(39, 16, 30).transform(f.m));
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#8c9196", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("elephant-stand", stand().rotate([-90, 0, 0])); save("../whole/elephant-stand", facing(stand())); checkStand("elephant-stand", STAND()); }
