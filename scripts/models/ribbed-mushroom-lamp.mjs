// Ribbed mushroom lamp: node scripts/models/ribbed-mushroom-lamp.mjs [folder for assembled preview STLs]
// Heights: z = 0 is the top of the base plate, where the stem stands. Everything is drawn as used, then turned to print.
import { mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { Manifold as M, CrossSection as C, READY, loft, save } from "./kit.mjs";
const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t, ease = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const cyl = (r, z0, z1, r2 = r, n = 128) => M.cylinder(z1 - z0, r, r2, n).translate([0, 0, z0]);
// The kernel only takes outlines that run counter-clockwise.
const poly = (p) => new C([p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0) < 0 ? [...p].reverse() : p]);
const spin = (pts, n = 192) => M.revolve(poly(pts), n);
const HS = 165, HUB = 14, T = HS + HUB;           // stem shoulder, hub height, top of the hub
const SH = 117, RIM = T - 6.5;                     // shade height and the height of its lower edge
const WALL = 1.2;                                 // three 0.4 mm lines
// Round tops, narrower valleys.
const wave = (a) => Math.cos(a) - 0.2 * Math.cos(2 * a);
/** Ribbed ring at height z; inset moves it inwards square to the rib surface, so the wall is even. */
function ring(r, amp, n, per, twist, z, inset = 0) {
  const N = n * per, out = [], at = (a) => { const q = r + amp * (wave(n * a) - 0.8); return [q * Math.cos(a + twist), q * Math.sin(a + twist)]; };
  for (let j = 0; j < N; j++) { const a = j / N * TAU, p = at(a); if (inset) { const u = at(a - 1e-4), v = at(a + 1e-4), dx = v[0] - u[0], dy = v[1] - u[1], l = Math.hypot(dx, dy); p[0] -= dy / l * inset; p[1] += dx / l * inset; } out.push([p[0], p[1], z]); }
  return out;
}

// ---- Shade, drawn as printed: flat top on the plate, d = depth below the top. The slope never passes 45 degrees.
const dR = (d) => d < 84 ? 0.95 * (1 - (d / 84) ** 1.9) : -0.5 * (1 - Math.exp(-(d - 84) / 13)), shadeR = (d) => { let r = 51, k = 60; for (let i = 0; i < k; i++) r += dR((i + 0.5) / k * d) * d / k; return r; };
const sAmp = (d) => mix(0.45, 1.75, ease(d / 85)) - 0.95 * ease((d - 88) / 26), sTwist = (d) => 0.30 * ease(d / SH);
const SR = 56, shadeRows = (inset, from, to) => Array.from({ length: SR + 1 }, (_, i) => { const d = mix(from, to, i / SR), dd = Math.min(SH, Math.max(0, d)); return ring(shadeR(dd), sAmp(dd), 64, 9, sTwist(dd), d, inset); });
const skin = loft(shadeRows(0, 0, SH)), rimR = shadeR(SH), seat = rimR - 4;  // seat: inside of the thick lower edge
const DECK = 1.2;
let shade = skin.subtract(loft(shadeRows(WALL, DECK, SH + 0.01)));
// Lower edge thickened inwards at 45 degrees, with a 45 degree seat that centres itself on the gill ring.
shade = shade.add(skin.intersect(spin([[seat, SH - 5], [seat + 11, SH - 16], [rimR + 9, SH - 16], [rimR + 9, SH], [seat, SH]])));
shade = shade.subtract(spin([[0, SH - 3.4], [seat, SH - 3.4], [seat + 3.4, SH], [seat + 3.4, SH + 1], [0, SH + 1]]));
// Vents in the top: tapered slots that lean the same way as the ribs.
const slot = (r0, r1, w0, w1, lean) => { const L = [], R = []; for (let i = 0; i <= 14; i++) { const t = i / 14, r = mix(r0, r1, t), e = Math.sqrt(Math.max(0, 1 - Math.max(0, Math.abs(t * 2 - 1) - 0.86) ** 2 / 0.0196)), w = mix(w0, w1, t) / 2 * Math.max(0.12, e), a = lean * t; for (const [q, s] of [[L, -1], [R, 1]]) q.push([r * Math.cos(a) - s * w * Math.sin(a), r * Math.sin(a) + s * w * Math.cos(a)]); } return poly([...L, ...R.reverse()]); };
const vent = slot(16, 43, 2, 5.4, 0.42); export const ventArea = vent.area() * 24;
shade = shade.subtract(M.union(Array.from({ length: 24 }, (_, i) => vent.extrude(4).translate([0, 0, -1]).rotate([0, 0, i * 15]))));

