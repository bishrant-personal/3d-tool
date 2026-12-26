// Pocket Stand: three nested frames printed flat in one go, 6 mm thick. Lift the back, swing the prop onto one of three notches.
// Printed flat: x to the back, y across, z up. All hinges run along y at z = 3 on cone points.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, disc, edge, rect } from "./soft.mjs";
import { across, checkStand, facing, frame, slot } from "./stand-kit.mjs";

export const D = { t: 6, x0: -22, x1: 92, w: 70, rail: 5, gap: 0.4, arm: 6.5, leg: 6, h1: 0, h2: 58, prop: 60, lip: 5.2, cone: 2.1 };
const d = D, Y1 = d.w / 2 - d.rail, Y2 = Y1 - d.gap - d.arm, Y3 = Y2 - d.gap - d.leg, z = d.t / 2;
const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
const both = (m) => m.add(m.mirror([0, 1, 0]));
/** A bar with soft long edges, along x from x0 to x1. */
const bar = (x0, x1, y0, y1, h = d.t, c = 0.7) => prism(rect(x1 - x0, y1 - y0, 1.4, 48).translate([(x0 + x1) / 2, (y0 + y1) / 2]), edge(h, 0.5, c, 1));
/** Knuckle: a round end for a bar at a hinge, with a flat where it lies on the plate. */
const knuckle = (x, y0, y1) => Manifold.cylinder(y1 - y0, z, z, 64).rotate([-90, 0, 0]).translate([x, y0, z]);
const cone = (x, y, s, g = 0) => Manifold.cylinder(d.cone + g, d.cone + 0.5 + g, 0.5 + g * 0.4, 48).rotate([s > 0 ? -90 : 90, 0, 0]).translate([x, y - s * 0.01, z]); // points along s
/** The ground frame. The phone stands in front of the hinge, behind the front rib. */
export function ground() {
  const plan = rect(d.x1 - d.x0, d.w, 9).translate([(d.x0 + d.x1) / 2, 0]);
  let m = prism(plan, edge(d.t, 0.5, 0.9, 4)).subtract(box(-5.6, d.x1 - 7, -Y1, Y1, -1, 20));
  // Seat for the phone: 1.4 mm floor, with the edge leaning like the screen.
  m = m.subtract(across(slot(seatOf(0)).extrude(200), 200)).subtract(across(slot(seatOf(2)).extrude(200), 200));
  // The tongue with three notches that the prop drops into.
  const tongue = bar(38, d.x1 - 3, -Y3 + d.gap + 1, Y3 - d.gap - 1, 2.8, 0.3), notch = (x) => across(prism(disc(3.25, x, REST + 0.2), edge(100, 0, 0)), 100);
  m = m.add(tongue.subtract(Manifold.union(NOTCH.map((n) => notch(n.x)))));
  return m.add(both(cone(d.h1, Y1, -1))); // cones point inward
}
/** The back: two arms from the hinge, tied at the top by a bar that bridges over the tongue. */
export function back() {
  const top = d.h2 + 22;
  let m = both(bar(d.h1, top, Y2, Y1 - d.gap).add(knuckle(d.h1, Y2, Y1 - d.gap))).subtract(box(-9, 0, -50, 50, -1, 9).subtract(knuckle(d.h1, -50, 50)));
  m = m.add(bar(top - 9, top, -Y2 - 1, Y2 + 1).subtract(box(top - 20, top + 5, -Y3 - 0.2, Y3 + 0.2, -1, 3.7)));
  return m.subtract(both(cone(d.h1, Y1 - d.gap, -1, 0.3))).add(both(cone(d.h2, Y2, -1)));
}
/** The prop: two legs from the back's arms and a foot that lands in a notch. */
export function prop() {
  const end = d.h2 - d.prop;
  let m = both(bar(end, d.h2, Y3, Y2 - d.gap).add(knuckle(d.h2, Y3, Y2 - d.gap))).subtract(box(d.h2, d.h2 + 9, -50, 50, -1, 9).subtract(knuckle(d.h2, -50, 50)));
  m = m.subtract(box(end - 9, end, -50, 50, -1, 9)).add(knuckle(end, -Y3 - 2, Y3 + 2)).subtract(box(-50, 50, -50, 50, -1, 0));
  return m.subtract(both(cone(d.h2, Y2 - d.gap, -1, 0.3)));
}
// Where the prop's round foot lands for each screen angle.
const REST = 0.8 + 3.05;
const land = (deg) => { const a = deg * Math.PI / 180, hx = d.h2 * Math.cos(a), hz = z + d.h2 * Math.sin(a) , up = hz - REST; return { deg, x: hx + Math.sqrt(d.prop ** 2 - up ** 2) }; };
export const NOTCH = [66, 58, 50].map(land);
const turn = (m, x, deg) => m.translate([-x, 0, -z]).rotate([0, -deg, 0]).translate([x, 0, z]);
/** Set up at notch i. */
export function set(i) {
  const n = NOTCH[i], a = n.deg * Math.PI / 180, hx = d.h2 * Math.cos(a), hz = z + d.h2 * Math.sin(a), lean = Math.atan2(hz - REST, n.x - hx) * 180 / Math.PI;
  // The prop pointed to -x on the plate; standing it points down and to the back.
  const p = prop().translate([-d.h2, 0, -z]).rotate([0, 180 + lean, 0]).translate([hx, 0, hz]);
  return [ground(), turn(back(), d.h1, n.deg), p];
}
/** Where the phone stands: against the back, its lower edge 1.4 mm above the table. */
function seatOf(i) { const F = frame([0, z], NOTCH[i].deg), s = F.at(0, z + 0.1), dz = (s[1] - 1.42) / F.s; return frame([s[0] - dz * F.c, 1.42], NOTCH[i].deg); }
export const STAND = (i = 0) => { return { solid: Manifold.union(set(i)), seat: seatOf(i).seat, deg: NOTCH[i].deg, grams: 24 }; };
export const flat = () => [ground(), back(), prop()];
export const assembled = () => { const c = ["#3a3f44", "#ee7b22", "#f1e6cf"]; return set(0).map((m, i) => [c[i], m]); };
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = flat(); save("pocket-stand", Manifold.union(p)); console.log("solids", p.map((m) => m.decompose().length), "notches", NOTCH.map((n) => n.x.toFixed(1)), "flat overlap", p[0].intersect(p[1]).volume(), p[1].intersect(p[2]).volume(), p[0].intersect(p[2]).volume(), "gap", [p[0].minGap(p[1], 2), p[1].minGap(p[2], 2), p[0].minGap(p[2], 3)].map((x) => x.toFixed(2)));
  for (let i = 0; i < 3; i++) { const s = set(i); console.log(NOTCH[i].deg, "up overlap", s[0].intersect(s[1]).volume().toFixed(2), s[1].intersect(s[2]).volume().toFixed(2), s[0].intersect(s[2]).volume().toFixed(2)); }
  for (let a = 5; a < 70; a += 5) { const hit = ground().intersect(turn(back(), 0, a)).volume(); if (hit > 0.05) console.log("back hits the frame at", a, hit); }
  save("../whole/pocket-stand", facing(Manifold.union(set(0)))); for (const i of [0, 1, 2]) checkStand(`pocket-stand ${NOTCH[i].deg}`, STAND(i)); 
}
