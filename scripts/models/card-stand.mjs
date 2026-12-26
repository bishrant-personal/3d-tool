// Card Stand: a bank card of 85.6 x 54 x 3 mm that comes apart along a wave into two feet, which slot into each other as a cross.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, rect, smooth } from "./soft.mjs";
import { across, checkStand, facing, frame, GAP, poly, slot as roomFor } from "./stand-kit.mjs";

const T = 3, L = 85.6, H = 54, DEG = 64, YAW = 24, PLAY = 0.15, CROSS = 66; // where the feet cross, from the front
/** One foot from the side: standing on its long edge, the phone's notch in front. */
const F = frame([13.5, 6.5], DEG);
function profile() {
  const back = F.at(27, 0), wide = GAP / Math.cos(YAW * Math.PI / 180);
  const p = poly([[0, 0], [L, 0], [L, 7], [L - 3, 11.5], [58, 14.5], [44, 21.5], [back[0] + 9, back[1] + 1.2], [back[0] + 2.5, back[1] + 2.2], [back[0], back[1]], F.at(0, 0), F.at(0, wide), F.at(7.5, wide), [0, F.at(9.5, wide)[1]]]);
  return smooth(p, 0.8, 2.2, 64).subtract(rect(26, 1.6, 0.79).translate([44, 0])); // stands on its two ends
}
// The slot is slanted, because the feet cross at 48 degrees and not at 90.
const skew = 2 * YAW * Math.PI / 180, wideSlot = (up) => { const k = (T / Math.sin(skew) + T / Math.tan(skew)) / 2 + PLAY; return poly([[CROSS - k, up ? 5.4 : -1], [CROSS + k, up ? 5.4 : -1], [CROSS + k, up ? 30 : 5.6], [CROSS - k, up ? 30 : 5.6]]); };
const C = Math.cos(YAW * Math.PI / 180), SEAT = [CROSS - (CROSS - F.seat[0]) * C, F.seat[1]], ANGLE = Math.atan(Math.tan(DEG * Math.PI / 180) / C) * 180 / Math.PI;
const up = (m, s) => m.translate([-CROSS, 0, -T / 2]).rotate([90, 0, 0]).rotate([0, 0, s * YAW]).translate([CROSS, 0, 0]);
/** Cut where the phone really stands, across both feet, so each notch is slanted by itself. */
export const foot = (high) => { const s = high ? 1 : -1, room = across(roomFor(frame(SEAT, ANGLE)).extrude(200), 200).translate([-CROSS, 0, 0]).rotate([0, 0, -s * YAW]).rotate([-90, 0, 0]).translate([CROSS, 0, T / 2]); return prism(profile(), edge(T, 0.4, 0.4, 1)).subtract(wideSlot(high).extrude(T + 2).translate([0, 0, -1])).subtract(room); };
/** Both feet as one card, held by four thin bridges that snap. */
export function card() {
  const a = foot(true).translate([-L / 2, -H / 2, 0]), b = foot(false).rotate([0, 0, 180]).translate([L / 2, H / 2, 0]);
  const tab = (x) => Manifold.cube([1.2, 24, 0.6]).translate([x, -12, 0]);
  return { a, b, whole: Manifold.union([a, b, ...[-21, -14, 13, 20].map(tab)]) };
}
export const pieces = () => [up(foot(true), 1), up(foot(false), -1)];
export const STAND = () => ({ solid: Manifold.union(pieces()), seat: SEAT, deg: ANGLE, grams: 7, low: 0.15 });
export const assembled = () => pieces().map((m, i) => [["#c8312e", "#f7f7f4"][i], m]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { a, b, whole } = card(); save("card-stand", whole); console.log("card overlap", a.intersect(b).volume(), "gap", a.minGap(b, 5), a.boundingBox(), b.boundingBox()); const p = pieces(); console.log("cross overlap", p[0].intersect(p[1]).volume()); save("../whole/card-stand", facing(Manifold.union(p))); checkStand("card-stand", STAND());
}
