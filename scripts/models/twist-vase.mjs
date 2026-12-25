// Twist vase: one solid form for spiral (vase) mode. The slicer makes it a single wall, so there is nothing to hollow out here.
import { loft, save } from "./kit.mjs";

const H = 190, PLEATS = 12, SEG = PLEATS * 30;
const fold = (a) => Math.asin(0.94 * Math.sin(a)) / Math.asin(0.94);
/** A smooth curve through the given heights (monotone cubic), so the outline has no flat spots. */
function curve(p) {
  const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  const m = p.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (z) => { let i = 0; while (i < n - 2 && z > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = (z - p[i][0]) / h, u = 1 - t; return p[i][1] * (1 + 2 * t) * u * u + m[i] * h * t * u * u + p[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u; };
}
// Belly low and heavy, neck at three quarters, a small open lip.
export const radius = curve([[0, 35], [22, 42], [55, 45.5], [98, 37], [138, 23], [163, 19.5], [H, 24.5]]);
const depth = curve([[0, 1.6], [30, 4.4], [65, 5.2], [110, 4], [155, 2], [H, 2.6]]);
const turn = (z) => 1.75 * (z / H + 0.09 * Math.sin(2 * Math.PI * z / H));
const rows = []; for (let i = 0; i <= 106; i++) { const z = H * i / 106; rows.push(Array.from({ length: SEG }, (_, j) => { const a = j / SEG * 2 * Math.PI + turn(z), r = radius(z) + depth(z) * fold(PLEATS * (a - turn(z))) - (z === 0 ? 0.4 : 0); return [r * Math.cos(a), r * Math.sin(a), z]; })); }
save("twist-vase", loft(rows));

// Will it stand? Weights in grams, heights in mm. It tips over the inside of the foot. Dried flowers: 30 g with their middle at 250 mm.
const foot = radius(0) - depth(0), vase = [Number(process.argv[2] ?? 42), 88], flowers = [30, 250];
for (const [name, parts] of [["empty", [vase]], ["with flowers", [vase, flowers]], ["with flowers and 250 g of sand", [vase, flowers, [250, 17]]]]) {
  const m = parts.reduce((s, p) => s + p[0], 0), h = parts.reduce((s, p) => s + p[0] * p[1], 0) / m;
  console.log(name, { centreHeight: Math.round(h), tipsAt_deg: Math.round(Math.atan(foot / h) * 180 / Math.PI), pushAtLipToTip_N: +(m / 1000 * 9.81 * foot / H).toFixed(2) });
}
console.log("opening at the neck, mm:", 2 * (Math.min(...rows.slice(80).map((r) => Math.min(...r.map((p) => Math.hypot(p[0], p[1]))))) - 0.6).toFixed(1));
