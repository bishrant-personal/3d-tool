// Phone clamp for a tripod: a fixed jaw on a toothed bar and a sliding jaw locked by one thumb screw. Seen from the side: x to the front, y up, z across the width.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, hex, hits, knob, poly, smooth, soft } from "./camera.mjs";

export const W = 24, BAR = 9, REACH = 17, LIP = 3.2, SEAT = 11, TALL = 128, PITCH = 2, PLAY = 0.25, SH = 24; // SEAT: top of the fixed jaw; bar runs x -BAR..0
const N = NUT.quarter, M = NUT.m5;
const ball = (r, x, y) => disc(r, 192).translate([x, y]), hull = (...c) => CrossSection.hull(c);
/** What the phone edge sits in, above y = 0: a shallow hollow with a lip, so a round edge centres itself. */
const hollow = poly([[0, 60], [0, 2.4], [2.6, 0], [REACH - 3, 0], [REACH + 0.9, LIP], [REACH + 2, 60]]).offset(1.2, "Round", 2, 96).offset(-2.4, "Round", 2, 96).offset(1.2, "Round", 2, 96);
export function body() {
  const bar = hull(ball(4.5, -4.5, TALL - 4.5), box2(BAR, 10).translate([-BAR / 2, 30]));
  const heel = hull(ball(11, -BAR + 7.8, 11), ball(3, -BAR - 0.2, 26), ball(4.5, -4.5, 48)), front = hull(ball(11, -BAR + 7.8, 11), ball(6, REACH - 2, 6), ball(1.6, REACH + 2.4, SEAT + LIP - 1.6), box2(6, 6).translate([-3, SEAT + 3]));
  let s = soft(smooth(bar.add(heel).add(front).subtract(hollow.translate([0, SEAT])), 3, 0.6), W, { top: 1.2, bottom: 0.8 });
  // Fine V grooves over the back of the bar: the screw tip drops into one.
  const teeth = []; for (let y = 52; y < TALL - 6; y += PITCH) teeth.push(poly([[-BAR - 0.5, y - 1], [-BAR, y - 0.9], [-BAR + 0.8, y], [-BAR, y + 0.9], [-BAR - 0.5, y + 1]]).extrude(W - 10).translate([0, 0, 5]));
  // Tripod nuts go in from the side. One points down, one points back.
  const nut = (m) => m.add(cyl(N.hole / 2, 30, 48).rotate([-90, 0, 0]).translate([0, -20, 0]));
  const trap = nut(hex(N.af + 0.2, N.t + 0.35).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(box(-(N.af + 0.2) / 2, (N.af + 0.2) / 2, 0, N.t + 0.35, 0, W)));
  const down = trap.translate([6.5, 1.6, W / 2]), back = trap.rotate([0, 0, -90]).translate([-BAR - 3.2 + 1.6, 19, W / 2]);
  return s.subtract(Manifold.union(teeth)).subtract(down.intersect(box(-50, 50, -50, SEAT - 1.4, -1, W + 1))).subtract(back.intersect(box(-50, -2.2, -50, 90, -1, W + 1)));
}
const REAR = 8.4;
/** The sliding jaw, with y = 0 at the face that touches the phone. */
export function slider() {
  const side = 3, outer = smooth(hull(ball(5, -BAR - REAR + 5, SH - 5), ball(5, -BAR - REAR + 5, 5.4), ball(12, -6, SH - 12), ball(1.6, REACH + 2.4, 1.6 - LIP), ball(4, REACH, 6), box2(4, 4).translate([-BAR - 4, 2.4])).subtract(hollow.mirror([0, 1])), 1, 0.6);
  let s = soft(outer, W + 2 * (side + PLAY), { top: 1.8, bottom: 0.8 });
  s = s.subtract(box(-BAR - PLAY, PLAY, -5, SH + 5, side, side + W + 2 * PLAY));
  const mid = side + PLAY + W / 2, screw = cyl(M.hole / 2, 30, 48).rotate([0, -90, 0]).translate([0, 0, 0]);
  s = s.subtract(screw.translate([-BAR + 1, SH / 2, mid])).subtract(hex(M.af + 0.2, 5.1).rotate([0, 0, 30]).rotate([0, -90, 0]).translate([-BAR - PLAY + 0.01, SH / 2, mid]));
  return s.translate([0, 0, -side - PLAY]);
}
export const thumb = () => knob(13, 9, { af: M.af, headT: 3.6, hole: M.hole, waves: 9, depth: 1.3 });
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = body(), s = slider(), k = thumb();
  save("phone-tripod-clamp-body", b.simplify(0.01)); save("phone-tripod-clamp-jaw", s.simplify(0.01)); save("phone-tripod-clamp-knob", k.simplify(0.01));
  const at = (w) => s.translate([0, SEAT + w, 0]), kx = -BAR - REAR - 2, kk = k.rotate([0, -90, 0]).translate([kx, SEAT + 78 + SH / 2, W / 2]);
  save("../whole/phone-tripod-clamp", Manifold.union([b, at(78), kk, hex(M.af, 3.6).rotate([0, -90, 0]).translate([kx - 5.4, SEAT + 78 + SH / 2, W / 2])]).rotate([90, 0, 0]).rotate([0, 0, 90]).simplify(0.02));
  // Bought parts in place: they must not touch the plastic.
  const nut = hex(N.af, N.t).rotate([0, 0, 30]).rotate([-90, 0, 0]), stud = cyl(3.175, 5.5).rotate([-90, 0, 0]), down = nut.translate([6.5, 1.62, W / 2]).add(stud.translate([6.5, 0, W / 2])), back = nut.rotate([0, 0, -90]).translate([-BAR - 1.58, 19, W / 2]).add(stud.rotate([0, 0, -90]).translate([-BAR - 3.2, 19, W / 2]));
  const phone = hull(ball(4, 7.4, SEAT + 4.1), ball(4, 7.4, SEAT + 73.9)).extrude(100).translate([0, 0, -40]);
  const f = 1.2 * 9.81 * 0.09 * 1000; // N mm at the heel: 0.4 kg of phone and case, 90 mm up, three times its weight in a shake
  console.log({ jawOnBar: hits(b, at(78)), widest_mm: TALL - 4 - SEAT - SH, narrowest_mm: 48 - SEAT, phone: hits(b.add(at(78)), phone), knobClear: hits(kk, b.add(at(78))), nutDown: hits(b, down), nutBack: hits(b, back), boltNeeds_mm: 5.4 + 2 + REAR + PLAY + 0.8, barStress_MPa: f / (W * BAR ** 2 / 6) });
}
