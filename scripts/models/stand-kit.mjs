// Kit for the phone stands: soft shapes from distance fields, and the checks every stand has to pass with every phone in phones.json.
// A stand stands on z = 0, the viewer is at -x, the phone is in the middle of y. All in mm.
import { readFileSync } from "node:fs";
import { Manifold, CrossSection } from "./kit.mjs";
import { cog } from "./soft.mjs";

const DATA = JSON.parse(readFileSync(new URL("./phones.json", import.meta.url), "utf8")), row = ([brand, name, l, w, t, g, , cam]) => ({ brand, name, l, w, t, g, cam });
export const PHONES = DATA.phones.map(row), TABLETS = DATA.tablets.map(row);
const rad = Math.PI / 180, D = (v) => v * rad;

// Distance fields: more than 0 inside. ------------------------------------------------------------
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Joins with a soft inner corner of about k mm. */
export const blend = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return b + (a - b) * h + k * h * (1 - h); };
export const carve = (a, b, k) => -blend(-a, b, k);
export const ellipsoid = (p, c, r) => { const x = (p[0] - c[0]) / r[0], y = (p[1] - c[1]) / r[1], z = (p[2] - c[2]) / r[2], k = Math.hypot(x, y, z), g = Math.hypot(x / r[0], y / r[1], z / r[2]) || 1e-6; return k * (1 - k) / g; };
export const roundBox = (p, c, h, r) => { const q = [0, 1, 2].map((i) => Math.abs(p[i] - c[i]) - h[i] + r); return r - Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) - Math.min(Math.max(...q), 0); };
export const stick = (p, a, b, ra, rb = ra) => { const d = [0, 1, 2].map((i) => b[i] - a[i]), l = d.reduce((s, x) => s + x * x, 0), t = clamp([0, 1, 2].reduce((s, i) => s + (p[i] - a[i]) * d[i], 0) / l); return ra + (rb - ra) * t - Math.hypot(...[0, 1, 2].map((i) => p[i] - a[i] - d[i] * t)); };
/** A solid from a distance field, cut flat at the plate. */
export const field = (f, min, max, step = 1.1, fine = 0.02) => Manifold.levelSet(f, { min, max }, step, 0, 0.0005).trimByPlane([0, 0, 1], 0).simplify(fine);

/** Pushes a side view [x, z] out across y, middle at y = 0. The view may come from prism, which lies flat. */
export const across = (flat, wide) => flat.translate([0, 0, -wide / 2]).rotate([90, 0, 0]);
/** Clear room for a phone in its case, front to back: 10.8 mm for the thickest folded one, 4.5 mm for the case, 0.3 mm to spare. */
export const GAP = 15.6;
/** A flat shape from its corners, whichever way round they go. */
export const poly = (p) => new CrossSection([p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) > 0 ? p : [...p].reverse()], "Positive");
/** The room a phone needs in a side view, t thick. */
export const slot = (f, t = GAP, long = 200) => poly([f.at(0, 0), f.at(long, 0), f.at(long, t), f.at(0, t)]);
/** Smooth line through points [x, y, radius...]. */
export function curve(pts, n = 16) {
  const out = [], P = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n, [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)]; out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); }
  out.push(pts.at(-1)); return out;
}