// ---- Stem: standing on the plate, ribbed outside, 3 mm or more behind the valleys.
const stemR = (z) => { const t = z / HS; return mix(52, 29, ease((t - 0.10) / 0.72)) + 1.6 * Math.sin(Math.min(1, t / 0.26) * Math.PI) ** 2 + 3 * Math.max(0, (z - (HS - 12)) / 12) ** 1.8; };
const stAmp = (z) => 0.15 + 1.0 * ease(z / 10) * (1 - ease((z - (HS - 11)) / 10)), stTwist = (z) => -0.35 * ease(z / HS);
const rows = (f) => Array.from({ length: 61 }, (_, i) => f(HS * i / 60));
let stem = loft(rows((z) => ring(stemR(z), stAmp(z), 48, 10, stTwist(z), z)));
const BORE = 21.9, TEN = 26.3, PR = 23.2, LUG = 28.3;  // cable bore, tenon, light plate seat, lugs
stem = stem.add(cyl(TEN, HS - 1, T - 2.3)).subtract(cyl(TEN + 0.5, T - 2.7, T, TEN - 2.2).intersect(cyl(40, T - 2.7, T)).subtract(cyl(TEN - 0.4, T - 2.7, T)).subtract(cyl(TEN, T - 2.7, T - 2.6)));
// Bore: follows the outside, closes to the neck, then the seat for the light plate.
const inner = [[0, -1], [stemR(0) - 4.2, -1]]; for (let z = 0; z <= HS - 10; z += 5) inner.push([Math.max(BORE, stemR(z) - 1.9 * stAmp(z) - 3.4), z]);
inner.push([BORE, HS - 3], [BORE, T - 5.3], [PR + 0.2, T - 5.3], [PR + 0.2, T + 1], [0, T + 1]); stem = stem.subtract(spin(inner));
// Three lugs with 45 degree undersides, z above the shoulder.
const wedge = (r, a0, a1) => new C([[[0, 0], ...Array.from({ length: 9 }, (_, i) => { const a = mix(a0, a1, i / 8) * Math.PI / 180; return [r * Math.cos(a), r * Math.sin(a)]; })]]);
const three = (s) => M.union([0, 120, 240].map((a) => s.rotate([0, 0, a]))), sector = (a0, a1, z0, z1) => wedge(60, a0, a1).extrude(z1 - z0).translate([0, 0, z0]);
const lugRing = spin([[TEN - 1, HS + 3], [TEN, HS + 4], [LUG, HS + 6], [LUG, HS + 8.5], [TEN - 1, HS + 8.5]]);
stem = stem.add(three(lugRing.intersect(sector(-14, 14, HS, T))).subtract(cyl(PR, HS, T)));
// Bosses for the base screws and the cable way out at the back (+y).
const at = (r, deg) => [r * Math.cos(deg * Math.PI / 180), r * Math.sin(deg * Math.PI / 180)], SCREW = [30, 150, 270], SRAD = 41.5;
const shell = loft(rows((z) => ring(stemR(z) - 2.8, 0, 48, 4, 0, z)));
for (const d of SCREW) { const [x, y] = at(SRAD, d), [ox, oy] = at(SRAD + 9, d); const post = M.hull([cyl(4.2, 0, 13, 4.2, 48).translate([x, y, 0]), cyl(4.2, 0, 24, 4.2, 48).translate([ox, oy, 0])]); stem = stem.add(post.intersect(shell)).subtract(cyl(1.3, -1, 11, 1.3, 32).translate([x, y, 0])).subtract(cyl(1.9, -0.01, 0.6, 1.3, 32).translate([x, y, 0])); }
const out = M.hull([cyl(3.75, 0, 30, 3.75, 48).rotate([-90, 0, 0]).translate([0, 32, 3.6]), M.cube([7.5, 30, 1]).translate([-3.75, 32, -1])]);
const flare = M.hull([cyl(3.75, 0, 0.1, 3.75, 48).rotate([-90, 0, 0]).translate([0, stemR(0) - 2.2, 3.6]), cyl(6, 0, 0.1, 6, 48).rotate([-90, 0, 0]).translate([0, stemR(0) + 0.3, 3.6])]);
stem = stem.subtract(out).subtract(flare);
stem = stem.subtract(spin([[stemR(0) - 0.7, -0.01], [63, -0.01], [63, 11], [stemR(0) + 0.2, 0.9]]).intersect(cyl(70, -1, 0.9)));

