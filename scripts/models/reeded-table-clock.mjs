// Reeded table clock: a long rounded block with fine upright reeds all round, and a smooth dial set to one side. The block prints upside down, dial centre at 0, 0.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, loft, save } from "./kit.mjs";
import { at, atMin, bar, cap, cog, cyl, disc, faceDown, handReport, hits, hourHand, minuteHand, movement, plate, stand, sweep } from "./clock-kit.mjs";

const W = 186, D = 54, H = 108, REEDS = 68, AMP = 2.3, WALL = 1.7, EDGE = 9; // smooth core of the block, height, reeds, wall, rounding on top
const SHIFT = 26, DIAL_R = 45, DIAL = 5, SHAFT = 16, FRAME = 61.2;            // the dial sits left of the middle; frame behind it, a square on its corner
const r = D / 2, flat = W - D, LONG = 2 * flat + 2 * Math.PI * r;
/** A point on the outline at length s, with the way out. Starts in the middle of the front, counter-clockwise from above; the front is at -y. */
function outline(s) {
  s = ((s % LONG) + LONG) % LONG; const arc = Math.PI * r;
  if (s < flat / 2) return [s, -r, 0, -1]; s -= flat / 2;
  if (s < arc) { const a = -Math.PI / 2 + s / r; return [flat / 2 + r * Math.cos(a), r * Math.sin(a), Math.cos(a), Math.sin(a)]; } s -= arc;
  if (s < flat) return [flat / 2 - s, r, 0, 1]; s -= flat;
  if (s < arc) { const a = Math.PI / 2 + s / r; return [-flat / 2 + r * Math.cos(a), r * Math.sin(a), Math.cos(a), Math.sin(a)]; } s -= arc;
  return [-flat / 2 + s, -r, 0, -1];
}
const PER = 16, N = REEDS * PER;
/** A ring of the reeded outline, pushed in by d. Reeds are round, with narrow valleys. */
const ring = (z, d, reeds = true) => Array.from({ length: N }, (_, i) => { const u = (i % PER) / PER * 2 - 1, [x, y, nx, ny] = outline((i / PER - 0.5) * LONG / REEDS), o = (reeds ? AMP * Math.sqrt(1 - u * u * 0.98) : 0) - d; return [x + nx * o, y + ny * o, z]; });
/** Stands on z = 0. */
export function block() {
  // The rounding never leans more than 45 degrees out from the plate it prints on.
  const push = (z) => (z < H - EDGE ? 0 : 4.5 * ((z - H + EDGE) / EDGE) ** 2), top = [9, 7.5, 6, 4.8, 3.6, 2.4, 1.2, 0].map((t) => H - t);
  const outer = loft([ring(0, 0.8), ring(0.8, 0), ...top.map((z) => ring(z, push(z)))]);
  const inner = loft([ring(-1, WALL, false), ...top.slice(0, 6).map((z) => ring(z, WALL + push(z), false))]);
  // Openings front and back are squares on their corner, so they print without support.
  const hole = (a, y) => Manifold.cube([a, 60, a], true).rotate([0, 45, 0]).translate([-SHIFT, y, H / 2]);
  return outer.subtract(inner).subtract(hole(FRAME + 0.6, -30 - 5)).subtract(hole(56, 35));
}
const FACE = r + AMP; // the crests of the reeds, where the dial lies
const MARKS = () => { const t = [disc(40.5, 0, 0, 256).subtract(disc(39.5, 0, 0, 256))]; for (let h = 0; h < 12; h++) t.push(bar([0, h % 3 ? 35.5 : 31.5], [0, 40], h % 3 ? 0.5 : 0.8).rotate(-30 * h)); return CrossSection.union(t); };
export function dial() {
  const sq = (a, c) => CrossSection.square([a, a], true).offset(-c, "Miter").offset(c, "Round", 2, 32).rotate(45);
  const frame = sq(FRAME, 2).subtract(sq(56.8, 0.5)).extrude(AMP + WALL + 0.5).translate([0, 0, -AMP - WALL - 0.5]);
  return plate(disc(DIAL_R, 0, 0, 256), 0, DIAL, 0.4, 1.2).add(frame).subtract(Manifold.union([cyl(4.3, 20, -5), MARKS().offset(0.12, "Round", 2, 32).extrude(9).translate([0, 0, DIAL - 1.2])]));
}
export const marks = () => MARKS().extrude(1.1).translate([0, 0, DIAL - 1.2]);
export const hour = () => hourHand(bar([0, -9], [0, 23], 2.2, 2.2).add(disc(5.6)), 11.6);
export const minute = () => minuteHand(bar([0, -13], [0, 35.5], 1.3, 1.3).add(disc(5.4)), 13.2);
/** The block turned to the dial's own directions. */
export const placed = () => block().translate([SHIFT, 0, -H / 2]).rotate([-90, 0, 0]).translate([0, 0, -FACE]);
export const assembled = () => ({ block: [placed(), "#b9583a"], dial: [dial(), "#f3ece0"], marks: [marks(), "#2a2523"], hour: [at(hour(), 10, 9), "#2a2523"], minute: [atMin(minute(), 9), "#2a2523"], cap: [cap(5.2, 14.4), "#b9583a"] });

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = "reeded-table-clock", b = placed(), d = dial(), k = marks(), h = hour(), m = minute(), c = cap(5.2, 14.4), mv = movement(SHAFT, DIAL).rotate([0, 0, 45]);
  save(`${id}-block`, block().rotate([180, 0, 0])); save(`${id}-dial`, faceDown(d)); save(`${id}-marks`, faceDown(k)); save(`${id}-hour-hand`, faceDown(h)); save(`${id}-minute-hand`, faceDown(m)); save(`${id}-cap`, faceDown(c));
  save(`../whole/${id}`, stand(Manifold.union([b, d, k, at(h, 10, 9), atMin(m, 9), c])).simplify(0.02));
  hits({ b, d, k, mv }); handReport("hour hand", h); handReport("minute hand", m); sweep(h, m, Manifold.union([b, d, k]));
  const g = cog(b.add(d)); console.log("weight centre above the table", +(g[1] + H / 2).toFixed(1), "tips over at", +(Math.atan((r - Math.abs(g[2] + FACE)) / (g[1] + H / 2)) * 57.3).toFixed(0), "deg");
}