// The phone. --------------------------------------------------------------------------------------
/** A frame at a seat [x, z] and a screen angle: u up the screen, n towards the viewer. */
export const frame = ([sx, sz], deg) => { const c = Math.cos(D(deg)), s = Math.sin(D(deg)); return { c, s, seat: [sx, sz], at: (u, n) => [sx + c * u - s * n, sz + s * u + c * n], m: [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, sx, 0, sz, 1] }; };
/** Moves something drawn as x up the screen, y across, z towards the viewer into its place. */
export const place = (m, seat, deg) => m.transform(frame(seat, deg).m);
const CASE = { side: 3, back: 3, front: 1.5 };
/** A phone, bare or in a case with 3 mm at the back and sides and a 1.5 mm rim in front. Sideways it lies on its long edge. */
function phone(p, cased, sideways) {
  const k = cased ? CASE : { side: 0, back: 0, front: 0 }, [L, W] = sideways ? [p.w, p.l] : [p.l, p.w], u = L + 2 * k.side, w = W + 2 * k.side, t = p.t + k.back + k.front, r = Math.min(10, t);
  const flat = (d, h) => CrossSection.square([u - 2 * d - 2 * r, w - 2 * d - 2 * r], true).offset(r, "Round", 2, 48).translate([u / 2, 0]).extrude(h), e = 1.4;
  return { u, w, t, g: p.g + (cased ? 35 : 0), body: Manifold.hull([flat(e, t), flat(0, t - 2 * e).translate([0, 0, e])]) };
}
/** The camera: the top 60 mm of a long phone and 50 mm of a short one, taken wide as the whole phone, standing 4.5 mm out of the back when the phone is bare. */
const camera = (p, sideways, side = 1) => { const k = p.l > 157 ? 56 : 46, b = Manifold.cube([k, p.w - 8, 4.5 + 0.01]).translate([-k, -(p.w - 8) / 2, -4.5]).translate([p.l - 4, 0, 0]); if (!sideways) return b; const s = b.rotate([0, 0, 90]).translate([p.w / 2, -p.l / 2, 0]); return side > 0 ? s : s.mirror([0, 1, 0]); };
/** An opening in the seat, so the port and the speakers beside it stay free, and a deeper one for the plug. Both in the phone's frame. */
export const mouth = (wide = 41, deep = 16, plugDeep = 44, r = 3) => { const rod = (y, n, l) => Manifold.cylinder(l + 2, r, r, 48).rotate([0, -90, 0]).translate([2, y, n]), hole = (w, l, a, b) => Manifold.hull([rod(-w / 2 + r, a, l), rod(w / 2 - r, a, l), rod(-w / 2 + r, b, l), rod(w / 2 - r, b, l)]); return hole(wide, deep, 2.2, GAP - 3.8).add(hole(15, plugDeep, 2.2, GAP - 3.8)); };
/** A cable: a plug housing of 12.4 x 6.5 mm that is stiff for 30 mm below the phone, where the port is. */
const plug = (t, cased) => Manifold.cube([30, 12.4, 6.5]).translate([-30, -6.2, (cased ? CASE.back : 0) + (t) / 2 - 3.25]);

