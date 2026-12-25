// Charging case sizes of Apple and Samsung earbuds, and the plain two-part resin cover for each. Designs are built on top of it. Unofficial: nothing here was tried on a real case.
//
//   import { MODELS, earbud } from "./earbuds.mjs";
//   const c = earbud("airpods-pro-3");
//   const parts = c.cover((x, y, z) => 1.5 * ribs(x, z) * c.fade(x, y, z));   // extra mm on top of the plain wall, 0 or more
//   console.log(c.check(parts)); c.export("carved", parts);                    // models/ready/carved-case-airpods-pro-3-body.stl and -lid.stl
//
// For airpods-pro-2, export also writes models/whole/<design>-case.stl, the shut cover for the folder page (c.whole does only that).
// Run one model per process: several in a row fill the memory of the geometry engine and it stops with "Aborted()".
// Axes: x right, y back (hinge side), z up. Front is -y. x 0 and y 0 are the middle, z 0 is the lowest point of the case. All mm.
//   c.away(x, y, z)   distance to the charging case, minus inside, good to 12 mm out     c.keep(x, y, z)   distance to the nearest place that must stay free, minus inside it
//   c.fade(x, y, z)   0 in and next to those places and on the charging side, 1 elsewhere: multiply your relief by it
//   c.caseBody, c.caseLid   the charging case itself   c.cavity.body, c.cavity.lid   the room for it with clearance   c.free()   the free places as a solid to subtract
//   c.open(solid, degrees)   turns a lid about the hinge   c.shape   corner sizes   c.fitRing(), c.exportRing("carved")   a thin cage to try the size with first; add it when c.ring is true
// cover(depth, { edge: 0.4, reach: 5, wall: 1.7, solid }): solid(x, y, z) is your own distance (minus inside) joined to the outside, for horns and the like; the free places are cut from it too.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Manifold, READY, loft, save } from "./kit.mjs";

