// Shared by the music models: soft-edged shapes drawn as an outline, and small checks.
import { CrossSection, Manifold } from "./kit.mjs";

export const disc = (r, x = 0, y = 0, n = 128) => CrossSection.circle(r, n).translate([x, y]);
export const box = (x0, y0, x1, y1) => CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]);
/** Rounds inside corners by a and outside corners by b. */
export const soft = (s, a, b) => s.offset(a, "Round", 2, 128).offset(-a - b, "Round", 2, 128).offset(b, "Round", 2, 128);
/** Lifts an outline to height h with a small slope at the foot (low) and a rounded edge at the top (high); top(x, y) may then bend the upper side. */
export function slab(section, h, { low = 0.8, high = 3, step = 1.2, top, mesh = 1.3 } = {}) {
  const rings = section.simplify(0.004).toPolygons().map((ring) => { // even points, so the edge stays smooth
    const out = []; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(l / step)); if (l < 1e-6) return; for (let k = 0; k < n; k++) out.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]); });
    const kept = []; for (const p of out) { const q = kept.at(-1); if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > Math.min(0.12, step / 4)) kept.push(p); }
    return kept;
  });
  const inward = new Map(), near = [];
  for (const r of rings) r.forEach((p, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], u = [p[0] - a[0], p[1] - a[1]], w = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lw = Math.hypot(...w), n = [-(u[1] / lu + w[1] / lw), u[0] / lu + w[0] / lw], l = Math.hypot(...n), bend = Math.max(0.5, l / 2);
    near.push([p, [n[0] / l / bend, n[1] / l / bend]]);
  });
  const find = (x, y) => { const key = `${x},${y}`; if (!inward.has(key)) { let best = 1e9, hit; for (const e of near) { const d = (e[0][0] - x) ** 2 + (e[0][1] - y) ** 2; if (d < best) { best = d; hit = e; } } inward.set(key, hit); } return inward.get(key); };
  const Q = high > 1 ? 7 : 1, rows = [[0, low]]; if (low) rows.push([low, 0]);
  const mid = top ? Math.ceil((h - low - high) / 4) : 1; for (let i = 1; i < mid; i++) rows.push([low + (h - low - high) * i / mid, 0]);
  for (let i = 0; i <= Q; i++) { const a = i / Q * Math.PI / 2; rows.push(Q === 1 ? [h - high + high * i, high * i] : [h - high + high * Math.sin(a), high * (1 - Math.cos(a))]); }
  let s = Manifold.extrude(rings, h, rows.length - 2).warp((v) => { const [z, d] = rows[Math.round(v[2] / h * (rows.length - 1))], [p, n] = find(v[0], v[1]); v[0] = p[0] + n[0] * d; v[1] = p[1] + n[1] * d; v[2] = z; });
  if (top) s = s.refineToLength(mesh).warp((v) => { const t = top(v[0], v[1]), k = Math.max(0, (v[2] - low) / (h - low)); if (v[2] > low) v[2] = low + k * (t - low); });
  return s;
}
/** Smooth step from 0 to 1 between a and b. */
export const ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10); };
/** Centre of a closed solid. */
export function centre(m) {
  const q = m.getMesh(), v = (i) => [0, 1, 2].map((k) => q.vertProperties[q.triVerts[i] * q.numProp + k]); let V = 0; const c = [0, 0, 0];
  for (let i = 0; i < q.triVerts.length; i += 3) { const [x, y, z] = [v(i), v(i + 1), v(i + 2)], d = (x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])) / 6; V += d; for (let k = 0; k < 3; k++) c[k] += d * (x[k] + y[k] + z[k]) / 4; }
  return c.map((x) => x / V);
}
