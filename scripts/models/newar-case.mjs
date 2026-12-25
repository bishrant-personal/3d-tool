// "Newar window": an earbud case cover built like a house of the Kathmandu Valley. The lid is a two-tier tiled roof, the body a brick wall with a carved lattice window. For resin.
// node scripts/models/newar-case.mjs [model ...]
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, loft } from "./kit.mjs";
import { MODELS, FIT as CASE, earbud } from "./earbuds.mjs";

// x is width, y is depth (front is -y), z is height with 0 at the case's lowest point. All mm.
const FIT = { room: CASE.gap, wall: 1.55 }; // clearance all round, wall behind the brick joints
// Sizes of the carving. They never stretch: a wider case gets more bricks, tiles, struts and lattice cells.
const LATTICE = 2.7, BRICK = [5.6, 2.05, .42], TILE = 2.8, STRUT = 7.6;
const all = (list) => Manifold.union(list), sum = (list) => CrossSection.union(list);
const biggest = (s) => s.decompose().sort((a, b) => b.volume() - a.volume())[0];

// ---- Round the building: a rectangle with round corners, walked from the middle of the front. ----
const ring = ({ ax, yf, yb, r }) => {
  const f = ax - r, q = Math.PI * r / 2, e = yb - yf - 2 * r, half = 2 * f + 2 * q + e;
  const at = (s) => { const g = s < 0 ? -1 : 1; let t = Math.abs(s), x, y, nx, ny;
    if (t <= f) [x, y, nx, ny] = [t, yf, 0, -1]; else if ((t -= f) <= q) { const a = t / r; [nx, ny] = [Math.sin(a), -Math.cos(a)]; [x, y] = [f + r * nx, yf + r + r * ny]; }
    else if ((t -= q) <= e) [x, y, nx, ny] = [ax, yf + r + t, 1, 0]; else if ((t -= e) <= q) { const a = t / r; [nx, ny] = [Math.cos(a), Math.sin(a)]; [x, y] = [f + r * nx, yb - r + r * ny]; } else [x, y, nx, ny] = [f - (t - q), yb, 0, 1];
    return [g * x, y, g * nx, ny]; };
  const stops = [0]; for (const k of [.5, 1]) stops.push(f * k); for (let i = 1; i <= 8; i++) stops.push(f + q * i / 8); stops.push(f + q + e / 2, f + q + e); for (let i = 1; i <= 8; i++) stops.push(f + q + e + q * i / 8); stops.push(half - f / 2, half);
  return { half, f, q, e, at, stops: [...stops, ...stops.slice(1, -1).reverse().map((s) => -s)] };
};
const row = (o, z, lift = () => 0) => { const R = ring(o); return R.stops.map((s) => { const [x, y] = R.at(s); return [x, y, z + lift(x, y)]; }); };
const mixed = (a, b, t, out = 0) => ({ ax: a.ax + (b.ax - a.ax) * t + out, yf: a.yf + (b.yf - a.yf) * t - out, yb: a.yb + (b.yb - a.yb) * t + out, r: Math.max(.6, a.r + (b.r - a.r) * t + out) });

// ---- Flat pieces of carving, drawn as seen from the front and standing out from n0 to n1. Later they are wrapped round the body. ----
const plate = (cs, n0, n1, top = 1) => cs.extrude(n1 - n0, 0, 0, [top, top]).rotate([90, 0, 0]).translate([0, -n0, 0]);
const box = (s0, s1, n0, n1, z0, z1) => Manifold.cube([s1 - s0, n1 - n0, z1 - z0]).translate([s0, -n1, z0]);
/** A box whose top slopes back to the wall. It is for the back, which leans over the plate in the print: a square ledge there would start in mid-air. */
const sloped = (s0, s1, n0, n1, z0, z1, d = n1 + .1) => Manifold.hull([s0, s1].flatMap((s) => [[s, -n0, z0], [s, -n1, z0], [s, -n1, z1 - d], [s, .1, z1], [s, -n0, z1]]));
/** A block with its front edges taken off, so it catches the light. */
const block = (s0, s1, n0, n1, z0, z1, c = .15) => { const w = s1 - s0, h = z1 - z0, a = (d, n) => [[s0 + d, -n, z0 + d], [s1 - d, -n, z0 + d], [s1 - d, -n, z1 - d], [s0 + d, -n, z1 - d]]; c = Math.min(c, w / 3, h / 3); return Manifold.hull([...a(0, n0), ...a(0, n1 - c), ...a(c, n1)]); };
const circle = (x, y, r, n = 14) => CrossSection.circle(r, n).translate([x, y]);
const stroke = (pts, w0, w1 = w0) => sum(pts.slice(1).map((p, i) => { const r = (k) => (w0 + (w1 - w0) * k / (pts.length - 1)) / 2; return CrossSection.hull([circle(...pts[i], r(i), 10), circle(...p, r(i + 1), 10)]); }));
const mirror = (m) => [m, m.mirror([1, 0, 0])];

