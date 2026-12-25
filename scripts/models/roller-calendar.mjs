// Roller calendar: weekday, date and month on four many-sided rollers that click from side to side. No battery. The axle runs along x at y = 0, z = 0, the viewer is at +z.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { bar, cog, disc, faceDown, hits, plate, stand } from "./clock-kit.mjs";

const A = 27, GAP = 0.8, SIDE = 4, PLAY = 0.8;             // from the axle to every flat side, gap between rollers, cheeks
const FRONT = 33, PANEL = 2.6, BACK = -31, FLOOR = -34.4, BASE = 3.2, TOP = 32, SILL = 14;
const AXLE = 4.2, BORE = 4.5, DEEP = 1;                    // axle and bore radius, depth of the letters
const DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"], MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** Every roller has a number of sides that divides by 4: with one side to the front, another lies flat on the spring below. From left to right: width, words on the sides, height of the letters, thickness of the spring under it. */
const ROLLS = [
  { name: "weekday", w: 33, words: [...DAYS, "OFF"], size: 8.2, line: 1.5, leaf: 1 },
  { name: "tens", w: 15.5, words: ["0", "1", "2", "3", "0", "1", "2", "3"], size: 12, line: 2.1, leaf: 1 },
  { name: "ones", w: 15.5, words: [..."0123456789", "", ""], size: 12, line: 2.1, leaf: 1.6 },
  { name: "month", w: 33, words: MONTHS, size: 8.2, line: 1.5, leaf: 1.5 },
];
const SPAN = ROLLS.reduce((s, r) => s + r.w, 0) + GAP * 3, W = SPAN + 2 * (PLAY + SIDE);
{ let x = -SPAN / 2; for (const r of ROLLS) { r.x = x + r.w / 2; x += r.w + GAP; } }

