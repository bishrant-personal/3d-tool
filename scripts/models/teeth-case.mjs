// Teeth case: a two-part cover shaped like a dental plaster cast, so the earbud case opens like a mouth. For resin printers. Unofficial, not tried on a real case.
// node scripts/models/teeth-case.mjs [model ...] writes teeth-case-<model>-body.stl and -lid.stl, and a fit ring where sizes are less sure, for every size in earbuds.mjs, or only the ones named.
// Import build(key) for the parts in place, closed.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { FIT, MODELS, earbud, smax, smin, step } from "./earbuds.mjs";

// x right, y back, z up, front is -y. mm.
const WALL = 2, BACK = 1.6; // the back stays flat and thin for wireless charging
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
/** Where two surfaces meet, a true round edge of radius r. */
const round = (a, b, r) => Math.min(Math.max(a, b), -r) + Math.hypot(Math.max(a + r, 0), Math.max(b + r, 0));

// Teeth from the middle outwards: width, crown height, how far it stands out, shape. Real average crowns at about 0.85.
const UPPER = [[7.5, 8.7, 2, "incisor"], [5.7, 7.6, 1.75, "incisor"], [6.5, 8.6, 2.3, "canine"], [6, 7.3, 2, "premolar"], [5.8, 6.7, 1.9, "premolar"], [8, 6.1, 1.9, "molar"], [7.8, 5.8, 1.9, "molar"], [7.2, 5.5, 1.8, "molar"]];
const LOWER = [[4.7, 7.2, 1.45, "incisor"], [5.1, 7.3, 1.5, "incisor"], [5.9, 8.2, 1.9, "canine"], [6, 7, 1.8, "premolar"], [6, 6.4, 1.8, "premolar"], [8.6, 5.8, 1.8, "molar"], [8.4, 5.6, 1.8, "molar"], [7.8, 5.4, 1.7, "molar"]];

/** The dental arch: a line round the case, with more room at the front. Gives, for a point seen from above, how far along it is (s, 0 in the middle) and how far outside (v). */
function arch(c) {
  const cav = (x, y, z) => c.away(x, y, z) - FIT.gap, pts = [], mid = c.widest, O = [0, 2];
  for (let i = 0; i <= 720; i++) {
    const f = Math.PI * i / 720, dx = Math.sin(f), dy = -Math.cos(f); let lo = 0, hi = 80;
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, x = O[0] + dx * m, y = O[1] + dy * m, front = step(6, -8, y) * (1 - step(4, c.w / 2 + 2, Math.abs(x))); if (cav(x, y, mid) - 1.7 - 2.1 * front > 0) hi = m; else lo = m; }
    pts.push([O[0] + dx * lo, O[1] + dy * lo]);
  }
  const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // A table is much quicker than searching the line for each of the millions of points.
  const N = 0.25, W = 48, nx = W / N + 1, ny = 2 * 38 / N + 1, S = new Float32Array(nx * ny), V = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = i * N, y = j * N - 38; let best = 1e9, s = 0, v = 0;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, ay] = pts[k], ex = pts[k + 1][0] - ax, ey = pts[k + 1][1] - ay, l = ex * ex + ey * ey, t = clamp(((x - ax) * ex + (y - ay) * ey) / l, 0, 1), px = x - ax - ex * t, py = y - ay - ey * t, d = px * px + py * py;
      if (d < best) { best = d; s = at[k] + t * Math.sqrt(l); v = Math.sqrt(d) * Math.sign(ey * px - ex * py || 1); }
    }
    S[j * nx + i] = s; V[j * nx + i] = v;
  }
  const line = (x, y, out) => {
    const X = clamp(Math.abs(x) / N, 0, nx - 1.001), Y = clamp((y + 38) / N, 0, ny - 1.001), i = X | 0, j = Y | 0, a = X - i, b = Y - j, q = j * nx + i, mix = (T) => (T[q] * (1 - a) + T[q + 1] * a) * (1 - b) + (T[q + nx] * (1 - a) + T[q + nx + 1] * a) * b;
    out[0] = mix(S) * (x < 0 ? -1 : 1); out[1] = mix(V);
  };
  line.until = (y) => at[pts.findIndex((p) => p[1] > y)]; // how long the line is from the middle to this far back
  return line;
}

