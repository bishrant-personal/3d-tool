// "Dragon": an earbud case cover made of overlapping keeled scales, with one half-open eye. The lid is cut along the tips of a row of scales. For resin.
// node scripts/models/dragon-case.mjs [model ...]   writes models/ready/dragon-case-<model>-body.stl and -lid.stl
import { pathToFileURL } from "node:url";
import { clamp, step, mix, smin, smax, add, sub, dot, len, unit, cross, skin, climb, girdle, near, clear, parted, deliver } from "./relief.mjs";

export const FIT = { room: .2, wall: 1.5, split: .3 }; // clearance all round, wall under the lowest relief, width of the lid split
const BIG = 9.6, SMALL = 4.6, LEAN = .3; // scale width in mm at the right front corner and at the back left, and how far the scales lean, in radians
const EYE = { long: 12.4, high: 2.5, low: 4.9, rim: 2.1, slant: .13 };

/** c is earbud(key) from earbuds.mjs. Gives { body, lid } in place, shut. */
export function build(c, cell = .3) {
  const flat = !!c.flat, U = flat ? unit([0, .75, .66]) : [0, 0, 1]; // the scales point away from U: down on a standing case, forwards on a flat one
  const S = skin(c.away, c.w, c.h, c.d), rise = FIT.room + FIT.wall, ring = girdle(S, [0, 0, flat ? c.h / 2 : c.seam], U, rise), L = ring.length, light = c.holes.find((q) => q.what.startsWith("status light"))?.at[1] ?? c.seam - 6;
  const eye = S.onto(flat ? [0, -c.d * .1, c.h + rise] : [0, -c.d / 2 - rise, light], rise), eyeUp = flat ? [0, 1, 0] : [0, 0, 1], eyeOut = flat ? [0, 0, 1] : [0, -1, 0];
  const see = (x, y, z) => { const p = [x - eye[0], y - eye[1], z - eye[2]]; return [p[0], dot(p, eyeUp), dot(p, eyeOut) > -7]; };
  /** Distance to the eye's opening, minus inside. */
  const eyeFar = (X, Z) => { Z += EYE.slant * X; const t = clamp(1 - (X / EYE.long) ** 2, -1, 1), top = EYE.high * t, low = -EYE.low * t; return Math.max(Z - top, low - Z) * .85; };

  // ---- Where the scales sit. Going round, their width swells and shrinks once; the height of a row follows its width, so the rows fan out. ----
  const wide = (s) => mix(SMALL, BIG, (.5 + .5 * Math.cos(2 * Math.PI * (s / L - .15))) ** 1.15); // s from the middle of the front
  let turns = 0; for (let i = 0; i < 2000; i++) turns += L / 2000 / wide((i + .5) * L / 2000);
  const count = Math.round(turns), at = [0]; for (let k = 0, t = 0; k < 40000; k++) { t += L / 40000 / wide((k + .5) * L / 40000) * count / turns; while (t >= at.length / 16 && at.length < count * 16) at.push((k + 1) * L / 40000); }
  const place = (i) => { const n = at.length, q = ((i * 16) % n + n) % n, a = Math.floor(q), b = (a + 1) % n; return mix(at[a], b ? at[b] : L, q - a); };
  let list = []; const pitch = .66, scale = (root, o, down, w, size, more = {}) => ({ at: root, reach: Math.max(w, size) * 1.15, o, down, side: cross(o, down), w: w * 1.1, long: size * 1.24, size, lift: 0, edge: false, ...more });
  for (let i = 0; i < count; i++) for (const dir of [1, -1]) for (let k = dir > 0 ? 0 : -1; Math.abs(k) < 18; k += dir) { // k = 0 is the row that ends the lid of a standing case
    const s = place(i + k * (.5 + .1)), w = wide(s), up = (k + .45) * w * pitch, root = climb(S, ring.at(s), up, rise, U), o = S.out(...root), face = dot(o, U);
    if (k > 0 && face > .93) break; if (k < 0 && face < -.95) break;
    const fall = unit(add(U.map((x) => -x), o, face)), side = cross(o, fall), down = unit(add(fall, side, -Math.tan(LEAN))), real = clamp(len(sub(climb(S, ring.at(s - w / 2), up, rise, U), climb(S, ring.at(s + w / 2), up, rise, U))), w * .5, w * 1.05);
    const [X, Z, front] = see(...root); if (front && eyeFar(X, Z) < 2.2) continue; // the eye needs the room
    list.push(scale(root, o, down, real, w, { edge: flat ? root[2] > c.seam + 1.5 && root[2] < c.seam + 9 : k === 0 }));
  }
  // The spine: plates that overlap along the ridge on top.
  { let p = S.onto(add([-c.w / 2 + 10, 0, c.h / 2], U, flat ? c.d / 2 : c.h / 2 + 3), rise); while (dot(S.out(...p), U) > .72 && p[0] < 0) p = S.onto(add(p, [-.4, 0, 0]), rise);
    for (let n = 0; n < 40; n++) { const o = S.out(...p); if (p[0] > 0 && dot(o, U) < .72) break; const w = mix(6.5, 10, clamp(p[0] / c.w + .5, 0, 1)), dir = unit(add([1, 0, 0], o, -o[0])); list.push(scale(p, o, dir, w, w * .95, { lift: .75 })); p = S.onto(add(p, dir, w * .62), rise); } }
  // Small scales turn away from the eye below it, and a row of plates makes the brow above it. On a standing case the brow belongs to the lid.
  const spot = (X, Z) => S.onto(add(add(eye, [X, 0, 0]), eyeUp, Z), rise), brow = (X) => EYE.high * (1 - (X / EYE.long) ** 2) * .8 + EYE.rim + 1.75 - EYE.slant * X;
  const turnTo = (root, X, Z, w, size, more) => { const o = S.out(...root), d = add([X, 0, 0], eyeUp, Z); list.push(scale(root, o, unit(add(d, o, -dot(d, o))), w, size, more)); };
  for (let i = 0; i < 8; i++) { const a = Math.PI * (1.03 + .94 * (i + .5) / 8), X = Math.cos(a) * (EYE.long - .8), t = 1 - (X / EYE.long) ** 2; turnTo(spot(X, -EYE.low * t - EYE.slant * X - .6), Math.cos(a) * .9, Math.sin(a), 6.2, 5.6, { lift: .55 }); }
  for (let i = 0; i < 7; i++) { const X = -12.5 + i * 3.7, w = 4 + i * .28; turnTo(spot(X, brow(X)), 1, (brow(X + 1) - brow(X - 1)) / 2, w, w * 1.1, { lift: 1 }); }
  const found = near(list);
  const outline = (q, u, v) => { // minus inside: round shoulders, then a point
    const t = clamp(u / q.long, 0, 1), e = (t - .4) / .6, hw = q.w / 2 * (t < .4 ? 1 : 1 - e ** 2.1), slope = t < .4 ? 0 : 1.75 * e ** 1.1 * q.w / q.long; return Math.max((Math.abs(v) - hw) / Math.sqrt(1 + slope * slope), u - q.long, -u - q.long * .3);
  };
  const { min: least, max: most } = Math, charge = c.charge === "back";
  /** Outside of the scales, from the distance to the skin. */
  function scaled(x, y, z, d) {
    const back = charge ? step(c.d * .2, c.d * .4, y) : 0, foot = charge ? step(-.5, 5.5, z) : step(0, 7, z); let f = d;
    for (const q of found(x, y, z)) {
      const a = x - q.at[0], b = y - q.at[1], g = z - q.at[2], w = a * q.o[0] + b * q.o[1] + g * q.o[2]; if (w > 5 || w < -5) continue;
      const u = a * q.down[0] + b * q.down[1] + g * q.down[2] + q.long * .32, v = a * q.side[0] + b * q.side[1] + g * q.side[2], e = outline(q, u, v); if (e > f + .2) continue;
      const t = clamp(u / q.long, 0, 1), n = v / (q.w / 2), size = q.size / BIG;
      let r = (.35 + 1.45 * t) * (.5 + .5 * size) + q.lift - .5 * size * n * n; // rises to the tip, falls to both sides
      r += .6 * size * most(0, 1 - Math.abs(v) / (.2 * q.w)) * step(1.05, .75, t) * step(.05, .4, t); // keel
      if (back) r = mix(r, least(.78, r * .55), back); // thin enough to charge through
      f = smin(f, smax(d - r * foot, e, .7), .2);
    }
    return f;
  }
  // ---- The lid split: lid is everything above the row line, plus the row's own scales down to their tips, but never the eye. ----
  const byRow = near(list.filter((q) => q.edge).map((q) => ({ ...q, reach: 12 })));
  const split = (x, y, z) => { // minus is lid
    let d = c.seam + (flat ? .3 : 1.2 * (1 - step(-c.d * .1, c.d * .2, y))) - z; if (d < -5 || d > 14) return d;
    for (const q of byRow(x, y, z)) { const p = [x - q.at[0], y - q.at[1], z - q.at[2]]; if (Math.abs(dot(p, q.o)) > 7) continue; const v = dot(p, q.side), side = flat ? 0 : step(-c.d * .12, c.d * .22, q.at[1]); d = smin(d, outline(q, most(dot(p, q.down) + q.long * .32, 0), Math.sqrt(v * v + 1.4) - .3) + side * 5, 1.4); }
    if (!flat && y < 0 && Math.abs(x) < 20) { const [X, Z] = see(x, y, z); d = smin(d, most(most(brow(X) - 2.3, c.seam - 3.6 - light) - Z, Math.abs(X - 1.5) - 15), 3); d = smax(d, EYE.rim + .1 - eyeFar(X, Z), .8); d = smax(d, .2 - EYE.slant * X - Z - 1.2 * most(0, Math.abs(X) - 15.5), 2.5); } // and never under its corners
    return d;
  };
  /** Cuts the places that must stay free, opening outwards. The light keeps its round opening behind the slit of the eye. */
  const open = (f, x, y, z, d) => {
    const [X, Z, front] = see(x, y, z), slit = most(Math.abs(X) - 1.25 * (1 - (Z / 4.1) ** 2), eyeFar(X, Z) - .1);
    if (front && Math.abs(X) < 6 && Math.abs(Z) < 6) { if (flat) return smax(f, -most(slit, .3 - d), .3); return smax(f, -least(slit * .9, most(Math.hypot(X, Z) - 1.55, d + .3)), .25); }
    return clear(f, c.keep(x, y, z), d);
  };
  const outer = (x, y, z) => {
    const d = S.far(x, y, z) - rise; if (d > 4) return d - 3; if (d < -3) return d; if (d < -.8) return open(d, x, y, z, d);
    let f = scaled(x, y, z, d); const [X, Z, front] = see(x, y, z);
    if (front && Math.abs(X) < 20) {
      const e = eyeFar(X, Z);
      if (e < 4) {
        const from = Math.hypot(X, Z), ball = 2 * Math.sqrt(most(0, 1 - (X / 14) ** 2 - ((Z + .8) / 7) ** 2)) - .75 - .4 * step(.4, 0, Math.abs(from - 4.2)) + .3 * step(4.2, 2.2, from), up = Z + EYE.slant * X > 0;
        const lids = smax(d - (up ? 3 : 2.1) + .2 * most(0, e - .6) ** 2, most(-e, e - EYE.rim), .9);
f = smin(smin(smax(d - ball, e - .5, .1), smax(f, 1 - e, .1), .1), lids, .35);
      }
    }
    return open(f, x, y, z, d);
  };
  return parted(c, S, outer, split, { cell, gap: FIT.split });
}
export const TEXT = {
  title: "Dragon case", about: "An earbud case cover made of overlapping dragon scales, with one half-open eye.", names: ["Body", "Lid"],
  finish: "Wash dark paint into the scales and wipe it off the high places. A drop of gloss varnish makes the eye look wet.", detail: "The scales are 4.6 to 9.6 mm wide on every size and up to about 2.5 mm deep.",
};
if (import.meta.url === pathToFileURL(process.argv[1]).href) await deliver("dragon", build, import.meta.url, TEXT);
