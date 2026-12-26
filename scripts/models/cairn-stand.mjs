// Cairn Stand: a pile of balanced stones behind the phone and two pebbles in front of it, all on one flat river stone.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { blend, carve, checkStand, ellipsoid, facing, field, frame, GAP, mouth } from "./stand-kit.mjs";

const DEG = 67, SEAT = [-24, 34], GRAMS = 77, f = frame(SEAT, DEG);
/** A river stone: an oval that is squarer than an egg, tilted a little. r = half sizes. */
const stone = (p, c, r, turn = 0, tilt = 0) => { const ct = Math.cos(turn), st = Math.sin(turn), x0 = p[0] - c[0], y0 = p[1] - c[1], z0 = p[2] - c[2], x1 = x0 * ct + y0 * st, y = -x0 * st + y0 * ct, ca = Math.cos(tilt), sa = Math.sin(tilt), x = x1 * ca + z0 * sa, z = -x1 * sa + z0 * ca, q = (Math.abs(x / r[0]) ** 2.6 + Math.abs(y / r[1]) ** 2.6 + (z / r[2]) ** 2) ** 0.42; return (1 - q) * Math.min(...r) * 0.92; };
function shape(p) {
  const [x, y, z] = p, ay = Math.abs(y); let d = stone(p, [6, 0, 9], [68, 45, 15], 0.04);
  const P = (q) => [(q[0] - SEAT[0]) * f.c + (q[2] - SEAT[1]) * f.s, -(q[0] - SEAT[0]) * f.s + (q[2] - SEAT[1]) * f.c];
  // Two stones carry the phone, with a gap for the cable between them.
  let feet = Math.max(stone([x, ay, z], [-27, 25, 23], [18, 14.5, 14], 0.15)); d = blend(d, feet, 3.5);
  const pile = [stone(p, [4, 1, 32], [30, 34, 14.5], -0.2, 0.05), stone(p, [10, -1, 56], [26, 29, 13], 0.3, -0.05), stone(p, [14.5, 2, 78], [21, 23.5, 11.5], -0.4, 0.06), stone(p, [16.5, 0, 97], [15, 17, 9.5], 0.5, -0.04)];
  for (const s of pile) d = blend(d, s, 5.5);
  const front = Math.max(stone([x, ay, z], [f.at(6, GAP + 7)[0], 25, f.at(6, GAP + 7)[1]], [8.5, 11, 10], 0.2)); d = blend(d, front, 2.5);
  const u = P(p); return carve(d, Math.min(u[0], u[1], GAP - u[1]), 0.5);
}
let made; export const stand = () => made ??= field(shape, [-68, -50, -2], [84, 50, 112], 1.3).subtract(mouth(20, 9, 36).transform(f.m)).decompose().sort((a, b) => b.volume() - a.volume())[0];
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#c9cdd0", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("cairn-stand", facing(stand())); checkStand("cairn-stand", STAND()); }