/** One tooth. u across, v out of the arch, w from the biting edge (0) towards the root. */
function tooth(u, v, w, [W, H, T, kind]) {
  const hw0 = W / 2 - 0.07, t = clamp(w / H, 0, 1.2), n = u / hw0;
  const tip = kind === "canine" ? 1.15 * Math.abs(n) ** 1.3 : kind === "premolar" ? 0.75 * Math.abs(n) ** 1.5 : kind === "molar" ? 0.35 - 0.35 * Math.cos(n * Math.PI * 2 + Math.PI) : 0.14 * n * n;
  const hw = hw0 * (1 - (kind === "molar" ? 0.1 : 0.2) * step(0.25, 1.05, t));
  // Outline: soft corners at the biting edge, an arch at the gum.
  const rTop = hw * 0.92, rTip = Math.min(1.35, hw * 0.5), mid = H * 0.5, up = w > mid, r = up ? rTop : rTip, qx = Math.abs(u) - hw + r, qz = (up ? w - H : tip - w) + r;
  const d2 = Math.min(Math.max(qx, qz), 0) + Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) - r;
  let face = T * (1 - 0.3 * Math.abs(n) ** 2.4) - 0.75 * (1 - t) ** 2 - 0.55 * Math.max(t - 0.4, 0) ** 1.5;
  if (kind === "canine") face += 0.3 * Math.exp(-n * n * 9) - 0.1; else if (kind === "molar") face -= 0.4 * Math.exp(-n * n * 60) * step(1, 0.35, t); else if (kind === "incisor") face -= 0.08 * (Math.exp(-((Math.abs(n) - 0.36) ** 2) * 50)) * step(0.75, 0.2, t);
  return round(d2, v - face, 1.15);
}

/** A block cut by flat planes with softened edges, like a trimmed cast. Each plane: direction and wall outside the case. */
function block(c, planes, soft) {
  const list = planes.flatMap(([n, wall]) => n[0] ? [[n, wall], [[-n[0], n[1], n[2]], wall]] : [[n, wall]]).map(([n, wall]) => { const l = Math.hypot(...n), [a, b, d] = n.map((q) => q / l); let far = -1e9; for (const [x, y, z] of c.points) far = Math.max(far, a * x + b * y + d * z); return [a, b, d, far + FIT.gap + wall]; });
  return (x, y, z) => { let d = -1e3; for (const p of list) d = smax(d, p[0] * x + p[1] * y + p[2] * z - p[3], soft); return d; };
}

