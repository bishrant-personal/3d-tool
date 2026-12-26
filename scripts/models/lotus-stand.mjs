// Lotus Stand: a lotus on its leaf. The tall petals at the back carry the phone, the short ones in front keep it from sliding.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save, loft } from "./kit.mjs";
import { across, checkStand, clamp, facing, frame, mouth, slot } from "./stand-kit.mjs";
import { prism, edge, smooth, pen } from "./soft.mjs";

const DEG = 66, SEAT = [-16, 34], GRAMS = 89, f = frame(SEAT, DEG), HEART = [-12, 0];
/** One petal: root at radius r and height z, long, wide, lean = degrees from upright at root and tip, turned to az. */
function petal(az, { r, z, long, wide, lean: [a, b], cup = 0.24, t = 2.6 }) {
  const N = 26, K = 14, rows = []; let x = r, h = z;
  for (let i = 0; i <= N; i++) {
    const s = i / N, an = (a + (b - a) * s) * Math.PI / 180, w = Math.max(0.5, wide / 2 * Math.sin(Math.PI * (0.17 + 0.83 * s) ** 1.25) ** 0.72), th = t * (1 - 0.45 * s);
    if (i) { x += Math.sin(an) * long / N; h += Math.cos(an) * long / N; }
    const pt = (v, o) => { const rise = cup * w * v * v, k = th * o; return [x - Math.cos(an) * (rise - k), v * w, h + Math.sin(an) * (rise - k) * 0.6]; };
    rows.push([...Array.from({ length: K + 1 }, (_, j) => pt(j / K * 2 - 1, 1)), ...Array.from({ length: K + 1 }, (_, j) => pt(1 - j / K * 2, 0))]);
  }
  const m = loft(rows); if (m.volume() < 0) throw new Error("petal is inside out"); return m.rotate([0, 0, az]).translate([HEART[0], HEART[1], 0]);
}
/** The leaf it floats on: a round pad with one notch and raised veins. */
function leaf() {
  const R = 62, pad = Array.from({ length: 240 }, (_, i) => { const a = (i / 240 * 2 - 1) * Math.PI, q = R * (1 - 0.92 * clamp(1 - Math.abs(a) / 0.2) ** 1.4) + 1.1 * Math.sin(a * 9); return [q * Math.cos(a), q * Math.sin(a)]; });
  const cs = smooth(new CrossSection([pad]).rotate(0), 1.5, 1.5), veins = CrossSection.union(Array.from({ length: 11 }, (_, i) => { const a = (180 + 360 / 11 * (i + 0.5)) * Math.PI / 180; return pen([[14 * Math.cos(a), 14 * Math.sin(a), 1.6], [54 * Math.cos(a), 54 * Math.sin(a), 0.6]], 24); }));
  return prism(cs, edge(4, 0.6, 1.4, 6)).add(veins.extrude(5.2)).translate([18, 0, 0]);
}
export function stand() {
  const heart = Manifold.revolve(new CrossSection([[[0, 0], [30, 0], [24, 7], [21, 16], [23, 27], [28, 35], [28, 42], [0, 42]]]), 128).translate([HEART[0], 0, 0]), P = [];
  for (const a of [0]) P.push(petal(a, { r: -6, z: 26, long: 96, wide: 56, lean: [24, 24], cup: 0.06, t: 4 }));
  for (const a of [-42, 42]) P.push(petal(a, { r: 9, z: 26, long: 80, wide: 46, lean: [30, 16], t: 3.2 }));
  for (const a of [-84, 84]) P.push(petal(a, { r: 19, z: 17, long: 30, wide: 36, lean: [56, 48] }));
  for (const a of [-141, 141, 180]) P.push(petal(a, { r: 18, z: 22, long: 41, wide: 34, lean: [38, 6] }));
  for (const a of [-21, 21, -63, 63, -108, 108, -159, 159]) P.push(petal(a, { r: 17, z: 9, long: Math.abs(a) > 50 && Math.abs(a) < 120 ? 33 : 40, wide: 32, lean: [50, 42] }));
  const m = Manifold.union([leaf(), heart, ...P]);
  const all = m.subtract(across(slot(f).extrude(300), 300)).subtract(mouth(41, 9, 30).transform(f.m)).subtract(Manifold.hull([Manifold.cube([70, 12, 9]).translate([-85, -6, 5.6]), Manifold.cube([70, 0.1, 15]).translate([-85, 0, 5.6])])).trimByPlane([0, 0, 1], 0);
  return all.decompose().sort((a, b) => b.volume() - a.volume())[0]; // without the crumbs where a petal was cut
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => { const m = stand(), [top, low] = m.splitByPlane([0, 0, 1], 5.3); return [["#e58aae", top], ["#3e9a56", low]]; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("lotus-stand", facing(stand())); checkStand("lotus-stand", STAND()); }