/** The house wall in flat view: bricks, cornice, window, struts. */
function facade(c, W, R) {
  const { seam } = c, bricks = [], add = [], squat = seam < 22;
  const strutTop = seam - CASE.seam, strutLow = seam - (squat ? 4.6 : 6.4), corniceHigh = squat ? 1.7 : 2.4, cornice = strutLow - corniceHigh, foot = squat ? 1.5 : 2.4;
  const back = R.f + R.q + R.e + R.q * .5; // from here on it is the back
  // Bricks in running bond, the course height settled so whole courses fit.
  const [bl, bh, joint] = BRICK, z0 = foot + 1.3, rows = Math.round((seam - z0) / (bh + 0)), h = (seam - z0) / rows, across = Math.round(R.half * 2 / bl), l = R.half * 2 / across;
  for (let i = 0; i < rows; i++) for (let k = 0; k < across; k++) { const s = -R.half + (k + (i & 1 ? .5 : 0)) * l, z = z0 + i * h, b = (a, e) => bricks.push((Math.max(Math.abs(a), Math.abs(e)) > R.half - R.f - R.q ? sloped : box)(a, e, -.3, .42, z + (i ? joint / 2 : -.2), z + h - joint / 2)); if (s + l > R.half + .01) { b(s + joint / 2, R.half); b(-R.half, s + l - 2 * R.half - joint / 2); } else b(s + joint / 2, s + l - joint / 2); }
  // Plinth: two stepped courses. Cornice: fillet, a row of beam ends, and a slab.
  const band = (n, a, b) => { bricks.push(block(-back, back, -.3, n, a, b, .15)); for (const g of [1, -1]) bricks.push(sloped(Math.min(g * (back - .5), g * (R.half + .4)), Math.max(g * (back - .5), g * (R.half + .4)), -.3, Math.min(n, .62), a, b, Math.min(.65, (b - a) * .75))); };
  band(1.05, foot - .6, foot + .45); band(.7, foot + .3, z0 + .1);
  const q = corniceHigh / 2.4; band(.75, cornice, cornice + .55 * q); band(.6, cornice + .4 * q, cornice + 1.7 * q); band(1.35, cornice + 1.65 * q, cornice + corniceHigh);
  const beams = Math.floor(back / 2); for (let i = -beams; i <= beams; i++) bricks.push(box(i * 2 - .56, i * 2 + .56, .3, 1.15, cornice + .5 * q, cornice + 1.75 * q));

  // ---- The window ----
  const base = z0 + (squat ? -.4 : .5), full = squat ? strutTop - .05 : cornice, sill = squat ? 1.3 : 2.1, lintel = squat ? 1.4 : 2.2, tall = full - base - sill - lintel, ny = Math.min(6, Math.floor((tall - .8) / LATTICE + .02)), spare = Math.max(0, tall - ny * LATTICE - 3.4), low = base + spare * .5, high = full - spare * .5, room = high - low - sill - lintel;
  const nx = 2 * Math.floor(Math.min(R.f * 2 - (squat ? 15 : 22), ny * LATTICE * (squat ? 2.4 : 1.8)) / LATTICE / 2) + (ny & 1), w = nx * LATTICE / 2, hh = ny * LATTICE / 2, mid = low + sill + room / 2;
  const jamb = w + 1.5, slim = squat ? 0 : 1.75, post = jamb + 1.35 + slim, edge = post + 1.5, wide = Math.min(edge + (squat ? 5.5 : 9), R.f + 1.2);
  const rect = (a, b, x0 = 0, z = mid) => CrossSection.square([a * 2, b * 2], true).translate([x0, z]);
  // Side wings: the frame sweeps out along the lintel and the sill, narrow in the middle.
  const top = high, bottom = low, H = top - bottom, sweep = (x) => { const p = []; for (let i = 0; i <= 8; i++) { const t = i / 8, k = H * .38 * t; p.push([edge + (x - edge) * (1 - Math.sin(t * Math.PI / 2)) ** 1.25, bottom + .9 + k]); } return p; };
  const lower = sweep(wide), upper = lower.map(([x, z]) => [x, bottom + top - z]).reverse(), right = [[wide, bottom], ...lower, ...upper, [wide, top]];
  const shape = new CrossSection([[[0, bottom], ...right, [0, top]]]), inner = shape.offset(-.85, "Round", 2, 16).simplify(.03), whole = (cs) => sum([cs, cs.mirror([1, 0])]);
  const room_ = plate(whole(shape.offset(.42, "Round", 2, 16).simplify(.03)), 0, 3);
  add.push(plate(whole(shape), -.3, .45), plate(whole(shape.subtract(inner)), .3, .95));
  // Beads along the sweep, cut to the rim so that none hangs over its edge.
  const rim = shape.subtract(inner), path = [...lower, ...upper]; let run = 0; for (let i = 1; i < path.length; i++) { const [a, b] = [path[i - 1], path[i]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); for (; run < d; run += 1.25) { const t = run / d, x = a[0] + (b[0] - a[0]) * t - .42, z = a[1] + (b[1] - a[1]) * t; if (z > bottom + 1 && z < top - 1) add.push(...mirror(plate(CrossSection.circle(.38, 6).intersect(rim.translate([-x, -z])), .8, 1.3, .55).translate([x, 0, z]))); } run -= d; }
  // Leaf scrolls in the four corners of the wings.
  if (!squat) for (const g of [1, -1]) {
    const cx = edge + 2.55, cz = mid - g * (H / 2 - 2.75), curl = []; for (let i = 0; i <= 14; i++) { const a = 5.2 * i / 14, r = 1.5 * (1 - i / 19); curl.push([cx + Math.cos(a + 2.6) * r, cz + g * Math.sin(a + 2.6) * r]); }
    const tail = []; for (let i = 0; i <= 10; i++) { const t = i / 10; tail.push([cx + .7 + t * (wide - cx - 2.6), cz - g * (1.05 - .1 * t - .55 * Math.sin(t * Math.PI))]); }
    const leaf = (x, z, a, n) => CrossSection.hull([circle(0, 0, .3), circle(n * .5, 0, .46), circle(n, 0, .14)]).rotate(a).translate([x, z]);
    const art = sum([stroke(curl, .62, .5), circle(...curl.at(-1), .5), stroke(tail, .6, .34), leaf(cx - .9, cz + g * 1.2, g * 100, 1.7), leaf(cx + .7, cz + g * 1.1, g * 40, 1.5), leaf(cx + 1.7, cz - g * .3, g * 25, 1.5)]).intersect(inner.offset(.2)).simplify(.03);
    add.push(...mirror(plate(art, -.3, .95)));
  }
  // Frames stepping back towards the lattice, as deep as the wall allows.
  const frame = (o, i, n) => plate(rect(w + o, hh + o).subtract(rect(w + i, hh + i)), -.2, n);
  add.push(frame(1.5, .95, 1.75), frame(1.05, .45, 1.3), frame(.5, 0, .85));
  const hole = plate(rect(w + .02, hh + .02), -.35, 3);
  // Lattice: two layers of battens at 45 degrees, one lying over the other.
  const bat = [], bw = .78, open = rect(w + .3, hh + .3); for (const g of [1, -1]) { const list = []; for (let k = -nx - ny; k <= nx + ny; k++) if ((k + nx + ny) % 2 === 0) list.push(CrossSection.square([80, bw], true).rotate(45 * g).translate([k * LATTICE / 2, mid])); bat.push(plate(sum(list).intersect(open), -.45, g > 0 ? .78 : .42)); }
  const lattice = bat;
  // Turned pillars on both sides, on a block, under a stepped bracket capital.
  const pz = low + sill, ph = top - lintel - pz, prof = [[0, 0], [1.2, 0], [1.2, .9], [.8, 1.05], [1.05, 1.5], [1.1, 2], [.72, 2.6]]; const n = Math.max(1, Math.round((ph - 4.2) / 1.6)), dz = (ph - 4.2) / n; for (let i = 0; i < n; i++) prof.push([.7, 2.6 + dz * (i + .12)], [1.04, 2.6 + dz * (i + .4)], [1.04, 2.6 + dz * (i + .72)]);
  prof.push([.75, ph - 1.5], [1.1, ph - 1], [1.2, ph - .6], [1.2, ph], [0, ph]);
  if (!squat) { const pillar = new CrossSection([prof]); add.push(...mirror(pillar.revolve(12).translate([post, -.75, pz])), ...mirror(pillar.scale([.68, 1]).revolve(10).translate([jamb + .75, -.75, pz])), ...mirror(box(jamb - .1, post, -.3, .6, pz, pz + ph))); }
  else add.push(...mirror(block(post - .7, post + .7, 0, 1.5, pz, pz + ph)));
  // Lintel in three steps, brackets over the pillars. Sill as a tray that tapers down, with a lotus-leaf row.
  const y = top - lintel, u = lintel / 2.2; add.push(block(-post - 1.7, post + 1.7, 0, 1.7, y, y + .62 * u), block(-post - 2.5, post + 2.5, 0, 2, y + .56 * u, y + 1.2 * u), block(-wide + .35, wide - .35, 0, 1.55, y + 1.15 * u, y + 1.7 * u), block(-wide, wide, 0, 2.05, y + 1.62 * u, top + .05));
  for (const g of [1, -1]) add.push(block(g * post - 1.35, g * post + 1.35, 0, 2.15, y - .1, y + .66 * u), block(g * post - 1.95, g * post + 1.95, 0, 2.4, y + .56 * u, y + 1.22 * u));
  add.push(block(-post - 1.7, post + 1.7, 0, 2.05, low + sill - .7 * u, low + sill + .05)); const a = post + 1.1, tray = new CrossSection([[[-a, low + sill - .6 * u], [-a + 2, low + .35], [a - 2, low + .35], [a, low + sill - .6 * u]]]); add.push(plate(tray, 0, 1.4)); add.push(block(-wide, wide, 0, 1.25, low - .02, low + .5));
  const m = Math.floor((a - 1.6) / 1.5); if (!squat) for (let i = -m; i <= m; i++) add.push(plate(CrossSection.hull([circle(0, .3, .5, 12), circle(0, -.28, .16, 8)]), 1.2, 1.75, .6).translate([i * 1.5, 0, low + 1]));

  // ---- Struts leaning out from the wall to the eaves: a foot, a stem of overlapping leaves, a scroll under the roof. Corner struts are larger. ----
  const struts = [], reach = 2.75, strut = (at, k, big) => {
    const hs = strutTop - strutLow, lean = (t) => .15 + reach * k * t ** 1.1, w = big ? 1.2 : .92, n = squat ? 2 : 3, L = [];
    const bar = (t0, t1, w0, w1, d) => Manifold.hull([[t0, w0], [t1, w1]].flatMap(([t, x]) => [-x, x].flatMap((u) => [[at + u, 0, strutLow + hs * t], [at + u, -lean(t) - d, strutLow + hs * t]])));
    L.push(bar(0, .5, w * .7, w * .78, .1), bar(.5, 1, w * .78, w * .95, .1), bar(0, .1, w * 1.15, w * 1.15, .75), bar(.88, 1, w * 1.3, w * 1.3, .4));
    for (let i = 0; i < n; i++) { const t = .2 + .56 * i / Math.max(1, n - 1), size = .8 + .28 * i / (n - 1); L.push(Manifold.sphere(1, Math.abs(at) < R.f + R.q ? 12 : 8).scale([w * size, .62 * size, hs * .5 / n]).rotate([24, 0, 0]).translate([at, -lean(t) - .28, strutLow + hs * t])); }
    struts.push(all(L));
  };
  const flat = R.f - 2.2, pairs = Math.max(1, Math.round((flat - STRUT / 2) / STRUT)), pitch = Math.min(flat / (pairs + .5), STRUT * 1.1);
  if (!squat) for (let i = 0; i <= pairs; i++) for (const g of [1, -1]) strut(g * pitch * (i + .5), 1, false);
  for (const g of [1, -1]) {
    strut(g * (R.f + R.q / 2), squat ? 1 : 1.12, true); const side = R.f + R.q - W.yf - W.r;
    if (!squat) for (const y of [-5.3, 5.2]) strut(g * (side + y), .9, false);
    else { for (const t of [.95]) strut(g * (R.f + R.q * t), 1, false); const end = c.hinge.y - 8, from = W.yf + W.r + 4, k = Math.round((end - from) / STRUT); for (let i = 0; i <= k; i++) strut(g * (side + from + (end - from) * i / k), .95, false); }
  }
  add.push(all(struts).trimByPlane([0, 0, -1], -strutTop));
  // The openings of the case get a frame: a lotus round the status light, a plain moulding round the loop and the button.
  for (const { face, at: [p, z], size: [a, b] } of c.holes) {
    if (face === "bottom") continue; const r = Math.min(a, b) / 2, pill = (o) => CrossSection.hull([1, -1].map((g) => circle(g * (a / 2 - r), g * (b / 2 - r), r + o, 32)));
    const put = (m) => { if (face === "back") for (const g of [1, -1]) add.push(m.translate([g * R.half - p, 0, z]).trimByPlane([-g, 0, 0], -R.half)); else (face === "front" ? lattice : add).push(m.translate([face === "front" ? p : R.f + R.q + p - W.yf - W.r, 0, z])); };
    if (face === "front") { const k = 10, petals = []; for (let i = 0; i < k; i++) petals.push(CrossSection.hull([circle(0, r + .5, .4, 6), circle(0, r + 1.15, .56, 8), circle(0, r + 1.75, .16, 6)]).rotate(i * 360 / k)); put(plate(circle(0, 0, r + 1.35, 40), -.45, 1.6)); put(plate(sum(petals), -.3, 2.05, .97)); put(plate(circle(0, 0, r + .62, 40), 1.2, 2.3)); }
    else { if (face === "back") put(plate(pill(1.7), -.05, .7, .9)); else { put(plate(pill(1.5), -.3, .5)); put(plate(pill(.8), 0, .95)); } }
  }
  return { wall: all(bricks).subtract(room_).add(all(add)).subtract(hole), hole, lattice: all(lattice), size: `${nx} x ${ny} cells` };
}