export function fields(c) {
  const { seam, h } = c, light = c.holes.find((p) => p.what.startsWith("status light")).at[1], sv = [0, 0];
  c.points = [c.caseBody, c.caseLid].flatMap((s) => { const m = s.getMesh(); return Array.from({ length: m.numVert }, (_, i) => [...m.vertProperties.subarray(i * m.numProp, i * m.numProp + 3)]); });
  const most = (i) => Math.max(c.face[i][1], c.edge[i][1]); c.widest = (most(0) + h - most(1)) / 2;
  const cav = (x, y, z) => c.away(x, y, z) - FIT.gap, along = arch(c);
  // The bite runs through the status light where it can, and climbs to the split of the case at the sides, like a smile.
  // The flat cases have room for a longer row round the sides, but less height.
  const drop = c.flat ? 2.2 : clamp(seam - light - 0.4, 3.5, 5.8), backU = along.until(c.flat ? 6 : -0.5), backL = along.until(c.flat ? 2 : -4.2), late = c.lidSeam - seam, foot = c.flat ? 4 : 7;
  // Teeth are only ever scaled as a whole. A smaller case gets fewer of them instead of narrow ones.
  const want = clamp((h - seam + drop) / 20.3, 0.8, 1.08), fill = (list, long, near) => [4, 5, 6, 7, 8].map((n) => ({ n, k: long / list.slice(0, n).reduce((s, q) => s + q[0], 0) })).sort((a, b) => Math.abs(Math.log(a.k / near)) - Math.abs(Math.log(b.k / near)))[0];
  const place = (list, { n, k }) => { let s = 0; return list.slice(0, n).map(([w, high, t, kind]) => { const from = s; s += w * k; return { m: (from + s) / 2, from, to: s, k, real: [w, high, t, kind], spec: [w * k, high * k, t * k, kind] }; }); };
  const fu = fill(UPPER, backU, want), fl = fill(LOWER, backL, fu.k), U = place(UPPER, fu), L = place(LOWER, fl), last = backU;
  const bite = (s) => { const a = Math.abs(s); return seam - drop + (drop - 0.9) * Math.min(a / last, 1) ** 2 + 0.9 * step(last - 1, last + 5, a); };
  const pick = (list, a) => { let i = 0; while (i < list.length - 1 && a > list[i].to) i++; return i; };
  const one = (q, u, v, w) => q.k * tooth(u / q.k, v / q.k, w / q.k, q.real);
  const row = (list, s, v, w) => { let d = 1e3; const a = Math.abs(s), i = pick(list, a); for (let k = Math.max(0, i - 1); k <= Math.min(list.length - 1, i + 1); k++) d = smin(d, one(list[k], a - list[k].m, v, w), 0.4); return i === 0 ? smin(d, one(list[0], -a - list[0].m, v, w), 0.4) : d; };
  /** How far the gum stands out: recessed behind the teeth, a rolled margin that dips between them, soft root ridges above. */
  const gum = (list, s, w) => {
    const end = list.at(-1).to, a = Math.abs(s), i = pick(list, a), { m, spec: [W, H] } = list[i], n = clamp((a - m) / (W / 2), -1.2, 1.2), fade = 1 - step(end - 1, end + 5, a);
    const next = list[clamp(i + Math.sign(n || 1), 0, list.length - 1)].spec[1], edgeH = H + (next - H) * 0.5 * step(0.2, 1, Math.abs(n)), line = edgeH - 0.75 - 3 * Math.abs(n) ** 2.4;
    const between = step(0.6, 1, Math.abs(n)) * step(0.15 * H, 0.5 * H, w), lip = step(-0.6, 0.9, w - line), root = Math.cos(n * Math.PI / 2) ** 2 * step(line, line + 2, w) * (1 - step(line + 2, line + 10, w));
    return fade * (0.55 + 0.32 * between * (1 - lip) + 0.6 * lip + 0.6 * root * (list[i].spec[3] === "canine" ? 1.35 : 1)) + (1 - fade) * 0.35;
  };
  const top = block(c, [[[0, 0, 1], WALL], [[0.5, 0, 0.87], 1.9], [[0.9, 0, 0.5], 2.1], [[1, 0, 0], 3.1], [[0.09, -1, 0], 4], [[0.72, -0.7, 0], 3.2], [[0, 1, 0], BACK], [[0.75, 0.66, 0], 2], [[0, -0.62, 0.78], 2.7], [[0.6, -0.55, 0.62], 2.2], [[0, 0.72, 0.7], 1.7]], 0.8);
  const base = block(c, [[[0, 0, -1], c.flat ? BACK : 2.3], [[0.5, 0, -0.87], 1.9], [[0.9, 0, -0.5], 2.1], [[1, 0, 0], 3.1], [[0, -1, 0], 4.7], [[0.42, -0.9, 0], 4.1], [[0.8, -0.6, 0], 3.2], [[0, 1, 0], BACK], [[0.75, 0.66, 0], 2], [[0, -0.66, -0.75], 4.1], [[0.6, -0.55, -0.62], 2.3], [[0, 0.72, -0.7], 3]], 0.8);
  // The top and bottom corners are cut back so the outline follows the case instead of being a box.
  const cutTop = block(c, [[[0.5, 0, 0.87], 2.3], [[0.9, 0, 0.5], 2.7], [[0, -0.5, 0.87], 4]], 3), cutBase = block(c, [[[0.5, 0, -0.87], 2.3], [[0.9, 0, -0.5], 2.7], [[0, -0.5, -0.87], 4]], 3);
  const backFace = (y) => y - (c.d / 2 + FIT.gap + BACK);
  // The status light shines out through a drop-shaped gap: round where the light is, narrowing up between the two middle teeth.
  const spot = c.holes.find((p) => p.what.startsWith("status light")), wide = Math.min(...spot.size) / 2, tip = seam - drop + 2.6;
  const slot = (x, z) => { const t = clamp((z - light) / (tip - light), 0, 1); return (Math.hypot(x, z - light - t * (tip - light)) - wide * (1 - t) - 0.35 * t) * 0.9; };
  const pill = ({ size: [a, b], at }, u, v) => { const r = Math.min(a, b) / 2; return Math.hypot(Math.max(Math.abs(u - at[0]) - a / 2 + r, 0), Math.max(Math.abs(v - at[1]) - b / 2 + r, 0)) - r; };
  const { half } = c.window, low = c.window.low - 1.8, high = c.window.high + 0.8, mid = seam + 0.1, on = (f) => c.holes.filter((p) => p.face === f), front = on("front"), bottom = on("bottom"), behind = on("back"), right = on("right");
  /** The window over the hinge, a little taller than asked, so the lid still opens fully if the hinge sits half a millimetre from where the drawings put it. */
  const leaf = (x, z) => { const s = Math.max(0, 1 - (Math.abs(x) / half) ** 4.5) ** 0.7, t = z < mid ? (mid - z) / (mid - low) : (z - mid) / (high - mid); return Math.max((t - s) * 3, Math.abs(x) - half); };
  const open = (d, x, y, z) => {
    const out = Math.max(0, c.away(x, y, z) - 1);
    if (y > 0) { d = smax(d, -leaf(x, z), 0.8); for (const p of behind) d = smax(d, -(pill(p, x, z) - 0.25 * out), 0.8); }
    if (y < 0 && Math.abs(x) < 6) { d = smax(d, -slot(x, z), 0.3); for (const p of front) d = smax(d, -(pill(p, x, z) - 0.06 * out), 0.3); }
    if (z < 7) { let g = 99; for (const p of bottom) g = smin(g, pill(p, x, y), 4); d = smax(d, -(g - 0.3 * out), 0.7); }
    if (x > 0) for (const p of right) d = smax(d, -(pill(p, y, z) - 0.25 * out), 0.8);
    return d;
  };
  const lid = (x, y, z) => {
    if (z < seam - 8) return seam - 7 - z;
    along(x, y, sv); const s = sv[0], v = sv[1], b = bite(s), w = z - b, a = Math.abs(s);
    let d = smax(smax(v - gum(U, s, w), z - (h - 1.5), 2), cutTop(x, y, z), 2);
    d = smin(d, smax(top(x, y, z), h - 4.6 - z, 2), 2.6);
    d = smax(d, backFace(y), 0.8);
    d = smax(d, b + 0.4 + late * step(last, last + 5, a) - z, 0.7);
    if (a < U.at(-1).to + 2 && w < 12) d = smin(d, row(U, s, v, w), 0.75);
    return open(smax(d, -cav(x, y, Math.max(z, c.widest)), 0.35), x, y, z);
  };
  const body = (x, y, z) => {
    if (z > seam + 3) return z - seam - 2;
    along(x, y, sv); const s = sv[0], v = sv[1], b = bite(s), w = b + 0.45 - z, a = Math.abs(s);
    let d = smax(smax(v - gum(L, s, w), 2.5 - z, 2), cutBase(x, y, z), 2);
    d = smin(d, smax(base(x, y, z), z - foot, 2), 3);
    d = smax(d, backFace(y), 0.8);
    d = smax(d, z - b + 0.95 - 0.7 * step(last, last + 5, a), 0.7);
    if (a < L.at(-1).to + 2 && w < 12) d = smin(d, row(L, s, v + 0.35, w), 0.75);
    if (z > seam - 9) d = smax(d, 0.45 - lid(x, y, z), 0.3);
    return open(smax(d, -cav(x, y, Math.min(z, c.widest)), 0.35), x, y, z);
  };
  return { lid, body, teeth: { upper: fu, lower: fl, drop } };
}

