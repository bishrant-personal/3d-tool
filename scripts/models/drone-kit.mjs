// What the drones share: simple shapes, weight and balance, the stiffness of an arm measured on the model itself, and the check that nothing touches.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CrossSection, Manifold } from "./kit.mjs";

export const D = Math.PI / 180, G = 0.00981; // newton per gram
/** Printed PETG, flat on the plate and across its layers. Stiffness and strength from the maker's sheet for PETG HF: eu.store.bambulab.com/en-ro/products/petg-hf */
export const PETG = { rho: 0.00127, E: 1810, Ez: 1540, along: 34, across: 23, soft: 62 };
export const cyl = (r, z0, z1, n = 48, r2 = r) => Manifold.cylinder(z1 - z0, r, r2, n).translate([0, 0, z0]);
export const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
export const rect = (x0, x1, y0, y1) => CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]);
export const disc = (r, x = 0, y = 0, n = 64) => CrossSection.circle(r, n).translate([x, y]);
export const soft = (c, out, inn = out) => c.offset(out, "Round", 2, 64).offset(-out - inn, "Round", 2, 64).offset(inn, "Round", 2, 64); // fills corners that go in by `out`, rounds those that stick out by `inn`
/** Drawn in x, z and t thick around y = 0. */
export const upright = (pts, t, round = 0) => { let c = new CrossSection([pts]); if (c.area() < 1e-6) c = new CrossSection([[...pts].reverse()]); if (round) c = c.offset(-round, "Round", 2, 32).offset(round, "Round", 2, 32); return c.extrude(t).translate([0, 0, -t / 2]).rotate([90, 0, 0]); };
export const each = (list, f) => Manifold.union(list.map(f));
/** The volume and the middle of a solid. */
export function middle(s) {
  const { vertProperties: v, triVerts: t, numProp: n } = s.getMesh(); let V = 0; const c = [0, 0, 0];
  for (let i = 0; i < t.length; i += 3) { const p = [0, 1, 2].map((k) => [0, 1, 2].map((d) => v[t[i + k] * n + d])), q = (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6; V += q; for (let d = 0; d < 3; d++) c[d] += q * (p[0][d] + p[1][d] + p[2][d]) / 4; }
  return { cm3: V / 1000, at: c.map((x) => x / V) };
}
/** Area and second moments of a cut, about its own middle: up for bending up and down, side for bending sideways. */
function moments(cs) {
  let A = 0, x = 0, y = 0, xx = 0, yy = 0; const b = cs.bounds();
  for (const l of cs.toPolygons()) for (let i = 0; i < l.length; i++) { const [a, c] = l[i], [d, e] = l[(i + 1) % l.length], q = a * e - d * c; A += q / 2; x += (a + d) * q / 6; y += (c + e) * q / 6; xx += (a * a + a * d + d * d) * q / 12; yy += (c * c + c * e + e * e) * q / 12; }
  const cx = x / A, cy = y / A; return { A, up: yy - A * cy * cy, side: xx - A * cx * cx, high: Math.max(b.max[1] - cy, cy - b.min[1]), wide: Math.max(b.max[0] - cx, cx - b.min[0]) };
}
/** An arm lying along +x, held at x0 and loaded at x1: it is cut every half millimetre, so its real shape counts.
 *  Gives N/mm at the end, the lowest frequency with `tip` grams there, and the worst stress for 1 N, each up and sideways. */
export function arm(solid, x0, x1, tip, E = PETG.E, rho = PETG.rho) {
  const turned = solid.rotate([0, -90, 0]).rotate([0, 0, 90]), n = Math.round((x1 - x0) * 2), dx = (x1 - x0) / n; // x becomes up, y goes to x, z to y
  const flip = turned.boundingBox().min[2] < 0 && turned.boundingBox().max[2] <= 0.01, cut = (x) => moments(turned.slice(flip ? -x : x)), out = {};
  const cuts = Array.from({ length: n }, (_, i) => { const x = x0 + (i + 0.5) * dx; return { x, ...cut(x) }; });
  for (const [way, c] of [["up", "high"], ["side", "wide"]]) {
    let slope = 0, y = 0, worst = 0, at = 0, moving = 0; const bend = [];
    for (const s of cuts) { const M = x1 - s.x; slope += M / (E * s[way]) * dx; y += slope * dx; bend.push([y, s.A * dx * rho]); const q = M * s[c] / s[way]; if (q > worst) { worst = q; at = s.x; } }
    for (const [d, g] of bend) moving += g * (d / y) ** 2;
    out[way] = { k: 1 / y, hz: Math.sqrt(1 / y * 1000 / ((tip + moving) / 1000)) / 2 / Math.PI, stressPerN: worst, at };
  }
  out.shearPerN = Math.max(...cuts.map((s) => 1.5 / s.A)); return out;
}
/** Weight and centre of gravity of [name, grams, [x, y, z]] rows. */
export function balance(list) { const W = list.reduce((s, r) => s + r[1], 0); return { W, at: [0, 1, 2].map((k) => list.reduce((s, r) => s + r[1] * r[2][k], 0) / W) }; }
/** Reads a maker's table of [grams, amps, rpm, watts] rows, from low to high. Below its first row thrust goes with rpm squared, and power with thrust to the power 1.5. */
export function fromTable(rows, grams) {
  if (grams <= rows[0][0]) { const f = grams / rows[0][0], [, a, r, w] = rows[0]; return { amps: a * f ** 1.5, rpm: r * Math.sqrt(f), watts: w * f ** 1.5 }; }
  const i = Math.max(1, rows.findIndex((r) => r[0] >= grams)), [p, q] = [rows[i - 1], rows[i]], t = (grams - p[0]) / (q[0] - p[0]), at = (k) => p[k] + (q[k] - p[k]) * t; return { amps: at(1), rpm: at(2), watts: at(3) };
}
/** Prints what overlaps, and remembers it. */
export function fits() { const bad = []; return { bad, hit(name, a, b, most = 0.01) { const v = a.intersect(b).volume(), no = v > most; if (no) bad.push(name); if (no || process.env.ALL) console.log(`${no ? "HIT " : "ok  "} ${v.toFixed(3)} mm3  ${name}`); return v; } }; }
export function write(folder, file, s) { mkdirSync(folder, { recursive: true }); const m = s.getMesh(), b = Buffer.alloc(84 + m.numTri * 50); b.writeUInt32LE(m.numTri, 80); for (let i = 0; i < m.numTri; i++) for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) b.writeFloatLE(m.vertProperties[m.triVerts[i * 3 + k] * m.numProp + d], 96 + i * 50 + k * 12 + d * 4); writeFileSync(join(folder, file), b); }
