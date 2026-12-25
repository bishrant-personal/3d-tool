// Nyatapola, the five-roofed temple of Bhaktapur, on a land block: the base with its guardians, then storeys that stack. Every storey prints on the flat underside of its roof, so nothing needs supports.
import { kit, LAND } from "../../src/land.ts";
import { geometry } from "../../src/solid.ts";

const g = await geometry(), { Manifold } = g, k = kit(g);
const box = (x, y, z, at = [0, 0, 0]) => Manifold.cube([x, y, z], true).translate([at[0], at[1], at[2] + z / 2]), ball = (x, y, z, at) => Manifold.sphere(1, 36).scale([x, y, z]).translate(at), hull = (...m) => Manifold.hull(m), all = (m) => Manifold.union(m.flat(9));
const turned = (m) => [0, 90, 180, 270].map((a) => m.rotate([0, 0, a]));
const BASE = { half: 48, step: 5.2, tread: 6.4, steps: 5 }, STAIR = 7, PEG = 0.15;
const TOP = LAND.ground + BASE.step * BASE.steps;
/** Roofs from below: half the width at the eaves, how high it climbs, then the storey on it: half its width and its height. */
const TIERS = [[31, 11, 12.5, 8.5], [26, 10, 10, 7.5], [21, 8.6, 7.8, 6.6], [16.6, 7.4, 5.8, 6], [12, 10.5, 0, 0]];