// ---- Gill ring: hub that locks on the stem, 36 curved gills, outer ring that carries the shade. Prints top face down.
const ringOut = seat - 0.4, depth = (r) => mix(HUB, 10.5, ease((r - 31) / 45));
const seatZ = RIM + 3.4; // the 45 degree cone starts here at the shade's inner radius
const outer = spin([[ringOut - 2.6, T], [ringOut - 0.5, T], [ringOut, T - 0.5], [ringOut, seatZ - 0.38], [ringOut + 3.6, seatZ - 3.98], ...Array.from({ length: 9 }, (_, i) => { const q = i / 8 * Math.PI / 2; return [ringOut - 0.4 + 4 * Math.cos(q), T - HUB + 7 - 4 * Math.sin(q)]; }), [ringOut - 2.6, T - HUB + 3]]);
const gillOf = (k) => { const L = [], R = []; for (let i = 0; i <= k; i++) { const r = mix(30, ringOut - 1, i / k), a = 0.42 * ease((r - 30) / (ringOut - 30)), w = 0.85; L.push([r * Math.cos(a) + w * Math.sin(a), r * Math.sin(a) - w * Math.cos(a)]); R.push([r * Math.cos(a) - w * Math.sin(a), r * Math.sin(a) + w * Math.cos(a)]); } return poly([...L, ...R.reverse()]); }, gill = gillOf(24);
const under = [[29, T]]; under.push([ringOut - 0.5, T]); for (let i = 12; i >= 0; i--) { const r = mix(29, ringOut - 0.5, i / 12); under.push([r, T - depth(r)]); }
const gills = M.union(Array.from({ length: 36 }, (_, i) => gill.extrude(30).translate([0, 0, T - 20]).rotate([0, 0, i * 10]))).intersect(spin(under));
let hub = spin([[22.1, T], [31.2, T], [32, T - 0.8], [32, HS + 0.6], [31.4, HS], [TEN + 0.25, HS], [TEN + 0.25, T - 2], [22.1, T - 2]]);
let gillRing = hub.add(gills).add(outer);
const g = 0.3, room = (hi) => spin([[TEN - 0.5, HS + 3 - g], [TEN + 0.25, HS + 3.75 - g], [LUG + 0.3, HS + 5.8 - g], [LUG + 0.3, hi], [TEN - 0.5, hi]]);
gillRing = gillRing.subtract(three(spin([[TEN - 0.5, HS - 1], [LUG + 0.3, HS - 1], [LUG + 0.3, HS + 8.8], [TEN - 0.5, HS + 8.8]]).intersect(sector(-15.5, 15.5, HS - 1, T)))).subtract(three(room(HS + 8.8).intersect(sector(-15.5, 47, HS - 1, T))));
const LOCK = 31; // degrees between going in and locked: seen from above the ring turns clockwise

// ---- E14 plate: clamped between the hub and the stem.
let plate = cyl(PR, 0, 3).add(cyl(21.8, 2, 5.2)).subtract(cyl(14.4, -1, 6)).subtract(spin([[14.4, -0.01], [14.8, -0.01], [14.4, 0.4]]));
plate = plate.subtract(cyl(PR + 1, -0.01, 0.4).subtract(cyl(PR - 0.4, -0.02, 0.4, PR)));
const plateUsed = plate.translate([0, 0, T - 5.2]);

// ---- Puck tray: drops into the hub instead of the E14 plate. Prints upside down, on the tray floor.
const PZ = 24; // tray floor above the hub
let tray = spin([[8.5, T - 7], [21.0, T - 7], [21.5, T - 6.5], [21.5, T], [24, T], [24, T + 1.5], [15, T + 11], [15, T + PZ - 18], [32, T + PZ - 1], [32, T + PZ - 0.4], [31.6, T + PZ], [8.5, T + PZ]]);
tray = tray.subtract(M.cube([5, 40, 10]).translate([-2.5, 0, T + PZ - 5])).subtract(cyl(12, T - 8, T + PZ - 5.5)).subtract(cyl(12, T + PZ - 5.51, T + PZ - 1.9, 8.5));
export { tray };