// ---- The roof: eaves, tile rows, a neck, a second roof, ridge and pinnacle ----
/** One tiled slope from ring a at za up to ring b at zb, with hip ribs. The corners of the eaves turn up a little. */
function slope(a, b, za, zb, rows, { lift = .9, hips = "all", rib = .85 } = {}) {
  const lo = 2 * a.ax, up = (o, t) => (x, y) => { if (hips === "front" && y > 0) return 0; const f = Math.hypot(Math.max(0, o.ax - Math.abs(x)), Math.max(0, y < (o.yf + o.yb) / 2 ? y - o.yf : o.yb - y)); return lift * (1 - t) ** 2 * Math.exp(-((f / 6) ** 2)); };
  const run = b.yf - a.yf, hyp = Math.hypot(run, zb - za), nx_ = (zb - za) / hyp, nz_ = run / hyp;
  const at = (t, out) => { const o = mixed(a, b, t, out * nx_); return row(o, za + (zb - za) * t + out * nz_, up(o, t)); }, list = [], joints = [], ribs = [];
  { const o = mixed(a, b, 0, .1), w = mixed(a, b, 0, -1.2); list.push(row(w, za - .75), row(o, za - .45, (x, y) => .55 * up(o, 0)(x, y))); } // eave edge: the thickness of the lowest tiles
  for (let k = 0; k < rows; k++) {
    list.push(at(k / rows, .48), at((k + .97) / rows, .03));
    const p = mixed(a, b, k / rows), q = mixed(a, b, (k + 1) / rows), z0 = za + (zb - za) * k / rows, z1 = za + (zb - za) * (k + 1) / rows, odd = (k & 1) / 2;
    const groove = (P, Q, side) => { const D = [Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]], pts = []; for (const t of [-.03, .93]) for (const h of [-.2, 1.1]) for (const w of [-.19, .19]) { const e = [P[0] + D[0] * t, P[1] + D[1] * t, P[2] + D[2] * t]; pts.push(side === "x" ? [e[0] + w, e[1] + Math.sign(P[1] - mid) * h * nx_, e[2] + h * nz_] : [e[0] + Math.sign(P[0]) * h * nx_, e[1] + w, e[2] + h * nz_]); } joints.push(Manifold.hull(pts)); };
    const mid = (p.yf + p.yb) / 2, nx = Math.floor(p.ax / TILE), ny = Math.ceil((p.yb - p.yf) / TILE); const lz = (x, y) => up(p, k / rows)(x, y);
    for (let i = -nx - 1; i <= nx + 1; i++) { const x = (i + odd) * TILE; if (Math.abs(x) > q.ax - .3) continue; for (const [y0, y1] of [[p.yf, q.yf], [p.yb, q.yb]]) groove([x, y0, z0 + lz(x, y0)], [x, y1, z1 + lz(x, y0)], "x"); }
    const m0 = Math.round(mid / TILE); for (let i = m0 - ny; i <= m0 + ny; i++) { const y = (i + odd) * TILE; if (y < q.yf + .3 || y > q.yb - .3) continue; for (const g of [1, -1]) groove([g * p.ax, y, z0 + lz(p.ax, y)], [g * q.ax, y, z1 + lz(p.ax, y)], "y"); }
  }
  // Hip ribs along the corners, a rounded nose at the eave.
  const dot = (t, r, h) => (g, e) => { const o = mixed(a, b, t), c0 = o.r * (1 - Math.SQRT1_2), x = o.ax - c0, y = e < 0 ? o.yf + c0 : o.yb - c0; return Manifold.sphere(r, 14).translate([g * x, y, za + (zb - za) * t + h + up(o, t)(x, y)]); };
  for (const e of hips === "front" ? [-1] : [-1, 1]) for (const g of [1, -1]) { const p = [[0, rib * 1.15, .25], [.12, rib, .1], [.35, rib * .95, .1], [1, rib * .8, .05]].map((q) => dot(...q)(g, e)); for (let i = 1; i < p.length; i++) ribs.push(Manifold.hull([p[i - 1], p[i]])); }
  return loft(list).subtract(all(joints)).add(all(ribs));
}
/** The pinnacle: a lotus foot, a bell and a rounded bud. */
const gajur = (k) => new CrossSection([[[0, -1], [2.5, -1], [2.5, .35], [2.1, .6], [1.55, .7], [1.75, 1.3], [1.5, 1.95], [.95, 2.3], [1.3, 2.6], [1.25, 2.95], [.85, 3.25], [.95, 3.6], [.7, 4.1], [.35, 4.4], [0, 4.5]].map(([x, y]) => [x * k, y * k])]).revolve(28);

