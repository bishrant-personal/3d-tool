// Shared shapes and standard sizes for the camera parts: soft-edged plates, metal nuts and screws, ISO tripod and shoe sizes. Millimetres.
import { Manifold, CrossSection } from "./kit.mjs";
export { Manifold, CrossSection };

/** Across flats, thickness and hole. Tripod thread: ISO 1222, the screw stands out 4.5 mm and the camera takes at least 5.5 mm. */
export const NUT = { quarter: { af: 11.11, t: 5.74, hole: 6.7 }, m5: { af: 8, t: 4.7, hole: 5.4 }, m4: { af: 7, t: 3.2, hole: 4.4 } };
export const STUD = 4.5;
/** ISO 518 shoe: 18.6 wide, 2.0 high, 12.5 between lips up to 1.5 thick, 16 (14 to 19) deep. This is the foot that goes in it. */
export const FOOT = { w: 18.2, t: 1.8, neck: 12, deep: 16 };

export const disc = (r, n = 128) => CrossSection.circle(r, n);
export const box2 = (w, h, r = 0, n = 96) => (r ? CrossSection.square([w - 2 * r, h - 2 * r], true).offset(r, "Round", 2, n) : CrossSection.square([w, h], true));
/** Round off corners: inner ones by a, outer ones by b. */
export const smooth = (cs, a, b, n = 96) => cs.offset(a, "Round", 2, n).offset(-a - b, "Round", 2, n).offset(b, "Round", 2, n);
export const cyl = (r, h, n = 96, r2 = r) => Manifold.cylinder(h, r, r2, n);
export const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
/** A six-sided bar with its flats up and down in y. */
export const hex = (af, h) => Manifold.cylinder(h, af / Math.sqrt(3), af / Math.sqrt(3), 6);

/** Lifts a flat shape to height h: 45 degree chamfer at the bottom (it prints on the plate), a quarter round or a chamfer at the top. Holes get the same edges. */
export function soft(cs, h, { top = 1, bottom = 0.6, round = true, simplify = 0.004 } = {}) {
  const polys = cs.simplify(simplify).toPolygons().map((p) => p.map((q) => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000])), at = new Map(), key = (x, y) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  for (const p of polys) p.forEach((q, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], n = (u, v) => { const d = [v[0] - u[0], v[1] - u[1]], l = Math.hypot(...d) || 1; return [d[1] / l, -d[0] / l]; };
    const s = n(a, q), t = n(q, b), m = [s[0] + t[0], s[1] + t[1]], k = Math.max(0.5, (m[0] ** 2 + m[1] ** 2) / 2); at.set(key(...q), [m[0] / k, m[1] / k]);
  });
  const rows = [[0, bottom]]; if (bottom) rows.push([bottom, 0]);
  if (top && round) for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; rows.push([h - top + top * Math.sin(a), top * (1 - Math.cos(a))]); } else { if (top) rows.push([h - top, 0]); rows.push([h, top]); }
  const levels = rows.length - 1;
  return Manifold.extrude(polys, h, levels - 1).warp((v) => { const [z, d] = rows[Math.round(v[2] / h * levels)], n = at.get(key(v[0], v[1])); if (!n) { console.log("no edge at", v[0], v[1], v[2]); throw new Error("no edge"); } v[0] -= n[0] * d; v[1] -= n[1] * d; v[2] = z; });
}
/** A knob to turn by hand: a disc with shallow scallops, a seat for a hex bolt head from the top. */
export function knob(r, h, { af, headT, hole, waves = 10, depth = 1.1 }) {
  const n = 240, p = Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, q = r - depth * (0.5 - 0.5 * Math.cos(a * waves)); return [q * Math.cos(a), q * Math.sin(a)]; });
  return soft(new CrossSection([p]), h, { top: 1.6, bottom: 0.8 }).subtract(cyl(hole / 2, h + 2).translate([0, 0, -1])).subtract(hex(af + 0.3, headT + 1).translate([0, 0, h - headT]));
}
/** The middle of the weight. */
export function centre(m) {
  const q = m.getMesh(), v = (i) => [0, 1, 2].map((k) => q.vertProperties[q.triVerts[i] * q.numProp + k]); let V = 0; const c = [0, 0, 0];
  for (let i = 0; i < q.triVerts.length; i += 3) { const [x, y, z] = [v(i), v(i + 1), v(i + 2)], d = (x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])) / 6; V += d; for (let k = 0; k < 3; k++) c[k] += d * (x[k] + y[k] + z[k]) / 4; }
  return c.map((x) => +(x / V).toFixed(1));
}
export const hits = (a, b) => +a.intersect(b).volume().toFixed(3);
/** A flat shape from its corners, in either direction. */
export const poly = (p) => new CrossSection([p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) > 0 ? p : [...p].reverse()]);
