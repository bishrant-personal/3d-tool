// Harbour: a low desk tray shaped by waves. Two troughs hold pens, the phone stands behind them at the quay.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, smooth, rect } from "./soft.mjs";
import { across, blend, checkStand, clamp, facing, field, frame, GAP, mouth, slot } from "./stand-kit.mjs";

const DEG = 65, SEAT = [16, 28.5], GRAMS = 133, f = frame(SEAT, DEG), LY = 98;
/** Troughs: middle x and z, radius. */
const TROUGH = [[-51, 17, 10.5], [-24, 21, 12.5]];
export function stand() {
  const body = ([x, y, z]) => {
    const e = Math.abs(y) / LY, dx = x - SEAT[0], dz = z - SEAT[1], u = dx * f.c + dz * f.s, n = -dx * f.s + dz * f.c;
    // The plan is a long pebble; the top is a swell that rises to the quay.
    const plan = 1 - (Math.abs((x - 4) / 72) ** 3.2 + e ** 5) ** (1 / 3.4), edgeD = plan * 60;
    const top = 13 + 4.5 * Math.sin((x + 62) / 27 * Math.PI * 0.5) ** 2 + 23.5 * clamp((x + 14) / 24) ** 2 * (3 - 2 * clamp((x + 14) / 24));
    const h0 = Math.min(top, 41) - 27 * clamp((x - 26) / 30) ** 2 * (3 - 2 * clamp((x - 26) / 30)); let d = 4 - Math.hypot(Math.max(4 - edgeD, 0), Math.max(4 - (h0 - z), 0)) + Math.max(0, Math.min(edgeD, h0 - z) - 4);
    // The sail behind the phone: highest in the middle.
    const high = 61 - 26 * Math.abs(y / 82) ** 2.6, sail = Math.min(-n, n + 11 - 0.07 * u, high - u, u + 30), side = 82 - Math.abs(y);
    const s = 2.5 - Math.hypot(Math.max(2.5 - Math.min(-n, n + 11 - 0.07 * u), 0), Math.max(2.5 - Math.min(high - u, side), 0)); d = blend(d, Math.min(s, u + 30), 7);
    for (const [cx, cz, r] of TROUGH) { const t = Math.max(0, Math.abs(y) - 78 + (cx < -40 ? 8 : 0)); const h = r - Math.hypot(x - cx, t, z - cz); d = -blend(-d, h, 2.2); }
    return d;
  };
  let m = field(body, [-76, -104, -2], [84, 104, 92], 1.4, 0.03);
  m = m.subtract(across(slot(f).extrude(300), 300));
  const cable = Manifold.hull([Manifold.cylinder(120, 4.5, 4.5, 48), Manifold.cylinder(120, 0.5, 0.5, 48).translate([0, 5.5, 0])]).rotate([90, 0, 90]).translate([f.at(-16, 7)[0] - 4, 0, 4]);
  return m.subtract(mouth(41, 8, 33).transform(f.m)).subtract(cable).subtract(Manifold.cube([120, 9, 4]).translate([f.at(-16, 7)[0] - 4, -4.5, -0.1])).decompose().sort((a, b) => b.volume() - a.volume())[0];
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#2f7f86", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const m = stand(); save("harbour-stand", facing(m)); checkStand("harbour-stand", STAND()); }
