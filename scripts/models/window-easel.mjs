// Window Easel: a small carved window in the way of the Newar houses of Kathmandu, own drawing. Its sill carries the phone, two brackets hold it up.
// The window is drawn lying down: x across, y up the screen (0 = where the phone stands), z towards the viewer.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, edge, pen, smooth, rect, disc } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, mouth, poly, slot } from "./stand-kit.mjs";

const T = 7, DEG = 66, SEAT = [-24, 36], f = frame(SEAT, DEG), GRAMS = 71, LOW = -SEAT[1] / f.s, TOP = 92, STILE = 31, TEN = { w: 5, us: [[8, 24], [52, 68]], play: 0.12 };
const M = [0, -1, 0, 0, f.c, 0, f.s, 0, -f.s, 0, f.c, 0, SEAT[0] + T * f.s, 0, SEAT[1] - T * f.c, 1]; // drawing to place
const bar = (w, y0, y1, r = 1.2) => rect(w, y1 - y0, r, 48).translate([0, (y0 + y1) / 2]);
/** A beam with ends that curl up, like the lintels do. */
const beam = (w, y0, y1) => bar(w - 12, y0, y1).add(CrossSection.union([1, -1].map((s) => pen(curve([[s * (w / 2 - 10), (y0 + y1) / 2, (y1 - y0) / 2], [s * (w / 2 - 4), (y0 + y1) / 2 + 0.6, (y1 - y0) / 2 - 0.8], [s * (w / 2 - 1.6), y1 + 1, 2]], 8), 32))));
const HOLE = [52, 10, 72];
export function window() {
  const hole = bar(HOLE[0], HOLE[1], HOLE[2], 1), body = CrossSection.union([bar(76, LOW - 6, TOP), beam(108, TOP - 9, TOP), beam(94, HOLE[2] + 4, HOLE[2] + 9.5), beam(112, -9, 0), beam(98, LOW - 6, LOW + 8)]);
  // Side wings: a wave from sill to lintel, with a gap behind it.
  const wing = (s) => pen(curve([[46, -2, 3], [41, 12, 2.6], [47, 32, 3.6], [42, 52, 2.6], [45, 76, 3]].map(([x, y, r]) => [s * x, y, r]), 14), 32);
  let outline = smooth(body.add(wing(1)).add(wing(-1)), 1.5, 0.4, 48);
  // Gate below the sill for the plug and its cable.
  const gate = smooth(bar(40, LOW + 8, -12, 1).intersect(disc(24, 0, LOW + 9, 128)), 0, 1.5);
  let m = prism(outline.subtract(hole).subtract(gate), edge(T, 0.5, 0.9, 4));
  // The frame steps back towards the window, three times.
  for (const [i, d] of [[1, 1.3], [2, 2.6]]) m = m.subtract(hole.offset(6 - i * 2, "Miter").extrude(9).translate([0, 0, T - d]));
  // Lattice: crossed bars with a small diamond on every crossing.
  const P = 13, bars = [], gems = []; for (let i = -9; i <= 9; i++) for (const s of [1, -1]) bars.push(rect(2.6, 220, 0.4).rotate(s * 45).translate([i * P, 41]));
  for (let i = -5; i <= 5; i++) for (let j = -6; j <= 6; j++) if ((i + j) % 2 === 0) gems.push(rect(5.4, 5.4, 0.5).rotate(45).translate([i * P / 2, 41 + j * P / 2]));
  const inside = hole.offset(0.5, "Miter");
  m = m.add(prism(CrossSection.union(bars).intersect(inside), edge(3.4, 0.3, 0.6, 1))).add(prism(CrossSection.union(gems).intersect(inside), edge(4.4, 0, 0.8, 1)));
  // Rows of small teeth under the lintel and on the sill.
  for (let i = -8; i <= 8; i++) m = m.subtract(Manifold.cube([2.2, 2.2, 3], true).rotate([0, 0, 45]).translate([i * 4.4, TOP - 11.2, T])).subtract(Manifold.cube([2, 3.4, 3], true).translate([i * 4.4, LOW + 2.4, T + 0.6]));
  // The sill the phone stands on, with a rim in front: one curl on each side, open in the middle.
  const z = (n) => n + T, curl = pen(curve([[-4.5, T - 3, 4.5], [-4.6, z(GAP - 4), 4.5], [-4, z(GAP + 1.5), 4], [1, z(GAP + 3.6), 3.4], [8, z(GAP + 2.8), 2.2]], 12), 48);
  const lip = prism(smooth(curl, 4, 0.3, 64), edge(20, 0.8, 0.8, 1)).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1]);
  m = m.add(lip.translate([20, 0, 0])).add(lip.translate([-40, 0, 0])).trimByPlane([0, 0, 1], 0);
  m = m.subtract(Manifold.cube([200, 200, GAP + 0.1]).translate([-100, 0, T]));
  // Mortises for the brackets, and the slanted cut where it stands on the table.
  for (const s of [1, -1]) for (const [a, b] of TEN.us) m = m.subtract(prism(rect(TEN.w + 2 * TEN.play, b - a + 2 * TEN.play, 0.3).translate([s * STILE, (a + b) / 2]), [[-0.1, -0.6], [0.6, 0], [T - 1.2, 0]]));
  return m.subtract(Manifold.cube([300, 60, 60]).translate([-150, -60, 0]).rotate([90 - DEG, 0, 0]).translate([0, LOW, 0]));
}
/** A bracket from the side [x, z]: it carries the window and runs out in a curl. */
export function bracket() {
  const back = (u, n = 0) => f.at(u, -T - n), out = curve([[...back(72)], [...back(73, 7)], [...back(58, 15)], [34, 44], [54, 25], [66, 12], [70, 0]], 14);
  let s = poly([back(-20), back(72), ...out, [46, 0], ...curve([[46, 0], [36, 15], [16, 21], [2, 14], [-6, 0]], 14)]);
  s = s.add(pen(curve([[60, 6, 5], [70, 5, 5], [77, 10, 3.6], [74, 16, 2.6]], 10), 48)).intersect(poly([[-100, 0], [200, 0], [200, 200], [-100, 200]]));
  s = smooth(s, 2.5, 0.8, 64).subtract(smooth(poly([back(22, 7), back(58, 7), back(50, 12), [28, 40], [22, 32]]), 0, 2.4)).subtract(poly([back(-60, -0.1), back(200, -0.1), back(200, -40), back(-60, -40)]));
  const tenon = CrossSection.union(TEN.us.map(([a, b]) => poly([back(a, 2), back(b, 2), back(b, 0.5 - T + 1.6), back(b - 0.8, 0.8 - T + 0.6), back(a + 0.8, 0.8 - T + 0.6), back(a, 0.5 - T + 1.6)])));
  return prism(s, edge(8, 0.6, 0.6, 1)).add(tenon.extrude(TEN.w).translate([0, 0, 0])); // the tenon lies on the plate too
}
export function pieces() { const b = bracket(), one = (s) => (s > 0 ? b : b.mirror([0, 0, 1])).translate([0, 0, -s * TEN.w / 2]).rotate([90, 0, 0]).translate([0, s * STILE, 0]); return [window().transform(M), one(1), one(-1)]; }
export const STAND = () => ({ solid: Manifold.union(pieces()), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => pieces().map((m, i) => [["#7a3f22", "#4b2818", "#4b2818"][i], m]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = pieces(); console.log("overlap", p[0].intersect(p[1]).volume(), p[0].intersect(p[2]).volume()); save("window-easel-window", window()); save("window-easel-bracket", bracket()); save("window-easel-bracket-mirrored", bracket().mirror([0, 0, 1]).rotate([180, 0, 0])); save("../whole/window-easel", facing(Manifold.union(p))); checkStand("window-easel", STAND());
}
