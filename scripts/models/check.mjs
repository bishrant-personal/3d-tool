// node scripts/models/check.mjs <file.stl> [printer] [key=value ...]: is it closed, does it stand, what overhangs, and what does the real slicer say.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Manifold, Mesh } from "./kit.mjs";
import { slice } from "../../src/orca.ts";
const [file, ...rest] = process.argv.slice(2), printer = rest.find((r) => !r.includes("=")) ?? "Bambu Lab P1S 0.4 nozzle", overrides = Object.fromEntries(rest.filter((r) => r.includes("=")).map((r) => r.split("=")));
const b = readFileSync(file), n = b.readUInt32LE(80), v = new Float32Array(n * 9);
for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) v[i * 9 + k] = b.readFloatLE(84 + i * 50 + 12 + k * 4);
// Corners that are the same point are one corner, as a slicer sees them.
const at = new Map(), pts = [], tri = [];
for (let i = 0; i < n; i++) { const t = [0, 3, 6].map((o) => { const q = [...v.subarray(i * 9 + o, i * 9 + o + 3)], key = q.map((x) => Math.round(x * 1e4)).join(); if (!at.has(key)) { at.set(key, pts.length / 3); pts.push(...q); } return at.get(key); }); if (new Set(t).size === 3) tri.push(...t); }
const m = new Mesh({ numProp: 3, vertProperties: Float32Array.from(pts), triVerts: Uint32Array.from(tri) });
const s = new Manifold(m); let area = 0, steep = 0, flat = 0, foot = 0;
for (let i = 0; i < n; i++) {
  const p = [0, 3, 6].map((o) => [...v.subarray(i * 9 + o, i * 9 + o + 3)]), u = p[1].map((x, k) => x - p[0][k]), w = p[2].map((x, k) => x - p[0][k]), c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...c), a = l / 2; if (!l) continue;
  area += a; const low = Math.max(p[0][2], p[1][2], p[2][2]) < 0.05;
  if (low && c[2] < 0) foot += a; else if (c[2] / l < -Math.cos(Math.PI / 6)) flat += a; else if (c[2] / l < -Math.SQRT1_2) steep += a;
}
const box = s.boundingBox();
console.log({ closed: s.status(), solids: s.decompose().length, size: box.max.map((x, k) => +(x - box.min[k]).toFixed(1)), cm3: +(s.volume() / 1000).toFixed(1), onPlate_mm2: Math.round(foot), under45_mm2: Math.round(steep), under30_mm2_needsSupportOrBridge: Math.round(flat) });
const j = await slice({ model: resolve(file), printer, orient: "keep", overrides });
console.log({ printer, hours: +(j.seconds / 3600).toFixed(2), grams: j.grams, features: Object.fromEntries(j.features.map((f) => [f.name, `${Math.round(f.seconds / 60)} min`])), warnings: j.warnings });
process.exit(0);
