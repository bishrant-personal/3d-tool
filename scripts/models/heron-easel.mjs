// Heron Easel: three slim legs that plug into one small head. It comes apart flat, and nothing is near the port.
// Two legs stand in front, with a beak each that holds the phone; the third props them from behind.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, pen, smooth } from "./soft.mjs";
import { checkStand, curve, facing, frame, GAP, poly } from "./stand-kit.mjs";

const DEG = 68, SEAT = [-32, 38], GRAMS = 34, f = frame(SEAT, DEG), T = 7, SPREAD = 9.5 * Math.PI / 180, APEX = 116; // height of the head along the screen
const PLUG = { long: 13, wide: 9, t: 4.4, off: 12, step: 24 };
/** The end that goes into the head, g bigger all round. */
const peg = (g, from, long) => Manifold.cube([PLUG.wide + 2 * g, long, PLUG.t + 2 * g]).translate([-PLUG.wide / 2 - g, from, -g]);
/** A front leg, flat: x sideways from its own line, y up the screen from the seat. */
const DOWN = SEAT[1] / f.s;
export function front(s) { // s: 1 for one side, -1 for the other: the beaks are level when the legs are spread
  // The beak stands out of the flat leg towards the viewer, so the leg prints on its back.
  const leg = smooth(pen(curve([[1.5, -DOWN - 6, 5], [0, -DOWN + 14, 4.4], [-1, 6, 6.4], [0, 40, 4.6], [0, APEX - PLUG.step, 4.5]], 14), 48), 3, 0.6);
  let m = prism(leg, edge(T, 0.6, 0.6, 1)).trimByPlane([0, -1, 0], -(APEX - PLUG.step)).add(peg(0, APEX - PLUG.step - 0.01, PLUG.step));
  // A curved beak: a hook of 9 mm width that rises GAP out of the leg. Its lower side slopes at 45 degrees while printing.
  const hook = smooth(poly([[-15, 0], [0, 0], [0, T + GAP - 0.2], [8.5, T + GAP + 8.3], [6, T + GAP + 10.6], [-1, T + GAP + 6.5], [-7.5, T + GAP - 1]]), 4, 1.2, 64);
  m = m.add(prism(hook.subtract(poly([[0, T], [30, T], [30, T + GAP - 0.2], [0, T + GAP - 0.2]])), edge(11, 0.7, 0.7, 1)).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -5.5, APEX * (1 - 1 / Math.cos(SPREAD)), 0, 1]).rotate([0, 0, -s * SPREAD * 180 / Math.PI]));
  return m;
}
const HEAD = f.at(APEX - PLUG.long / 2, -T / 2), BACK = 27 * Math.PI / 180; // the rear leg's angle from upright
export function rear() {
  const l = HEAD[1] / Math.cos(BACK);
  return prism(smooth(pen(curve([[0, -l - 4, 5.4], [1.2, -l + 18, 4.2], [0, -l / 2, 4.8], [0, -PLUG.step - 2, 4.5]], 14), 48), 3, 0.6), edge(T, 0.6, 0.6, 1)).trimByPlane([0, -1, 0], PLUG.step + 2).add(peg(0, -PLUG.step - 2.01, PLUG.step - 1));
}
const floor = (m) => m.trimByPlane([0, 0, 1], 0);
/** Leg from its flat drawing to its place. */
const setFront = (m, s) => m.translate([0, -APEX, 0]).rotate([0, 0, s * SPREAD * 180 / Math.PI]).translate([s * PLUG.off, APEX, -T]).transform([0, -1, 0, 0, f.c, 0, f.s, 0, -f.s, 0, f.c, 0, SEAT[0], 0, SEAT[1], 1]);
const setRear = (m) => m.translate([0, 0, -T / 2]).transform([0, 1, 0, 0, -Math.sin(BACK), 0, Math.cos(BACK), 0, Math.cos(BACK), 0, Math.sin(BACK), 0, HEAD[0], 0, HEAD[1], 1]);
/** And back, to print it flat. */
const inv = (m) => { const [a, b, c, , d, e, g, , h, i, j, , x, y, z] = m; return [a, d, h, 0, b, e, i, 0, c, g, j, 0, -(a * x + b * y + c * z), -(d * x + e * y + g * z), -(h * x + i * y + j * z), 1]; };
const backFront = (m, s) => m.transform(inv([0, -1, 0, 0, f.c, 0, f.s, 0, -f.s, 0, f.c, 0, SEAT[0], 0, SEAT[1], 1])).translate([-s * PLUG.off, -APEX, T]).rotate([0, 0, -s * SPREAD * 180 / Math.PI]).translate([0, APEX, 0]);
const backRear = (m) => m.transform(inv([0, 1, 0, 0, -Math.sin(BACK), 0, Math.cos(BACK), 0, Math.cos(BACK), 0, Math.sin(BACK), 0, HEAD[0], 0, HEAD[1], 1])).translate([0, 0, T / 2]);
export const legs = () => [setFront(front(1), 1), setFront(front(-1), -1), setRear(rear())].map(floor);
export function head() {
  // A soft pebble round the three plugs. The sockets are the legs themselves, 0.15 mm bigger on each side.
  const body = Manifold.hull([[-1], [1]].map(([s]) => Manifold.sphere(1, 96).scale([12.5, 12, 12]).translate([HEAD[0] - 1, s * 13, HEAD[1] - 4]))).add(Manifold.sphere(1, 96).scale([12, 12, 12]).translate([HEAD[0] + 6, 0, HEAD[1] - 9]));
  const hull = Manifold.hull([body]).subtract(Manifold.cube([200, 100, 50]).translate([-50, -50, -0.4]).transform(f.m)), g = 0.15, a = peg(g, APEX - 39.7, 40), b = peg(g, -42.7, 40);
  return hull.subtract(setFront(a, 1)).subtract(setFront(a, -1)).subtract(setRear(b));
}
export const pieces = () => ({ legs: legs(), head: head() });
export const stand = () => { const p = pieces(); return Manifold.union([...p.legs, p.head]); };
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => { const p = pieces(); return [...p.legs.map((m) => ["#7a4a2b", m]), ["#c9a24b", p.head]]; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = pieces(); console.log("overlap", p.legs.map((l, i) => [l.intersect(p.head).volume().toFixed(2), l.intersect(p.legs[(i + 1) % 3]).volume().toFixed(2)]), "head z", p.head.boundingBox());
  save("heron-easel-leg-left", backFront(p.legs[0], 1)); save("heron-easel-leg-right", backFront(p.legs[1], -1)); save("heron-easel-leg-back", backRear(p.legs[2])); save("heron-easel-head", p.head.transform(inv(f.m)).rotate([180, 0, 0])); save("../whole/heron-easel", facing(Manifold.union([...p.legs, p.head])));
  checkStand("heron-easel", STAND());
}