/** Closed and in place. `cell` is the sculpting grid. Simplifying moves the surface by 0.02 mm, or a little more where a file would be over 1.5 MB. */
export function build(key, cell = 0.28, most = 29900) {
  const c = earbud(key), f = fields(c), X = c.w / 2 + 7, Y0 = -c.d / 2 - 9, Y1 = c.d / 2 + 3.5, moved = {};
  const solid = (part, g, lo, hi) => {
    const whole = Manifold.levelSet((p) => -g(...p), { min: [-X, Y0, lo], max: [X, Y1, hi] }, cell).decompose().sort((a, b) => b.volume() - a.volume())[0];
    for (let by = 0.02; ; by += 0.004) { const s = whole.simplify(by); if (s.numTri() <= most) { moved[part] = +by.toFixed(3); return s; } }
  };
  return { c, ...f, moved, parts: { lid: solid("lid", f.lid, c.seam - 8, c.h + 4), body: solid("body", f.body, -4, c.seam + 3) } };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const keys = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(MODELS);
  // A process for each size: one process building all nine was seen to abort halfway.
  if (keys.length > 1) for (const key of keys) { if (spawnSync(process.execPath, [process.argv[1], key], { stdio: "inherit" }).status) process.exit(1); }
  else {
    const { c, parts } = build(keys[0]), found = c.check(parts); console.log(keys[0], JSON.stringify(found));
    if (!found.ok) throw new Error(`${keys[0]}: the cover does not fit`);
    // Mouth down, leaning so the teeth face up and the supports stand inside.
    c.export("teeth", parts); if (c.ring) save(`teeth-case-${keys[0]}-fit-ring`, c.fitRing().simplify(0.02).rotate([180, 0, 0]));
  }
}
