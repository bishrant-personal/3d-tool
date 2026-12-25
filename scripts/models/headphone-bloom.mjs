// Headphone bloom: one stem that twists out of a round foot and opens into a saddle. Printed standing up. x runs from ear to ear, y front to back.
import { pathToFileURL } from "node:url";
import { loft, save } from "./kit.mjs";
import { centre, ease } from "./music.mjs";

export const H = 244, FOOT = 62, N = 240, LOBES = 3;
const lerp = (a, b, t) => a + (b - a) * t;
/** Points of the profile, height and radius, joined by a smooth curve. */
const curve = (pts) => (z) => { let i = 0; while (i < pts.length - 2 && z > pts[i + 1][0]) i++; const m = (k) => (k <= 0 || k >= pts.length - 1 ? (k <= 0 ? (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]) : 0) : (pts[k + 1][1] - pts[k - 1][1]) / (pts[k + 1][0] - pts[k - 1][0])), [a, b] = [pts[i], pts[i + 1]], h = b[0] - a[0], t = (z - a[0]) / h; return (2 * t ** 3 - 3 * t * t + 1) * a[1] + (t ** 3 - 2 * t * t + t) * h * m(i) + (3 * t * t - 2 * t ** 3) * b[1] + (t ** 3 - t * t) * h * m(i + 1); };
const radius = curve([[0, FOOT], [5, 59], [14, 45], [28, 32], [50, 22.5], [90, 16], [130, 14.5], [165, 17], [195, 24], [H, 40]]);
/** Upper side of the saddle: falls away to both ears, and has a slight hollow from front to back. */
export const crown = (x, y) => H - 17 + 17 * Math.sqrt(Math.max(0, 1 - (x / 62) ** 2)) - 2.6 * (1 - Math.min(1, (y / 24) ** 2)) - 0.2;
export function stand() {
  const rows = [];
  for (let i = 0; i <= 122; i++) {
    const z = i / 122 * H, r = radius(z), wave = 0.13 * ease(4, 60, z) * (1 - ease(150, 215, z)), wide = ease(150, H, z), turn = 2.2 * Math.PI / LOBES * ease(0, H, z) * 1.6;
    rows.push(Array.from({ length: N }, (_, j) => { const a = j / N * 2 * Math.PI, q = r * (1 + wave * Math.cos(LOBES * (a - turn))); return [q * Math.cos(a) * lerp(1, 1.06, wide), q * Math.sin(a) * lerp(1, 0.66, wide), z]; }));
  }
  rows[0] = rows[0].map(([x, y]) => [x * 0.985, y * 0.985, 0]); rows.splice(1, 0, rows[0].map(([x, y]) => [x / 0.985, y / 0.985, 0.9]));
  // Towards the top every row bends until it lies along the crown, then a round edge and rows that close the saddle.
  const E = 5, rim = rows.at(-1).map(([x, y]) => [x, y]), size = Math.min(...rim.map((p) => Math.hypot(...p)));
  for (const row of rows) for (const p of row) if (p[2] > 150) { const t = (p[2] - 150) / (H - 150); p[2] += (crown(p[0], p[1]) - E - H) * t * t * (3 - 2 * t); }
  const inset = (d) => rim.map(([x, y]) => { const l = Math.hypot(x, y); return [x * (1 - d / l), y * (1 - d / l)]; });
  for (let i = 1; i <= 8; i++) { const a = i / 8 * Math.PI / 2; rows.push(inset(E * (1 - Math.cos(a))).map(([x, y]) => [x, y, crown(x, y) - E * (1 - Math.sin(a))])); }
  for (let k = 0.93; k > 0.02; k -= 0.07) rows.push(inset(E).map(([x, y]) => [x * k, y * k, crown(x * k, y * k)]));
  return loft(rows).simplify(0.025);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const s = stand(); save("headphone-bloom", s);
  const c = centre(s), own = 0.22, hp = 0.35; let worst = 0;
  for (let z = 1; z < 226; z++) worst = Math.max(worst, (radius(z + 1) - radius(z)) * 1.06);
  const zc = (own * c[2] + hp * 175) / (own + hp);
  console.log({ centre: c, steepestFlare_deg: +(Math.atan(worst) * 57.3).toFixed(0), tipsAt_deg: +(Math.atan(FOOT / zc) * 57.3).toFixed(0), sidePushAtTop_N: +((own + hp) * 9.81 * FOOT / H).toFixed(2), waist_mm2: +s.slice(130).area().toFixed(0), waistStressAt20N_MPa: +(20 * (H - 130) / (Math.PI * 13 ** 3 / 4)).toFixed(2) });
}
