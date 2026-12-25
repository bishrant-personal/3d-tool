// Fox lamp: a hollow fox wrapped open round a lit ball. Five printed parts: fox, ball, cup, stand, nose.
// Everything in mm, lamp standing on z = 0, the fox looks towards -y.  Drafts: EDGE=2 OUT=<folder> node fox-lamp.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Manifold, CrossSection, Mesh, READY, save } from "./kit.mjs";
const EDGE = +(process.env.EDGE ?? 0.7), OUT = process.env.OUT, WALL = 2.2, RAD = Math.PI / 180, SEG = 144;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Smooth minimum and maximum: k is about how wide the blend is. */
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; }, smax = (a, b, k) => -smin(-a, -b, k);
/** A smooth curve through [z, value] points that never overshoots (monotone cubic). */
function curve(pts) {
  const n = pts.length, d = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0])), m = pts.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (z) => { if (z <= pts[0][0]) return pts[0][1]; if (z >= pts[n - 1][0]) return pts[n - 1][1]; let i = 0; while (z > pts[i + 1][0]) i++; const h = pts[i + 1][0] - pts[i][0], t = (z - pts[i][0]) / h, u = 1 - t; return u * u * (1 + 2 * t) * pts[i][1] + t * t * (3 - 2 * t) * pts[i + 1][1] + h * t * u * (u * m[i] - t * m[i + 1]); };
}

