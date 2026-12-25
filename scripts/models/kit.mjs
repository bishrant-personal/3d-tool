// Shared kit for the ready-to-print models: modelling with Manifold, saving, checking, slicing and pictures.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Module from "manifold-3d";

const wasm = await Module(); wasm.setup();
/** Pass a number of segments to round shapes yourself: 96 or more for anything on show. */
export const { Manifold, CrossSection, Mesh } = wasm;
export const READY = resolve(dirname(fileURLToPath(import.meta.url)), "../../models/ready");

/** A solid from a grid of points, rows[i][j] = [x, y, z], each row a closed ring seen counter-clockwise from above, going up. Both ends are closed with a fan. */
export function loft(rows) {
  const n = rows[0].length, v = rows.flat(), t = [];
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; t.push(a, b, d, a, d, c); }
  const mid = (row) => row.reduce((s, p) => s.map((x, k) => x + p[k] / n), [0, 0, 0]), lo = v.push(mid(rows[0])) - 1, hi = v.push(mid(rows.at(-1))) - 1, top = (rows.length - 1) * n;
  for (let j = 0; j < n; j++) { t.push(lo, (j + 1) % n, j); t.push(hi, top + j, top + (j + 1) % n); }
  const m = new Mesh({ numProp: 3, vertProperties: Float32Array.from(v.flat()), triVerts: Uint32Array.from(t) }); m.merge();
  return new Manifold(m);
}
/** Writes models/ready/<file>.stl with the lowest point on the plate and the middle at 0, 0. Turn the part the way it prints first. */
export function save(file, solid) {
  if (solid.status() !== "NoError") throw new Error(`${file}: ${solid.status()}`);
  const { min, max } = solid.boundingBox(), s = solid.translate([-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]]), m = s.getMesh(), n = m.numTri, b = Buffer.alloc(84 + n * 50);
  b.writeUInt32LE(n, 80);
  for (let i = 0, o = 84; i < n; i++, o += 50) {
    const p = [0, 1, 2].map((k) => { const q = m.triVerts[i * 3 + k] * m.numProp; return [m.vertProperties[q], m.vertProperties[q + 1], m.vertProperties[q + 2]]; }), u = p[1].map((x, k) => x - p[0][k]), w = p[2].map((x, k) => x - p[0][k]);
    const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...c) || 1;
    [...c.map((x) => x / l), ...p.flat()].forEach((x, k) => b.writeFloatLE(x, o + k * 4));
  }
  mkdirSync(READY, { recursive: true }); const path = join(READY, `${file}.stl`); writeFileSync(path, b);
  console.log(`${file}: ${max.map((x, k) => (x - min[k]).toFixed(1)).join(" x ")} mm, ${(s.volume() / 1000).toFixed(1)} cm3, ${s.decompose().length} solid(s), ${n} triangles`);
  return path;
}
