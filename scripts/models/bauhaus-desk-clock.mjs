// Bauhaus desk clock: a round dial held between a square and a triangle on a thin bar. Dial centre at 0, 0, z to the viewer, 0 on the front of the movement.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { at, atMin, bar, cap, cog, cyl, disc, faceDown, handReport, hits, hourHand, minuteHand, movement, plate, stand, sweep } from "./clock-kit.mjs";

const R = 66, WALL = 2.8, BACKING = 2, DIAL = 5, DEPTH = 30, SHAFT = 16, PLAY = 0.25; // dial 3 mm plus a 2 mm coloured disc behind it
const BAR = 10, TOP = -59, FLOOR = TOP - BAR, X0 = -98, X1 = 102;   // the bar on the table: its top edge, its ends
const BB = -40, BF = 2, SB = -31, SF = -1;                          // bar and shapes, back and front
const KEY = 14, SIDE = 66;

const box = (x0, y0, x1, y1) => CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]);
const soft = (s, r) => s.offset(-r, "Miter").offset(r, "Round", 2, 64);
const around = () => disc(R + PLAY, 0, 0, 256);

export function drum() {
  const cuts = [cyl(4.3, 20, -5)];
  // Hour marks, cut through to the colour behind: a triangle at 12, squares at 3, 6 and 9, bars between.
  for (let h = 0; h < 12; h++) {
    const s = h === 0 ? new CrossSection([[[-6.6, 59], [0, 47], [6.6, 59]]]) : h % 3 === 0 ? CrossSection.square([8, 8], true).translate([0, 54]) : CrossSection.square([2.6, 12], true).translate([0, 53]);
    cuts.push(s.extrude(20).translate([0, 0, -5]).rotate([0, 0, -h * 30]));
  }
  const shell = plate(disc(R, 0, 0, 256), DIAL - DEPTH, DEPTH, 0.6, 1.4).subtract(disc(R - WALL, 0, 0, 256).extrude(80).translate([0, 0, BACKING - 80]));
  // A key under the drum keeps 12 at the top. Its front end slopes, so it prints without support.
  const k = (d, z0, z1) => Manifold.cube([KEY - 2 * d, 4, z1 - z0]).translate([-KEY / 2 + d, -R - 3 + d * 3, z0]);
  const key = Manifold.hull([k(0, -20, -9), k(1, -20, -6)]);
  return shell.add(key).subtract(Manifold.union(cuts));
}
/** The coloured disc behind the dial, with stops that keep the movement straight. */
export function backing() {
  const stops = [0, 90, 180, 270].map((a) => Manifold.cube([26, 2.4, 4]).translate([-13, 28.3, -3.9]).rotate([0, 0, a]));
  return Manifold.union([plate(disc(R - WALL - 0.3, 0, 0, 192), 0, BACKING), ...stops]).subtract(cyl(4.3, 20, -9));
}
const PEGS = [[X0 + 8, X0 + 30], [66, 92]], TZ = [-24, -14], DEEP = 5; // tongues under the shapes and the slots for them
export function foot() {
  const s = soft(box(X0, FLOOR, X1, TOP), 1.6).subtract(around()), slot = ([a, b]) => Manifold.cube([b - a + 0.4, 20, TZ[1] - TZ[0] + 0.4]).translate([a - 0.2, TOP - DEEP - 0.4, TZ[0] - 0.2]);
  return plate(s, BB, BF - BB, 0.8, 0.8).subtract(Manifold.union([...PEGS.map(slot), Manifold.cube([KEY + 0.6, 20, 14.8]).translate([-KEY / 2 - 0.3, -R - 3.4, -20.2])]));
}
const tongue = ([a, b]) => Manifold.hull([Manifold.cube([b - a, DEEP, TZ[1] - TZ[0] - DEEP]).translate([a, TOP - DEEP, TZ[0]]), Manifold.cube([b - a, 0.1, TZ[1] - TZ[0]]).translate([a, TOP - 0.05, TZ[0]])]);
export const square = () => plate(soft(box(X0 + 4, TOP, X0 + 4 + SIDE, TOP + SIDE), 1.2).subtract(around()), SB, SF - SB, 0.6, 1).add(tongue(PEGS[0]));
export const triangle = () => plate(soft(new CrossSection([[[8, TOP], [X1 - 4, TOP], [X1 - 4, TOP + 96]]]), 1.2).subtract(around()), SB, SF - SB, 0.6, 1).add(tongue(PEGS[1]));
export const hour = () => hourHand(new CrossSection([[[-7, -10], [7, -10], [0, 40]]]).offset(0.8, "Round", 2, 48).add(disc(8)), 11.6);
export const minute = () => minuteHand(bar([0, -14], [0, 56], 1.7, 1.7).add(disc(7.5, 0, -20)).subtract(disc(4, 0, -20)), 13.2);

/** Every part in its place, with a colour to look at. */
export const assembled = () => ({ drum: [drum(), "#f3efe6"], backing: [backing(), "#22252b"], foot: [foot(), "#22252b"], square: [square(), "#1f4e9c"], triangle: [triangle(), "#e8b321"], hour: [at(hour(), 10, 9), "#c8321f"], minute: [atMin(minute(), 9), "#22252b"], cap: [cap(6, 14.4), "#c8321f"] });

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const id = "bauhaus-desk-clock", p = { drum: drum(), backing: backing(), foot: foot(), square: square(), triangle: triangle() }, h = hour(), m = minute(), c = cap(6, 14.4), mv = movement(SHAFT, DIAL);
  save(`${id}-drum`, faceDown(p.drum)); save(`${id}-backing`, faceDown(p.backing)); save(`${id}-bar`, p.foot.rotate([90, 0, 0])); save(`${id}-square`, faceDown(p.square)); save(`${id}-triangle`, faceDown(p.triangle));
  save(`${id}-hour-hand`, faceDown(h)); save(`${id}-minute-hand`, faceDown(m)); save(`${id}-cap`, faceDown(c));
  const all = Manifold.union([...Object.values(p), at(h, 10, 9), atMin(m, 9), c]); save(`../whole/${id}`, stand(all).simplify(0.02));
  hits({ ...p, movement: mv }); handReport("hour hand", h); handReport("minute hand", m); sweep(h, m, Manifold.union([...Object.values(p)]));
  const g = cog(Manifold.union(Object.values(p))); console.log("weight centre, dial coordinates:", g.map((x) => +x.toFixed(1)), "bar from", BB, "to", BF, "tips forward at", +(Math.atan((BF - g[2]) / (g[1] - FLOOR)) * 57.3).toFixed(0), "deg, back at", +(Math.atan((g[2] - BB) / (g[1] - FLOOR)) * 57.3).toFixed(0));
}