/** The pairs that guard the stairs, each ten times as strong as the one below. All look down the stairs, towards -y, and stand on z = 0. */
const legs = (x, y, r, h) => [[-x, -y], [x, -y], [-x, y], [x, y]].map(([a, b]) => Manifold.cylinder(h, r, r * 0.9, 20).translate([a, b, 0]));
const seated = () => [hull(ball(1.7, 1.4, 1.5, [0, 1.3, 1.4]), ball(1.4, 1.1, 1.3, [0, -0.5, 3.6])), hull(ball(0.5, 0.7, 0.4, [-1, -1.7, 0.3]), ball(0.6, 0.6, 0.6, [-0.9, -0.7, 3.4])), hull(ball(0.5, 0.7, 0.4, [1, -1.7, 0.3]), ball(0.6, 0.6, 0.6, [0.9, -0.7, 3.4]))];
const GUARDS = [
  () => all([hull(ball(1.9, 1.3, 1, [0, 0.4, 0.9]), ball(1.3, 1, 1, [0, 0.2, 2.6])), hull(ball(1.4, 1, 1, [0, 0.2, 2.8]), ball(1.9, 1, 0.9, [0, 0, 4.4])), ball(1.05, 1.05, 1.2, [0, -0.1, 6.3]), ball(0.6, 0.6, 0.6, [0, 0.2, 7.4]), hull(ball(0.6, 0.6, 0.6, [-1.8, 0, 4.4]), ball(0.6, 0.6, 0.6, [-1.6, -1, 1.2])), hull(ball(0.6, 0.6, 0.6, [1.8, 0, 4.4]), ball(0.6, 0.6, 0.6, [1.6, -1, 1.2])), hull(ball(0.7, 0.7, 0.6, [-1.5, -1.3, 0.5]), ball(0.7, 0.7, 0.7, [-1, 0.2, 1.4])), hull(ball(0.7, 0.7, 0.6, [1.5, -1.3, 0.5]), ball(0.7, 0.7, 0.7, [1, 0.2, 1.4])), box(1.3, 1.3, 5, [0, 0.2, 1])]),
  () => all([legs(1.05, 1.3, 0.75, 2.6), hull(ball(1.8, 2.4, 1.7, [0, 0.4, 3.4]), box(2.6, 3.6, 1, [0, 0.2, 1.7])), hull(ball(1.35, 1.2, 1.4, [0, -1.9, 4.6]), ball(1, 1, 1, [0, -1, 3.2])), hull(ball(0.55, 0.55, 0.6, [0, -2.9, 4.2]), ball(0.5, 0.5, 0.5, [0, -2.9, 0.5])), hull(ball(0.35, 0.8, 1.2, [-1.5, -1.4, 4.5]), ball(0.3, 0.5, 0.8, [-1.2, -1.2, 3.6])), hull(ball(0.35, 0.8, 1.2, [1.5, -1.4, 4.5]), ball(0.3, 0.5, 0.8, [1.2, -1.2, 3.6]))]),
  () => all([seated(), ball(1.75, 1.2, 1.75, [0, -0.6, 5.1]), hull(ball(1.1, 1, 1.05, [0, -1.2, 5.3]), ball(0.7, 0.6, 0.6, [0, -1.9, 4.9]))]),
  () => all([seated(), hull(ball(1.15, 1.1, 1.1, [0, -0.8, 5.3]), ball(0.35, 0.4, 0.4, [0, -2.1, 4.9])), [-1, 1].map((s) => [hull(ball(0.4, 1, 0.8, [s * 1.4, 0.4, 3]), ball(0.4, 0.5, 0.5, [s * 2, 1.4, 5.6])), hull(ball(0.4, 0.4, 0.4, [s * 0.7, -0.5, 6]), ball(0.3, 0.3, 0.3, [s * 0.9, -0.2, 7]))])]),
  () => all([hull(ball(1.9, 1.5, 0.9, [0, 0, 0.7]), ball(1.1, 0.9, 1, [0, 0.2, 3.2])), hull(ball(1.4, 0.9, 0.9, [0, 0.2, 3.6]), ball(1.1, 0.8, 0.8, [0, 0.2, 2.6])), ball(0.95, 0.95, 1.05, [0, 0, 5.2]), hull(Manifold.cylinder(0.4, 1.1, 1.1, 28).translate([0, 0.1, 5.9]), Manifold.cylinder(0.3, 0.3, 0.3, 20).translate([0, 0.1, 7.6])), [-1, 1].map((s) => hull(ball(0.5, 0.5, 0.5, [s * 1.4, 0.1, 3.6]), ball(0.5, 0.5, 0.5, [s * 0.9, -1, 2.1])))]),
];
/** The square with its paving, the five steps, the stairs and the guardians. */
export function base() {
  const S = LAND.square, G = LAND.ground, parts = [], { half, step, tread, steps } = BASE;
  let land = k.ground(S, () => G, 10);
  const lines = []; for (let i = -7; i <= 7; i++) lines.push(box(0.7, S + 2, 5, [i * 10, 0, G - 0.5])); for (let j = -14; j <= 14; j++) for (let i = -8; i <= 8; i++) lines.push(...(j % 2 ? [] : [box(S + 2, 0.7, 5, [0, j * 5, G - 0.5])]).slice(0, i === 0 ? 1 : 0));
  land = land.subtract(all(lines));
  for (let i = 0; i < steps; i++) { const h = half - i * tread; parts.push(box(2 * h - 1, 2 * h - 1, step, [0, 0, G + i * step]), box(2 * h, 2 * h, 1.1, [0, 0, G + i * step - 0.3]), hull(box(2 * h - 1, 2 * h - 1, 0.02, [0, 0, G + (i + 1) * step - 1.5]), box(2 * h, 2 * h, 1, [0, 0, G + (i + 1) * step - 1]))); }
  // One flight up the middle, from the paving to the door, between two cheeks.
  const rise = step * steps, run = steps * tread, n = 20, front = -half - tread - 1.2, door = front + run;
  for (let i = 0; i < n; i++) { const deep = run * (1 - i / n) + 3; parts.push(box(2 * STAIR, deep, rise / n + 0.01, [0, door + 3 - deep / 2, G + rise * i / n])); }
  for (const s of [-1, 1]) parts.push(hull(box(1.6, 0.1, 2.4, [s * (STAIR + 0.4), front - 0.6, G]), box(1.6, 0.1, 1.2, [s * (STAIR + 0.4), door - 0.6, TOP]), box(1.6, 0.1, 1.2, [s * (STAIR + 0.4), door + 1.4, TOP]), box(1.6, 0.1, 0.1, [s * (STAIR + 0.4), door + 1.4, G])));
  for (let i = 0; i < steps; i++) for (const s of [-1, 1]) {
    const y = -half + i * tread, z = G + (i + 1) * step, x = s * (STAIR + 3.6);
    parts.push(box(5, i < 4 ? 5.6 : 3.3, 1.4, [x + s * 0.4, y + (i < 4 ? 3 : 1.75), z - 0.1]), GUARDS[i]().scale([0.95, 0.95, 0.95]).translate([x + s * 0.4, y + (i < 4 ? 3.1 : 1.75), z + 1.2]));
  }
  // Small shrines on the four corners of the lowest step.
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const at = [x * (half - 3.3), y * (half - 3.3)], z = G + step; parts.push(box(4.6, 4.6, 5, [...at, z]), hull(box(6, 6, 0.6, [...at, z + 4.8]), box(1, 1, 0.5, [...at, z + 8])), Manifold.cylinder(1.8, 0.5, 0.15, 20).translate([...at, z + 8.3])); }
  return k.locked(land.add(all(parts))).trimByPlane([0, 0, -1], -TOP - 30).add(peg(6, TOP));
}
const peg = (h, z) => hull(box(2 * h, 2 * h, 2.2, [0, 0, z - 0.1]), box(2 * h - 1.2, 2 * h - 1.2, 0.1, [0, 0, z + 2.9]));
/** The place for a peg, in the underside of the part above. */
const hollow = (w) => all([hull(box(w + 0.6, w + 0.6, 0.01, [0, 0, -0.01]), box(w, w, 0.01, [0, 0, 0.4])), hull(box(w, w, 2.3), box(w - 1.4, w - 1.4, 0.01, [0, 0, 3.2]))]);
/** Walls with windows, and struts that lean out to carry the roof above. */
function storey(h, tall, z, door = false) {
  const lean = Math.min(5, tall * 0.62), top = z + tall, m = [box(2 * h, 2 * h, tall, [0, 0, z]), hull(box(2 * h, 2 * h, 0.1, [0, 0, top - 1.8]), box(2 * h + 2.4, 2 * h + 2.4, 0.6, [0, 0, top - 0.6]))], n = Math.max(3, Math.round(h / 2.1));
  const strut = (x) => hull(box(1, 0.6, 0.1, [x, -h, top - lean - 0.8]), box(1, 0.6, 0.8, [x, -h - lean, top - 0.8]), box(1, 0.6, 0.8, [x, -h, top - 0.8]));
  m.push(...Array.from({ length: n }, (_, i) => turned(strut((i / (n - 1) * 2 - 1) * (h - 0.6)))), turned(hull(box(1, 1, 0.1, [-h + 0.4, -h + 0.4, top - lean - 0.8]), box(1.2, 1.2, 0.8, [-h - lean + 0.3, -h - lean + 0.3, top - 0.8]), box(1, 1, 0.8, [-h + 0.4, -h + 0.4, top - 0.8]))));
  const wide = Math.min(6, h * 0.62), high = tall - lean - (door ? 2.6 : 1.7);
  if (high > 1.4) { m.push(turned(box(wide, 1.2, high, [0, -h, z + (door ? 0 : 0.8)])), turned(box(wide + 1.6, 1.4, 0.7, [0, -h, z + (door ? 0 : 0.8) + high - 0.5]))); }
  return { solid: all(m), holes: high > 1.4 ? turned(all([-1, 0, 1].map((i) => box(wide / 3 - 0.75, 1, high - 1.1, [i * wide / 3.2, -h - 0.6, z + (door ? 0 : 0.8) + 0.35])))) : [] };
}
/** The hall: walls, a row of pillars round them and a lintel. */
export function hall() {
  const H = 16.5, out = 17.2, s = storey(12.5, H, 0, true), pillars = Array.from({ length: 6 }, (_, i) => turned(all([box(1.7, 1.7, H - 2.4, [-out + i * 2 * out / 5, -out, 0]), hull(box(1.7, 1.7, 0.1, [-out + i * 2 * out / 5, -out, H - 4.8]), box(3.4, 1.7, 0.8, [-out + i * 2 * out / 5, -out, H - 3.2]))])));
  const lintel = box(2 * out + 2, 2 * out + 2, 2.4, [0, 0, H - 2.4]).subtract(box(2 * out - 2, 2 * out - 2, 9, [0, 0, H - 6]));
  return all([s.solid, pillars, lintel, box(2 * out + 3, 2 * out + 3, 1.2)]).subtract(all(s.holes)).add(peg(5, H)).subtract(hollow(12 + 2 * PEG));
}
/** A roof with its tiles and hips, and the storey that stands on it. */
export function tier(i) {
  const [e, rise, w, tall] = TIERS[i], last = !w, inner = last ? 1.2 : w - 0.5, pitch = 2.1;
  const roof = k.ground(2 * (e + LAND.gap), (x, y) => {
    const a = Math.max(Math.abs(x), Math.abs(y)), b = Math.min(Math.abs(x), Math.abs(y)), t = Math.min(1, Math.max(0, (e - a) / (e - inner))), hip = Math.max(0, 1 - (a - b) / 1.3), tile = 0.5 * Math.max(0, Math.cos(b / pitch * 2 * Math.PI)) ** 0.7;
    // The slope hollows a little towards the eaves, and the hips turn up at the corners.
    const z = 1.3 + rise * (0.82 * t + 0.18 * t * t); return a > e - 0.75 ? 1.7 + 1.5 * hip * step01(e - 5, e, b) : z + Math.max(tile * Math.min(1, (e - a) / 1.5), 0.9 * hip) + 1.4 * hip * step01(e - 6, e, a);
  }, 0.3).simplify(0.02);
  const z = 1.3 + rise, under = i ? TIERS[i - 1][2] : 12.5, hole = 2 * Math.min(5, under - 2) + 2 * PEG;
  let m = roof;
  if (!last) { const s = storey(w, tall, z - 1.2), flat = z - 1.2 + tall; m = m.add(s.solid).subtract(all(s.holes)).add(peg(Math.min(5, w - 2), flat)); }
  // The gajur, the gilded pinnacle.
  else m = m.add(all([box(3.6, 3.6, 1.4, [0, 0, z - 1.2]), Manifold.revolve(new g.CrossSection([[[0, 0], [1.7, 0], [1.9, 0.6], [1.2, 1.2], [1.9, 2.4], [2, 3.2], [1.4, 4.4], [0.8, 5], [1.1, 5.8], [0.9, 6.6], [0.45, 7.6], [0.35, 9.6], [0, 9.8]]]), 40).translate([0, 0, z])]));
  return m.subtract(hollow(hole));
}
const step01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Each part and how high it stands above the plate when everything is together. */
export function parts() {
  const list = [["base", "Temple square with steps, stairs and guardians", base(), 0], ["hall", "Hall", hall(), TOP]]; let z = TOP + 16.5;
  TIERS.forEach(([, rise, , tall], i) => { list.push([`roof-${i + 1}`, i < 4 ? `Roof ${i + 1} and the storey on it` : "Roof 5 with the pinnacle", tier(i), z]); z += 0.1 + rise + tall; });
  return list;
}