function roof(c, W) {
  // The lid's back edge is raised right across, because it swings down behind the hinge.
  const cut = (m) => { const { y, z } = c.hinge, a = [[-.4, -9], [-.4, 3.6], [1.1, 5.1], [20, 5.1], [20, -9]]; return m.subtract(Manifold.hull(a.flatMap(([u, v]) => [[-60, y + u, z + v], [60, y + u, z + v]]))); };
  const s0 = c.seam + CASE.seam + .15, parts = [], need = FIT.room + 1.35;
  const reach = (z, d) => { let v = 0; for (let t = 0; t < 45; t += .05) if (c.away(d[0] * t, d[1] * t, z) < need) v = t; return v; };
  const env = (z) => ({ ax: reach(z, [1, 0]), yf: -reach(z, [0, -1]), yb: reach(z, [0, 1]) });
  const H = c.h - c.seam, eave = { ax: W.ax + 3.1, yf: W.yf - 3.1, yb: W.yb + .35, r: 3 }, z1 = s0 + 1.45, z2 = s0 + H * .47, n1 = env(z2 - .3), neck = { ...n1, r: 2.6 };
  const tier = [loft([row(mixed(eave, eave, 0, -.75), s0), row(mixed(eave, eave, 0, -.75), z1)])];
  // Rafter ends under the lower eave.
  const R = ring(mixed(eave, eave, 0, -.75)), raf = []; for (const g of [1, -1]) { for (let i = 0; i * 1.9 + .95 < R.f - .3; i++) { const x = g * (i * 1.9 + .95); raf.push(Manifold.cube([.95, 2, .8], true).translate([x, eave.yf + 1.35, s0 + .5])); } for (let y = eave.yf + 3.2; y < c.hinge.y - 1.5; y += 1.9) raf.push(Manifold.cube([2, .95, .8], true).translate([g * (eave.ax - 1.35), y, s0 + .5])); }
  tier.push(...raf, slope(eave, neck, z1, z2, Math.max(3, Math.round(Math.hypot(z2 - z1, neck.yf - eave.yf) / 1.95)), { hips: "front", lift: 1.1 }));
  { const whole = all(tier), end = c.hinge.y - 2.6, wall = loft([row(mixed(W, W, 0, .1), s0), row(mixed(W, W, 0, .1), z1 + .8), row(mixed(neck, neck, 0, .2), z2 + .2)]); parts.push(whole.trimByPlane([0, -1, 0], -end), wall); }
  // Neck between the roofs: a band of small beam ends.
  const z3 = z2 + 1.5, up = { ax: neck.ax + 2.6, yf: neck.yf - (c.flat ? 2.8 : 2.2), yb: c.flat ? neck.yb + 2.8 : Math.min(neck.yb + 1.6, c.d / 2 + 1.6), r: 2.8 };
  parts.push(loft([row(mixed(neck, neck, 0, -.05), z2 - 1), row(mixed(neck, neck, 0, -.05), z3 + .3)]), loft([row(mixed(neck, neck, 0, .5), z2 + .9), row(mixed(up, up, 0, -.7), z3 - .1), row(mixed(up, up, 0, -.5), z3 + .4)]));
  for (const g of [1, -1]) for (let i = 0; i * 1.9 + .95 < neck.ax - 2; i++) parts.push(Manifold.cube([.9, 1.1, 1.4], true).translate([g * (i * 1.9 + .95), neck.yf - .2, z2 + .8]));
  // The upper slopes stay clear of the case: an upright case moves the ridge out, a flat one makes the roof higher and brings it to a point.
  const zl = z3 + .5; let zt = c.h + FIT.room + 1.5, crown;
  const clear = (k, foot) => { let v = 0; for (let z = zl + .5; z < zt; z += .25) { const t = (z - zl) / (zt - zl), e = Math.abs(env(z)[k]); if (e) v = Math.max(v, (e + .15 - Math.abs(foot) * (1 - t)) / t); } return v; };
  if (!c.flat) while (zt < c.h + 4.2 && Math.max(clear("yf", up.yf), clear("yb", up.yb)) > 3.2) zt += .25;
  if (c.flat) { crown = { ax: 2.4, yf: -2.4, yb: 2.4, r: 1.2 }; while (zt < c.h + 12 && Math.max(clear("ax", up.ax), clear("yf", up.yf), clear("yb", up.yb)) > 2.4) zt += .25; }
  else crown = { ax: Math.max(clear("ax", up.ax), up.ax * .5), yf: -Math.max(clear("yf", up.yf), 2.2), yb: Math.max(clear("yb", up.yb), 2.2), r: 1.2 };
  parts.push(slope(up, crown, zl, zt, Math.round(Math.hypot(zt - zl, crown.yf - up.yf) / 1.95), { rib: .8, lift: .9 }));
  // Ridge with turned-up ends, and the pinnacle.
  if (c.flat) { parts.push(gajur(1.05).translate([0, 0, zt + .4])); return cut(all(parts)); }
  const L = crown.ax - .6, ball = (x, r, z) => Manifold.sphere(r, 18).translate([x, 0, zt + z]); const chain = [[-L, 1.25, .55], [-L + 2.2, 1.05, .1], [0, 1.05, .05], [L - 2.2, 1.05, .1], [L, 1.25, .55]].map((q) => ball(...q));
  parts.push(Manifold.hull([...[-1, 1].flatMap((g) => [-1, 1].map((e) => Manifold.sphere(.7, 14).translate([g * (crown.ax - .4), e < 0 ? crown.yf + .4 : crown.yb - .4, zt - .1])))])); for (let i = 1; i < chain.length; i++) parts.push(Manifold.hull([chain[i - 1], chain[i]]));
  parts.push(gajur(.82).translate([0, 0, zt + .6]));
  return cut(all(parts));
}

