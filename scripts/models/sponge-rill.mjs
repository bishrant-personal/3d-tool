// Sponge Rill: a sloped tray on the edge of the sink. Long ribs carry the sponge, and the water runs between them over a lip into the sink. y = 0 is the sink side, y grows to the wall.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, loft } from "./kit.mjs";
import { poly, RAD, tip } from "./house.mjs";
import { prism } from "./soft.mjs";
import { build, done, within } from "./set.mjs";

export const D = { w: 128, deep: 84, slope: 6, front: 11, lip: 12, wall: 9, rib: 3.2 };
const d = D, floorAt = (y) => d.front + (y + d.lip) * Math.tan(d.slope * RAD);
/** Round corners at the back, nearly square ones at the lip. grow makes it bigger all round. */
const plan = (grow = 0) => { const h = d.w / 2 + grow, y1 = d.deep + grow, y0 = -d.lip - (grow < 0 ? 20 : 0), R = 24 + grow, q = [], r = grow < 0 ? 0.5 : 5; for (const [cx, cy, a0, k] of [[h - R, y1 - R, 0, R], [-h + R, y1 - R, 90, R], [-h + r, y0 + r, 180, r], [h - r, y0 + r, 270, r]]) for (let i = 0; i <= 24; i++) { const a = (a0 + i * 3.75) * RAD; q.push([cx + k * Math.cos(a), cy + k * Math.sin(a)]); } return poly(q); };
export function tray() {
  // Taller to the back, with fine reeds round its sides. The walls run out into the lip.
  const top = (y) => floorAt(y) + 0.01 + d.wall * Math.min(1, Math.max(0, (y + d.lip) / 34)) ** 1.6 * (1 - 0.25 * Math.min(1, Math.max(0, (y + d.lip) / 34)));
  let m = prism(reeded(plan()), [[0, 0.8], [0.8, 0], [60, 0]]).intersect(side(top)).subtract(plan(-4.5).extrude(80).intersect(side(() => 79, floorAt)));
  // The lip hangs over the sink. Below it slopes at 45 degrees, so it prints without support and drops fall off its edge.
  const F = floorAt(-d.lip) - 1.6; m = m.subtract(side((y) => y < -d.lip + F ? F - (y + d.lip) : -0.5, () => -1));
  const ribs = Array.from({ length: 11 }, (_, i) => { const x = (i - 5) * 9.6, y0 = 9 + 7 * Math.abs(i - 5) ** 1.3 / 5, y1 = d.deep - 9 - (Math.abs(i - 5) > 4 ? 5 : 0);
    return Manifold.hull([[y0 - 5, 0], [y0 + 3, d.rib], [y1, d.rib + 0.6], [y1 + 2, 0]].flatMap(([y, h]) => [-1, 1].flatMap((s) => [[x + s * (h ? 0.9 : 1.7), y, floorAt(y) + h], [x + s * 1.7, y, floorAt(y) - 1.5]]))); });
  m = Manifold.union([m, ...ribs]);
  // Lighter from below: three deep pockets with pointed roofs.
  const pocket = [-1, 0, 1].map((k) => { const w = 32, y0 = 14, y1 = d.deep - 10, z = floorAt(y0) - 2.6, h = (w / 2); return Manifold.hull([[y0, 0], [y1, 0]].flatMap(([y]) => [[k * 37 - w / 2, y, -1], [k * 37 + w / 2, y, -1]]).concat([[k * 37 - 6, y0 + 3, z - 1], [k * 37 + 6, y0 + 3, z - 1], [k * 37 - 6, y1 - 8, floorAt(y1 - 8) - 3], [k * 37 + 6, y1 - 8, floorAt(y1 - 8) - 3]])); });
  return m.subtract(Manifold.union(pocket));
}
/** An outline with reeds on the sides and the back; the lip stays plain. */
function reeded(cs) { const q = cs.toPolygons()[0], out = [], per = q.reduce((s, a, i) => s + Math.hypot(a[0] - q[(i + 1) % q.length][0], a[1] - q[(i + 1) % q.length][1]), 0), N = Math.round(per / 4.4); let l = 0;
  q.forEach((a, i) => { const b = q[(i + 1) % q.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / 0.45)), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L; for (let j = 0; j < k; j++) { const t = j / k, y = a[1] + (b[1] - a[1]) * t, deep = Math.min(1, Math.max(0, (y - 6) / 14)) * 0.9 * (1 - Math.abs(Math.cos(Math.PI * N * (l + L * t) / per))); out.push([a[0] + (b[0] - a[0]) * t - nx * deep, y - ny * deep]); } l += L; });
  return new CrossSection([out]); }
/** Everything between two heights that change with y. */
function side(top, low = () => 0) { const f = typeof low === "function" ? low : () => low, Y = Array.from({ length: 241 }, (_, i) => -40 + i * 0.6), p = [...Y.map((y) => [y, f(y)]), ...[...Y].reverse().map((y) => [y, top(y)])]; return new CrossSection([p]).extrude(300).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -150, 0, 0, 1]); }
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const t = tray(); build("sponge-rill", [{ file: "sponge-rill", at: t }], { whole: false });
  within("slope to the sink", d.slope, 4, 8, "degrees"); within("sponges and brushes up to", d.w - 9, 100, 130); within("tips over at, wet sponge 120 g at the front", tip(t, { density: 0.7, loads: [[0.12, 0, 20, 30]] }).degrees, 10, 90, "degrees");
  // The lowest point the water passes is the edge of the lip: every cut along the slope falls towards y = 0.
  let last = Infinity, ok = true; for (let y = d.deep - 6; y >= -d.lip + 0.5; y -= 1) { const z = t.intersect(Manifold.cube([0.4, 0.2, 60]).translate([4.6, y, floorAt(y) - 2])).boundingBox().max[2]; if (z > last + 0.01) ok = false; last = z; } within("the floor falls all the way to the lip", ok ? 1 : 0, 1, 1, ""); done();
}
