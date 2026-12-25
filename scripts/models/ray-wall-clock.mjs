// Ray wall clock, 300 mm: twelve bold rays cut through a white ring, with a coloured ring deep behind them. The joints run through the rays, so they hardly show.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { at, atMin, bar, cap, cog, cyl, disc, faceDown, handReport, hits, hourHand, minuteHand, movement, plate, polar, stand, sweep } from "./clock-kit.mjs";

const R = 150, HUB = 64, GAP = 0.3, FACE = 3, DIAL = 5, SHAFT = 16; // ring, middle plate, thickness of both
const DEEP = 18, FLOOR = 1.8;                                        // height of the coloured ring, from the wall to the back of the face
const IN = 59.5, OUT = 144, WALL = 2.4;
const quarter = () => CrossSection.square([400, 400]).offset(-GAP / 2, "Miter");
/** One ray: r0 to r1, wider to the outside, round corners. */
const ray = (h) => { const long = h % 3 === 0, r0 = long ? 77 : 88, r1 = 137, w = (r) => r * 0.105; return CrossSection.hull([disc(w(r0), 0, r0 + w(r0), 64), [-w(r1 + 6), r1 + 6], [w(r1 + 6), r1 + 6]].map((q) => (Array.isArray(q) ? disc(0.05, ...q, 8) : q))).intersect(disc(r1, 0, 0, 384)).offset(-5, "Round", 2, 64).offset(5, "Round", 2, 64).rotate(-30 * h); };
const rays = () => CrossSection.union(Array.from({ length: 12 }, (_, h) => ray(h)));
const ringOf = (a, b) => disc(b, 0, 0, 384).subtract(disc(a, 0, 0, 256));
/** Pegs on the coloured ring that place the face: two on the outside wall, two on the inside wall for each quarter. */
const PINS = [[141, 15], [141, 40.5], [141, 49.5], [141, 75], [67.6, 22], [67.6, 68]];

export function face() { // one quarter, 12 to 3 o'clock
  const s = ringOf(HUB + GAP, R).subtract(rays()).intersect(quarter());
  return plate(s, 0, FACE, 0, 0.8).subtract(Manifold.union(PINS.map(([r, a]) => cyl(1.7, 1.9, -0.1, ...polar(r, a), 1.7, 48))));
}
export function hub() {
  const stops = [0, 90, 180, 270].map((a) => Manifold.cube([26, 2.4, 4]).translate([-13, 28.3, -3.9]).rotate([0, 0, a]));
  return Manifold.union([plate(disc(HUB, 0, 0, 256), 0, DIAL, 0, 1), ...stops]).subtract(cyl(4.3, 20, -5));
}
/** One quarter of the coloured ring. It sits across a joint of the face. */
export function back() {
  const cut = quarter(), flat = (s, z, h) => s.intersect(cut).extrude(h).translate([0, 0, z]);
  const pads = CrossSection.union(PINS.map(([r, a]) => disc(3.2, ...polar(r, (a + 45) % 90), 48)));
  const m = [flat(ringOf(45, OUT), -DEEP, FLOOR), flat(ringOf(OUT - WALL, OUT), -DEEP, DEEP), flat(ringOf(IN, 70), -DEEP, DEEP).subtract(flat(ringOf(IN + WALL, 70 - WALL), -DEEP + FLOOR, DEEP - FLOOR - 1.6)), flat(pads.intersect(ringOf(45, OUT)), -DEEP, DEEP)];
  m.push(plate(disc(10, ...polar(51, 45)).intersect(ringOf(45, 60)), -DEEP, 3.2));
  const pins = PINS.map(([r, a]) => { const p = polar(r, (a + 45) % 90); return cyl(1.5, 1.61, -0.01, ...p, 1.25, 48); });
  // Keyhole for a screw in the wall, behind the middle plate where nobody sees it.
  const hole = [cyl(4.6, 9, -DEEP - 1, ...polar(49, 45)), bar(polar(49, 45), polar(55.5, 45), 2.2).extrude(9).translate([0, 0, -DEEP - 1])];
  return Manifold.union([...m, ...pins]).subtract(Manifold.union(hole));
}
export const hour = () => hourHand(CrossSection.hull([disc(5, 0, 66), disc(7.5)]).add(bar([0, 0], [0, -20], 7.5, 7.5)), 11.6);
export const minute = () => minuteHand(CrossSection.hull([disc(2.2, 0, 116), disc(3.6)]).add(CrossSection.hull([disc(5), disc(7.5, 0, -34)])), 13.2);
const four = (m, turn = 0) => [0, 1, 2, 3].map((k) => m.rotate([0, 0, -90 * k - turn]));
const all = () => { const f = four(face()), b = four(back(), 45); return { ...Object.fromEntries(f.map((m, i) => [`face${i}`, m])), ...Object.fromEntries(b.map((m, i) => [`back${i}`, m])), hub: hub() }; };
export const assembled = () => ({ ...Object.fromEntries(Object.entries(all()).map(([k, m]) => [k, [m, k.startsWith("back") ? "#e2572b" : "#f3efe6"]])), hour: [at(hour(), 10, 9), "#22252b"], minute: [atMin(minute(), 9), "#22252b"], cap: [cap(7, 14.4), "#e2572b"] });

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = "ray-wall-clock", p = all(), h = hour(), m = minute(), c = cap(7, 14.4);
  save(`${id}-face`, faceDown(p.face0)); save(`${id}-middle`, faceDown(p.hub)); save(`${id}-ring`, p.back0.rotate([0, 0, 45]));
  save(`${id}-hour-hand`, faceDown(h)); save(`${id}-minute-hand`, faceDown(m)); save(`${id}-cap`, faceDown(c));
  const one = Manifold.union([...Object.values(p), at(h, 10, 9), atMin(m, 9), c]); save(`../whole/${id}`, stand(one).simplify(0.03));
  hits({ ...p, movement: movement(SHAFT, DIAL) }); handReport("hour hand", h); handReport("minute hand", m); sweep(h, m, Manifold.union(Object.values(p)));
}