// ---------- body: a radius for every height and angle, with folds that sweep round it
const side = curve([[0, 42], [14, 47.5], [36, 52], [56, 49.5], [78, 43], [100, 37.5], [118, 29], [134, 19.5], [146, 15.5], [158, 14.5], [176, 13]]);
const front = curve([[0, 42], [20, 45], [40, 46], [70, 42], [100, 37], [118, 29], [134, 20], [146, 16.5], [158, 17], [176, 13]]);
const back = curve([[0, 42], [16, 50], [38, 56], [58, 53], [80, 44], [100, 34.5], [118, 26], [134, 18.5], [148, 15.5], [176, 13]]);
const midX = curve([[0, 0], [30, -2.5], [60, -1], [92, 3], [120, 2.5], [146, 0], [176, 0]]), midY = curve([[0, 0], [40, 1], [100, 1], [146, 0], [176, 0]]);
// The two lips of the opening as angles from the front, + is the viewer's right. The left lip runs on as a fold.
const lipL = curve([[0, 82], [20, 64], [40, 44], [58, 16], [75, -16], [92, -42], [106, -48], [122, -42], [138, -24], [152, -4], [200, 0]]);
const lipR = curve([[0, 82], [20, 64], [42, 43], [54, 45], [70, 53], [92, 57], [108, 53], [124, 40], [140, 18], [152, -3], [200, 0]]);
const FOLDS = 4, foldUp = curve([[0, 1.6], [20, 3], [50, 5], [90, 4.4], [120, 2.6], [142, 0.6], [155, 0], [200, 0]]);
// Away from the opening the folds follow a calmer version of the lips, so its pointed end does not put a kink in them.
const calm = (f, w = 20) => curve(Array.from({ length: 41 }, (_, i) => { const z = i * 5; let s = 0, q = 0; for (let k = -w; k <= w; k += 2) { const g = 1 - (k / w) ** 2; s += g * f(z + k); q += g; } return [z, s / q]; }));
const calmL = calm(lipL), calmR = calm(lipR);
function radius(z, a) {
  const c = Math.cos(a), s = Math.sin(a), A = side(z), B = c > 0 ? front(z) : back(z), n = 2.15;
  const r = (Math.abs(s / A) ** n + Math.abs(c / B) ** n) ** (-1 / n), l = lipL(z), gap = Math.max(lipR(z) - l, 0), open = step(2, 30, gap);
  // Folds share the closed part of the round, from the right lip back to the left one. Each climbs slowly to its edge, then falls over it on to the next.
  const v = (((a / RAD - l) % 360) + 360) % 360;
  if (v < gap) return r + foldUp(z) * ((1 - open * step(0.3, 1, v / gap)) - 0.45);
  const c0 = calmR(z), c1 = calmL(z) + 360, edges = [lipR(z)]; for (let i = 1; i < FOLDS; i++) edges.push(c0 + (c1 - c0) * i / FOLDS); edges.push(l + 360);
  let i = 0; while (i < FOLDS - 1 && v + l > edges[i + 1]) i++;
  const t = (v + l - edges[i]) / (edges[i + 1] - edges[i]), drop = 0.1, over = t < drop ? 1 - step(0, drop, t) : 0, climb = i === FOLDS - 1 ? t ** 1.8 * (1 + 1.8 * (1 - t) * step(0.6, 1, t)) : t ** 1.8;
  return r + foldUp(z) * (Math.max(over * (i === 0 ? 1 - open : 1), climb) - 0.45);
}
const NZ = 401, NA = 721, dz = 0.5, da = 0.5 * RAD, table = new Float32Array(NZ * NA), grad = new Float32Array(NZ * NA);
for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) table[i * NA + j] = radius(i * dz, -Math.PI + j * da);
for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) { const at = (p, q) => table[clamp(p, 0, NZ - 1) * NA + (q + NA - 1) % (NA - 1)], r = at(i, j); grad[i * NA + j] = 1 / Math.hypot(1, (at(i + 1, j) - at(i - 1, j)) / (2 * dz), (at(i, j + 1) - at(i, j - 1)) / (2 * da * r)); }
// The inside is the outside moved in by the wall, as a ball of that size would roll along it, so no fold can thin the wall.
const inner = new Float32Array(NZ * NA), igrad = new Float32Array(NZ * NA);
for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) { const R = table[i * NA + j], q = Math.ceil(WALL / (R * da)), w = Math.floor(WALL / dz); let m = 1e9; for (let p = -w; p <= w; p++) for (let k = -q; k <= q; k++) { const h = WALL * WALL - (p * dz) ** 2 - (k * da * R) ** 2; if (h >= 0) m = Math.min(m, table[clamp(i + p, 0, NZ - 1) * NA + (j + k + 2 * NA - 2) % (NA - 1)] - Math.sqrt(h)); } inner[i * NA + j] = m; }
for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) { const at = (p, q) => inner[clamp(p, 0, NZ - 1) * NA + (q + NA - 1) % (NA - 1)], r = at(i, j); igrad[i * NA + j] = 1 / Math.hypot(1, (at(i + 1, j) - at(i - 1, j)) / (2 * dz), (at(i, j + 1) - at(i, j - 1)) / (2 * da * r)); }
const look = (t, z, a) => { const u = clamp(z / dz, 0, NZ - 1.001), v = clamp((a + Math.PI) / da, 0, NA - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, o = i * NA + j; return (1 - f) * ((1 - g) * t[o] + g * t[o + 1]) + f * ((1 - g) * t[o + NA] + g * t[o + NA + 1]); };
const body = (x, y, z) => { const X = x - midX(z), Y = y - midY(z), a = Math.atan2(X, -Y); return Math.max((Math.hypot(X, Y) - look(table, z, a)) * look(grad, z, a), z - 176); };
const hollow = (x, y, z) => { const X = x - midX(z), Y = y - midY(z), a = Math.atan2(X, -Y); return Math.max((Math.hypot(X, Y) - look(inner, z, a)) * look(igrad, z, a), z - 174); };
const opening = (x, y, z) => { const X = x - midX(z), Y = y - midY(z), a = Math.atan2(X, -Y) / RAD, l = lipL(z), r = lipR(z), R = Math.hypot(X, Y) * RAD, tilt = (f) => 1 / Math.hypot(1, (f(z + 1) - f(z - 1)) / 2 * R); return z < 38 || z > 156 ? 9 : Math.max((l - a) * R * tilt(lipL), (a - r) * R * tilt(lipR), 6 - Math.hypot(X, Y)); };

// ---------- head: soft-edged facets. A hull of points becomes planes, their smooth maximum is the shape.
function facets(points, soft) {
  const m = Manifold.hull(points).getMesh(), seen = new Map(), P = (i) => [0, 1, 2].map((k) => m.vertProperties[m.triVerts[i] * m.numProp + k]);
  for (let i = 0; i < m.triVerts.length; i += 3) { const [a, b, c] = [P(i), P(i + 1), P(i + 2)], u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), q = n.map((x) => x / l), d = q[0] * a[0] + q[1] * a[1] + q[2] * a[2]; if (l > 1e-6) seen.set([...q, d / 20].map((x) => Math.round(x * 50)).join(), [...q, d]); }
  const f = [...seen.values()];
  return (x, y, z) => { let top = -1e9; for (const p of f) top = Math.max(top, p[0] * x + p[1] * y + p[2] * z - p[3]); if (top > 14) return top; let s = 0; for (const p of f) s += Math.exp((p[0] * x + p[1] * y + p[2] * z - p[3] - top) / soft); return top + soft * Math.log(s); };
}
const both = (l) => l.flatMap(([x, y, z]) => x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]);
const skull = facets(both([[13, 0, 142], [0, -14, 142], [0, 14, 144], [39, 3, 170], [31, 7, 180], [22, -11, 181], [10, -15, 187], [11, 11, 189], [16, 18, 176], [0, 21, 178]]), 0.8);
const snout = facets(both([[0, -18, 136], [4, -40.5, 158.5], [5, -40, 165], [8, -17, 187], [19, -13, 173], [12, -6, 146], [6, 6, 186]]), 0.7);
const EAR = { in: [5, -5, 184], out: [32, -1, 176], tip: [28, 5, 221] };
const ear = facets([EAR.in, EAR.out, EAR.tip, [28, 7, 220], [29, 13, 177], [8, 15, 184]], 0.7);
const earN = (() => { const u = EAR.out.map((x, k) => x - EAR.in[k]), w = EAR.tip.map((x, k) => x - EAR.in[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); return n.map((x) => x / l); })();
// The hollow of the ear: a shallow scoop in its front, narrowing to the tip.
const earDish = (x, y, z) => { const t = (z - 184) / 37, w = clamp(8.2 * (1 - t), 0.6, 10), cx = 20 + 7.8 * t, deep = 4.6 * clamp(1 - t, 0.12, 1.1), off = earN[0] * (x - EAR.in[0]) + earN[1] * (y - EAR.in[1]) + earN[2] * (z - EAR.in[2]), low = Math.max(0, 0.12 - t) * 6; return (Math.hypot((x - cx) / w, off / deep, low) - 1) * Math.min(deep, w); };
function head(x, y, z) { if (z < 118) return 40; const X = Math.abs(x); return smin(smin(skull(X, y, z), snout(X, y, z), 4), ear(X, y, z), 5); }
const outside = (x, y, z, b = body(x, y, z), h = head(x, y, z)) => smin(b, h, 8);
const NOSE = [0, -39.5, 162], noseTilt = 12;
// The tail lies round the foot on the viewer's left, from the back to a point at the front.
const tailR = curve([[0, 0.3], [0.08, 4], [0.22, 9.2], [0.42, 13.6], [0.58, 13.8], [0.8, 10], [1, 5.5]]), tailZ = curve([[0, 25], [0.08, 19], [0.22, 12.5], [0.42, 11], [0.7, 12], [1, 17]]), tailOut = curve([[0, 1.5], [0.2, 2.5], [0.5, 4], [0.75, 0], [1, -7]]);
const plain = (z, a) => { const c = Math.cos(a), s = Math.sin(a); return 1 / Math.hypot(s / side(z), c / (c > 0 ? front(z) : back(z))); };
function tail(x, y, z) {
  if (z > 48) return 40; const X = x - midX(z), Y = y - midY(z); let a = Math.atan2(X, -Y) / RAD; if (a > 70) a -= 360;
  const s = (22 - a) / 205, t = clamp(s), r = tailR(t), zc = tailZ(t), rc = plain(zc, a * RAD) + tailOut(t);
  return (Math.hypot(Math.hypot(X, Y) - rc, (z - zc) * 0.86, (s - t) * 205 * RAD * rc) - r) * 0.93;
}
// Closed eyes: a soft groove along a curve laid on the face.
const EYE = Array.from({ length: 15 }, (_, i) => { const t = i / 14, x = 10 + 9.6 * t, z = 171.2 + 5.6 * t - 3 * Math.sin(Math.PI * t); let a = -45, b = 5; for (let k = 0; k < 30; k++) { const m = (a + b) / 2; if (head(x, m, z) > 0) a = m; else b = m; } return [x, a, z, 0.8 * (1 - Math.sin(Math.PI * t) ** 0.7)]; });
const eye = (x, y, z) => { let best = 9; for (let i = 0; i < 14; i++) { const [a, b, c, e] = EYE[i], u = EYE[i + 1][0] - a, v = EYE[i + 1][1] - b, w = EYE[i + 1][2] - c, t = clamp(((x - a) * u + (y - b) * v + (z - c) * w) / (u * u + v * v + w * w)); best = Math.min(best, Math.hypot(x - a - t * u, y - b - t * v, z - c - t * w) + e + t * (EYE[i + 1][3] - e)); } return best; };
function foxField(p) {
  const [x, y, z] = p, b = body(x, y, z), h = head(x, y, z), d0 = smin(b, h, 8), d = z > 48 ? d0 : smin(d0, tail(x, y, z), 2.5);
  if (d > 6) return -d;
  const dish = z < 178 ? 9 : earDish(Math.abs(x), y, z); let skin = smax(d, -dish, 1.5) + Math.max(0, 0.7 - z) * 0.8;
  if (y < 0 && z > 160 && z < 185) skin += 1.4 * (1 - step(0.2, 1.8, eye(Math.abs(x), y, z)));
  // Hollow: body and head each moved in. Thin behind the scoop of the ear so that it glows, solid behind the nose, solid foot ring.
  const inside = Math.max(smin(hollow(x, y, z), h + WALL, 6), 1.2 - dish, 6.5 - Math.hypot(x, y - NOSE[1], z - NOSE[2]), 6 - z);
  return -smax(smax(skin, -inside, 2), -opening(x, y, z), 2.2);
}
const HOLE = 33.4, ring = (r, z0, z1, r2 = r) => Manifold.cylinder(z1 - z0, r, r2, SEG).translate([0, 0, z0]);
const nose = (grow = 0) => Manifold.union([ring(3.6 + grow, 0, 3), Manifold.sphere(1, SEG).scale([4.9, 3.9, 3.6]).trimByPlane([0, 0, 1], 0).translate([0, 0, 3])]);
const noseIn = (s) => s.rotate([90 - noseTilt, 0, 0]).translate(NOSE).translate([0, 2.2, -0.4]);
/** The grid leaves small steps along sharp curves. Spread the corners evenly, then put each one back exactly on the surface. */
function even(solid, field, rounds = 4) {
  const m = solid.getMesh(), n = m.numVert, t = m.triVerts, p = new Float64Array(n * 3), deg = new Uint16Array(n), sum = new Float64Array(n * 3), q = [0, 0, 0], h = 0.02;
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = m.vertProperties[i * m.numProp + k];
  for (const v of t) deg[v]++;
  for (let r = 0; r < rounds; r++) {
    sum.fill(0); for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) { const a = t[i + e] * 3, b = t[i + (e + 1) % 3] * 3; sum[a] += p[b]; sum[a + 1] += p[b + 1]; sum[a + 2] += p[b + 2]; }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] += 0.4 * (sum[i * 3 + k] / deg[i] - p[i * 3 + k]);
  }
  for (let i = 0; i < n; i++) for (let r = 0; r < 3; r++) {
    for (let k = 0; k < 3; k++) q[k] = p[i * 3 + k];
    const f = field(q); if (Math.abs(f) < 0.004) break; const g = [0, 1, 2].map((k) => { q[k] += h; const d = (field(q) - f) / h; q[k] -= h; return d; }), l = g[0] ** 2 + g[1] ** 2 + g[2] ** 2, s = clamp(-f / Math.max(l, 0.15), -0.25, 0.25);
    for (let k = 0; k < 3; k++) p[i * 3 + k] += s * g[k];
  }
  return new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(p), triVerts: t }));
}
function fox() {
  const s = even(Manifold.levelSet(foxField, { min: [-74, -64, -3], max: [62, 74, 225] }, EDGE, 0, EDGE / 40), foxField).simplify(0.025).trimByPlane([0, 0, 1], 0);
  return s.subtract(footCut()).add(stops()).subtract(noseIn(ring(3.75, 0, 9)));
}
const BALL = { r: 24, z: 100.93 }, A0 = -45 * RAD, SEAT = [BALL.r * Math.cos(A0), BALL.z + BALL.r * Math.sin(A0)], turn = (pts) => Manifold.revolve(new CrossSection([pts]), SEG);
/** The ball: a thin white globe, open below, with a collar that drops into the cup. */
function ball() {
  const { r, z } = BALL, w = 0.9, arc = (R, from, to) => Array.from({ length: 73 }, (_, i) => { const a = from + (to - from) * i / 72; return [Math.max(0, R * Math.cos(a)), z + R * Math.sin(a)]; });
  const c = SEAT[0] - 1.37, s = SEAT[1], a1 = -Math.asin((z - s - 1.6) / (r - w));
  return turn([[c - 1.4, s - 4], [c, s - 4], [c, s], ...arc(r, A0, Math.PI / 2), ...arc(r - w, Math.PI / 2, a1), [c - 1.4, s + 0.2]]);
}
/** The cup: a trumpet from the LED puck up to the ball. It ends upright, so the socket for the ball keeps a full 1.2 mm wall. */
const FOOT = 9;
function cup() {
  const [r, z] = SEAT, w = 1.4, line = (g) => Array.from({ length: 61 }, (_, i) => { const t = i / 60, u = 1 - t; return [u ** 3 * 31.6 + 3 * u * u * t * 29.5 + 3 * u * t * t * r + t ** 3 * r - g, u ** 3 * (FOOT + 10) + 3 * u * u * t * (FOOT + 27) + 3 * u * t * t * (z - 40) + t ** 3 * z]; });
  return turn([[31.6 - w, FOOT], [31.6, FOOT], ...line(0), ...line(w).reverse()]).subtract(ring(SEAT[0] - 1.22, SEAT[1] - 4.3, SEAT[1] + 1)).subtract(facing(CABLE, Manifold.extrude(new CrossSection([[[-4, -1], [4, -1], [4, 7], [0, 11.5], [-4, 7]]]), 40).rotate([90, 0, 0]).translate([0, -20, FOOT])));
}
/** The light stand: goes in from below, turns a sixth of a round and locks. The puck lies on it, cooled from below through the two openings, which are also the grip. */
const LUGS = [0, 120, 240], CABLE = 150, facing = (a, s) => s.rotate([0, 0, a]);
const wedge = (deg, r = 60, h = 40) => { const n = 24, p = [[0, 0]]; for (let i = 0; i <= n; i++) { const a = (-90 - deg / 2 + deg * i / n) * RAD; p.push([r * Math.cos(a), r * Math.sin(a)]); } return Manifold.extrude(new CrossSection([p]), h).translate([0, 0, -h / 2]); };
const lugCone = (g) => ring(33 + g, 2.7, 6.2, 36.5 + g).add(ring(36.5 + g, 6.2, 9));
function stand() {
  let s = Manifold.union([ring(32.6, 0.5, 0.9, 33), ring(33, 0.9, 9), ring(33, 9, 13).subtract(ring(31.72, 9, 14)), ...LUGS.map((a) => lugCone(0).intersect(facing(a, wedge(38))))]);
  const grip = ring(23, 0, 10).subtract(Manifold.cube([15, 60, 30], true));
  return s.subtract(grip).subtract(facing(CABLE, Manifold.cube([5.4, 16, 40], true).translate([0, -34, 0])));
}
/** What the foot ring of the fox loses for the stand: the seat for the lugs, three ways in, and the way out for the cable. */
function footCut() {
  const seat = lugCone(0.35).translate([0, 0, 0.1]).add(ring(HOLE, -1, 12)).add(ring(36.85, 8, 14));
  const ways = LUGS.map((a) => ring(36.95, -1, 9).intersect(facing(a - 60, wedge(43))));
  return Manifold.union([seat, ...ways, facing(CABLE, Manifold.cube([5.4, 60, 8.6], true).translate([0, -58, 0]))]);
}
/** Stops on the foot ring so that the turn ends where the cable lines up, and small bumps to click over. */
const stops = () => Manifold.union(LUGS.flatMap((a) => [facing(a + 22.5, wedge(4)).intersect(ring(39, 5, 9)).subtract(ring(33.6, 4, 10)), facing(a - 20.6, Manifold.sphere(1.1, 32).translate([0, -36.1, 4.9]))]));
// ---------- parts on their own plates
const parts = { fox: process.env.QUICK ? Manifold.cube(9) : fox(), ball: ball(), cup: cup(), stand: stand(), nose: nose() }, inPlace = { ...parts, nose: noseIn(parts.nose) };
if (OUT) for (const [k, v] of Object.entries(inPlace)) stl(`${OUT}/${k}.stl`, v);
else {
  for (const [k, v] of Object.entries(parts)) save(`fox-lamp-${k}`, v);
  // For looking at only: everything in its place, light enough for a web page.
  const whole = Object.values(inPlace); let tol = 0.05, all; do { tol *= 1.3; all = whole.map((p) => p.simplify(tol)); } while (all.reduce((n, p) => n + p.numTri(), 0) > 19000);
  const dir = join(READY, "../whole"); mkdirSync(dir, { recursive: true }); stl(join(dir, "fox-lamp.stl"), Manifold.union(all)); console.log("whole: simplified by", tol.toFixed(2), "mm");
}
function stl(path, s) { const m = s.getMesh(), n = m.numTri, b = Buffer.alloc(84 + n * 50); b.writeUInt32LE(n, 80); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) b.writeFloatLE(m.vertProperties[m.triVerts[i * 3 + k] * m.numProp + c], 84 + i * 50 + 12 + k * 12 + c * 4); writeFileSync(path, b); console.log(path, n, 'genus', s.genus(), s.decompose().map((q) => Math.round(q.volume()))); }
