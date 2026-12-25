// Gear bearing fidget: herringbone planetary set (sun, 6 planets, ring) that prints as one, already meshed.
// Every flank is a true involute. An involute moved inwards is the same involute turned a little, so the print gap is exact all along the tooth.
import { pathToFileURL } from "node:url";
import { Manifold, loft, save } from "./kit.mjs";

const N = 6, ZS = 17, ZP = 10, ZR = ZS + 2 * ZP, M = 1.5, PA = 25 * Math.PI / 180, HELIX = Math.tan(30 * Math.PI / 180), H = 15, TAU = 2 * Math.PI;
export const GAP = 0.42; // smallest distance between flanks
const inv = (a) => Math.tan(a) - a, rp = (z) => M * z / 2, HB = Math.atan(HELIX * Math.cos(PA)), OFF = GAP / 2 / Math.cos(HB) + 0.004, CH = 0.4, SL = 7;
if ((ZS + ZR) % N) throw new Error("the planets would not fit evenly");
/** One closed ring of a gear with every face moved in by `off` (out when negative). */
function profile(z, tip, root, off, turn, fillet) {
  const rb = rp(z) * Math.cos(PA), ra = tip - off, rf = root - off, half = Math.PI / (2 * z) + inv(PA) - off / rb, pts = [], side = [];
  const at = (r) => half - (r > rb ? inv(Math.acos(rb / r)) : 0), low = Math.max(rb, rf);
  if (fillet && rf < rb) { const c = rf + fillet, th = half + Math.asin(fillet / c), k = 4, a0 = Math.PI, a1 = Math.PI / 2 + Math.asin(fillet / c); for (let i = 0; i <= k; i++) { const a = a0 + (a1 - a0) * i / k, x = c + fillet * Math.cos(a), y = -fillet * Math.sin(a); side.push([Math.hypot(x, y), th + Math.atan2(y, x)]); } }
  for (let i = 0; i <= 8; i++) { const r = low + (ra - low) * (i / 8) ** 1.3; side.push([r, at(r)]); }
  for (let t = 0; t < z; t++) {
    const m = t * TAU / z + turn; for (const [r, a] of side) pts.push([r, m - a]);
    const e = side.at(-1)[1]; for (const k of [-0.4, 0, 0.4]) pts.push([ra, m + e * k]);
    for (const [r, a] of [...side].reverse()) pts.push([r, m + a]);
    const s = side[0][1]; pts.push([side[0][0], m + Math.PI / z]); void s;
  }
  return pts.map(([r, a]) => [r * Math.cos(a), r * Math.sin(a)]);
}
/** Heights of the slices, how much of the chamfer is left there, and how far the V of the teeth has turned (mm along the pitch circle). */
const levels = [0, CH, ...Array.from({ length: 2 * SL - 1 }, (_, i) => H * (i + 1) / (2 * SL)), H - CH, H].map((z) => ({ z, ch: Math.max(0, CH - z, z - H + CH), v: HELIX * (H / 2 - Math.abs(z - H / 2)) }));
const gear = (z, tip, root, sign, hand, turn, fillet) => loft(levels.map((l) => profile(z, tip, root, sign * (OFF + l.ch), turn + hand * l.v / rp(z), fillet).map((p) => [...p, l.z])));
const cone = (r0, r1, h, z, n = 96) => Manifold.cylinder(h, r0, r1, n).translate([0, 0, z]);
/** A hole with eased edges; n = 6 for a hexagon given by its corner radius. */
const hole = (r, c, n = 96) => Manifold.cylinder(H + 2, r, r, n).translate([0, 0, -1]).add(cone(r + c + 0.01, r, c, -0.01, n)).add(cone(r, r + c + 0.01, c, H - c + 0.01, n));

const A = rp(ZS) + rp(ZP), HEX = 6.6 / Math.sqrt(3);
export function parts(turn = 0) {
  const sun = gear(ZS, rp(ZS) + 0.9 * M, rp(ZS) - 1.05 * M, 1, 1, turn, 0.45).subtract(hole(HEX, 0.6, 6)).subtract(cone(6.2, 8.41, 1.3, H - 1.29)), planets = []; let ring;
  for (let k = 0; k < N; k++) {
    const f = k * TAU / N, u = (f - turn) * ZS / TAU, th = f + Math.PI - (0.5 - u) * TAU / ZP;
    planets.push(gear(ZP, rp(ZP) + 0.9 * M, rp(ZP) - 1.05 * M, 1, -1, th, 0.45).subtract(hole(2.6, 0.7)).translate([A * Math.cos(f), A * Math.sin(f), 0]));
    if (!k) {
      const tr = f - (f - th) * ZP / ZR, n = 296, inner = gear(ZR, rp(ZR) + 1.05 * M, rp(ZR) - 0.9 * M, -1, -1, tr, 0);
      const outer = loft([0, 0.8, 1.6, ...Array.from({ length: 9 }, (_, i) => 1.6 + (H - 3.2) * (i + 1) / 10), H - 1.6, H - 0.8, H].map((z) => Array.from({ length: n }, (_, j) => {
        const e = Math.max(0, 1.6 - z, z - H + 1.6), v = HELIX * (H / 2 - Math.abs(z - H / 2)) / rp(ZR), a = j * TAU / n + tr - v, w = Math.cos(ZR * (a - tr + v)), r = 33.1 + 0.65 * w * (1 - 0.6 * e / 1.6) - e * 0.8;
        return [r * Math.cos(a), r * Math.sin(a), z]; })));
      ring = outer.subtract(inner);
    }
  }
  return { sun, planets, ring };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const { sun, planets, ring } = parts(0.05); save("gear-bearing", Manifold.union([sun, ...planets, ring])); }