// How sure each number is: "maker" printed by the maker, "drawing" read by scale off the maker's drawing (about 0.1), "photo" measured in a review photo (1 to 2 mm off is possible), "guess".
const DRAWINGS = "https://developer.apple.com/download/files/accessories/dimensional-drawings/", SAME_EDGE = { rz: 11.8, n: 2.11 };
/** A place that must stay free: a pill on one face, `at` its middle (x and z, on the bottom x and y, on the right side y and z), size its full length and height. */
const pill = (face, at, size, what) => ({ face, at, size, what });
const APPLE_PORTS = (left, right) => pill("bottom", [(left + right) / 2, 0], [right - left + .6, 7.4], "port, microphone and speaker");
// face: corner seen from the front, bottom and top [across, up, power of the superellipse]. edge: the same seen from the side. plan: the same seen from above.
export const MODELS = {
  "airpods-4": {
    name: "AirPods 4", fits: ["AirPods 4", "AirPods 4 with Active Noise Cancellation"], w: 50.08, h: 46.2, d: 21.18, // maker
    seam: 32.02, lidSeam: 32.17, hinge: { y: 9.6, z: 34.05 }, opens: 115, // drawing, the angle maker
    face: [[17.26, 17.3, 2.5], [17.1, 17.13, 2.47]], edge: [[10.59, 11.71, 2.11], [10.59, 11.6, 2.11]], plan: [12.1, 10.59, 2.16], // drawing
    window: { half: 24.4, low: 29, high: 36.9 }, // the maker asks for at least 39.04 x 7.63
    holes: [pill("front", [0, 27.52], [2.9, 2.9], "status light"), APPLE_PORTS(-12.2, 15.6)], // maker, places across by drawing
    charge: "back", sources: [DRAWINGS + "wireless-charging-case-usb-c-for-airpods-4.pdf", "https://support.apple.com/en-us/121204"],
    note: "Setup is a double tap on the front, which Apple says a cover may hinder.",
  },
  "airpods-3": {
    name: "AirPods 3", fits: ["AirPods 3 with Lightning case", "AirPods 3 with MagSafe case"], w: 54.4, h: 46.4, d: 21.4, // maker
    seam: 31.66, lidSeam: 31.81, hinge: { y: 9.72, z: 33.86 }, opens: 115,
    face: [[17.58, 17.53, 2.51], [16.97, 17.07, 2.43]], edge: [[10.7, 11.81, 2.11], [10.7, 11.8, 2.12]], plan: [12.21, 10.7, 2.16],
    window: { half: 26, low: 28.6, high: 36.7 }, // maker: 42.1 x 7.9
    holes: [pill("front", [0, 23.2], [2.9, 2.9], "status light"), pill("bottom", [0, 0], [14.2, 7.4], "port"), pill("back", [0, 18.45], [8.6, 8.6], "setup button")],
    charge: "back", sources: [DRAWINGS + "magsafe-charging-case-for-airpods-3rd-generation.pdf"],
  },
  "airpods-pro-2": {
    name: "AirPods Pro 2", fits: ["AirPods Pro 2 with USB-C case", "AirPods Pro 2 with Lightning case"], w: 60.62, h: 45.21, d: 21.7, // maker
    seam: 30.32, lidSeam: 30.47, hinge: { y: 9.9, z: 32.5 }, opens: 115,
    face: [[18.22, 18.26, 2.63], [17.23, 17.29, 2.47]], edge: [[10.85, 11.94, 2.11], [10.85, 11.96, 2.11]], plan: [12.37, 10.85, 2.16],
    window: { half: 29, low: 27.3, high: 35.4 }, // maker: 49 x 7.9
    holes: [pill("front", [0, 22.57], [2.9, 2.9], "status light"), APPLE_PORTS(-15.4, 19.5), pill("back", [0, 16.4], [10.5, 10.5], "setup button"), pill("right", [0, 22.61], [5.4, 10], "lanyard loop")],
    charge: "back", sources: [DRAWINGS + "magsafe-charging-case-usb-c-for-airpods-pro-2nd-generation.pdf", DRAWINGS + "magsafe-charging-case-for-airpods-pro-2nd-generation.pdf"],
  },
  "airpods-pro-3": {
    name: "AirPods Pro 3", fits: ["AirPods Pro 3"], w: 62.22, h: 47.22, d: 21.84, // maker
    seam: 32.31, lidSeam: 32.46, hinge: { y: 9.92, z: 34.35 }, opens: 115,
    face: [[17.51, 17.57, 2.5], [17.63, 17.66, 2.52]], edge: [[10.92, 11.97, 2.11], [10.92, 12.2, 2.13]], plan: [12.44, 10.92, 2.16],
    window: { half: 29.6, low: 29.1, high: 37.2 }, // maker: 49.7 x 7.9
    holes: [pill("front", [0, 26.31], [2.9, 2.9], "status light"), APPLE_PORTS(-13.1, 17.3), pill("right", [0, 23.61], [5.4, 10], "lanyard loop")],
    charge: "back", sources: [DRAWINGS + "magsafe-charging-case-for-airpods-pro-3.pdf"], note: "Setup is a double tap on the front, which a cover may hinder.",
  },
  // From here on only the width, height and depth come from the maker. `ring`: try the fit ring before printing a cover. The split has 0.5 to spare on both sides of the measured line.
  "airpods-2": {
    name: "AirPods 1 and 2", fits: ["AirPods 1", "AirPods 2 with Charging Case", "AirPods 2 with Wireless Charging Case"], w: 44.3, h: 53.5, d: 21.3, ring: true, // maker
    seam: 40.4, lidSeam: 41.4, hinge: { y: 9.6, z: 40.9 }, opens: 100, // photo, hinge and angle guess
    face: [[16, 14, 2.5], [14.5, 13, 2.5]], edge: [[10.65, 11.8, 2.11], [10.65, 11.8, 2.11]], plan: [12, 10.65, 2.16], // photo, seen from the side and above guess
    window: { half: 20.6, low: 36.6, high: 45.6 }, holes: [pill("front", [0, 32.5], [4.5, 4.5], "status light of the wireless case"), pill("bottom", [0, 0], [13.6, 7.4], "port"), pill("back", [0, 18.7], [9, 18.2], "setup button, low on the wired case and high on the wireless one")], // photo
    charge: "back", sources: ["https://support.apple.com/en-us/111855", "https://support.apple.com/en-us/111856", "https://www.ifixit.com/Teardown/AirPods+2+Teardown/121471"],
  },
  "airpods-pro-1": {
    name: "AirPods Pro 1", fits: ["AirPods Pro 1 with Wireless Charging Case", "AirPods Pro 1 with MagSafe Charging Case"], w: 60.6, h: 45.2, d: 21.7, ring: true, // maker, the same as AirPods Pro 2 to 0.02
    seam: 29.9, lidSeam: 30.9, hinge: { y: 9.9, z: 32.5 }, opens: 115, // guess: taken from AirPods Pro 2, like the corners
    face: [[18.22, 18.26, 2.63], [17.23, 17.29, 2.47]], edge: [[10.85, 11.94, 2.11], [10.85, 11.96, 2.11]], plan: [12.37, 10.85, 2.16],
    window: { half: 29, low: 26.8, high: 35.9 }, holes: [pill("front", [0, 22.57], [4.5, 4.5], "status light"), pill("bottom", [0, 0], [13.6, 7.4], "port"), pill("back", [0, 16.4], [10.5, 13], "setup button")], // guess
    charge: "back", sources: ["https://support.apple.com/en-us/111859", DRAWINGS + "magsafe-charging-case-for-airpods-pro-2nd-generation.pdf"],
  },
  "galaxy-buds-3": {
    name: "Galaxy Buds3", fits: ["Galaxy Buds3", "Galaxy Buds3 Pro", "Galaxy Buds3 FE"], w: 58.9, h: 48.7, d: 24.4, ring: true, // maker
    seam: 29.4, lidSeam: 30.4, hinge: { y: 11.1, z: 31.8 }, opens: 105, // photo, hinge and angle guess
    face: [[18, 18, 2.4], [17, 17, 2.4]], edge: [[12.2, 13, 2.2], [12.2, 12.5, 2.1]], plan: [13.5, 12.2, 2.16], // photo
    window: { half: 28, low: 26, high: 35.4 }, holes: [pill("front", [0, 22.6], [5, 5], "status light"), pill("bottom", [0, 0], [14, 7.8], "port"), pill("bottom", [13.3, 0], [9.5, 9.5], "pairing button")], // photo
    charge: "back", sources: ["https://www.samsung.com/ca/mobile-accessories/galaxy-buds3-pro-charging-case-ep-qr630cwegca", "https://news.samsung.com/global/samsung-introduces-galaxy-buds3-fe", "https://www.soundguys.com/samsung-galaxy-buds3-pro-review-119540"],
  },
  // These two lie flat: the big face is on top, the port is at the back, wireless charging comes from below.
  "galaxy-buds-2": {
    name: "Galaxy Buds2", fits: ["Galaxy Buds2", "Galaxy Buds2 Pro", "Galaxy Buds Pro", "Galaxy Buds FE"], w: 50.1, h: 27.8, d: 50.2, flat: true, ring: true, // maker, the largest of the four
    seam: 14.5, lidSeam: 15.5, hinge: { y: 23, z: 16.5 }, opens: 95, // photo, hinge and angle guess
    face: [[14, 12.5, 2.1], [14, 12, 2.1]], edge: [[14, 12.5, 2.1], [14, 12, 2.1]], plan: [18, 18, 2.15], // plan from the FCC label drawing, the rest photo
    window: { half: 20, low: 11.5, high: 21 }, holes: [pill("front", [0, 9], [5, 6], "status light"), pill("back", [0, 9.5], [16, 12], "port")], // photo
    charge: "bottom", sources: ["https://www.samsung.com/global/galaxy/galaxy-buds2/specs/", "https://www.samsungmobilepress.com/media-assets/galaxy-buds2-pro?tab=specs", "https://www.samsung.com/ae/support/mobile-devices/galaxy-buds-fe-specifications-and-design/", "https://m.gsmarena.com/samsung_galaxy_buds2_leak_through_fcc_pictures_of_buds_and_case-news-49356.php"],
  },
  "galaxy-buds-4": {
    name: "Galaxy Buds4", fits: ["Galaxy Buds4", "Galaxy Buds4 Pro"], w: 51, h: 28.3, d: 51, flat: true, ring: true, // maker
    seam: 14.1, lidSeam: 15.1, hinge: { y: 23.4, z: 16.1 }, opens: 95, // photo, hinge and angle guess
    face: [[13, 11.5, 2.2], [13, 12, 2.2]], edge: [[13, 11.5, 2.2], [13, 12, 2.2]], plan: [18, 18, 2.2], // photo
    window: { half: 20, low: 11, high: 20.6 }, holes: [pill("front", [0, 8], [5, 6], "status light"), pill("back", [-3.5, 9], [25, 12], "port, hinge plate and pairing button")], // photo
    charge: "bottom", sources: ["https://news.samsung.com/global/samsung-unveils-all-new-galaxy-buds4-series-with-ultimate-sound", "https://www.gsmarena.com/samsung_galaxy_buds4_pro_review-news-72379.php"],
  },
};
/** Resin fit: clearance all round, plain wall, and how far each cover stops short of the case's own split. */
export const FIT = { gap: .2, wall: 1.7, seam: .07 }, CHARGE_LIMIT = 2.5; // Apple: no more than 2.5 mm between case and charger, 1 is better

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)); export const step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; }, smax = (a, b, k) => -smin(-a, -b, k);
/** How far a superellipse corner has drawn in at distance t from its end. */
const inset = ([r, up, n], t) => t >= up ? 0 : r * (1 - Math.max(0, 1 - (1 - Math.max(0, t) / up) ** n) ** (1 / n));
const biggest = (s) => s.decompose().sort((a, b) => b.volume() - a.volume())[0];

