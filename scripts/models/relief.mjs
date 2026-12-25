// What the dragon and himalaya earbud cases share: a smooth skin round a charging case that can be walked over, in real mm, so a pattern keeps its size on every case.
// x is width, y is depth (front is -y), z is height with 0 at the case's lowest point.
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Manifold, Mesh, READY } from "./kit.mjs";
await MeshoptSimplifier.ready;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; }, smax = (a, b, k) => -smin(-a, -b, k);
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Numbers that look random and are the same every time. */
export const dice = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Keeps a distance function in a table (cell G) and hands back a quick, slightly smoothed one with its direction. `passes` smooths small steps away. */
export function skin(away, w, h, d, G = .6, passes = 2) {
  const LO = [-w / 2 - 8, -d / 2 - 8, -8], N = [w + 16, d + 16, h + 16].map((x) => Math.ceil(x / G) + 1), X = N[0], Y = X * N[1]; let T = new Float32Array(Y * N[2]);
  for (let c = 0, o = 0; c < N[2]; c++) for (let b = 0; b < N[1]; b++) for (let a = 0; a < X; a++, o++) T[o] = away(LO[0] + a * G, LO[1] + b * G, LO[2] + c * G);
  for (let k = 0; k < passes; k++) for (const o of [1, X, Y]) { const g = T.slice(); for (let i = o; i < g.length - o; i++) g[i] = (T[i - o] + 2 * T[i] + T[i + o]) / 4; T = g; }
  const far = (x, y, z) => { const a = clamp((x - LO[0]) / G, 0, X - 1.001), b = clamp((y - LO[1]) / G, 0, N[1] - 1.001), c = clamp((z - LO[2]) / G, 0, N[2] - 1.001), i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, o = i + j * X + k * Y, l = (q) => (T[q] * (1 - u) + T[q + 1] * u) * (1 - v) + (T[q + X] * (1 - u) + T[q + X + 1] * u) * v; return l(o) * (1 - (c - k)) + l(o + Y) * (c - k); };
  const out = (x, y, z, e = .5) => unit([far(x + e, y, z) - far(x - e, y, z), far(x, y + e, z) - far(x, y - e, z), far(x, y, z + e) - far(x, y, z - e)]);
  /** The nearest point that lies `rise` outside the case. */
  const onto = (p, rise = 0) => { for (let i = 0; i < 4; i++) p = add(p, out(...p), rise - far(...p)); return p; };
  return { far, out, onto };
}
/** Walks `mm` over the skin towards U (minus is away from it), as steeply as it can. Stops where the skin faces U. */
export function climb(S, p, mm, rise = 0, U = [0, 0, 1]) {
  const n = Math.max(1, Math.ceil(Math.abs(mm) / .5)), s = mm / n;
  for (let i = 0; i < n; i++) { const o = S.out(...p), up = add(U, o, -dot(o, U)); if (len(up) < .12) break; p = S.onto(add(p, unit(up), s), rise); }
  return p;
}
/** A line round the case in the plane through O that faces U, with the distance s from the middle of the front, plus to the right. */
export function girdle(S, O, U = [0, 0, 1], rise = 0) {
  const back = cross(U, [1, 0, 0]), pts = []; for (let i = 0; i < 1440; i++) { const a = -Math.PI / 2 + i / 1440 * 2 * Math.PI, dir = add([Math.cos(a), 0, 0], back, Math.sin(a)); let lo = 0, hi = 60; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (S.far(...add(O, dir, m)) > rise) hi = m; else lo = m; } pts.push(add(O, dir, lo)); }
  const run = [0]; for (let i = 1; i <= pts.length; i++) run.push(run[i - 1] + len(sub(pts[i % pts.length], pts[i - 1]))); const all = run.at(-1);
  return { length: all, at: (s) => { s = ((s % all) + all) % all; let a = 0, b = pts.length; while (b - a > 1) { const m = (a + b) >> 1; if (run[m] > s) b = m; else a = m; } const t = (s - run[a]) / (run[b] - run[a]), p = pts[a], q = pts[b % pts.length]; return p.map((x, k) => mix(x, q[k], t)); } };
}
/** Finds which of many things (each { at, reach }) can touch a point. */
export function near(list, C = 3) {
  const bins = new Map(), key = (a, b, c) => (a + 64) * 16384 + (b + 64) * 128 + c + 64, none = [];
  for (const q of list) { const lo = q.at.map((x) => Math.floor((x - q.reach) / C)), hi = q.at.map((x) => Math.floor((x + q.reach) / C)); for (let a = lo[0]; a <= hi[0]; a++) for (let b = lo[1]; b <= hi[1]; b++) for (let c = lo[2]; c <= hi[2]; c++) { const k = key(a, b, c); (bins.get(k) ?? bins.set(k, []).get(k)).push(q); } }
  return (x, y, z) => bins.get(key(Math.floor(x / C), Math.floor(y / C), Math.floor(z / C))) ?? none;
}
export const biggest = (s) => s.decompose().sort((a, b) => b.volume() - a.volume())[0];
/** Only the outer skin of a solid: closed bubbles inside, where resin would stay, are filled. */
export function filled(solid) {
  const m = solid.getMesh(), t = m.triVerts, up = Array.from({ length: m.numVert }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let i = 0; i < t.length; i += 3) { up[top(t[i])] = top(t[i + 1]); up[top(t[i + 1])] = top(t[i + 2]); }
  const many = new Map(); for (let i = 0; i < t.length; i += 3) many.set(top(t[i]), (many.get(top(t[i])) ?? 0) + 1); if (many.size === 1) return solid;
  const main = [...many].sort((a, b) => b[1] - a[1])[0][0], keep = []; for (let i = 0; i < t.length; i += 3) if (top(t[i]) === main) keep.push(t[i], t[i + 1], t[i + 2]);
  return new Manifold(new Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: Uint32Array.from(keep) }));
}
/** The solid where f is below 0. */
export const carve = (f, min, max, cell) => Manifold.levelSet((p) => -f(p[0], p[1], p[2]), { min, max }, cell);
/** The mesh with fewer triangles, its surface moved by no more than `mm`; nothing if the result would not be a closed solid. */
function fewer(solid, mm) {
  const m = solid.getMesh(), p = m.vertProperties, [q] = MeshoptSimplifier.simplify(m.triVerts, p, 3, 3, mm, ["ErrorAbsolute"]), used = new Map(), v = [], t = new Uint32Array(q.length);
  q.forEach((x, i) => { let n = used.get(x); if (n === undefined) { used.set(x, n = v.length / 3); v.push(p[x * 3], p[x * 3 + 1], p[x * 3 + 2]); } t[i] = n; });
  try { const s = new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(v), triVerts: t })); if (s.status() === "NoError" && Math.abs(s.volume() / solid.volume() - 1) < .01) return s; } catch { /* not closed: the caller takes the other simplifier */ }
}
/** Few enough triangles for a small file: the surface moves by .02 mm, or as little over that as it takes. */
export function slim(solid, most = 29500) {
  let from = filled(solid);
  for (const mm of [.02, .025, .03, .035, .04, .045, .05, .06, .07, .085, .1]) { const s = fewer(from, mm) ?? from.simplify(mm); if (s && s.numTri() <= most) return filled(biggest(s)); if (s) from = s; }
  throw new Error("could not make the mesh small enough");
}
/** Cuts a free place out of f, minus inside: k is the distance to the place, d how far outside the wall's lowest surface the point lies. It opens outwards. */
export const clear = (f, k, d) => k < 3 ? smax(f, -(k - .12 * Math.max(0, d + .7)), .8) : f;
/** Cuts a cover in two along a line of your own. outer(x, y, z): the outside, minus inside; split(x, y, z): distance to the line, minus on the lid's side; reach: how far the line strays below and above the case's own split. */
export function parted(c, S, outer, split, { cell = .3, reach = [13, 5], gap = .3 } = {}) {
  const min = [-c.w / 2 - 6, -c.d / 2 - 6, -5], max = [c.w / 2 + 6, c.d / 2 + 6, c.h + 6], low = c.seam - reach[0], high = c.seam + reach[1], raw = carve(outer, min, max, cell), whole = fewer(raw, .008) ?? raw.simplify(.008);
  const cut = (f) => carve(f, [min[0], min[1], low - 1], [max[0], max[1], high + 1], .4), top = whole.trimByPlane([0, 0, 1], high), { y: hy, z: hz } = c.hinge;
  const turns = []; for (let a = 1; a < 90; a += a < 16 ? 1 : 2) turns.push([Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180)]);
  // What reaches below the hinge swings forwards on its way up: the body gives way to every place the lid passes.
  const bodySide = (x, y, z) => { const at = split(x, y, z), far = S.far(x, y, z); let d = at - gap / 2; if (d < -1 || d > 8 || far < -1 || far > 7) return -d; for (const [co, si] of turns) { const Y = hy + (y - hy) * co - (z - hz) * si, Z = hz + (y - hy) * si + (z - hz) * co; if (Z > high || Z < low) continue; const f = S.far(x, Y, Z); if (f > 0 && f < 5.4) d = Math.min(d, Math.max(split(x, Y, Z) - .12, f - 5.2)); } return -d; };
  // And the lid gives way where its lower edge at the back would swing into the earbud case.
  const lidSide = (x, y, z) => { let d = split(x, y, z) + gap / 2; if (d > 1 || y < 0 || z > c.seam + .5) return d; for (const [co, si] of turns) { const Y = hy + (y - hy) * co + (z - hz) * si, Z = hz - (y - hy) * si + (z - hz) * co; if (Z < c.seam + .1) d = Math.max(d, Math.min(.2 - S.far(x, Y, Z), c.seam + .1 - Z)); } return d; };
  const lid = top.add(whole.intersect(cut(lidSide))).subtract(c.cavity.lid.add(c.cavity.body)), body = whole.trimByPlane([0, 0, -1], -low).add(whole.intersect(cut(bodySide))).subtract(c.cavity.body);
  return { lid: slim(biggest(lid)), body: slim(biggest(body)) };
}
/** The command line of both designs: builds the sizes named, or all, one process each because the geometry engine never gives memory back, and writes the parts and their description. */
export async function deliver(design, build, script, text) {
  const { earbud, MODELS } = await import("./earbuds.mjs"), [first, ...more] = process.argv.slice(2);
  if (!first || more.length) { for (const key of first ? [first, ...more] : Object.keys(MODELS)) spawnSync(process.execPath, [fileURLToPath(script), key], { stdio: "inherit" }); return; }
  const c = earbud(first), parts = build(c), seen = c.check(parts), apple = first.startsWith("airpods"), list = c.fits.length > 1 ? `${c.fits.slice(0, -1).join(", ")} and ${c.fits.at(-1)}` : c.fits[0], file = `${design}-case-${first}`;
  console.log(first, JSON.stringify(seen)); if (!seen.ok) throw new Error(`${file} does not pass its checks`);
  c.export(design, parts); if (c.ring) { const ring = c.fitRing; c.fitRing = () => slim(ring()); c.exportRing(design); }
  writeFileSync(join(READY, `${file}.json`), JSON.stringify({
    name: `${text.title}, ${apple ? "Apple" : "Samsung"} ${apple ? list : list.replace(/(, | and )Galaxy /g, "$1")}`, about: text.about, kind: "resin",
    parts: [{ file: `${file}-body.stl`, name: text.names[0], copies: 1 }, { file: `${file}-lid.stl`, name: text.names[1], copies: 1 }, ...(c.ring ? [{ file: `${file}-fit-ring.stl`, name: "Fit ring, print and try this first", copies: 1 }] : [])],
    material: "Tough or ABS-like resin, or standard resin with 10 to 20% flexible resin mixed in. Plain standard resin is brittle and can crack when the case is dropped or pushed in.", settings: { layer_height: "0.05" }, supports: true,
    needs: [`About ${Math.round((seen.ml[0] + seen.ml[1]) * (c.flat ? 2 : 1.5)) + (c.ring ? 3 : 0)} ml of resin with supports, an estimate`, "Two thin strips of double-sided tape, about 0.1 mm thick, to hold the lid", "Isopropyl alcohol, gloves and a UV lamp"],
    assembly: ["Keep the parts turned as they are: opening down, leaning back. Put supports inside and on the back, none on the front.", ...(c.ring ? ["Print the fit ring first. It should slide on without force and line up with the split, the light and the port."] : []), "Wash well between the raised lines, dry, then cure. Stop curing when the surface is no longer sticky, too long makes it brittle.", "Sand the support marks off, then slide the body cover on from below without force.", "Tape the lid cover on and open it slowly once to check that it clears.", text.finish],
    limits: `Only checked on the computer, never on a real case. Room for the case is 0.2 mm all round, the wall under the pattern is about 1.5 mm. ${text.detail} ${c.ring ? "Some sizes of this case were read from photos, so try the fit ring first. " : ""}In the model the lid opens to ${c.opens} degrees without touching. Wireless charging has up to ${seen.charge} mm of resin and air and may be slower. Not made or approved by ${apple ? "Apple" : "Samsung"}.`,
    sources: c.sources,
  }, null, 2) + "\n");
}
