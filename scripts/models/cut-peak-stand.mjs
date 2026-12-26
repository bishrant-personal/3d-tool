// Cut Peak: a fishtail mountain, drawn from ridge lines, sliced clean where the phone lies. The foothills hold its lower edge.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { checkStand, clamp, facing, field, frame, GAP, mouth } from "./stand-kit.mjs";

const DEG = 66, SEAT = [-32, 35], GRAMS = 120, f = frame(SEAT, DEG);
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = (t) => t * t * (3 - 2 * t), m = (a, b, t) => a + (b - a) * t; return m(m(hash(i, j), hash(i + 1, j), s(u)), m(hash(i, j + 1), hash(i + 1, j + 1), s(u)), s(v)); };
/** Sharp ridges at three sizes. */
const ridges = (x, y) => { let h = 0, a = 1, k = 0.042; for (let o = 0; o < 2; o++) { h += a * (1 - Math.abs(2 * noise(x * k + 7.3 * o, y * k + 3.1 * o) - 1)); a *= 0.45; k *= 2.1; } return h / 1.45; };
// Summits with the ridges that run down from them: [x, y, height], then the ends of its ridges.
const PEAKS = [[[8, -7, 128], [[-10, -30, 74], [62, -20, 8], [30, 6, 70]]], [[13, 9, 122], [[6, 34, 78], [66, 24, 8], [30, 6, 70]]], [[2, -34, 88], [[-22, -44, 30], [40, -48, 8]]], [[0, 35, 92], [[-20, 46, 30], [44, 50, 8]]], [[-50, -27, 46], [[-52, 0, 30], [-26, -50, 26]]], [[-51, 26, 49], [[-52, 0, 30], [-28, 48, 26]]]];
function height(x, y) {
  let h = 0; const n = ridges(x + 40, y + 60) - 0.55;
  for (const [[px, py, pz], ends] of PEAKS) for (const [ex, ey, ez] of ends) { const dx = ex - px, dy = ey - py, l = dx * dx + dy * dy, t = clamp(((x - px) * dx + (y - py) * dy) / l), d = Math.hypot(x - px - dx * t, y - py - dy * t), top = pz + (ez - pz) * t ** 0.85; h = Math.max(h, top - d * (1.5 + 0.55 * n) - 3.5 * n * clamp(d / 10)); }
  return h;
}
const edge = (x, y) => 1 - Math.max(Math.hypot((x - 5) / 72, y / 58), 0); // the block it is cut from: an oval
let made; export function stand() {
  if (made) return made;
  const m = field(([x, y, z]) => { const P = [(x - SEAT[0]) * f.c + (z - SEAT[1]) * f.s, -(x - SEAT[0]) * f.s + (z - SEAT[1]) * f.c], h = clamp(height(x, y), 12, P[1] > 4 ? 49 - 0.5 * Math.abs(x + 53) : 999);
    return Math.min((h - z) * 0.45, edge(x, y) * 50, -Math.min(P[0], P[1], GAP - P[1]), z + 1); }, [-72, -62, -2], [82, 62, 134], 1.2, 0.05);
  return made = m.subtract(mouth(41, 12, 60).transform(f.m)).decompose().sort((a, b) => b.volume() - a.volume())[0];
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => { const [snow, rest] = stand().splitByPlane([0, 0, 1], 84), [rock, low] = rest.splitByPlane([0, 0, 1], 34); return [["#f7f7f4", snow], ["#8c9196", rock], ["#4c555d", low]]; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("cut-peak-stand", facing(stand())); checkStand("cut-peak-stand", STAND()); }
