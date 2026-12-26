// Phone clamp for a tripod: a fixed jaw on a toothed bar and a sliding jaw locked by one thumb screw. Seen from the side: x to the front, y up, z across the width.
import { pathToFileURL } from "node:url";
import { build, clear, done, holds, PETG, within } from "./set.mjs";
import { X, crossings, part } from "./gauge.mjs";
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, hex, hits, knob, poly, smooth, soft } from "./camera.mjs";

export const W = 24, BAR = 9, REACH = 20, LIP = 3.2, SEAT = 11, TALL = 136, PITCH = 2, PLAY = 0.25, SH = 24; // SEAT: top of the fixed jaw; bar runs x -BAR..0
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
  const trap = nut(hex(N.af + 0.3, N.t + 0.35).rotate([0, 0, 30]).rotate([-90, 0, 0]).add(box(-(N.af + 0.3) / 2, (N.af + 0.3) / 2, 0, N.t + 0.35, 0, W)));
  const down = trap.translate([6.5, 1.6, W / 2]), back = trap.rotate([0, 0, -90]).translate([-BAR - 3.2 + 1.6, 19, W / 2]);
  return s.subtract(Manifold.union(teeth)).subtract(down.intersect(box(-50, 50, -50, SEAT - 1.4, -1, W + 1))).subtract(back.intersect(box(-50, -2.2, -50, 90, -1, W + 1)));
}
const REAR = 9.6;
/** The sliding jaw, with y = 0 at the face that touches the phone. */
export function slider() {
  const side = 3, outer = smooth(hull(ball(5, -BAR - REAR + 5, SH - 5), ball(5, -BAR - REAR + 5, 5.4), ball(12, -6, SH - 12), ball(1.6, REACH + 2.4, 1.6 - LIP), ball(4, REACH, 6), box2(4, 4).translate([-BAR - 4, 2.4])).subtract(hollow.mirror([0, 1])), 1, 0.6);
  let s = soft(outer, W + 2 * (side + PLAY), { top: 1.8, bottom: 0.8 });
  s = s.subtract(box(-BAR - PLAY, PLAY, -5, SH + 5, side, side + W + 2 * PLAY));
  const mid = side + PLAY + W / 2, screw = cyl(M.hole / 2, 30, 48).rotate([0, -90, 0]).translate([0, 0, 0]);
  s = s.subtract(screw.translate([-BAR + 1, SH / 2, mid])).subtract(hex(M.af + 0.3, 5.1).rotate([0, 0, 30]).rotate([0, -90, 0]).translate([-BAR - PLAY + 0.01, SH / 2, mid]));
  // A washer of 10 x 1 mm drops in from the side behind the nut, so the pull of the knob doesn't press the nut into the plastic.
  const wx = -BAR - PLAY - 5.08; s = s.subtract(box(wx - 1.25, wx, SH / 2 - 5.2, SH / 2 + 5.2, mid, W + 20)).subtract(cyl(5.2, 1.25).rotate([0, -90, 0]).translate([wx, SH / 2, mid]));
  return s.translate([0, 0, -side - PLAY]);
}
/** Three pockets for the 1/4-20 nut, 0.2, 0.3 and 0.4 mm wider than the nut, marked with one, two and three dots. The clamp has the middle one. */
export const nutTest = () => soft(box2(48, 18, 3), 5, { top: 0.6, bottom: 0.4 }).subtract(Manifold.union([0.2, 0.3, 0.4].flatMap((f, i) => [hex(N.af + f, 9).translate([(i - 1) * 15, 1.4, 1.2]), cyl(3.4, 9).translate([(i - 1) * 15, 1.4, -1]), ...Array.from({ length: i + 1 }, (_, k) => cyl(0.7, 2, 24).translate([(i - 1) * 15 + (k - i / 2) * 2.4, -7.1, 4.4]))])));
export const thumb = () => knob(13, 9, { af: M.af, headT: 3.6, hole: M.hole, waves: 9, depth: 1.3 });
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = body(), s = slider(), k = thumb();
  const at = (w) => s.translate([0, SEAT + w, 0]), kx = -BAR - REAR - 2, kk = k.rotate([0, -90, 0]).translate([kx, SEAT + 78 + SH / 2, W / 2]), stand = (m) => m.rotate([90, 0, 0]).rotate([0, 0, 90]);
  build("phone-tripod-clamp", [{ file: "phone-tripod-clamp-body", at: stand(b), lay: [-90, -90, 0] }, { file: "phone-tripod-clamp-jaw", at: stand(at(78)), lay: [-90, -90, 0], way: [[0, 0, 54]] }, { file: "phone-tripod-clamp-knob", at: stand(kk), lay: [-90, 0, 0], way: [[0, -12, 0]], screw: 2 }]);
  build("x", [{ file: "phone-tripod-clamp-nut-test", at: nutTest() }], { whole: false });
  // Bought parts in place: they must not touch the plastic.
  const nut = hex(N.af, N.t).rotate([0, 0, 30]).rotate([-90, 0, 0]), stud = cyl(3.175, 5.5).rotate([-90, 0, 0]), down = nut.translate([6.5, 1.62, W / 2]).add(stud.translate([6.5, 0, W / 2])), back = nut.rotate([0, 0, -90]).translate([-BAR - 1.58, 19, W / 2]).add(stud.rotate([0, 0, -90]).translate([-BAR - 3.2, 19, W / 2]));
  const phone = hull(ball(4, 7.4, SEAT + 4.1), ball(4, 7.4, SEAT + 73.9)).extrude(100).translate([0, 0, -40]);
  const f = 1.5 * 9.81 * 0.09 * 1000; // N mm at the heel: 0.5 kg of phone and case, 90 mm up, three times its weight in a shake
  const m5 = Manifold.union([hex(M.af, M.t).rotate([0, 0, 30]).rotate([0, -90, 0]).translate([-BAR - PLAY - 0.2, 0, 0]), cyl(5, 1).rotate([0, -90, 0]).translate([-BAR - PLAY - 5.2, 0, 0]), cyl(2.5, 20).rotate([0, -90, 0]).translate([-BAR + 0.75, 0, 0])]).translate([0, SEAT + 78 + SH / 2, W / 2]);
  clear("jaw on the bar", b, at(78)); clear("phone", b.add(at(78)), phone); clear("knob", kk, b.add(at(78))); clear("nut below", b, down); clear("nut behind", b, back); clear("M5 bolt, nut and washer", at(78), m5);
  // iPhone 17 Pro Max in an OtterBox Symmetry: about 84 x 16 mm. Its corners are taken as 4 mm round; 1 mm of rubber lies in both jaws.
  const cased = hull(ball(4, 5.2, SEAT + 5), ball(4, 13.2, SEAT + 5), ball(4, 5.2, SEAT + 81), ball(4, 13.2, SEAT + 81)).extrude(100).translate([0, 0, -40]); clear("phone of 84 x 16 mm with its case", b.add(at(86)), cased);
  { const p = "phone-tripod-clamp-body", y = part(p).solid.boundingBox(), z0 = y.min[0] + BAR + 3.2, lip = crossings(p, [-99, y.min[1] + SEAT + LIP - 0.5, W / 2], X).map((v) => v - 99 - z0); within("file: room between the bar and the lip", lip.at(-2) - lip.at(-3), 19, 21); }
  within("widest phone, rubber in both jaws", TALL - 4 - SEAT - SH - 2, 92, 96); within("narrowest phone", 48 - SEAT, 30, 55); within("bolt M5 x 20 is long enough for", 5.4 + 2 + REAR + PLAY + 0.8, 14, 19.5);
  holds("bar, 0.5 kg 90 mm up, three times over", f / (W * BAR ** 2 / 6), PETG.pull[0], "MPa", 3); const pull = 150; holds("behind the washer, for as long as it is tight", pull / (Math.PI * (5 ** 2 - 2.7 ** 2)), PETG.steady[0], "MPa", 2); done();
}
