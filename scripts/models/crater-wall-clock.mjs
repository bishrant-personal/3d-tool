// Crater wall clock: seven round terraces step down to the hands, each one pushed aside from the last. Printed flat, front up.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { at, atMin, bar, cap, cyl, disc, handReport, hits, hourHand, minuteHand, movement, plate, polar, stand, sweep, faceDown } from "./clock-kit.mjs";

const R = 104, STEPS = 7, BASE = 3, RISE = 1.6, SHAFT = 19, TOP = BASE + RISE * (STEPS - 1);
/** Openings from the outside in: [x, y, radius]. Every step moves on in a new direction, so the terraces curl around the hands. */
export const HOLES = (() => { let x = 0, y = 0, r = R; const o = []; const turn = [180, 118, 40, 322, 236, 80], drop = [15, 14.5, 14, 13.5, 13, 12.5], push = [11.5, 11, 10.5, 10, 9.5, 9]; for (let i = 0; i < STEPS - 1; i++) { r -= drop[i]; const [dx, dy] = polar(push[i], turn[i]); x += dx; y += dy; o.push([x, y, r]); } return o; })();
/** One terrace as a slab, k = 0 at the bottom. */
export function slab(k) {
  const h = k ? RISE : BASE, z = k ? BASE + RISE * (k - 1) : 0; let s = plate(disc(R, 0, 0, 384), z, h, k ? 0 : 0.6, k === STEPS - 1 ? 0.8 : 0);
  if (k) { const [x, y, r] = HOLES[STEPS - 1 - k]; const c = 0.5; s = s.subtract(disc(r, x, y, 320).extrude(9).translate([0, 0, z - 1])).subtract(Manifold.cylinder(c + 0.01, r, r + c, 320).translate([x, y, z + h - c])); }
  return s;
}
const PINS = [30, 150, 270].map((a) => polar(58, a)), DEEP = 18, BOX = 57.2;
export function dial() {
  const m = Manifold.union(Array.from({ length: STEPS }, (_, k) => slab(k)));
  return m.subtract(Manifold.union([cyl(4.3, 9, -1), bar([0, 88], [0, 97], 1.9).extrude(9).translate([0, 0, TOP - RISE]), ...PINS.map((p) => cyl(1.8, 2, -0.1, ...p, 1.8, 48))]));
}
const square = (a, r) => CrossSection.square([a - 2 * r, a - 2 * r], true).offset(r, "Round", 2, 48);
/** The ring at the back: keeps the clock off the wall, holds the movement straight, hangs on one screw. */
export function ring() {
  const hole = square(BOX, 1.5), o = disc(62, 0, 0, 256), flat = (s, h) => s.subtract(hole).extrude(h).translate([0, 0, -DEEP]);
  const m = [flat(o, 2), flat(o.subtract(disc(59.4, 0, 0, 256)), DEEP), flat(square(BOX + 4.8, 3), DEEP), flat(CrossSection.union(PINS.map((p) => disc(4, ...p, 48))).intersect(o), DEEP), flat(disc(10, 0, 48).intersect(o), 3.2), ...PINS.map((p) => cyl(1.55, 1.61, -0.01, ...p, 1.3, 48))];
  return Manifold.union(m).subtract(Manifold.union([cyl(4.6, 9, -DEEP - 1, 0, 42), bar([0, 42], [0, 50], 2.2).extrude(9).translate([0, 0, -DEEP - 1])]));
}
export const hour = () => hourHand(CrossSection.hull([disc(3, 0, 50), disc(6)]).add(disc(8)), 14.8);
export const minute = () => minuteHand(CrossSection.hull([disc(1.6, 0, 86), disc(2.6)]).add(CrossSection.hull([disc(2.6), disc(6, 0, -24)])), 16.2);
export const assembled = () => { const C = ["#0d2b45", "#174a6b", "#2b6f8f", "#5597ab", "#8dbcc4", "#c3dbd9", "#f1ece1"], d = dial(); return { ...Object.fromEntries(C.map((c, k) => [`t${k}`, [d.intersect(slab(k)), c]])), ring: [ring(), "#f1ece1"], hour: [at(hour(), 10, 9), "#f6b13d"], minute: [atMin(minute(), 9), "#f6b13d"], cap: [cap(6, 17.4), "#f1ece1"] }; };

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = "crater-wall-clock", d = dial(), b = ring(), h = hour(), m = minute(), c = cap(6, 17.4);
  save(`${id}-dial`, d); save(`${id}-ring`, b); save(`${id}-hour-hand`, faceDown(h)); save(`${id}-minute-hand`, faceDown(m)); save(`${id}-cap`, faceDown(c));
  save(`../whole/${id}`, stand(Manifold.union([d, b, at(h, 10, 9), atMin(m, 9), c])).simplify(0.02));
  hits({ d, b, movement: movement(SHAFT, BASE) }); handReport("hour hand", h); handReport("minute hand", m); sweep(h, m, d.add(b));
  console.log("colour changes at, mm:", Array.from({ length: STEPS - 1 }, (_, k) => +(BASE + RISE * k).toFixed(1)), "openings:", HOLES.map((o) => o.map((x) => +x.toFixed(1))), "nut room:", +(HOLES.at(-1)[2] - Math.hypot(HOLES.at(-1)[0], HOLES.at(-1)[1])).toFixed(1));
}