// ---- Base: plinth under the stem, ballast cup, screw holes, cord tie and bends.
const B = 4.5, BR = stemR(0) + 0.6;
let base = spin([[0, -B], [BR - 1.6, -B], [BR, -B + 1.6], [BR, -0.8], [BR - 0.8, 0], [0, 0]]);
const CUP = 28, CUPH = 56, CY = -3;
base = base.add(cyl(CUP + 1.8, -0.5, CUPH).subtract(cyl(CUP, 0, CUPH + 1)).translate([0, CY, 0]));
// Cord tie: a saddle with a tunnel for a 3.6 mm cable tie, across the way the cord runs.
base = base.add(M.cube([7, 11.5, 4.4]).translate([9, 28, -0.5])).subtract(M.cube([4.2, 20, 1.9]).translate([10.4, 24, 0]).subtract(cyl(CUP + 1.8, -1, 9).translate([0, CY, 0])));
for (const d of SCREW) { const [x, y] = at(SRAD, d); base = base.subtract(cyl(1.7, -B - 1, 1, 1.7, 48).translate([x, y, 0])).subtract(cyl(3.3, -B - 0.01, -B + 1.6, 1.7, 48).translate([x, y, 0])); }
for (let i = 0; i < 6; i++) { const [x, y] = at(BR - 7.2, i * 60); base = base.subtract(cyl(5.3, -B - 1, -B + 1, 5.3, 64).translate([x, y, 0])); }
const lid = cyl(CUP + 1.8, 0, 1.8).add(cyl(CUP - 0.12, 1.7, 5).subtract(cyl(CUP - 2, 1, 6))).subtract(spin([[CUP + 1.4, -0.01], [CUP + 3, -0.01], [CUP + 3, 0.4], [CUP + 1.8, 0.4]]));
const lidUsed = lid.rotate([180, 0, 0]).translate([0, CY, CUPH + 1.8]);

const shadeUsed = shade.rotate([180, 0, 0]).translate([0, 0, RIM + SH]), locked = gillRing.rotate([0, 0, -LOCK]);
const clock = Date.now();
// ---- Fit checks: overlap must be 0.
const used = { shade: shadeUsed, stem, gills: locked, plate: plateUsed, base, lid: lidUsed }, keys = Object.keys(used);
for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) { const v = used[keys[i]].intersect(used[keys[j]]).volume(); if (v > 0.01) console.log("OVERLAP", keys[i], keys[j], v.toFixed(2)); }
for (const [n, s, o] of [["tray/gills", tray, locked], ["tray/stem", tray, stem], ["tray/shade", tray, shadeUsed]]) { const v = s.intersect(o).volume(); if (v > 0.01) console.log("OVERLAP", n, v.toFixed(2)); }
console.log("turn", [0, 0.5, 1].map((t) => stem.intersect(gillRing.rotate([0, 0, -LOCK * t])).volume().toFixed(2)), "straight in", [2, 5, 9].map((h) => stem.intersect(gillRing.translate([0, 0, h])).volume().toFixed(2)), "lifted 1 mm when locked, must be > 0:", stem.intersect(locked.translate([0, 0, 1])).volume().toFixed(1));
// Bulb: P45 E14, 45 x 82 mm at the longest; glass and housing start 25 mm above the plate.
const p0 = T, bulb = M.hull([cyl(13, p0 + 25, p0 + 27), M.sphere(22.5, 96).translate([0, 0, p0 + 25 + 58 - 22.5])]), holder = cyl(14, p0 - 32, p0 + 25);
const corners = (s) => { const m = s.getMesh(), o = []; for (let i = 0; i < m.vertProperties.length; i += m.numProp) o.push([...m.vertProperties.subarray(i, i + 3)]); return o; };
for (const k of ["shade", "gills", "plate", "stem"]) console.log("gap bulb to", k, Math.min(...corners(used[k]).map(([x, y, z]) => { const r = Math.hypot(x, y); return Math.min(Math.hypot(r, z - (p0 + 60.5)) - 22.5, Math.hypot(Math.max(0, r - 13), Math.max(0, p0 + 25 - z, z - p0 - 27))); }).reduce((s, x) => [Math.min(s[0], x)], [1e9])).toFixed(1));
console.log("holder overlap", holder.intersect(M.union(Object.values(used))).volume().toFixed(2));
// ---- Weight and tipping, PETG 1.27 g/cm3; masses per part are the sliced grams once known.
const G = { shade: 122, stem: 163, gills: 81, plate: 5, base: 45, lid: 7, ...JSON.parse(process.env.GRAMS ?? "{}") };
const cz = (s) => { const { min, max } = s.boundingBox(); let m = 0, v = 0; for (let z = min[2] + 1; z < max[2]; z += 3) { const a = s.slice(z).area(); m += a * z; v += a; } return m / v; };
for (const ballast of [0, 500]) { let W = 0, Z = 0; for (const k of keys) { W += G[k]; Z += G[k] * (cz(used[k]) + B); } W += 80; Z += 80 * (T + 20); W += ballast; Z += ballast * (CUPH / 2 * 0.8 + B); const h = Z / W, foot = (BR - 7.2) * Math.cos(Math.PI / 6); console.log({ ballast, total_g: Math.round(W), cg_mm: +h.toFixed(1), tip_deg: +(Math.atan(foot / h) * 180 / Math.PI).toFixed(1), pushAtTop_N: +(W / 1000 * 9.81 * foot / (RIM + SH + B)).toFixed(2), downOnShadeEdge_g: Math.round(W * foot / (102 - foot)) }); }
let mx = 0; for (let d = 0; d < SH; d++) mx = Math.max(mx, shadeR(d)); const open = new C([Array.from({ length: 96 }, (_, i) => at(ringOut - 2.6, i * 3.75))]).area() - gillRing.slice(T - 4).intersect(C.circle(ringOut - 2.6, 96)).area() - Math.PI * 22 ** 2;
console.log({ total: RIM + SH + B, shadeMax: +(2 * mx).toFixed(1), rim: +(2 * rimR).toFixed(1), top: +(2 * shadeR(0)).toFixed(1), airIn_cm2: +(open / 100).toFixed(0), airOut_cm2: +(ventArea / 100).toFixed(1), cup_cm3: +(Math.PI * CUP ** 2 * (CUPH - 3.4) / 1000).toFixed(0) });

