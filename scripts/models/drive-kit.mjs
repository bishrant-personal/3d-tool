// Flat box for two portable drives and their cables, shut by eight small magnets. z up, cable bay towards -y. Prints open side up, the lid on its top face.
import { CrossSection, Manifold, box, box2, cyl, disc, soft } from "./camera.mjs";
import { build, clear, done, holds, PETG, stops, within } from "./set.mjs";

/** Maker's sizes in whole millimetres, so half a millimetre of play covers the rounding and the rest what a pocket prints small: Samsung T7 and T7 Shield. */
export const T7 = [57, 85, 8], SHIELD = [59, 88, 13];
const PLAY = 1.2, MID = 10, WALL = 3.4, BAY = [102, 27], RIB = 2.6, FLOOR = 2, ROOM = 14, R = 8, STEP = 1.6, LAP = 3.5, FIT = 0.2, MAG = [6.2, 3.2]; // ours; magnets 6 x 3
const inW = T7[0] + SHIELD[0] + 2 * PLAY + MID, inL = SHIELD[1] + PLAY + RIB + BAY[1], W = inW + 2 * WALL, L = inL + 2 * WALL, H = FLOOR + ROOM, LID = 5.4;
const y0 = -inL / 2, x0 = -inW / 2, dy = y0 + BAY[1] + RIB, xT = x0 + (T7[0] + PLAY) / 2, xS = -x0 - (SHIELD[0] + PLAY) / 2, xm = x0 + T7[0] + PLAY + MID / 2;
const magnets = [[x0 + 6.2, y0 + BAY[1] / 2], [-x0 - 6.2, y0 + BAY[1] / 2], [xm, dy + 12], [xm, dy + 76]];
const up = (cs, a, b) => cs.extrude(b - a).translate([0, 0, a]);
/** A pocket with softly opening edges. */
const hole = (cs, z, top) => Manifold.union([up(cs, z, top + 1), ...[0, 1, 2, 3].map((i) => up(cs.offset(0.2 * (i + 1), "Round", 2, 48), top - 0.8 + 0.2 * i, top + 1))]);
export function base() {
  let s = soft(box2(W, L, R), H - LAP, { top: 0.4, round: false, bottom: 1.4 }).add(soft(box2(W - 2 * STEP, L - 2 * STEP, R - STEP), H, { top: 0.5, round: false, bottom: 0 }));
  const cut = [hole(box2(T7[0] + PLAY, T7[1] + PLAY, 4).translate([xT, dy + (T7[1] + PLAY) / 2]), H - T7[2] - 0.6, H), hole(box2(SHIELD[0] + PLAY, SHIELD[1] + PLAY, 4).translate([xS, dy + (SHIELD[1] + PLAY) / 2]), H - SHIELD[2] - 0.6, H), hole(box2(...BAY, 6).translate([0, y0 + BAY[1] / 2]), FLOOR, H)];
  // Finger room on both sides of each drive's end, open to the cable bay.
  for (const [x, d] of [[xT, 8.6], [xS, 13.6]]) cut.push(Manifold.hull([cyl(11, 0.1, 128).translate([x, dy - RIB / 2 + 1, H - d]), cyl(12.5, 0.1, 128).translate([x, dy - RIB / 2 + 1, H + 1])]));
  for (const [x, y] of magnets) cut.push(cyl(MAG[0] / 2, 9, 48).translate([x, y, H - MAG[1]]));
  return s.subtract(Manifold.union(cut));
}
/** In its place on the base. */
export function lid() {
  let s = soft(box2(W, L, R), LID + LAP - 1, { top: 1.8, bottom: 0.3 }).translate([0, 0, H - LAP + 0.15]);
  s = s.subtract(up(box2(W - 2 * STEP + 2 * FIT, L - 2 * STEP + 2 * FIT, R - STEP + FIT), 0, H + 0.1));
  for (const [x, y] of magnets) s = s.subtract(cyl(MAG[0] / 2, MAG[1], 48).translate([x, y, H + 0.09]));
  // Flat place for a strip of 12 mm label tape.
  s = s.subtract(up(box2(72, 13, 2).translate([0, y0 + BAY[1] / 2]), H + LID - 1.25, H + 20));
  return s.subtract(cyl(14, 20, 160).rotate([90, 0, 0]).translate([0, -L / 2 + 1.2, H - LAP - 11.6]));
}
if (process.argv[1].endsWith("drive-kit.mjs")) {
  const b = base(), l = lid(), top = l.boundingBox().max[2], beside = l.rotate([180, 0, 0]).translate([W + 12, 0, top]);
  build("drive-kit", [{ file: "drive-kit-base", at: b }, { file: "drive-kit-lid", at: l, lay: [180, 0, 0], way: [[0, 0, 26]] }]);
  build("drive-kit", [{ file: "x", at: b }, { file: "x", at: l.translate([W + 12, 0, -(H - LAP + 0.15)]) }], { only: true, order: false });
  const lie = ([w, d, h], x) => soft(box2(w, d, 4), h, { top: 1, bottom: 1 }).translate([x, dy + d / 2 + PLAY / 2, H - h - 0.55]); clear("T7", b.add(l), lie(T7, xT)); clear("T7 Shield", b.add(l), lie(SHIELD, xS)); clear("lid on the base", b, l);
  for (const [x, y] of magnets) clear("magnets", b.add(l), cyl(3, 3).translate([x, y, H - 3.15]).add(cyl(3, 3).translate([x, y, H + 0.12])));
  within("air between a pair of magnets", 0.27, 0.1, 0.5); within("wall round the magnets", (MID - MAG[0]) / 2, 1.6, 4); within("lid over the magnets", top - H - MAG[1] - 0.1, 0.8, 4); stops("lid can't slide off", l, b, [0.6, 0, 0], 5); within("play of a drive", PLAY, 1, 1.4); done();
}