/** Everything a stand has to get right. `o`: solid, seat, deg, grams, tablet, only (which phones), loose: tipping is not expected to pass. */
export function checkStand(name, o) {
  const { seat, deg, grams } = o, f = frame(seat, deg), solid = o.solid.simplify(0.05), near = place(Manifold.cube([170, 260, 24]).translate([-36, -130, -6]), seat, deg).intersect(solid), set = (m) => m.transform(f.m), g = 9.81, own = cog(solid).at, list = o.list ?? PHONES;
  const base = solid.slice(0.06).hull().toPolygons()[0], out = { name, ways: {} };
  for (const way of ["upright", "sideways"]) {
    const ok = [], bad = [], r = { push: 99, back: 90, side: 90, front: 90, rest: [999, 0], camera: 0, port: 0, plug: 0, sound: 0 };
    for (const p of list) {
      let fits = true, why = "";
      for (const cased of [false, true]) {
        const d = phone(p, cased, way === "sideways"), at = set(d.body.translate([0.05, 0, 0.05])), hit = at.intersect(near).volume();
        if (hit > 1) { fits = false; why += `${cased ? "cased" : "bare"} hits ${hit.toFixed(0)}; `; continue; }
        // Does it lie on something: at its back, and under both halves of its lower edge?
        const low = set(d.body.translate([-0.6, 0, 0.05])).intersect(near), rest = set(d.body.translate([0.05, 0, -0.6])).intersect(near);
        if (low.volume() < 0.2 || rest.volume() < 0.2) { fits = false; why += `${cased ? "cased" : "bare"} lies on nothing (${low.volume().toFixed(1)}, ${rest.volume().toFixed(1)}); `; continue; }
        const b = low.boundingBox(), inv = rest.translate([-seat[0], 0, -seat[1]]).rotate([0, deg, 0]).boundingBox(); // back into the phone's frame
        if (b.max[1] < 3 || b.min[1] > -3) { fits = false; why += "sits on one side only; "; continue; }
        if (inv.max[0] < (o.low ?? 0.27) * d.u) { fits = false; why += "rests too low; "; continue; }
        r.rest = [Math.min(r.rest[0], inv.max[0] / d.u), Math.max(r.rest[1], inv.max[0])];
        if (way === "upright") {
          const mid = set(Manifold.cube([0.62, 10, 3.6]).translate([-0.6, -5, (cased ? CASE.back : 0) + p.t / 2 - 1.8])).intersect(near).volume(), sound = set(Manifold.cube([0.62, 42, d.t]).translate([-0.6, -21, 0])).intersect(near).volume() / 0.6 / d.t / 42;
          if (mid > 0.1) r.port++; r.sound = Math.max(r.sound, sound); const wire = set(plug(p.t, cased)); if (wire.intersect(near).volume() > 0.1 || wire.boundingBox().min[2] < -0.1) r.plug++; // the table is in the way too
        }
        if (!cased && [1, -1].every((s) => set(camera(p, way === "sideways", s)).intersect(near).volume() > 0.5)) r.camera++;
        // Tipping about each side of its foot, with the phone on it.
        const pc = f.at(d.u / 2, d.t / 2), W = grams + d.g, cg = [0, 1, 2].map((i) => (own[i] * grams + [pc[0], 0, pc[1]][i] * d.g) / W), top = f.at(d.u, d.t);
        base.forEach((a, i) => {
          const q = base[(i + 1) % base.length], l = Math.hypot(q[0] - a[0], q[1] - a[1]), e = [(q[1] - a[1]) / l, -(q[0] - a[0]) / l]; if (l < 0.01) return;
          const dist = -((cg[0] - a[0]) * e[0] + (cg[1] - a[1]) * e[1]), ang = Math.atan2(dist, cg[2]) / rad, key = e[0] > 0.7 ? "back" : e[0] < -0.7 ? "front" : "side"; r[key] = Math.min(r[key], ang);
          for (const y of [0, d.w * 0.4, -d.w * 0.4]) { const arm = f.s * e[0] * top[1] + f.c * ((top[0] - a[0]) * e[0] + (y - a[1]) * e[1]); if (arm > 1) r.push = Math.min(r.push, W / 1000 * g * dist / arm); }
        });
      }
      fits ? ok.push(p) : bad.push(`${p.name}: ${why}`);
    }
    out.ways[way] = { fits: `${ok.length} of ${list.length}`, ok, bad };
    console.log(name, way, `fits ${ok.length}/${list.length}`, ok.length ? { pushAtTopToTip_N: +r.push.toFixed(2), tipBack: +r.back.toFixed(1), tipSide: +r.side.toFixed(1), tipFront: +r.front.toFixed(1), restUpTo_mm: +r.rest[1].toFixed(0), restShareOfPhone: +r.rest[0].toFixed(2), cameraTouches: r.camera, ...(way === "upright" ? { portCovered: r.port, plugBlocked: r.plug, lowerEdgeCoveredNearPort: +r.sound.toFixed(2) } : {}) } : "", bad.slice(0, 3));
    Object.assign(out.ways[way], r);
  }
  return out;
}
/** Two pictures of phones for the finished view. */
export const ghost = (o, sideways = false, p = PHONES.find((x) => x.name === "iPhone 17 Pro")) => place(phone(p, false, sideways).body, o.seat, o.deg);
const RANGE = (names) => names.join(", ");
/** The phones that fit, in words, from the table: "iPhone 13 to 18 Pro Max ...". */
export function fitText(r) {
  const up = new Set(r.ways.upright.ok.map((p) => p.name)), side = new Set(r.ways.sideways.ok.map((p) => p.name)), all = PHONES.filter((p) => up.has(p.name) || side.has(p.name)), no = PHONES.filter((p) => !up.has(p.name) && !side.has(p.name)), one = all.filter((p) => up.has(p.name) !== side.has(p.name));
  if (!no.length && !one.length) return `Fits all ${PHONES.length} phones in our table, upright and sideways, bare or in a case up to 3 mm thick: iPhone 13 mini to iPhone 18 Pro Max, iPhone Air and iPhone Duo; Galaxy S23 to S26 Ultra, A17 to A57, Z Flip7 and Flip8 open, Z Fold7 and Fold8 closed; Pixel 7 to 11 Pro XL and the Pixel folds closed; Xiaomi 17 and Redmi Note 13 to 15 Pro; OnePlus 13 and 15; Nothing Phone (2a) to (4a).`;
  return `Fits ${all.length - one.length} of the ${PHONES.length} phones in our table upright and sideways, bare or in a case up to 3 mm thick${one.length ? `. ${one.length} fit one way only: ${RANGE(one.map((p) => `${p.name} ${up.has(p.name) ? "upright" : "sideways"}`))}` : ""}${no.length ? `. Does not fit: ${RANGE(no.map((p) => p.name))}` : ""}.`;
}
/** Drops crumbs that cutting leaves behind. */
export const whole = (m) => Manifold.union(m.decompose().filter((x) => x.volume() > 1));
/** Turned so the screen looks at the camera of the finished picture, which stands at -y. */
export const facing = (m) => m.rotate([0, 0, 90]);
