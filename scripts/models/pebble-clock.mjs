// Pebble clock: a soft pierced stone that stands up, with a round dial sunk into its heavy side. Printed on its flat back. Dial centre at 0, 0, y up, z to the viewer, the back at z = 0.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { at, atMin, cap, cog, cyl, disc, faceDown, handReport, hits, hourHand, minuteHand, movement, plate, stand, sweep } from "./clock-kit.mjs";

const T = 46, ROUND = 30, FLOOR = -57;                       // thickness, width of the rounding, table height
const SEAT = 41, DIAL_R = 40.7, LEDGE = 32, DIAL = 5, SHAFT = 16, BOX = 57.4; // dial recess, height of the ledge under the dial, square way through for the movement
// The outline: soft unions of circles [x, y, r], in and out.
const OUT = [[-3, -2, 74], [50, 78, 50]], HOLE = [[48, 79, 18], [59, 63, 11.5]];
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const blob = (c, k, x, y) => c.map(([a, b, r]) => Math.hypot(x - a, y - b) - r).reduce((p, q) => smin(p, q, k));
/** Distance to the edge of the stone, above 0 inside. */
const edge = (x, y) => -smin(blob(OUT, 60, x, y), 1e3, 1), pierced = (x, y) => blob(HOLE, 18, x, y);
export function stone() {
  const inside = ([x, y, z]) => {
    const d = Math.min(edge(x, y), 200), e = smin(d, pierced(x, y), 10);
    const u = Math.max(0, 1 - e / ROUND), w = Math.max(0, z) / T; return Math.min((1 - Math.hypot(u, w)) * ROUND, z + 3);
  };
  const s = Manifold.levelSet(inside, { min: [-88, -86, -6], max: [112, 140, T + 4] }, 2.2, 0, 0.02).trimByPlane([0, 0, 1], 0).trimByPlane([0, 1, 0], FLOOR).simplify(0.02);
  const sq = CrossSection.square([BOX - 3, BOX - 3], true).offset(1.5, "Round", 2, 32);
  const lip = Manifold.cylinder(20, SEAT + 1, SEAT + 21, 256).translate([0, 0, LEDGE + DIAL + 1]);
  return s.subtract(Manifold.union([sq.extrude(80).translate([0, 0, -1]), cyl(SEAT, 40, LEDGE, 0, 0, SEAT, 256), lip]));
}
export function dial() {
  const dots = Array.from({ length: 12 }, (_, h) => cyl(h ? 1.4 : 2.6, 3, DIAL - 1.4, 0, 34, h ? 1.4 : 2.6, 48).rotate([0, 0, -30 * h]));
  return plate(disc(DIAL_R, 0, 0, 256), 0, DIAL, 0.4, 0.8).subtract(Manifold.union([cyl(4.3, 20, -5), ...dots]));
}
export const hour = () => hourHand(CrossSection.hull([disc(2.4, 0, 4), disc(4.6, 0, 20)]).add(disc(6)), 11.6);
export const minute = () => minuteHand(CrossSection.hull([disc(1.2, 0, 34), disc(2.6, 0, 12), disc(1.6)]).add(CrossSection.hull([disc(2), disc(3.4, 0, -12)])), 13.2);
const up = (m) => m.translate([0, 0, LEDGE]);
export const assembled = () => ({ stone: [stone(), "#e9e2d6"], dial: [up(dial()), "#c99a3f"], hour: [up(at(hour(), 10, 9)), "#2a2523"], minute: [up(atMin(minute(), 9)), "#2a2523"], cap: [up(cap(5.2, 14.4)), "#2a2523"] });

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = "pebble-clock", s = stone(), d = dial(), h = hour(), m = minute(), c = cap(5.2, 14.4), mv = movement(SHAFT, DIAL);
  save(`${id}-stone`, s); save(`${id}-dial`, faceDown(d)); save(`${id}-hour-hand`, faceDown(h)); save(`${id}-minute-hand`, faceDown(m)); save(`${id}-cap`, faceDown(c));
  save(`../whole/${id}`, stand(Manifold.union([s, ...[d, at(h, 10, 9), atMin(m, 9), c].map(up)])).simplify(0.02));
  hits({ s, d: up(d), mv: up(mv) }); handReport("hour hand", h); handReport("minute hand", m); sweep(h, m, s.translate([0, 0, -LEDGE]).add(d));
  const g = cog(s.add(up(d))), f = s.intersect(Manifold.cube([300, 1, 100]).translate([-150, FLOOR, -1])).boundingBox(), H = g[1] - FLOOR;
  console.log("weight centre", g.map((x) => +x.toFixed(1)), "foot x", f.min[0].toFixed(0), f.max[0].toFixed(0), "z", f.max[2].toFixed(0), "tips, deg: front", +(Math.atan((f.max[2] - g[2]) / H) * 57.3).toFixed(0), "back", +(Math.atan(g[2] / H) * 57.3).toFixed(0), "right", +(Math.atan((f.max[0] - g[0]) / H) * 57.3).toFixed(0));
}