export function build(c) {
  const g = FIT.room + FIT.wall, W = { ax: c.w / 2 + g, yf: -c.d / 2 - g, yb: c.d / 2 + g, r: c.flat ? 9 : 5 }, R = ring(W), { seam } = c;
  // ---- Body ----
  const rx = Math.min(10, seam * .4), ry = Math.min(4.5, seam * .25), low = -FIT.room - 1.5, curve = (r, z) => r - Math.sqrt(Math.max(0, r * r - Math.max(0, r - (z - low)) ** 2)), inset = (z) => [curve(rx, z), curve(ry, z)], yc = (W.yf + W.yb) / 2, B = W.yb - yc;
  const bend = (m) => m.refineToLength(1.5).warp((p) => { const n = -p[1], [x, y, nx, ny] = R.at(p[0]), [ix, iy] = inset(p[2]); p[0] = x * (1 - ix / W.ax) + nx * n; p[1] = yc + (y - yc) * (1 - iy / B) + ny * n; });
  const wrap = (m) => m.boundingBox().max[0] < R.f ? bend(m) : bend(m.trimByPlane([1, 0, 0], 0)).add(bend(m.trimByPlane([-1, 0, 0], 0)));
  const zs = [low, ...[.1, .25, .5, .9, 1.4, 2, 2.8, 3.8, 5, 6.4, 8].map((q) => low + q).filter((z) => z < low + rx), low + rx, seam - CASE.seam];
  const core = loft(zs.map((z) => { const [ix, iy] = inset(z); return R.stops.map((s) => { const [x, y] = R.at(s); return [x * (1 - ix / W.ax), yc + (y - yc) * (1 - iy / B), z]; }); }));
  const F = facade(c, W, R);
  const free = c.free().simplify(.03), fine = .02, room = [c.cavity.body, c.cavity.lid].map((m) => m.simplify(.05));
  // Keeps each file under 1.5 MB. A coarser step is only taken if it leaves one clean piece of the same size.
  const light = (m) => { const whole = m.boundingBox(); let q = m.simplify(fine); for (let e = fine * 1.2; q.numTri() > 29700 && e < .05; e *= 1.15) { const t = m.simplify(e), b = t.boundingBox(); if (t.decompose().length === 1 && [0, 1, 2].every((k) => Math.abs(b.min[k] - whole.min[k]) < .06 && Math.abs(b.max[k] - whole.max[k]) < .06)) q = t; } return q; };
  const body = light(biggest(core.add(wrap(F.wall)).subtract(wrap(F.hole)).add(wrap(F.lattice)).simplify(fine).subtract(room[0]).subtract(free).trimByPlane([0, 0, -1], CASE.seam - seam)));
  // The eaves hang down to the struts, but next to the case the lid stops at the case's own split.
  const step = loft([row(mixed(W, W, 0, -.4), seam - 1), row(mixed(W, W, 0, -.4), c.lidSeam + CASE.seam)]);
  const lid = light(biggest(roof(c, W).subtract(room[1]).subtract(step).subtract(free)));
  return { body, lid, size: F.size };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [key] = process.argv.slice(2);
  if (!key) for (const k of Object.keys(MODELS)) spawnSync(process.execPath, [process.argv[1], k], { stdio: "inherit" }); // one process each: the geometry engine never gives memory back
  else { const c = earbud(key), parts = build(c); console.log(key, parts.size, parts.body.numTri(), parts.lid.numTri(), JSON.stringify(c.check(parts))); c.export("newar", parts); if (c.ring) c.exportRing("newar"); }
}
