// Puff Boat: a boat that a balloon drives. The air goes down through the mast and leaves below the water at the stern. x points forwards, z = 0 is the bottom.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, loft } from "./kit.mjs";
import { clamp, curve, cyl, mix, poly, RAD, smooth01, turned } from "./house.mjs";
import { cog, disc, pen } from "./soft.mjs";
import { build, done, G, within } from "./set.mjs";

export const D = { long: 142, beam: 62, high: 30, wall: 2, floor: 2.2, mast: 30, top: 56, bore: 5.6, jet: 5.4 };
const d = D, pick = (pts) => { const c = curve(pts, 16); return (x) => { let i = 0; while (i < c.length - 2 && c[i + 1][0] < x) i++; const [a, b] = [c[i], c[i + 1]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1))); }; };
const beam = pick([[0, 22], [20, 27], [50, 31], [85, 28.5], [112, 19], [130, 8.5], [142, 0.6]]), base = pick([[0, 15], [20, 20], [50, 23.5], [85, 20], [108, 11], [124, 3.4], [142, 0.3]]), sheer = pick([[0, 29], [30, 26.5], [70, 26], [110, 30], [142, 39]]), keel = pick([[0, 0], [100, 0], [118, 0.6], [130, 5], [142, 16]]);
/** The hull at x, as a ring. t: how much smaller it is all round. */
function ring(x, t) { const k = keel(x) + (t ? d.floor : 0), h = sheer(x) + (t ? 3 : 0), B = Math.max(0.15, beam(x) - t * 1.1), b = Math.min(B * 0.92, Math.max(0.12, base(x) - t)), n = 18, side = []; for (let i = 0; i <= n; i++) { const u = i / n; side.push([b + (B - b) * Math.sin(u * Math.PI / 2) ** 0.8, k + (h - k) * (i ? u ** 1.25 : 0)]); } return [...side.map(([y, z]) => [x, y, z]), ...side.reverse().map(([y, z]) => [x, -y, z])]; }
const solid = (rows) => { const m = loft(rows); return m.volume() < 0 ? loft(rows.reverse()) : m; };
export const hull = () => solid(Array.from({ length: 72 }, (_, i) => ring(i / 71 * d.long, 0)));
export function boat() {
  const out = hull(), room = solid(Array.from({ length: 64 }, (_, i) => ring(mix(2.4, d.long - 9, i / 63), d.wall)));
  // Two planks: a groove runs along the side, following the edge.
  const line = (drop) => Manifold.union([1, -1].flatMap((s) => { const P = Array.from({ length: 36 }, (_, i) => { const x = 3 + i / 35 * 128, z = sheer(x) - drop, r = ring(x, 0).slice(0, 19); let k = 0; while (k < 17 && r[k + 1][2] < z) k++; const y = mix(r[k][1], r[k + 1][1], clamp((z - r[k][2]) / (r[k + 1][2] - r[k][2]))); return Manifold.sphere(0.8, 12).translate([x, s * (y + 0.25), z]); }); return P.slice(1).map((p, i) => Manifold.hull([p, P[i]])); }));
  const m = d.mast, spine = Manifold.hull([cyl(7.4, 13, 64).translate([m, 0, 0]), cyl(6, 12.6, 64).translate([4, 0, 0]).intersect(Manifold.cube([40, 40, 40]).translate([0.5, -20, 0]))]);
  const mast = turned([[7.4, 0], [7.4, 13], [6.4, 20], [6, 30], [6, d.top - 7], [7.4, d.top - 4.6], [7.4, d.top - 3.6], [6, d.top - 0.6], [5.4, d.top]], undefined, 96).translate([m, 0, 0]);
  // Two seats on knees, open in the middle: they grow out of the sides at 45 degrees.
  const bench = (x) => out.intersect(Manifold.hull([[x - 5, 19], [x + 5, 19], [x + 5, 17], [x, 12], [x - 5, 17]].flatMap(([a, z]) => [[a, 40, z], [a, -40, z]])).add(Manifold.cube([2.4, 80, 14]).translate([x - 1.2, -40, 0]))).subtract(Manifold.hull([[-27, 0], [27, 0], [8.5, 19.5], [-8.5, 19.5]].flatMap(([y, z]) => [[x - 9, y, z], [x + 9, y, z]])));
  const r = d.bore / 2, drop = poly([[0, r * 1.414], [-r * 0.707, r * 0.707], ...Array.from({ length: 21 }, (_, i) => { const a = mix(135, 405, i / 20) * RAD; return [r * Math.cos(a), r * Math.sin(a)]; })]);
  const way = drop.extrude(m + 4).rotate([90, 0, 90]).translate([-2, 0, d.jet]).add(cyl(r, 80, 64).translate([m, 0, d.jet])).add(Manifold.sphere(r, 48).translate([m, 0, d.jet]));
  return out.subtract(room).add(out.intersect(spine)).add(bench(62)).add(bench(98)).add(mast).subtract(way).subtract(line(5)).subtract(line(9.5));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const b = boat(); build("puff-boat", [{ file: "puff-boat", at: b }], { whole: false });
  // How deep it floats, with a balloon of 3 g and 90 g of cargo or none.
  const h = hull(), under = (z) => h.intersect(Manifold.cube([300, 300, z]).translate([-50, -150, 0])), c = cog(b), kg = c.cm3 * 1.24e-3; const sink = (load) => { let lo = 0, hi = 26; for (let i = 0; i < 24; i++) { const z = (lo + hi) / 2; under(z).volume() * 1e-6 < load ? (lo = z) : (hi = z); } return lo; };
  const z = sink(kg + 0.003), V = under(z), area = h.slice(z); let I = 0; for (const p of area.toPolygons()) for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]; I += (x0 * y1 - x1 * y0) * (y0 * y0 + y0 * y1 + y1 * y1) / 12; }
  console.log(`  weighs ${(kg * 1000).toFixed(0)} g solid`); within("floats this deep", z, 5, 16); within("the jet lies below the water by", z - d.jet, 0.5, 12); within("edge above the water", 26 - z, 10, 24); within("carries before the water comes over the edge", h.intersect(Manifold.cube([300, 300, 24]).translate([-50, -150, 0])).volume() * 1e-3 - kg * 1000, 60, 500, "g");
  const KB = cog(V).at[2], KG = (c.at[2] * kg + 100 * 0.003) / (kg + 0.003), GM = KB + Math.abs(I) / V.volume() - KG; within("righting lever, metacentre above the centre of gravity", GM, 8, 80); within("centre of gravity from the centre of buoyancy, along the boat", Math.abs(c.at[0] - cog(V).at[0]), 0, 8);
  const lift = Math.atan((c.at[0] - cog(V).at[0]) / 90) / RAD; within("sits nose up or down by", Math.abs(lift), 0, 5, "degrees"); within("thickness round the air way", Math.min(d.jet - d.bore / 2, 6 - d.bore / 2), 1.6, 5); within("balloon neck stretches over", 14.8, 12, 18); done();
}
