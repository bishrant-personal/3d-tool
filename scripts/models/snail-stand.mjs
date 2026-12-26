// Snail Stand: the phone leans on the shell and the snail holds it with its neck.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { blend, carve, checkStand, clamp, ellipsoid, facing, field, frame, GAP, stick } from "./stand-kit.mjs";

const DEG = 66, SEAT = [-22.5, 34], GRAMS = 85, f = frame(SEAT, DEG), SHELL = [31, 54], RS = 43;
function shape(p) {
  const [x, y, z] = p, ay = Math.abs(y);
  // Shell: a thick disc with round shoulders and a spiral pressed into both sides.
  const dx = x - SHELL[0], dz = z - SHELL[1], r = Math.hypot(dx, dz), a = Math.atan2(dz, dx) / (2 * Math.PI);
  const wide = 31 - 0.012 * r * r * 0.6, turns = 13.5, k = r / turns - a, wave = Math.abs(k - Math.round(k)) * turns; // distance to the spiral line
  const groove = r < 41 ? 3.2 * clamp((41 - r) / 7) * clamp(1 - wave / 3.4) ** 2 * (3 - 2 * clamp(1 - wave / 3.4)) : 0;
  const q = [r - RS + 13, ay - wide + 13 + groove]; let d = 13 - Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0)) - Math.min(Math.max(...q), 0);
  // Foot: long and flat, with a tail that runs out behind.
  const t = clamp((x + 52) / 150), w = 31 * Math.sin(Math.PI * clamp(0.16 + t * 0.84)) ** 0.62 + 1, h = 17 - 9 * t;
  const foot = ellipsoid([x, y, z], [24, 0, 0], [76, 32, 19]);
  d = blend(d, foot, 16);
  // The neck splits in two, so a cable can come up in the middle. Each side ends in an eye.
  const u = f.at(4, 24.5), top = f.at(29, 29); 
  let neck = stick([x, ay, z], [-32, 19, 8], [u[0], 20, u[1]], 10, 8.2); neck = blend(neck, stick([x, ay, z], [-24, 20, 7], [-38, 20, 7], 13), 4); neck = blend(neck, stick([x, ay, z], [u[0], 20, u[1]], [top[0], 23, top[1]], 7.6, 3.6), 5);
  neck = blend(neck, ellipsoid([x, ay, z], [top[0] - 0.5, 23.4, top[1] + 3], [5.8, 5.8, 5.8]), 2);
  const sit = f.at(-10, 3.5); neck = blend(neck, stick([x, ay, z], [-20, 20, 8], [sit[0], 20, sit[1]], 11, 9.5), 6); // the shoulder the phone stands on
  d = blend(d, neck, 8);
  // Room for the phone, the plug below it and the cable out to the front.
  const P = [(x - SEAT[0]) * f.c + (z - SEAT[1]) * f.s, -(x - SEAT[0]) * f.s + (z - SEAT[1]) * f.c];
  const slot = Math.min(P[0], P[1], GAP - P[1]); d = carve(d, slot, 0.6);
  const way = Math.min(10.5 - ay, 8 - Math.abs(P[1] - 7.4)), out = Math.min(10.5 - ay, 9 - z, 6 - x + 10); // open below: the plug bends to the front
  d = carve(d, Math.min(way, 6 - P[0]), 1.5); d = carve(d, Math.min(10.5 - ay, 22 - z, -26 - x), 2);
  return d;
}
let made; export const stand = () => made ??= field(shape, [-75, -45, -2], [112, 45, 106], 1.15);
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#8fa685", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("snail-stand", facing(stand())); checkStand("snail-stand", STAND()); }