console.log("checks took", Date.now() - clock, "ms");
const flip = (s) => s.rotate([180, 0, 0]), N = "ribbed-mushroom-lamp";
save(`${N}-shade`, shade); save(`${N}-stem`, stem); save(`${N}-gill-ring`, flip(gillRing)); save(`${N}-e14-plate`, plate); save(`${N}-puck-tray`, flip(tray)); save(`${N}-base`, base); save(`${N}-ballast-lid`, lid);
console.log("parts saved", Date.now() - clock, "ms");
// The finished lamp with the E14 plate, built coarse to stay under 1 MB, for looking at only.
mkdirSync(join(READY, "../whole"), { recursive: true });
{ const some = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n)), upside = (s) => s.rotate([180, 0, 0]).translate([0, 0, RIM + SH]);
  const cap = loft(some(12, (t) => ring(shadeR(t * SH), sAmp(t * SH), 64, 4, sTwist(t * SH), t * SH))), room = loft(some(7, (t) => ring(shadeR(t * SH) - 4.1, 0, 24, 2, 0, mix(DECK, SH + 0.01, t))));
  const v = vent.simplify(0.3), slots = M.union(Array.from({ length: 24 }, (_, i) => v.extrude(4).translate([0, 0, -1]).rotate([0, 0, i * 15])));
  const foot = loft(some(10, (t) => ring(stemR(t * HS), stAmp(t * HS), 48, 4, stTwist(t * HS), t * HS))).add(cyl(TEN, HS - 1, T - 5.3, TEN, 48)).subtract(cyl(22, HS - 30, T, 22, 48)).subtract(out.simplify(0.1));
  const fins = M.union(Array.from({ length: 36 }, (_, i) => gillOf(6).extrude(10.5).translate([0, 0, T - 10.5]).rotate([0, 0, i * 10 - LOCK])));
  const brim = fins.add(cyl(32, HS, T, 32, 48)).subtract(cyl(TEN, HS - 1, T + 1, TEN, 48)).add(spin([[ringOut - 2.6, T], [ringOut, T], [ringOut, seatZ - 0.4], [ringOut + 3.6, seatZ - 4], [ringOut + 2.6, T - HUB + 3], [ringOut - 2.6, T - HUB + 3]], 72));
  const parts = [upside(cap.subtract(room).subtract(slots)), foot, brim, ...[plateUsed, base, lidUsed].map((s) => s.simplify(0.4))];
  console.log("whole, triangles per part", parts.map((s) => s.numTri()).join(" ")); save(`../whole/${N}`, M.union(parts)); }
const dir = process.argv[2];
if (dir) { mkdirSync(dir, { recursive: true }); const cut = (s) => s.trimByPlane([0.6, 0.8, 0], 0), put = (n, s) => renameSync(save(`${N}-tmp-${n}`, s.add(M.cube([.01, .01, .01]).translate([-110, -110, -10])).add(M.cube([.01, .01, .01]).translate([110, 110, -10]))), join(dir, `${n}.stl`));
  for (const [k, s] of Object.entries({ ...used, tray, bulb: bulb.add(holder) })) { put(k, s); put(`${k}-cut`, cut(s)); } }
