// A calliper for finished files: where a straight line goes in and out of the plastic. Measures the STL itself, not what a script meant to draw.
import { join } from "node:path";
import { READY } from "./kit.mjs";
import { read } from "./whole.mjs";

const kept = new Map();
/** A model from models/ready as saved: middle at 0, 0 and its lowest point at z = 0. */
export const part = (file) => { if (!kept.has(file)) { const s = read(join(READY, `${file}.stl`)), m = s.getMesh(), t = []; for (let i = 0; i < m.triVerts.length; i += 3) t.push([0, 1, 2].map((k) => [0, 1, 2].map((a) => m.vertProperties[m.triVerts[i + k] * m.numProp + a]))); kept.set(file, { solid: s, t }); } return kept.get(file); };
/** Places along the line from `at` in the direction `way` (a unit vector) where it crosses the surface, in order. A hair beside the line, so it never runs along an edge. */
export function crossings(file, at, way) {
  const o = at.map((v, i) => v + [0.00131, 0.00173, 0.00117][i]), out = [];
  for (const [a, b, c] of part(file).t) {
    const e = b.map((v, i) => v - a[i]), f = c.map((v, i) => v - a[i]), p = [way[1] * f[2] - way[2] * f[1], way[2] * f[0] - way[0] * f[2], way[0] * f[1] - way[1] * f[0]], d = e[0] * p[0] + e[1] * p[1] + e[2] * p[2]; if (Math.abs(d) < 1e-9) continue;
    const s = o.map((v, i) => v - a[i]), u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / d; if (u < 0 || u > 1) continue;
    const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = (way[0] * q[0] + way[1] * q[1] + way[2] * q[2]) / d; if (v < 0 || u + v > 1) continue;
    out.push((f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / d);
  }
  return out.sort((x, y) => x - y).filter((x, i, l) => !i || x - l[i - 1] > 1e-4);
}
/** The open space round a point that lies in a hole or gap: [back, forward] along the line, so the size is their sum. */
export function gap(file, at, way) { const c = crossings(file, at, way), b = c.filter((x) => x < 0).at(-1), f = c.find((x) => x > 0); return b === undefined || f === undefined ? Infinity : f - b; }
/** The plastic from the first to the last crossing. */
export const across = (file, at, way) => { const c = crossings(file, at, way); return c.length ? c.at(-1) - c[0] : 0; };
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
