// Follow focus gear for a photo lens: module 0.8 teeth outside, bent springs inside like the blades of an iris. Printed flat, so teeth and springs are whole layers.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { CrossSection, cyl, disc, hits, poly, smooth, soft } from "./camera.mjs";

const M = 0.8, ALPHA = 20 * Math.PI / 180, BLADES = 18, THIN = 1.1, SWEEP = 31 * Math.PI / 180;
export const FACE = 11, SIZES = [[60, 65, 98], [66, 71, 106], [72, 77, 114], [78, 83, 122]]; // lens from, to, teeth
/** One standard involute gear, with 0.1 mm of play for the printed teeth. */
export function gear(n) {
  const r = M * n / 2, rb = r * Math.cos(ALPHA), ra = r + M, rf = r - 1.25 * M, inv = (a) => Math.tan(a) - a, half = Math.PI / 2 / n - 0.05 / r + inv(ALPHA), pts = [];
  for (let i = 0; i < n; i++) {
    const c = i / n * 2 * Math.PI, side = []; const lo = Math.max(rb, rf + 0.15);
    for (let k = 0; k <= 5; k++) { const q = lo + (ra - 0.05 - lo) * k / 5; side.push([q, half - inv(Math.acos(Math.min(1, rb / q)))]); }
    const at = (q, a) => [q * Math.cos(c + a), q * Math.sin(c + a)];
    pts.push(at(rf, -Math.PI / n + 0.0001), at(rf, -side[0][1] - 0.15 / rf), ...side.map(([q, a]) => at(q, -a)), ...[...side].reverse().map(([q, a]) => at(q, a)), at(rf, side[0][1] + 0.15 / rf));
  }
  return poly(pts);
}
export function ring([from, , n]) {
  const root = M * n / 2 - 1.25 * M, inner = root - 1.8, tip = from / 2 - 1.1, blades = [];
  // Each blade leaves the ring gently and ends in a round pad that touches the lens.
  for (let b = 0; b < BLADES; b++) {
    const a0 = b / BLADES * 2 * Math.PI, line = Array.from({ length: 25 }, (_, i) => { const t = i / 24, q = (inner + 0.6) + (tip + 1 - inner - 0.6) * t ** 1.25, a = a0 + SWEEP * t; return [q * Math.cos(a), q * Math.sin(a)]; });
    for (let i = 0; i < 24; i++) blades.push(CrossSection.hull([disc(THIN / 2, 24).translate(line[i]), disc(THIN / 2, 24).translate(line[i + 1])]));
    blades.push(disc(1, 48).translate(line[24]));
  }
  const teeth = soft(gear(n).subtract(disc(inner, 288)), FACE, { top: 0.5, bottom: 0.5, round: false, simplify: 0.002 });
  const springs = soft(smooth(CrossSection.union(blades).add(disc(inner + 1, 288).subtract(disc(inner, 288))), 0.5, 0.3), FACE, { top: 0.4, bottom: 0.4, round: false, simplify: 0.01 });
  return teeth.add(springs);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const all = SIZES.map((s) => ring(s));
  SIZES.forEach(([from, to, n], i) => {
    save(`lens-gear-ring-${from}`, all[i].simplify(0.008));
    let free = from - 4; while (hits(all[i], cyl(free / 2 + 0.05, 30, 256)) < 0.01) free += 0.1;
    const inner = M * n / 2 - M * 1.25 - 1.8, l = Math.hypot(inner - from / 2, SWEEP * (inner + from / 2) / 2), d = (to - free) / 2, I = FACE * THIN ** 3 / 12, F = 3 * 1900 * I * d / l ** 3, f0 = F * ((from - free) / 2) / d;
    console.log({ lens: [from, to], teeth: n, outside: M * n + 2 * M, freeInside_mm: +free.toFixed(1), blade_mm: +l.toFixed(1), strain_percent: +(150 * THIN * d / l ** 2).toFixed(2), pressPerBlade_N: [+f0.toFixed(1), +F.toFixed(1)], turnsWithout_slip_Nm: [f0, F].map((x) => +(x * BLADES * 0.25 * from / 2000).toFixed(2)), roomBehind_mm: +(inner - to / 2).toFixed(1) });
  });
  // The drive gear of a follow focus, 40 teeth, in mesh.
  const n = SIZES[2][2], drive = gear(40).extrude(8).rotate([0, 0, 360 / 40 / 2]).translate([M * (n + 40) / 2, 0, 1]);
  console.log({ mesh_mm3: hits(all[2], drive) });
  save("../whole/lens-gear-ring", all[2].simplify(0.02));
}
