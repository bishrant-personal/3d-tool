// Desk Edge Shelf: a cubby that slips over a desk top of 18 to 30 mm, clamped from below with two printed thumb screws.
// Axes while modelling: x along the desk edge, y into the desk (edge at y = 0), z up (desk surface at z = 0).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, READY, save } from "./kit.mjs";
export const D = { w: 205, front: -26, back: 106, rail: 28, slot: 38, cubby: 110, wall: 4, base: 3.2, sheet: 2.6, gap: 6, flange: 14, cx: 21, cy: 26, pitch: 4, major: 16, depth: 1.4, play: 0.35 };
const d = D, floor = -d.slot - d.cubby - d.base, inX = d.w / 2 - d.wall, SEG = 128;
const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
/** A flat shape drawn as [y, z], made solid from x0 to x1. */
const across = (cs, x0, x1) => cs.extrude(x1 - x0).rotate([90, 0, 90]).translate([x0, 0, 0]);
/** A flat shape drawn as [x, z], made solid from y0 to y1. */
const along = (cs, y0, y1) => cs.extrude(y1 - y0).rotate([90, 0, 0]).translate([0, y1, 0]);
const round = (w, h, r) => CrossSection.square([w - 2 * r, h - 2 * r], true).offset(r, "Round", 2, SEG);
const both = (m) => m.add(m.mirror([1, 0, 0]));

