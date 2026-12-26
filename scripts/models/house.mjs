// Shared shapes and sums for the household models and toys: turned bodies with a line that changes round the axis, heights over a plan, standing without tipping, and what printed plastic takes.
import { CrossSection, Manifold, loft } from "./kit.mjs";
import { cog } from "./soft.mjs";

/** MPa along the layers and between them, from src/matter.ts. steady: a quarter of the pull, for a load that stays. bend: strain a part may see again and again. */
export const PLA = { E: [2580, 2060], pull: [35, 31], steady: [8.7, 7.7], bend: 0.012 };
export const RAD = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth01 = (t) => { const x = clamp(t); return x * x * (3 - 2 * x); };
export const poly = (p) => new CrossSection([p.reduce((a, q, i) => { const n = p[(i + 1) % p.length]; return a + q[0] * n[1] - n[0] * q[1]; }, 0) > 0 ? p : [...p].reverse()]);
/** A smooth line through points of any number of values, 14 steps between two. */
export const curve = (p, n = 14) => { const out = []; for (let i = 0; i + 1 < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < n; k++) { const t = k / n; out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + e[j]) * t ** 3))); } } out.push(p.at(-1)); return out; };
/** Turned body: line = [[r, z], ...] going up, at(angle, r, z) gives the radius there. */
export const turned = (line, at = (_a, r) => r, n = 240) => loft(line.map(([r, z]) => Array.from({ length: n }, (_, j) => { const a = j / n * 2 * Math.PI, R = at(a, r, z); return [R * Math.cos(a), R * Math.sin(a), z]; })));
/** The reeds of this family: round ribs side by side, `deep` mm from crest to valley. */
export const reeds = (count, deep, twist = 0) => (a, r, z = 0) => r - deep * (1 - Math.abs(Math.cos((a * count + twist * z) / 2)));
/** Radius of a rounded box 2a by 2b in the direction of an angle. n = 2 is an ellipse. */
export const pebble = (a, b, n = 2.6) => (t) => (Math.abs(Math.cos(t) / a) ** n + Math.abs(Math.sin(t) / b) ** n) ** (-1 / n);
/** A solid over a round plan: the outline is rim(angle), its underside is flat at 0, and top(x, y, s) is the height, with s from 0 in the middle to 1 at the rim. foot pulls the bottom edge in. */
export function dish(rim, top, { n = 240, rings = 60, foot = 0.8 } = {}) {
  const ring = (s, z, less = 0) => Array.from({ length: n }, (_, j) => { const a = j / n * 2 * Math.PI, r = rim(a) * s - less, x = r * Math.cos(a), y = r * Math.sin(a); return [x, y, typeof z === "function" ? z(x, y, s) : z]; });
  return loft([ring(1, 0, foot), ring(1, foot), ...Array.from({ length: rings }, (_, i) => ring(1 - i / rings, top))]);
}
export const cyl = (r, h, n = 96, r2 = r) => Manifold.cylinder(h, r, r2, n);
/** Angle at which a thing tips over its feet, and its centre of gravity, with loads [kg, x, y, z] on it. density in g/cm3 of what is printed. */
export function tip(m, { density = 1.25, loads = [], z = 0.15 } = {}) {
  const c = cog(m), kg = c.cm3 * density / 1000, all = [[kg, ...c.at], ...loads], M = all.reduce((s, l) => s + l[0], 0), g = [1, 2, 3].map((k) => all.reduce((s, l) => s + l[0] * l[k], 0) / M);
  const base = m.boundingBox().min[2], foot = m.slice(base + z).hull().toPolygons()[0]; let least = Infinity;
  foot.forEach((p, i) => { const q = foot[(i + 1) % foot.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > 1e-6) least = Math.min(least, ((q[0] - p[0]) * (g[1] - p[1]) - (q[1] - p[1]) * (g[0] - p[0])) / l); });
  return { degrees: Math.atan2(least, g[2] - base) / RAD, at: g, kg: M, print: kg };
}
/** Moments of inertia about the axes through the centre of gravity, in mm5, from the mesh. */
export function inertia(m) {
  const { at, cm3 } = cog(m), q = m.getMesh(), v = (i) => [0, 1, 2].map((k) => q.vertProperties[q.triVerts[i] * q.numProp + k] - at[k]), S = [0, 0, 0];
  for (let i = 0; i < q.triVerts.length; i += 3) { const [a, b, c] = [v(i), v(i + 1), v(i + 2)], d = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); for (let k = 0; k < 3; k++) S[k] += d / 60 * (a[k] ** 2 + b[k] ** 2 + c[k] ** 2 + a[k] * b[k] + b[k] * c[k] + a[k] * c[k]); }
  return { at, volume: cm3 * 1000, I: [S[1] + S[2], S[0] + S[2], S[0] + S[1]] };
}