// The letters are drawn here as round-ended lines, 1 high.
const arc = (x, y, rx, ry, a, b) => Array.from({ length: 25 }, (_, i) => { const t = (a + (b - a) * i / 24) * Math.PI / 180; return [x + rx * Math.cos(t), y + ry * Math.sin(t)]; });
const six = [arc(.3, .3, .3, .3, 0, 360), [[.045, .45], [.37, 1]]], P = [[0, 0], [0, 1], [.27, 1], ...arc(.27, .735, .265, .265, 90, -90), [0, .47]];
const GLYPH = {
  0: [[...arc(.3, .7, .3, .3, 0, 180), ...arc(.3, .3, .3, .3, 180, 360), [.6, .7]]], 1: [[[0, .78], [.24, 1], [.24, 0]]], 2: [[...arc(.29, .71, .29, .29, 165, -35), [0, 0], [.58, 0]]],
  3: [[...arc(.27, .755, .245, .245, 145, -90), ...arc(.27, .255, .275, .255, 90, -145)]], 4: [[[.46, 0], [.46, 1], [0, .28], [.62, .28]]], 5: [[[.52, 1], [.1, 1], [.06, .53], ...arc(.27, .31, .3, .31, 125, -145)]],
  6: six, 7: [[[0, 1], [.56, 1], [.16, 0]]], 8: [arc(.3, .76, .24, .24, 0, 360), arc(.3, .26, .3, .26, 0, 360)], 9: six.map((l) => l.map(([x, y]) => [.6 - x, 1 - y])),
  A: [[[0, 0], [.37, 1], [.74, 0]], [[.12, .3], [.62, .3]]], B: [[[0, 0], [0, 1], [.27, 1], ...arc(.27, .76, .24, .24, 90, -90), [0, .52]], [[.27, .52], ...arc(.29, .26, .27, .26, 90, -90), [0, 0]]],
  C: [arc(.42, .5, .42, .5, 48, 312)], D: [[[0, 0], [0, 1], [.2, 1], ...arc(.2, .5, .46, .5, 90, -90), [0, 0]]], E: [[[.5, 1], [0, 1], [0, 0], [.5, 0]], [[0, .51], [.42, .51]]], F: [[[.5, 1], [0, 1], [0, 0]], [[0, .5], [.42, .5]]],
  G: [[...arc(.42, .5, .42, .5, 48, 352), [.84, .44], [.5, .44]]], H: [[[0, 0], [0, 1]], [[.62, 0], [.62, 1]], [[0, .5], [.62, .5]]], I: [[[0, 0], [0, 1]]], J: [[[.42, 1], ...arc(.2, .23, .22, .23, 0, -160)]],
  L: [[[0, 1], [0, 0], [.46, 0]]], M: [[[0, 0], [0, 1], [.4, .3], [.8, 1], [.8, 0]]], N: [[[0, 0], [0, 1], [.62, 0], [.62, 1]]], O: [arc(.45, .5, .45, .5, 0, 360)], P: [P], R: [P, [[.27, .47], [.54, 0]]],
  S: [[...arc(.27, .755, .245, .245, 35, 270), ...arc(.27, .255, .265, .255, 90, -148)]], T: [[[0, 1], [.62, 1]], [[.31, 1], [.31, 0]]], U: [[[0, 1], ...arc(.3, .3, .3, .3, 180, 360), [.6, 1]]], V: [[[0, 1], [.36, 0], [.72, 1]]],
  W: [[[0, 1], [.25, 0], [.5, .85], [.75, 0], [1, 1]]], Y: [[[0, 1], [.34, .47], [.68, 1]], [[.34, .47], [.34, 0]]],
};
/** A word centred on 0, 0. */
export function word(text, size, line) {
  const r = line / 2, h = size - line, parts = []; let x = 0;
  for (const ch of text) { const g = GLYPH[ch], w = Math.max(...g.flat().map((p) => p[0])) * h; for (const l of g) for (let i = 0; i + 1 < l.length; i++) parts.push(bar([x + l[i][0] * h, l[i][1] * h], [x + l[i + 1][0] * h, l[i + 1][1] * h], r, r, 20)); x += w + line + size * 0.14; }
  const s = CrossSection.union(parts), { min, max } = s.bounds(); return s.translate([-(min[0] + max[0]) / 2, -h / 2]);
}
const letters = (r) => Manifold.union(r.words.flatMap((t, k) => (t ? [word(t, r.size, r.line).extrude(DEEP + 1).translate([0, 0, A - DEEP]).rotate([k * 360 / r.words.length, 0, 0])] : [])));
/** Turned so that the wanted word faces the viewer. */
const turned = (r, k) => (m) => m.rotate([-k * 360 / r.words.length, 0, 0]).translate([r.x, 0, 0]);
export function roll(r) {
  const n = r.words.length, corner = A / Math.cos(Math.PI / n), ngon = new CrossSection([Array.from({ length: n }, (_, k) => { const a = (k + 0.5) * 2 * Math.PI / n; return [corner * Math.cos(a), corner * Math.sin(a)]; })]).offset(-1.2, "Miter").offset(1.2, "Round", 2, 48);
  // Drawn upright, then laid along x with side 0 to the front.
  const body = plate(ngon, -r.w / 2, r.w, 0.8, 0.8).subtract(disc(BORE, 0, 0, 96).extrude(99).translate([0, 0, -50]));
  return body.rotate([0, 0, -90]).rotate([90, 0, 0]).rotate([0, 0, 90]).subtract(letters(r));
}
const profile = () => new CrossSection([[[FLOOR, -FRONT], [SILL, -FRONT], [TOP, -FRONT + TOP - SILL], [TOP, -BACK - 18], [SILL, -BACK], [FLOOR, -BACK]]], "NonZero").offset(-2, "Miter").offset(2, "Round", 2, 48);
export function body() {
  const face = CrossSection.square([W, TOP - FLOOR]).translate([-W / 2, FLOOR]).offset(-11, "Miter").offset(11, "Round", 2, 128).add(CrossSection.square([W, 22]).translate([-W / 2, FLOOR]).offset(-4, "Miter").offset(4, "Round", 2, 64));
  let m = plate(face, BACK, FRONT - BACK, 1, 1.4);
  // Side view: a sloping front above the window and a sloping back. x of the profile is up, y is to the back.
  m = m.intersect(profile().extrude(W + 2).transform([0, 1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 0, -W / 2 - 1, 0, 0, 1]));
  const room = Manifold.cube([SPAN + 2 * PLAY, 99, FRONT - PANEL - BACK + 9]).translate([-SPAN / 2 - PLAY, FLOOR + BASE, BACK - 9]);
  const over = Manifold.cube([SPAN + 2 * PLAY, 60, 80]).translate([-SPAN / 2 - PLAY, SILL - 0.01, -20]); // the front ends at the sill, the rollers look out above it
  const slot = CrossSection.square([SPAN - 1, 15.4], true).offset(-5, "Miter").offset(5, "Round", 2, 64);
  const window = Manifold.union([slot.extrude(9).translate([0, 0, FRONT - 6]), ...Array.from({ length: 7 }, (_, i) => slot.offset(0.2 * (i + 1), "Round", 2, 64).extrude(3).translate([0, 0, FRONT - 1.4 + 0.2 * i]))]);
  const seat = CrossSection.hull([disc(AXLE + 0.15, 0, 0, 64), disc(AXLE + 0.15, 0, -60, 64)]).subtract(CrossSection.union([disc(1, AXLE + 0.15 + 0.72, -4.4, 32), disc(1, -AXLE - 0.15 - 0.72, -4.4, 32)]));
  // The seats for the axle are open to the back and do not show from outside.
  const seats = seat.extrude(SPAN + 2 * PLAY + 2 * 2.6).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -SPAN / 2 - PLAY - 2.6, 0, 0, 1]);
  m = m.subtract(Manifold.union([room, over, window, seats]));
  const springs = ROLLS.map((r) => { const w = r.w - 1.6, y = -A - 0.05, z0 = FRONT - PANEL + 0.2, box = (y0, h, za, zb) => Manifold.cube([w, h, za - zb]).translate([r.x - w / 2, y0, zb]); return Manifold.union([box(y - r.leaf, r.leaf, z0, -8), Manifold.hull([box(y - r.leaf - 1.6, r.leaf + 1.6, z0, z0 - 0.3), box(y - r.leaf, 0.5, z0, z0 - 3)])]); });
  return Manifold.union([m, ...springs]);
}
/** Round, with a flat to print on. */
export const axle = () => { const l = SPAN + 2 * PLAY + 2 * 2.6 - 0.6; return plate(disc(AXLE, 0, 0, 96), -l / 2, l, 0.6, 0.6).rotate([0, 90, 0]).trimByPlane([0, 0, 1], -AXLE + 0.9); };
const SHOW = [4, 2, 5, 11]; // Friday 25 December
export const assembled = () => ({ body: [body(), "#efe9dd"], axle: [axle(), "#444"], ...Object.fromEntries(ROLLS.flatMap((r, i) => { const t = turned(r, SHOW[i]), c = i === 0 || i === 3 ? ["#2f4858", "#efe9dd"] : ["#d8532b", "#efe9dd"]; return [[r.name, [t(roll(r)), c[0]]], [`${r.name}Text`, [t(letters(r).intersect(Manifold.cylinder(60, A - 0.45, A - 0.45, 96, true).rotate([0, 90, 0]))), c[1]]]]; })) });

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = "roller-calendar", b = body(), x = axle(), rolls = ROLLS.map(roll);
  save(`${id}-body`, faceDown(b)); save(`${id}-axle`, x); ROLLS.forEach((r, i) => save(`${id}-${r.name}`, rolls[i].rotate([0, 90, 0])));
  const set = ROLLS.map((r, i) => turned(r, SHOW[i])(rolls[i]));
  save(`../whole/${id}`, stand(Manifold.union([b, x, ...set])).simplify(0.02));
  hits({ b, x, weekday: set[0], tens: set[1], ones: set[2], month: set[3] });
  ROLLS.forEach((r, i) => { const n = r.words.length, half = set[i].translate([-r.x, 0, 0]).rotate([180 / n, 0, 0]).translate([r.x, 0, 0]), lift = A / Math.cos(Math.PI / n) - A - 1.2 * (1 / Math.cos(Math.PI / n) - 1); // how far a corner pushes the spring
    const L = FRONT - PANEL, E = 3300, w = r.w - 1.6, box = half.intersect(b).boundingBox(); console.log(r.name, { sides: n, sideWidth: +(2 * A * Math.tan(Math.PI / n)).toFixed(1), textWidth: Math.max(...r.words.filter(Boolean).map((t) => { const q = word(t, r.size, r.line).bounds(); return +(q.max[0] - q.min[0]).toFixed(1); })), springDown_mm: +lift.toFixed(2), room_mm: +(-A - r.leaf - (FLOOR + BASE)).toFixed(2), springForce_N: +(3 * E * w * r.leaf ** 3 / 12 / L ** 3 * lift).toFixed(1), springStress_MPa: +(1.5 * E * r.leaf * lift / L ** 2).toFixed(1), touchesOnlySpring: box.max[1] < -A + 3 || half.intersect(b).isEmpty() }); });
  const g = cog(Manifold.union([b, x, ...set])); console.log("weight centre", g.map((v) => +v.toFixed(1)), "base from", BACK, "to", FRONT);
}