/** The slot for the desk top as [y, z]: its inner corners are quarter ovals that start at the desk edge, so nothing sharp gathers stress and the arch prints. */
function slot(grow = 0, up = grow) {
  const rz = 11, ry = d.gap, p = [[400, up], [400, -d.slot - grow]], n = 40;
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; p.push([-(ry + grow) * Math.sin(a), -d.slot - grow + (rz + grow) * (1 - Math.cos(a))]); }
  for (let i = n; i >= 0; i--) { const a = i / n * Math.PI / 2; p.push([-(ry + grow) * Math.sin(a), up - (rz + up) * (1 - Math.cos(a))]); }
  return new CrossSection([p.reverse()], "NonZero");
}
export function shelf() {
  const H = d.rail - floor, mid = (d.rail + floor) / 2;
  // Seen from the front: a folded U with round lower corners. The top is open.
  const outer = round(d.w, H + 60, 14).translate([0, mid + 30]).intersect(CrossSection.square([400, H], true).translate([0, mid]));
  const inner = round(d.w - 2 * d.wall, H + 60 - 2 * d.wall, 10.4).translate([0, floor + d.base + (H + 60 - 2 * d.wall) / 2]);
  // Seen from the side: one sheet with a large round at the front of the rail.
  const R = 24, side = CrossSection.hull([CrossSection.circle(R, 256).translate([d.front + R, d.rail - R]), CrossSection.square([d.back - d.front, 1]).translate([d.front, floor]), CrossSection.square([1, H]).translate([d.back - 1, floor])]);
  // The fold, with its top edges rounded so they feel soft in the hand.
  const fold = outer.subtract(inner).offset(-1.4, "Round", 2, 64).offset(1.4, "Round", 2, 64);
  let m = along(fold, d.front, d.back).add(along(outer, d.back - d.sheet, d.back)).intersect(across(side, -200, 200));
  // A low ramped lip keeps books in.
  const lip = new CrossSection([[[d.front, 0], [d.front + 7, 0], [d.front + 2.4, 4.6], [d.front, 4.6]]]).translate([0, floor + d.base - 0.01]);
  m = m.add(across(lip, -inX, inX).intersect(along(inner, d.front - 1, d.back)));
  // One flange that runs round the whole C: foot on the desk, back of the upright, top of the cubby.
  const band = slot(4, 3).intersect(CrossSection.square([d.back + 40, 200]).translate([-40, -100])).subtract(slot());
  m = m.add(both(across(band, inX - d.flange, inX + 1)));
  m = m.add(box(-inX, inX, d.back - 10, d.back, 0, 3));
  // The clamp seats widen out of the wall at 45 degrees, so they print without support.
  const x = inX - d.cx, half = 16.5, a = d.cy + 17;
  const plan = new CrossSection([[[inX + 1, a + d.cx + half + 1], [inX, a + d.cx + half], [x - half, a], [x - half, 12], [x - half + 12, 0], [inX - d.flange, -d.gap], [inX + 1, -d.gap]]], "NonZero").offset(-8, "Round", 2, SEG).offset(8, "Round", 2, SEG);
  let seat = plan.add(CrossSection.square([4, a + d.cx + half - 2 + d.gap]).translate([inX - 3, -d.gap])).extrude(8).translate([0, 0, -d.slot - 8]);
  // A triangle under the seat, behind the knob, carries its tilt into the wall.
  const web = new CrossSection([[[inX + 1, -d.slot - 6], [inX - 14, -d.slot - 6], [inX + 1, -d.slot - 26]]], "NonZero"); // [x, z]
  m = m.add(both(seat)).add(both(along(web, a + 6, d.back)));
  m = m.subtract(both(box(x - 13.2, x + 13.2, d.cy - 13.2, d.cy + 13.2, -d.slot - 3.2, 0).add(box(x - 11.2, x + 11.2, d.cy - 11.2, d.cy + 11.2, -d.slot - 20, 0)).intersect(box(0, 200, -20, 200, -100, -20))));
  m = m.subtract(across(slot(), -200, 200));
  // Cable way in the back.
  m = m.subtract(along(round(56, 22, 10.99).translate([0, -d.slot - 34]), d.back - 20, d.back + 5));
  // 0.5 mm chamfer round the edges that touch the plate.
  return m.subtract(bevel(m, 0.5));
}
/** What to take off so that the back, which prints on the plate, starts 0.5 mm smaller all round. */
function bevel(m, c) {
  const p = m.rotate([-90, 0, 0]), z = p.boundingBox().min[2], cs = p.slice(z + 0.01), n = 5; let out = [];
  for (let i = 0; i < n; i++) out.push(Manifold.extrude(cs.offset(1).subtract(cs.offset(-c * (1 - i / n), "Miter")), c / n + 0.0001).translate([0, 0, z + i * c / n]));
  return Manifold.union(out).rotate([90, 0, 0]);
}
/** Right-hand thread with 45 degree flanks. Twisting its cross-section gives the exact helix. */
export function thread(len, grow = 0, rough = false) {
  const n = rough ? 18 : 72, hi = d.major / 2 + grow, lo = hi - d.depth, flat = (d.pitch / 2 - d.depth) / 2, p = [];
  for (let i = 0; i < n; i++) { const t = i / n, z = Math.abs(t - 0.5) * d.pitch, r = Math.min(hi, Math.max(lo, hi - (z - flat))); p.push([r * Math.cos(t * 2 * Math.PI), r * Math.sin(t * 2 * Math.PI)]); }
  return new CrossSection([p]).extrude(len, Math.round(len / d.pitch * (rough ? 18 : 60)), 360 * len / d.pitch);
}
export const KNOB = 12, SHANK = 31.5, TIP = 4;
export function screw(rough = false) {
  const n = 240, petal = (r, k) => new CrossSection([Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI, q = r + k * Math.cos(8 * a); return [q * Math.cos(a), q * Math.sin(a)]; })]);
  const c = 1.2, knob = petal(14.8, 1.2), low = Manifold.extrude(knob, c, 0, 0, [16 / (16 - c), 16 / (16 - c)]).scale([(16 - c) / 16, (16 - c) / 16, 1]);
  const top = Manifold.extrude(knob, c, 0, 0, [(16 - c) / 16, (16 - c) / 16]).translate([0, 0, KNOB - c]);
  const r = d.major / 2, core = Manifold.revolve(new CrossSection([[[0, KNOB - 1], [r + 0.6, KNOB - 1], [r + 0.6, KNOB], [r - d.depth, KNOB + 2], [r, KNOB + 2 + d.depth], [r, KNOB + SHANK - 1.6], [r - 1.6, KNOB + SHANK], [0, KNOB + SHANK]]]), 128);
  const foot = Manifold.revolve(new CrossSection([[[0, KNOB - 1], [r + 0.6, KNOB - 1], [r + 0.6, KNOB], [r - d.depth, KNOB + 2], [0, KNOB + 2]]]), 128);
  // Slim round tip: little friction, and the pad can lean to sit flat.
  const tip = Manifold.revolve(new CrossSection([[[0, 0], [4.7, 0], [4.7, TIP - 1.5], [3.2, TIP - 0.2], [2, TIP], [0, TIP]]]), 96).translate([0, 0, KNOB + SHANK]);
  return Manifold.union([low, Manifold.extrude(knob, KNOB - 2 * c).translate([0, 0, c]), top, thread(SHANK + 1, 0, rough).translate([0, 0, KNOB - 1]).intersect(core), foot, tip]);
}
export const NUT = 14;
/** Drops into the seat from above. The square body stops it turning, the flange carries the clamp force. Flange down on the plate. */
export function nut(rough = false) {
  const sq = (s, h, r) => round(s, s, r).extrude(h), hole = d.major / 2 + d.play, cone = (r0, r1, h) => Manifold.cylinder(h, r0, r1, 128);
  return Manifold.union([Manifold.hull([sq(25.2, 0.4, 1.5), sq(26, 2.6, 1.9).translate([0, 0, 0.4])]), sq(22, NUT - 1, 1.5), sq(21, NUT, 1)])
    .subtract(thread(NUT + 8, d.play, rough).translate([0, 0, -4])).subtract(cone(hole + 0.8, hole - 1.6, 2.4).translate([0, 0, -0.01])).subtract(cone(hole - 1.6, hole + 0.4, 2).translate([0, 0, NUT - 1.99]));
}
export const PAD = 6;
export function pad() {
  return Manifold.revolve(new CrossSection([[[0, 0], [15.4, 0], [16, 0.6], [16, 3], [13, PAD], [6, PAD], [5.2, PAD - 0.8], [5.2, PAD - 3.6], [0, PAD - 3.6]]]), 160);
}
/** Everything in its place on a 24 mm desk top, with fewer triangles. For looking at, not for printing. */
export function whole(desk = 24) {
  const x = d.w / 2 - d.wall - d.cx, low = -desk - (PAD - 3.6) - (KNOB + SHANK + TIP), at = (m) => m.translate([x, d.cy, 0]);
  const hardware = [screw(true).rotate([0, 0, 285]).translate([0, 0, low]).simplify(0.12), nut(true).rotate([180, 0, 0]).translate([0, 0, -d.slot]).simplify(0.12), pad().rotate([180, 0, 0]).translate([0, 0, -desk]).simplify(0.05)].map(at);
  return Manifold.union([shelf().simplify(0.02), ...hardware.map(both)]);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  save("desk-edge-shelf-body", shelf().rotate([-90, 0, 0]));
  save("desk-edge-shelf-screw", screw());
  save("desk-edge-shelf-nut", nut());
  save("desk-edge-shelf-pad", pad());
  mkdirSync(join(READY, "../whole"), { recursive: true });
  save("../whole/desk-edge-shelf", whole());
}