export function earbud(key) {
  const m = MODELS[key]; if (!m) throw new Error(`No model "${key}". There are: ${Object.keys(MODELS).join(", ")}`);
  const { w, h, d } = m, [rx, ry, rn] = m.plan;
  const W = (z) => w / 2 - Math.max(inset(m.face[0], z), inset(m.face[1], h - z)), D = (z) => d / 2 - Math.max(inset(m.edge[0], z), inset(m.edge[1], h - z));
  // ---- The case as a solid: the outline from above, drawn in towards the bottom and the top.
  const q = []; for (let i = 0; i <= 44; i++) { const a = i / 44 * Math.PI / 2, c = Math.max(0, Math.cos(a)) ** (2 / rn), s = Math.sin(a) ** (2 / rn); q.push([(w / 2 - rx + rx * c) / (w / 2), (d / 2 - ry + ry * s) / (d / 2)]); }
  const across = Math.ceil((w / 2 - rx) / .8), along = Math.ceil((d / 2 - ry) / .8); for (let i = 1; i <= across; i++) q.push([q[44][0] * (1 - i / across), 1]);
  if (along > 0) q.unshift(...Array.from({ length: along }, (_, i) => [1, q[0][1] * i / along])); // the quarter from the right to the back
  const half = [...q, ...q.slice(0, -1).reverse().map(([x, y]) => [-x, y])], round = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [x, -y])];
  const levels = Array.from({ length: 141 }, (_, i) => clamp(h / 2 * (1 - Math.cos(Math.PI * i / 140)), .004, h - .004)), whole = loft(levels.map((z) => round.map(([x, y]) => [x * W(z), y * D(z), z])));
  const caseBody = whole.trimByPlane([0, 0, -1], -m.seam), caseLid = whole.trimByPlane([0, 0, 1], m.lidSeam);

  // ---- Distance to it on a grid: every node learns its nearest surface point from its neighbours, near the surface the distance is to that point's plane.
  const G = .65, M = 13, N = [w, d, h].map((v) => Math.ceil((v + 2 * M) / G) + 1), LO = [-w / 2 - M, -d / 2 - M, -M], [X, Y, Z] = N, XY = X * Y, near = new Int32Array(XY * Z).fill(-1), dist = new Float32Array(XY * Z).fill(1e9);
  const mesh = whole.refineToLength(.5).getMesh(), v = mesh.vertProperties, k = mesh.numProp, nor = new Float32Array(mesh.numVert * 3);
  for (let i = 0; i < mesh.numTri; i++) { const t = [0, 1, 2].map((j) => mesh.triVerts[i * 3 + j]), u = [0, 1, 2].map((e) => v[t[1] * k + e] - v[t[0] * k + e]), o = [0, 1, 2].map((e) => v[t[2] * k + e] - v[t[0] * k + e]), r = [u[1] * o[2] - u[2] * o[1], u[2] * o[0] - u[0] * o[2], u[0] * o[1] - u[1] * o[0]]; for (const p of t) for (let e = 0; e < 3; e++) nor[p * 3 + e] += r[e]; }
  const offer = (o, a, b, c, p) => { if (p < 0) return; const e = (LO[0] + a * G - v[p * k]) ** 2 + (LO[1] + b * G - v[p * k + 1]) ** 2 + (LO[2] + c * G - v[p * k + 2]) ** 2; if (e < dist[o]) { dist[o] = e; near[o] = p; } };
  for (let p = 0; p < mesh.numVert; p++) { const l = Math.hypot(nor[p * 3], nor[p * 3 + 1], nor[p * 3 + 2]) || 1; for (let e = 0; e < 3; e++) nor[p * 3 + e] /= l; const [a, b, c] = [0, 1, 2].map((e) => Math.floor((v[p * k + e] - LO[e]) / G)); for (let i = 0; i < 8; i++) { const A = a + (i & 1), B = b + (i >> 1 & 1), C = c + (i >> 2); offer(A + B * X + C * XY, A, B, C, p); } }
  const steps = []; for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a + b * 3 + c * 9 < 0) steps.push([a, b, c, a + b * X + c * XY]);
  for (let pass = 0; pass < 4; pass++) { const back = pass % 2; for (let j = 0; j < XY * Z; j++) { const o = back ? XY * Z - 1 - j : j, a = o % X, b = Math.floor(o / X) % Y, c = Math.floor(o / XY); for (const [i, l, e, by] of steps) { const s = back ? -1 : 1, A = a + s * i, B = b + s * l, C = c + s * e; if (A >= 0 && B >= 0 && C >= 0 && A < X && B < Y && C < Z) offer(o, a, b, c, near[o + s * by]); } } }
  const inside = (x, y, z) => { if (z <= 0 || z >= h) return false; const a = Math.abs(x) / W(z) * w / 2, b = Math.abs(y) / D(z) * d / 2; if (a >= w / 2 || b >= d / 2) return false; const e = a - w / 2 + rx, f = b - d / 2 + ry; return e <= 0 || f <= 0 || (e / rx) ** rn + (f / ry) ** rn < 1; };
  const grid = dist; for (let o = 0; o < grid.length; o++) { const p = near[o], a = [LO[0] + o % X * G, LO[1] + Math.floor(o / X) % Y * G, LO[2] + Math.floor(o / XY) * G], far = Math.sqrt(dist[o]), flat = Math.abs(a.reduce((s, q2, e) => s + (q2 - v[p * k + e]) * nor[p * 3 + e], 0)); grid[o] = (inside(...a) ? -1 : 1) * (far * far - flat * flat < .3 ? flat : far); }
  function away(x, y, z) {
    const a = clamp((x - LO[0]) / G, 0, X - 1.001), b = clamp((y - LO[1]) / G, 0, Y - 1.001), c = clamp((z - LO[2]) / G, 0, Z - 1.001), i = Math.floor(a), j = Math.floor(b), l = Math.floor(c), u = a - i, t = b - j, s = c - l, o = i + j * X + l * XY;
    const f = (p) => (grid[p] * (1 - u) + grid[p + 1] * u) * (1 - t) + (grid[p + X] * (1 - u) + grid[p + X + 1] * u) * t; return f(o) * (1 - s) + f(o + XY) * s;
  }

  // ---- Places that must stay free
  const { half: leafHalf, low, high } = m.window, mid = m.seam + .1;
  /** The leaf-shaped window over the hinge: it runs out into the split at both sides. */
  const leaf = (x, z) => { const s = Math.max(0, 1 - (Math.abs(x) / leafHalf) ** 4.5) ** .7, t = z < mid ? (mid - z) / (mid - low) : (z - mid) / (high - mid); return Math.max((t - s) * 3, Math.abs(x) - leafHalf); };
  const hole = ({ face, at, size }, x, y, z) => {
    if (face === "front" ? y > 0 : face === "back" ? y < 0 : face === "right" ? x < 0 : z > h * .3) return 99;
    const a = Math.abs((face === "right" ? y : x) - at[0]), b = Math.abs((face === "bottom" ? y : z) - at[1]), r = Math.min(...size) / 2;
    return Math.hypot(Math.max(a - size[0] / 2 + r, 0), Math.max(b - size[1] / 2 + r, 0)) - r;
  };
  const keep = (x, y, z) => { let e = y > 0 ? leaf(x, z) : 99; for (const p of m.holes) e = Math.min(e, hole(p, x, y, z)); return e; };
  const fade = (x, y, z) => step(.6, 3, keep(x, y, z)) * (m.charge === "back" ? 1 - step(d / 2 - 9.6, d / 2 - 1, y) : step(-.5, 7, z));

  const c = { ...m, key, away, keep, fade, caseBody, caseLid, shape: { face: m.face, edge: m.edge, plan: m.plan } };
  c.open = (s, deg) => s.translate([0, -m.hinge.y, -m.hinge.z]).rotate([-deg, 0, 0]).translate([0, m.hinge.y, m.hinge.z]);
  const box = (by) => ({ min: [-w / 2 - by, -d / 2 - by, -by], max: [w / 2 + by, d / 2 + by, h + by] });
  let made; Object.defineProperty(c, "cavity", { get() {
    if (made) return made; const all = Manifold.levelSet((p) => FIT.gap - away(...p), box(1.2), .5), at = Math.min(m.seam - .5, m.edge[0][1] + 1, h - m.edge[1][1]);
    return made = { body: all.add(all.slice(at).extrude(m.seam + 3 - at).translate([0, 0, at])), lid: all.add(all.slice(m.lidSeam + .05).extrude(4).translate([0, 0, m.lidSeam - 3.95])) }; // straight mouths, so each cover slides on
  } });
  c.free = () => { const cut = Manifold.levelSet((p) => -keep(...p), box(7), .45); return cut.subtract(Manifold.levelSet((p) => -1 - away(...p), box(1), .7)); };
  c.field = (depth, { wall = FIT.wall, solid } = {}) => (x, y, z) => { // minus inside
    const e = away(x, y, z); if (e < -1.5) return -1.5; if (e > 11) return e;
    let f = e - FIT.gap - wall - Math.max(0, depth(x, y, z)) + .2 * Math.exp(-(((z - mid) / .5) ** 2)); if (solid) f = Math.min(f, solid(x, y, z)); if (f > 1.5) return f;
    if (y > 0) f = smax(f, -leaf(x, z), .9);
    for (const p of m.holes) { const g = hole(p, x, y, z), small = Math.min(...p.size) < 6; if (g < 3) f = smax(f, -(g - (small ? .25 : .12) * Math.max(0, e - 1)), small ? .3 : .8); } // holes open outwards
    return f;
  };
  c.cover = (depth = () => 0, { edge = .4, reach = 5, wall, solid } = {}) => {
    const f = c.field(depth, { wall, solid }), outer = Manifold.levelSet((p) => -f(...p), box(reach + 2), edge);
    return { body: biggest(outer.trimByPlane([0, 0, -1], FIT.seam - m.seam).subtract(c.cavity.body).simplify(.01)), lid: biggest(outer.trimByPlane([0, 0, 1], m.lidSeam + FIT.seam).subtract(c.cavity.lid).simplify(.01)) };
  };
  /** Overlaps in mm3 with the lid shut and swept to fully open and 3 degrees more, the least clearance to the case and the most material on the charging side. */
  c.check = ({ body, lid }) => {
    const over = (a, b) => +a.intersect(b).volume().toFixed(3), hits = [], least = (s) => { const g = s.getMesh(); let e = 9; for (let i = 0; i < g.numVert; i++) e = Math.min(e, away(...g.vertProperties.subarray(i * g.numProp, i * g.numProp + 3))); return +e.toFixed(2); };
    const shut = over(body, caseBody) + over(lid, caseLid) + over(body, lid) + over(body, caseLid) + over(lid, caseBody);
    for (let a = 1; a <= m.opens + 3; a += a < 12 ? 1 : 3) { const l = c.open(lid, a), n = over(l, body) + over(l, caseBody) + over(c.open(caseLid, a), body); if (n) hits.push([a, +n.toFixed(3)]); }
    const b = body.boundingBox(), charge = +(m.charge === "back" ? b.max[1] - d / 2 : -b.min[2]).toFixed(2), clearance = [least(body), least(lid)];
    return { ok: !shut && !hits.length && Math.min(...clearance) >= .14 && charge <= CHARGE_LIMIT, shut, hits, clearance, charge, pieces: [body.decompose().length, lid.decompose().length], ml: [body, lid].map((s) => +(s.volume() / 1000).toFixed(1)) };
  };
  /** Both print mouth down with the supports inside, leaning so the plain back carries the rest. */
  c.turn = ({ body, lid }, lean = 25) => ({ body: body.rotate([180 + lean, 0, 0]), lid: lid.rotate([-lean, 0, 0]) });
  c.export = (design, parts, lean) => { const t = c.turn(parts, lean); if (key === "airpods-pro-2") c.whole(design, parts); return [save(`${design}-case-${key}-body`, t.body), save(`${design}-case-${key}-lid`, t.lid)]; };
  /** The finished cover, shut and upright with its front to -y, light enough (1.5 MB) for the folder page: models/whole/<design>-case.stl. */
  c.whole = (design, { body, lid }) => { let s = body.add(lid); for (let e = .01; s.numTri() > 29500 && e < .3; e *= 1.35) s = s.simplify(e); mkdirSync(join(READY, "../whole"), { recursive: true }); return save(`../whole/${design}-case`, s); };
  /** The body cover as a thin cage: it shows the size, the split, the light and the port before resin goes into a whole cover. */
  c.fitRing = () => { const { body } = c.cover(undefined, { wall: 1.2, edge: .5 }), b = 80; return biggest(body.intersect(Manifold.union([Manifold.cube([b, b, 5]).translate([-b / 2, -b / 2, m.seam - 5]), Manifold.cube([14, b, b], true), Manifold.cube([b, 14, b], true)]))); };
  c.exportRing = (design) => save(`${design}-case-${key}-fit-ring`, c.fitRing().rotate([180, 0, 0]));
  return c;
}
