// Shared shapes and standard sizes for the camera parts: soft-edged plates, metal nuts and screws, ISO tripod and shoe sizes. Millimetres.
import { Manifold, CrossSection, loft } from "./kit.mjs";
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

// What the parts share, drawn once so that they all fit each other.

/** The shoe itself, for checks: y = 0 on top of its lips, open towards +z. */
export const shoe = ({ w = 18.6, h = 2, gap = 12.5, lip = 1.5, long = 20 } = {}) => box(-w / 2 - 1.5, w / 2 + 1.5, -lip - h - 1, 0, 0, long).subtract(box(-w / 2, w / 2, -lip - h, -lip, -1, long + 1)).subtract(box(-gap / 2, gap / 2, -lip - 1, 1, -1, long + 1));
/** Foot for an ISO 518 shoe, seen from behind: what it carries starts at y = 0. It prints standing, from z = 0 up, so the lips are made of whole layers. Two ridges on each side, a hair wider than the shoe, are pressed flat when it goes in and hold it. */
export function shoeFoot(deep, { w = FOOT.w, t = FOOT.t, gap = 1.7, ridge = 0.25, into = 1.5 } = {}) {
  const n = FOOT.neck / 2, y = -gap, cs = smooth(poly([[-w / 2, y - t], [w / 2, y - t], [w / 2, y], [n, y], [n, into], [-n, into], [-n, y], [-w / 2, y]]), 0.3, 0.45);
  const bump = ridge ? [-1, 1].map((s) => Manifold.hull([[2.5, -0.2], [4.5, ridge], [deep - 4, ridge], [deep - 2, -0.2]].flatMap(([z, out]) => [-0.5, 0.5].flatMap((d) => [[s * (w / 2 - 0.5), y - t / 2 + d * 1.6, z], [s * (w / 2 + out), y - t / 2 + d * 0.5, z]])))) : [];
  return Manifold.union([soft(cs, deep, { top: 0.4, bottom: 0.35, round: false }), ...bump]);
}
/** Room for a steel nut 1/4-20 that goes in from the side, with its hole. y = 0 is the face of the nut nearer the outside; the nut slides in along z from `open`. */
export const nutSlot = (open, { af = NUT.quarter.af, t = NUT.quarter.t, hole = NUT.quarter.hole, fit = 0.25, through = 30 } = {}) => hex(af + fit, t + 0.35).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(box(-(af + fit) / 2, (af + fit) / 2, 0, t + 0.35, 0, open)).add(cyl(hole / 2, through, 48).rotate([-90, 0, 0]).translate([0, -through / 2, 0]));
/** The pad all stand parts share: two M4 holes 20 mm apart. */
export const PAD = { apart: 20, hole: 4.5, w: 34, h: 16 };
export const padHoles = (h) => Manifold.union([-1, 1].map((s) => cyl(PAD.hole / 2, h, 48).translate([s * PAD.apart / 2, 0, 0])));
/** Round holes that lie down get a roof with a point, so they print without support. The point is towards +y. */
export const drop = (r) => disc(r, 96).add(poly([[-r * Math.SQRT1_2, r * Math.SQRT1_2], [r * Math.SQRT1_2, r * Math.SQRT1_2], [0, r * Math.SQRT2]]));
/** Filter thread M D x 0.75, as on the front of a lens. Male for the outside of a part, or the shape to cut out of a ring. `play` is per side, for printed threads. z = 0 is its foot. */
export const PITCH = 0.75;
export function filterThread(d, len, { male = true, play = 0.15, n = 180 } = {}) {
  const deep = 0.54 * PITCH, crest = male ? d / 2 - play : d / 2 + play, rows = [], step = PITCH / 10, top = Math.round(len / step);
  for (let i = 0; i <= top; i++) { const z = i * step; rows.push(Array.from({ length: n }, (_, j) => {
    const a = j / n * 2 * Math.PI; let p = z / PITCH - j / n; p -= Math.floor(p); const u = Math.abs(p - 0.5) * 2; // 1 in the middle of a groove, 0 on a crest
    let r = crest - deep * Math.min(1, Math.max(0, (u - 0.125) / 0.625)); // crest an eighth wide, 60 degrees between the flanks
    // Both ends run out, so the first turn finds its way.
    const end = Math.min(z, len - z); if (male) r = Math.min(r, crest - deep + end * 0.9); else if (len - z < 0.6) r = Math.max(r, crest - (len - z) * 0.9 + 0.1);
    return [r * Math.cos(a), r * Math.sin(a), z]; })); }
  return loft(rows);
}
/** Hexagon head bolts the knob is made for: across the flats and height of the head, hole. */
export const BOLT = { quarter: { af: 11.11, t: 4.2, hole: 6.7, d: 6.35 }, m6: { af: 10, t: 4, hole: 6.4, d: 6 }, m5: { af: 8, t: 3.5, hole: 5.4, d: 5 }, m4: { af: 7, t: 2.8, hole: 4.4, d: 4 } };
/** Star knob, 32 mm across, with the bolt head locked in under a cap. z = 0 is the side the bolt comes out of. */
export const STAR = { h: 12, floor: 4.6, cap: 2.4 };
export function star(b) {
  const lobes = CrossSection.union([disc(10.5), ...Array.from({ length: 5 }, (_, i) => disc(5, 96).translate([11, 0]).rotate(i * 72 + 90))]), seat = b.af / Math.sqrt(3) + 1.6;
  return soft(smooth(lobes, 4.5, 0.3), STAR.h, { top: 2.2, bottom: 1 }).subtract(cyl(b.hole / 2, 30).translate([0, 0, -1])).subtract(hex(b.af + 0.25, 20).translate([0, 0, STAR.floor])).subtract(cyl(seat, 9, 128).translate([0, 0, STAR.h - STAR.cap]));
}
/** The cap over the bolt head, in its place in the knob. A plug under it presses on the head. */
export function starCap(b) {
  const seat = b.af / Math.sqrt(3) + 1.6, plug = STAR.h - STAR.cap - STAR.floor - b.t - 0.05;
  return soft(disc(seat - 0.08, 128), STAR.cap, { top: 0.7, bottom: 0 }).translate([0, 0, STAR.h - STAR.cap]).add(hex(b.af - 0.35, plug + 0.1).translate([0, 0, STAR.h - STAR.cap - plug]));
}
