// Nyatapola, the five-roofed temple of Bhaktapur, on a land block at 1 to 250: the base with its guardians, then storeys that stack. Every storey prints on the flat underside of its roof, so nothing needs supports.
// Sizes: read off the laser-scanned section and floor plans in Shrestha and others, ISPRS Annals IV-2/W2, 2017, 243-250 (figures 4, 5 and 10), and set so that the plinth is 9 m and the whole 33.2 m, as published.
import { kit, LAND } from "../../src/land.ts";
import { geometry } from "../../src/solid.ts";

const g = await geometry(), { Manifold } = g, k = kit(g);
const box = (x, y, z, at = [0, 0, 0]) => Manifold.cube([x, y, z], true).translate([at[0], at[1], at[2] + z / 2]), ball = (x, y, z, at) => Manifold.sphere(1, 36).scale([x, y, z]).translate(at), hull = (...m) => Manifold.hull(m), all = (m) => Manifold.union(m.flat(9));
const turned = (m) => [0, 90, 180, 270].map((a) => m.rotate([0, 0, a]));
const M = 4, PEG = 0.15; // mm for one metre
/** In metres. The plinth: half the width of each step and its height, from below. The lowest runs out only in front, where the stairs begin. The last is the floor of the colonnade. */
export const REAL = {
  steps: [[11.6, 1.55], [11.35, 2.2], [9.35, 1.75], [7.48, 1.35], [5.92, 1.25], [4.5, 0.9]], front: 12.8, stairs: 1.1, flight: 33,
  /** half the width of the main wall, of the ring of posts and of the wall that stands on them */ wall: 3.28, posts: 4.3, upper: 4.65,
  /** Roofs from below: half the width at the eaves, the height of the eaves over the colonnade floor, then half the width of the storey on it and where that comes out of the roof. */
  roofs: [[7.65, 5.45, 3.41, 7.88], [6.06, 10.15, 2.43, 12.4], [4.5, 14.4, 1.69, 16.2], [3.36, 17.9, 0.95, 19.25], [2.24, 20.95, 0, 22.25]], /** the tip of the pinnacle */ tip: 24.2, /** struts on each side of a storey, without the corners: 108 in all, as counted */ struts: [6, 5, 5, 3, 3],
};
const TOP = LAND.ground + M * REAL.steps.reduce((a, [, h]) => a + h, 0), EAVES = REAL.roofs.map((r) => M * r[1]), TIERS = REAL.roofs.map(([e, z, w, up], i) => ({ e: M * e, rise: M * (up - z), w: M * w, tall: i < 4 ? M * (REAL.roofs[i + 1][1] - up) : 0 }));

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
  const S = LAND.square, G = LAND.ground, parts = [], step = REAL.steps.map(([half, high]) => ({ half: half * M, high: high * M })), front = REAL.front * M, wide = REAL.stairs * M;
  let land = k.ground(S, () => G, 10);
  land = land.subtract(all([...Array.from({ length: 15 }, (_, i) => box(0.7, S + 2, 5, [(i - 7) * 10, 0, G - 0.4])), ...Array.from({ length: 15 }, (_, i) => box(S + 2, 0.7, 5, [0, (i - 7) * 10, G - 0.4]))]));
  const z = [G]; for (const { high } of step) z.push(z.at(-1) + high);
  // Each step has a foot and a coping of stone that stand out a little.
  step.forEach(({ half, high }, i) => { const deep = i ? 2 * half : half + front, y = i ? 0 : (half - front) / 2, slab = (less, h, at) => box(2 * half - less, deep - less, h, [0, y, at]); parts.push(slab(0.8, high, z[i]), hull(slab(0, 0.6, z[i] - 0.1), slab(0.8, 0.02, z[i] + 0.9)), hull(slab(0.8, 0.02, z[i + 1] - 1.4), slab(0, 0.8, z[i + 1] - 0.8))); });
  // One flight of 33 stairs up the middle, from the paving to the colonnade, let into the steps where they are higher than it.
  const n = REAL.flight, rise = (TOP - G) / n, run = (front + 0.8 - step[5].half) / n, y0 = -front - 0.8, y1 = -step[5].half;
  const way = new g.CrossSection([[y0 - 9, G], [y0, G], [y1, TOP], [y1, TOP + 9], [y0 - 9, TOP + 9]]).extrude(2 * wide).translate([0, 0, -wide]).rotate([90, 0, 90]); land = land.add(all(parts)).subtract(way); parts.length = 0;
  for (let i = 0; i < n; i++) { const from = -front - 0.8 + i * run, to = -step[5].half + 1; parts.push(box(2 * wide, to - from, rise + (i < n - 1 ? 0.01 : 0), [0, (from + to) / 2, G + i * rise])); }
  // A guardian on each step, on both sides, on a stone of its own in front of the next wall.
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const wall = -step[i + 1].half, x = s * (wide + 2.75), edge = i ? -step[i].half : -front, deep = Math.min(5.6, wall - edge - 0.1); parts.push(hull(box(5.5, deep + 0.4, 0.8, [x, wall - deep / 2 + 0.2, z[i + 1] - 0.1]), box(5.1, deep, 0.5, [x, wall - deep / 2 + 0.2, z[i + 1] + 0.9])), GUARDS[i]().scale([0.95, 0.95, 1.05]).translate([x, wall - deep / 2 - 0.05, z[i + 1] + 1.3])); }
  // The four small shrines of Ganesha stand on the square, off the corners.
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const at = [x * 54, y * 47]; parts.push(hull(box(8, 8, 1, [...at, G - 0.1]), box(7.4, 7.4, 0.4, [...at, G + 1.2])), box(5.4, 5.4, 7, [...at, G + 1.5]).subtract(all([box(2, 9, 3.2, [...at, G + 3]), hull(box(2, 9, 0.1, [...at, G + 6.1]), box(0.3, 9, 0.1, [...at, G + 7]))]).subtract(box(3.4, 3.4, 9, [...at, G]))), hull(box(5.4, 5.4, 0.1, [...at, G + 7.5]), box(7.2, 7.2, 0.7, [...at, G + 8.4])), hull(box(7.2, 7.2, 0.1, [...at, G + 9]), box(2.4, 2.4, 0.2, [...at, G + 11.4])), Manifold.cylinder(2.4, 1.1, 0.4, 24).translate([...at, G + 11.4]));
  }
  return k.locked(land.add(all(parts))).add(peg(6, TOP));
}
const peg = (h, z) => hull(box(2 * h, 2 * h, 2.2, [0, 0, z - 0.1]), box(2 * h - 1.2, 2 * h - 1.2, 0.1, [0, 0, z + 2.9]));
/** The place for a peg, in the underside of the part above. */
const hollow = (w) => all([hull(box(w + 0.6, w + 0.6, 0.01, [0, 0, -0.01]), box(w, w, 0.01, [0, 0, 0.4])), hull(box(w, w, 2.3), box(w - 1.4, w - 1.4, 0.01, [0, 0, 3.2]))]);
/** Walls with windows, and struts that lean out at 45 degrees to carry the roof above. `n` struts a side, and one on each corner. */
function storey(h, tall, z, n) {
  const lean = Math.min(4.6, tall * 0.62), top = z + tall, m = [box(2 * h, 2 * h, tall, [0, 0, z]), hull(box(2 * h, 2 * h, 0.1, [0, 0, top - 1.8]), box(2 * h + 2.4, 2 * h + 2.4, 0.6, [0, 0, top - 0.6]))];
  // The cornice the struts stand on.
  const ledge = top - lean - 1.2; m.push(hull(box(2 * h, 2 * h, 0.1, [0, 0, ledge - 0.8]), box(2 * h + 1.6, 2 * h + 1.6, 0.6, [0, 0, ledge]), box(2 * h, 2 * h, 0.1, [0, 0, ledge + 0.9])));
  const strut = (x) => hull(box(1, 0.6, 0.1, [x, -h, top - lean - 0.8]), box(1, 0.6, 0.8, [x, -h - lean, top - 0.8]), box(1, 0.6, 0.8, [x, -h, top - 0.8]));
  m.push(...Array.from({ length: n }, (_, i) => turned(strut(((i + 0.5) / n * 2 - 1) * (h - 0.4)))), turned(hull(box(1, 1, 0.1, [-h + 0.4, -h + 0.4, top - lean - 0.8]), box(1.2, 1.2, 0.8, [-h - lean + 0.3, -h - lean + 0.3, top - 0.8]), box(1, 1, 0.8, [-h + 0.4, -h + 0.4, top - 0.8]))));
  return all(m);
}
/** The hall: walls with a door on each side, a ring of six posts a side, and the wall that stands on them. */
export function hall() {
  const H = EAVES[0], wall = REAL.wall * M, out = REAL.posts * M, up = REAL.upper * M, L0 = 10.6, w = 1.5;
  const posts = Array.from({ length: 5 }, (_, i) => { const x = -out + i * 2 * out / 5; return turned(all([box(w, w, L0, [x, -out, 0]), hull(box(w, w, 0.1, [x, -out, 1]), box(2, 2, 0.8, [x, -out, 1]), box(w, w, 0.1, [x, -out, 2.3])), hull(box(w, w, 0.1, [x, -out, L0 - 2.6]), box(i ? 3.6 : 2, i ? w : 2, 0.8, [x, -out, L0 - 0.8]))])); });
  // The floor over the colonnade starts as a slope from the wall and from the posts, so that it prints in the air.
  const ring = (a, b, z0, z1) => box(2 * a, 2 * a, z1 - z0, [0, 0, z0]).subtract(box(2 * b, 2 * b, z1 - z0 + 2, [0, 0, z0 - 1])), floor = all([ring(out + 0.9, out - 0.9, L0 - 0.01, L0 + 1.4), box(2 * out, 2 * out, 1.4, [0, 0, L0 + 1.4])]);
  const door = turned(all([box(5.4, 1.4, 8.4, [0, -wall, 0.9]), hull(box(8.6, 1.4, 0.7, [0, -wall, 8.6]), box(7.4, 1.4, 0.1, [0, -wall, 7.9])), [-1, 1].map((s) => box(1.7, 1.2, 2.6, [s * 7.2, -wall, 4]))])), leaf = turned(all([-1, 1].map((s) => box(1.7, 1, 6.6, [s * 1.15, -wall - 0.9, 1.3]))));
  return all([box(2 * wall, 2 * wall, H, [0, 0, 0]), box(2 * out + 2.4, 2 * out + 2.4, 1, [0, 0, 0]), posts, floor, door, storey(up, H - L0 - 1.4, L0 + 1.4, REAL.struts[0])]).subtract(all(leaf)).add(peg(5, H)).subtract(hollow(12 + 2 * PEG));
}
/** A roof with its tiles and hips, and the storey that stands on it. */
export function tier(i) {
  const { e, rise, w, tall } = TIERS[i], last = i === 4, inner = last ? 3 : w - 0.4, cell = 2 * e / 256, pitch = Math.round(2 / cell) * cell; // a whole number of cells, so that all rows of tiles come out alike
  const roof = k.ground(2 * (e + LAND.gap), (x, y) => {
    const a = Math.max(Math.abs(x), Math.abs(y)), b = Math.min(Math.abs(x), Math.abs(y)), t = Math.min(1, Math.max(0, (e - a) / (e - inner))), hip = Math.max(0, 1 - (a - b) / 1.3), tile = 0.45 * Math.max(0, Math.cos(b / pitch * 2 * Math.PI)) ** 0.7;
    // The slope hollows a little towards the eaves, and the hips turn up at the corners.
    const z = 1.2 + (rise - 1.2) * (0.84 * t + 0.16 * t * t); return a > e - 0.75 ? 1.5 + 1.3 * hip * step01(e - 5, e, b) : z + Math.max(tile * Math.min(1, (e - a) / 1.5), 0.8 * hip) + 1.2 * hip * step01(e - 5, e, a);
  }, cell * 1.0001, 0.02, 34_000);
  const under = i ? TIERS[i - 1].w : REAL.upper * M, hole = 2 * Math.min(5, under - 2) + 2 * PEG;
  let m = roof;
  if (!last) { m = m.add(storey(w, tall + 1, rise - 1, REAL.struts[i + 1])).add(peg(Math.min(5, w - 2), rise + tall)); }
  // A small cap with flared eaves, and on it the gajur, the gilded pinnacle.
  else { const z = rise, high = M * (REAL.tip - REAL.roofs[4][1]) - z; m = m.add(all([box(5.4, 5.4, 1.6, [0, 0, z - 1.4]), hull(box(5.4, 5.4, 0.1, [0, 0, z - 0.4]), box(7.2, 7.2, 0.6, [0, 0, z + 0.5])), hull(box(7.2, 7.2, 0.1, [0, 0, z + 1]), box(3, 3, 0.3, [0, 0, z + 2.2])), Manifold.revolve(new g.CrossSection([[[0, 2], [1.4, 2], [1.7, 2.6], [1.1, 3.1], [1.3, 3.6], [1.15, 4.3], [0.75, 4.8], [0.9, 5.3], [0.7, 6], [0.45, high - 0.6], [0.4, high], [0, high]]]), 48).translate([0, 0, z])])); }
  return m.subtract(hollow(hole));
}
const step01 = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Each part and how high it stands above the plate when everything is together. */
export function parts() {
  return [["base", "Temple square with steps, stairs and guardians", base(), 0], ["hall", "Hall", hall(), TOP], ...TIERS.map((_, i) => [`roof-${i + 1}`, i < 4 ? `Roof ${i + 1} and the storey on it` : "Roof 5 with the pinnacle", tier(i), TOP + EAVES[i]])];
}
