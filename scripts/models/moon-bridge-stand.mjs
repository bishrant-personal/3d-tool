// Moon Bridge: a ring drawn in one brush stroke, resting on an arched bridge. The phone lies across the middle of the moon.
// Side view [x to the back, z up], printed lying on its side, so every bend runs along the layers.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { prism, edge, pen, smooth } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, mouth, poly, slot } from "./stand-kit.mjs";

const W = 60, DEG = 66, SEAT = [-26, 38], GRAMS = 76, R = 32, f = frame(SEAT, DEG), LOW = f.at(-4.6, 0), C = [LOW[0] + R * f.c, LOW[1] + R * f.s];
export function side() {
  const n = 110, a0 = DEG + 180, a1 = 360 + DEG - 4.2, w = (t) => 5 - 2.6 * t ** 1.3; // the brush gets lighter on its way round
  const moon = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, a = (a0 + (a1 - a0) * t) * Math.PI / 180; return [C[0] + R * Math.cos(a), C[1] + R * Math.sin(a), w(t)]; });
  const start = curve([[...f.at(10, GAP + 3.6), 2.4], [...f.at(1.5, GAP + 3.4), 3.2], [...f.at(-4.2, GAP - 1), 4], [...f.at(-4.6, 7), 4.5], [...LOW, 4.6]], 14);
  const arch = (x, k) => 21.5 * (1 - ((x - 9) / 56) ** 2) - k, X = (i) => -47 + i * 112 / 60;
  const deck = Array.from({ length: 61 }, (_, i) => { const x = X(i), t = Math.abs(x - 9) / 56; return [x, Math.max(2.6, arch(x, 3)), 3.6 - 0.8 * t]; });
  const posts = pen([[C[0] - 1, C[1] - R, 4.6], [C[0] + 3, 21.5 - 3, 3.8]], 48);
  let s = pen(start, 64).add(pen(moon, 64)).add(pen(deck, 64)).add(posts);
  s = smooth(s, 4, 0, 96).intersect(poly([[-200, 0], [200, 0], [200, 200], [-200, 200]]));
  return s.add(pen(moon.slice(-3), 64)).subtract(slot(f));
}
export function stand() {
  const m = across(prism(smooth(side(), 0, 0.7, 64), edge(W, 0.8, 0.8, 1)), W);
  return m.subtract(mouth(41, 16, 31).transform(f.m)); // the way for the plug
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#1f3a78", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("moon-bridge-stand", stand().rotate([-90, 0, 0])); save("../whole/moon-bridge-stand", facing(stand())); checkStand("moon-bridge-stand", STAND()); }
