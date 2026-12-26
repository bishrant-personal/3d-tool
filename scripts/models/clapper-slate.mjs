// Clapper slate: a board to write on, an upper stick on a steel bolt, slanted stripes in the other colour that press in. Seen from the front: x across, y up, z towards the camera.
import { CrossSection, Manifold, NUT, box, box2, cyl, disc, hex, poly, smooth, soft } from "./camera.mjs";
import { about, bar, cut, loops, mesh } from "./measure.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

const W = 200, HB = 126, ST = 23, T = 10, BT = 4.4, LAP = 5, GAP = 0.4, PX = 12, PY = HB + ST / 2, M = NUT.m5, DEEP = 1, MAG = 6.4, OPEN = 38; // ours; the board fits on a plate of 256 mm
const para = (x) => poly([[x, 0], [x + 15, 0], [x + 15 + 11, 15], [x + 11, 15]]).translate([0, -7.5]); // a stripe
const spots = [34, 66, 98, 130, 160];
const lug = () => CrossSection.hull([disc(9.5, 128).translate([PX, PY]), disc(7, 96).translate([PX - 1, HB + ST + 9]), disc(4, 64).translate([PX + 16, HB + ST + GAP + 4.2])]);
export function board() {
  const face = soft(box2(W, HB + 8, 5).translate([W / 2, (HB + 8) / 2 - 0]), BT, { top: 0.5, bottom: 0.6, round: false }), stick = soft(box2(W, ST, 3).translate([W / 2, HB + ST / 2]), T, { top: 1, bottom: 0.6 });
  let s = face.add(stick); const cut = [];
  // Fields to write in: thin grooves.
  const line = (x0, y0, x1, y1) => cut.push(Manifold.hull([[x0, y0], [x1, y1]].flatMap(([x, y]) => [cyl(0.15, 0.01, 8).translate([x, y, BT - 0.5]), cyl(0.65, 0.01, 8).translate([x, y, BT + 0.02])])));
  const [l, r, b, t] = [7, W - 7, 7, HB - 6], h = (t - b) / 4; for (const y of [b, b + h, b + 2 * h, b + 3 * h, t]) line(l, y, r, y); line(l, b, l, t); line(r, b, r, t); for (const x of [l + (r - l) / 3, l + (r - l) * 2 / 3]) line(x, b + 2 * h, x, b + 3 * h); line(W / 2, b, W / 2, b + h);
  for (const x of spots) cut.push(para(x).offset(0.12, "Miter", 2).extrude(9).translate([0, HB + ST / 2, T - DEEP]));
  // Room for the lug of the upper stick at every angle.
  for (let a = 0; a <= OPEN; a += 2) cut.push(lug().translate([-PX, -PY]).offset(0.4, "Round", 2, 64).rotate(a).translate([PX, PY]).extrude(9).translate([0, 0, T - LAP - 0.2]));
  cut.push(cyl(M.hole / 2, 30, 64).translate([PX, PY, -5]), hex(M.af + 0.3, 9).translate([PX, PY, -9 + 3.6]));
  cut.push(cyl(MAG / 2, 9, 48).rotate([90, 0, 0]).translate([W - 12, HB + ST + 5.8, T / 2 - 0.2])); return s.subtract(Manifold.union(cut));
}
export function stick() {
  const y = HB + ST + GAP; const low = box2(W + 4, ST).translate([W / 2 - PX, HB + ST / 2 - PY]).offset(0.4, "Round", 2, 32), swept = CrossSection.union(Array.from({ length: OPEN / 2 + 1 }, (_, i) => low.rotate(-2 * i))).translate([PX, PY]);
  // Its left end is cut so that it can swing up past the lower stick.
  let s = soft(smooth(box2(W, ST, 3).translate([W / 2, y + ST / 2]).subtract(swept), 0, 1.2), T, { top: 1, bottom: 0.6 }).add(soft(lug(), LAP, { top: 1, bottom: 0 }).translate([0, 0, T - LAP]));
  for (const x of spots) s = s.subtract(para(x).mirror([0, 1]).offset(0.12, "Miter", 2).extrude(9).translate([0, y + ST / 2, T - DEEP]));
  return s.subtract(cyl(M.hole / 2, 30, 64).translate([PX, PY, -5])).subtract(cyl(MAG / 2, 9, 48).rotate([-90, 0, 0]).translate([W - 12, y - 5.8, T / 2 - 0.2]));
}
export const stripe = () => soft(para(0).offset(-0.02, "Miter", 2), DEEP + 0.4, { top: 0.3, bottom: 0.2, round: false });
if (process.argv[1].endsWith("clapper-slate.mjs")) {
  const up = (m) => m.rotate([90, 0, 0]), b = board(), s = stick(), p = stripe(), y = HB + ST + GAP + ST / 2, low = (x) => p.translate([x, HB + ST / 2, T - DEEP]), high = (x) => p.rotate([180, 0, 0]).translate([x, y, T + 0.4]);
  build("clapper-slate", [{ file: "clapper-slate-board", at: up(b), lay: [-90, 0, 0] }, { file: "clapper-slate-stick", at: up(s), lay: [90, 0, 0], way: [[0, -24, 0]] }, ...spots.map((x) => ({ file: "clapper-slate-stripe-dark", at: up(low(x)), lay: [-90, 0, 0], way: [[0, -14, 0]] })), ...spots.map((x) => ({ file: "clapper-slate-stripe-light", at: up(high(x)), lay: [90, 0, 0], way: [[0, -14, 0]] }))]);
  for (const a of [0, 12, 24, 36]) clear(`stick opened ${a} degrees`, b, s.translate([-PX, -PY, 0]).rotate([0, 0, a]).translate([PX, PY, 0]));
  // The nut sits 3.6 mm deep in the back; a lock nut DIN 985 is 4.7 to 5 mm high and has to be passed by the screw.
  const back = 3.6 - 5; for (const long of [12]) within(`screw M5 x ${long} comes out of the lock nut by`, back - (T - long), 0.3, 1.5);
  clear("screw M5 x 12 and lock nut", b.add(s), cyl(2.5, 12).translate([PX, PY, T - 12]).add(hex(M.af, 5).translate([PX, PY, back])), 0.1);
  const pocket = loops(cut(mesh("clapper-slate-board"), 2)).find((q) => q.area < 0); within("nut pocket in the file, across the flats", pocket.h, 8.2, 8.4);
  // Cut through the middle of the magnet holes, across the thickness of the finished files.
  for (const file of ["clapper-slate-board", "clapper-slate-stick"]) { const m = mesh(file), { min, max } = m.boundingBox(); let best = 0; for (let y = min[1] + 1.5; y < max[1]; y += file.endsWith("stick") ? 1.9 : max[1] - min[1] - 3) for (const x of [min[0] + 12, max[0] - 12]) { const cs = about(m.translate([0, -y, 0]), [90, 0, 0]).slice(0); for (const v of [T / 2 - 0.2, 0.2 - T / 2, -T / 2 - 0.2, T / 2 + 0.2]) { const c = cs.bounds(); if (v < c.max[1] && v > c.min[1]) { const d = bar(cs, x, v); if (d < 9) best = Math.max(best, d); } } } within(`magnet hole in ${file}`, best, 6.3, 6.5); }
  within("magnet 6 mm in a hole that printed 0.2 to 0.3 small, tightest", MAG - 0.3 - 6.1, 0, 0.5); within("wall round a magnet", (T - MAG) / 2 - 0.2, 1.59, 4);
  holds("lug when the sticks clap, 60 N at the bolt", 60 * 12 / ((19 - M.hole) * LAP ** 2 / 6), PETG.pull[0], "MPa", 2); done();
}
