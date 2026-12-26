// Click Angle: a cradle that turns between two ears. A ring of teeth on one side locks it every 15 degrees and a hand screw holds it there; the screw on the other side is only a hinge.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save, loft } from "./kit.mjs";
import { prism, edge, pen, smooth, rect, disc } from "./soft.mjs";
import { cyl, hex, knob } from "./camera.mjs";
import { across, checkStand, curve, facing, frame, GAP, mouth, poly, slot } from "./stand-kit.mjs";

const N = 24, RO = 12, RI = 5.6, TOOTH = 1.3, AX = [4, 40], W = 62, EAR = 8, GAPY = 0.1, SLIDE = 0.4, GRAMS = 100;
/** A ring of teeth lying on z = 0, points up. The teeth meet at the axis, so two rings fit all over. `half` turns it by half a tooth. */
function ring(half) {
  const n = N * 2, tri = []; const at = (r, i) => { const a = (i + (half ? 1 : 0)) / n * 2 * Math.PI, up = i % 2 ? TOOTH * r / RO : 0; return [r * Math.cos(a), r * Math.sin(a), up]; };
  const wedge = []; for (let i = 0; i < n; i++) { const a = at(RO, i), b = at(RO, i + 1), c = at(RI, i), d = at(RI, i + 1), low = (p) => [p[0], p[1], -1]; wedge.push(Manifold.hull([a, b, c, d, low(a), low(b), low(c), low(d)])); }
  return Manifold.union(wedge);
}
const S0 = 60; // the angle it is drawn at
const F = frame([-26, 34], S0), axisIn = [(AX[0] - F.seat[0]) * F.c + (AX[1] - F.seat[1]) * F.s, -(AX[0] - F.seat[0]) * F.s + (AX[1] - F.seat[1]) * F.c];
/** The cradle in its place at S0, middle at y = 0. */
export function cradle() {
  const s = pen(curve([[...F.at(11, GAP + 3), 2], [...F.at(2, GAP + 3), 3], [...F.at(-3.8, GAP - 1), 3.6], [...F.at(-3.8, 4), 3.8], [...F.at(4, -4), 4], [...F.at(30, -4), 4], [...F.at(60, -3), 3], [...F.at(86, -2.4), 2.4]], 12), 48).add(disc(RO + 1, ...AX, 128));
  let m = across(prism(smooth(smooth(s, 6, 0, 96).subtract(slot(F)), 0, 0.5, 48), edge(W, 0, 0, 1)), W);
  const t = ring(false).trimByPlane([0, 0, 1], -0.5); // teeth on one end of the barrel, the other end is flat and lies on the plate
  for (const k of [1]) { m = m.add(t.rotate([k > 0 ? -90 : 90, 0, 0]).translate([AX[0], k * W / 2, AX[1]])); }
  const bolt = cyl(2.8, 40).rotate([90, 0, 0]), nut = hex(8.3, 4.6);
  for (const k of [1, -1]) m = m.subtract(bolt.translate([0, k > 0 ? W / 2 + 10 : -W / 2 + 30, 0]).translate([AX[0], 0, AX[1]])).subtract(Manifold.hull([nut, nut.translate([0, -30, 0])]).rotate([k > 0 ? 90 : -90, 0, 0]).rotate([0, 0, 0]).translate([AX[0], k * (W / 2 - 7), AX[1]]));
  return m.subtract(mouth(41, 12, 22).transform(F.m));
}
/** The base, drawn as it stands: a soft plate with two ears. */
export function base() {
  const y0 = W / 2 + TOOTH + GAPY, plan = smooth(rect(128, 2 * (y0 + EAR), 16).translate([14, 0]).subtract(rect(60, 40, 12).translate([-46, 0])), 6, 5);
  const ear = smooth(disc(RO + 2.5, ...AX, 128).add(poly([[-34, 0], [58, 0], [44, 5], [22, 18], [AX[0] + 13, AX[1] - 4], [AX[0] - 13, AX[1] - 4], [-14, 17], [-28, 5]])), 14, 0, 128).intersect(poly([[-60, 0], [90, 0], [90, 90], [-60, 90]]));
  let m = prism(plan, edge(5, 0.6, 1.4, 6)); const e = across(prism(ear, edge(EAR, 0.8, 0.8, 1)), EAR).subtract(cyl(2.8, 40).rotate([90, 0, 0]).translate([AX[0], 20, AX[1]]));
  for (const k of [1, -1]) {
    let x = e.translate([0, k * (y0 + EAR / 2), 0]);
    if (k > 0) x = x.add(ring(true).rotate([0, 0, 0]).trimByPlane([0, 0, 1], -0.5).rotate([k > 0 ? 90 : -90, 0, 0]).translate([AX[0], k * (y0 - GAPY + 0 - 0), AX[1]]).subtract(cyl(2.8, 40).rotate([90, 0, 0]).translate([AX[0], 20 + k * y0, AX[1]])));
    m = m.add(x);
  }
  return m;
}
export const turned = (deg) => cradle().translate([-AX[0], 0, -AX[1]]).rotate([0, S0 - deg, 0]).translate([AX[0], 0, AX[1]]);
export const grip = () => knob(11, 9, { af: 8, headT: 4, hole: 5.4, waves: 9, depth: 1.6 });
const knobs = () => [1, -1].map((k) => grip().rotate([k > 0 ? -90 : 90, 0, 0]).translate([AX[0], k * (W / 2 + TOOTH + GAPY + EAR + 0.1), AX[1]]));
export const STAND = (deg = 60) => { const g = frame([0, 0], deg), s = g.at(-axisIn[0], -axisIn[1]); return { solid: Manifold.union([base(), turned(deg), ...knobs()]), seat: [AX[0] + s[0], AX[1] + s[1]], deg, grams: GRAMS }; };
export const assembled = () => [["#3a3f44", base()], ["#f4c81e", turned(60)], ...knobs().map((k) => ["#f4c81e", k])];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  save("click-angle-stand-base", base()); save("click-angle-stand-cradle", cradle().rotate([90, 0, 0])); save("click-angle-stand-knob", grip()); save("../whole/click-angle-stand", facing(Manifold.union([base(), turned(60), ...knobs()])));
  for (const a of [30, 45, 60, 75]) console.log(a, "overlap", base().intersect(turned(a)).volume().toFixed(2)); console.log("7 deg off", base().intersect(turned(67.5)).volume().toFixed(1));
  for (const a of [75, 60, 45, 30]) checkStand(`click-angle-stand ${a}`, STAND(a));
}
