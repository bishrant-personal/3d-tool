// Fin Wave: thirteen upright fins, each a little different, so a wave runs through them. Their front edges make the seat for the phone.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, smooth } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, poly } from "./stand-kit.mjs";

const N = 13, PITCH = 6.4, T = 2.6, DEG = 67, SEAT = [-24, 34], GRAMS = 174, f = frame(SEAT, DEG);
/** One fin, seen from the side. k runs from -1 to 1 across the stand. */
function fin(k) {
  const wave = Math.sin(k * Math.PI * 1.15 + 0.5), open = Math.abs(k) < 0.4, top = 84 + 9 * wave, swell = 10 * Math.sin(k * Math.PI * 1.15 - 0.9);
  const a = f.at(top, 0), low = 5, front = open ? [[...f.at(-34, 0)], [f.at(-34, 0)[0] - 3, low]] : [f.at(8 - 2.5 * wave, GAP), f.at(0, GAP), f.at(0, 0)];
  const nose = -52 - 5 * wave, lipTop = f.at(8 - 2.5 * wave, GAP);
  const lip = open ? [] : curve([[nose, 0], [nose - 1, 8], [nose + 4, 24], [lipTop[0] - 7.5, lipTop[1] - 3], [lipTop[0] - 3.5, lipTop[1] + 1], lipTop], 10);
  const back = curve([[a[0], a[1]], [a[0] + 5, a[1] + 1.5], [a[0] + 11 + swell * 0.4, a[1] - 9], [a[0] + 10 + swell * 0.8, 58], [a[0] + 20 + swell, 24], [82 + 4 * wave, 7], [86 + 4 * wave, 0]], 14);
  const p = open ? [[-50, 0], [-50, low], ...curve([[-33, low], [-25, low + 1], [f.at(-26, 0)[0] + 5, 14], f.at(-8, -3), f.at(4, 0)], 8), ...back] : [...lip, f.at(0, GAP), f.at(0, 0), ...back];
  return smooth(poly(p), 0, 1.1, 48).simplify(0.02);
}
export function stand() {
  const fins = Array.from({ length: N }, (_, i) => { const k = i / (N - 1) * 2 - 1; return across(prism(fin(k), edge(T, 0.5, 0.5, 1)), T).translate([0, k * (N - 1) / 2 * PITCH, 0]); });
  const L = (N - 1) * PITCH + T, base = Manifold.union([[-43, 5], [8, 7], [62, 7]].map(([x, h]) => across(prism(smooth(poly([[x - 9, 0], [x + 9, 0], [x + 5, h], [x - 5, h]]), 0, 1.5, 32), edge(L - 1, 0.5, 0.5, 1)), L - 1)));
  return Manifold.union([...fins, base]);
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#1e8c98", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("fin-wave-stand", facing(stand())); checkStand("fin-wave-stand", STAND()); }
