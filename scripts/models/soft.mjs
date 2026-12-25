// Soft-edged shapes for the everyday models: a flat drawing made solid with a profile up its side, so every edge can be a true round or chamfer.
import { Manifold, CrossSection } from "./kit.mjs";

/** profile = [[z, inset], ...] going up. A positive inset pulls the outline in, a negative one pushes it out. Works on holes too. Outline curves must be rounder than the inset. */
export function prism(cs, profile) {
  const far = new Map(), key = (x, y) => `${Math.fround(x)},${Math.fround(y)}`;
  for (const p of cs.toPolygons()) p.forEach((q, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], u = [q[0] - a[0], q[1] - a[1]], w = [b[0] - q[0], b[1] - q[1]], lu = Math.hypot(...u) || 1, lw = Math.hypot(...w) || 1;
    const n = [u[1] / lu + w[1] / lw, -u[0] / lu - w[0] / lw], c = Math.max(0.6, (n[0] * n[0] + n[1] * n[1]) / 2); far.set(key(...q), [n[0] / c, n[1] / c]);
  });
  const top = profile.length - 1;
  return Manifold.extrude(cs, top, top - 1).warp((v) => {
    const [z, d] = profile[Math.round(v[2])], n = far.get(key(v[0], v[1])); if (!n) throw new Error("prism: lost a point");
    v[0] -= n[0] * d; v[1] -= n[1] * d; v[2] = z;
  });
}
/** Side of a slab h high: a chamfer b at the bottom (prints clean) and a round t at the top. */
export const edge = (h, b = 0.6, t = 1.2, n = 8, z0 = 0) => [...(b ? [[z0, b], [z0 + b, 0]] : [[z0, 0]]), ...(t ? Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI / 2; return [z0 + h - t + t * Math.sin(a), t * (1 - Math.cos(a))]; }) : [[z0 + h, 0]])];
export const slab = (cs, h, b, t, n) => prism(cs, edge(h, b, t, n));
/** Fill inner corners with radius a, then round outer corners with radius b. */
export const smooth = (cs, a, b = 0, seg = 128) => { let c = cs; if (a) c = c.offset(a, "Round", 2, seg).offset(-a, "Round", 2, seg); if (b) c = c.offset(-b, "Round", 2, seg).offset(b, "Round", 2, seg); return c.simplify(0.004); };
export const rect = (w, h, r, seg = 128) => CrossSection.square([w - 2 * r, h - 2 * r], true).offset(r, "Round", 2, seg);
export const disc = (r, x = 0, y = 0, seg = 128) => CrossSection.circle(r, seg).translate([x, y]);
/** A line of points [x, y, radius] drawn with a round pen. */
export const pen = (pts, seg = 96) => CrossSection.union(pts.slice(1).map((p, i) => CrossSection.hull([disc(pts[i][2], pts[i][0], pts[i][1], seg), disc(p[2], p[0], p[1], seg)])));
export const arc = (x, y, R, from, to, r, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const a = (from + (to - from) * i / n) * Math.PI / 180; return [x + R * Math.cos(a), y + R * Math.sin(a), typeof r === "function" ? r(i / n) : r]; });
/** Centre of gravity and volume of a closed solid. */
export function cog(m) {
  const q = m.getMesh(), v = (i) => [0, 1, 2].map((k) => q.vertProperties[q.triVerts[i] * q.numProp + k]); let V = 0; const c = [0, 0, 0];
  for (let i = 0; i < q.triVerts.length; i += 3) { const [x, y, z] = [v(i), v(i + 1), v(i + 2)], d = (x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])) / 6; V += d; for (let k = 0; k < 3; k++) c[k] += d * (x[k] + y[k] + z[k]) / 4; }
  return { at: c.map((x) => x / V), cm3: V / 1000 };
}
