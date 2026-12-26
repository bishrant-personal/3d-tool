// Tiny Library: memory cards stand like books on three shelves. 8 SD, 14 microSD, 8 nano SIM and 3 USB sticks.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, smooth, rect, pen } from "./soft.mjs";
import { across, curve, poly } from "./stand-kit.mjs";

const W = 104, LEAN = 0; // x across, y to the back, z up
/** Slots: size of the card's narrow side and thickness with room, how deep it stands, how many, spacing, row middle in y, height of that shelf. */
export const ROWS = { sd: { w: 24.8, t: 2.7, deep: 17, n: 8, step: 7.2, y: 38.5, z: 38, x: -22 }, usb: { w: 12.8, t: 5.2, deep: 14, n: 3, step: 11, y: 38.5, z: 38, x: 36 }, micro: { w: 11.6, t: 1.45, deep: 8.5, n: 14, step: 6.4, y: 15.5, z: 24, x: 0 }, sim: { w: 9.3, t: 1.15, deep: 6.5, n: 8, step: 10.2, y: 0.5, z: 12, x: 0 } };
export function shelf() {
  // Side view [y, z]: three steps with soft edges, and end panels that sweep up behind them.
  const steps = smooth(poly([[-7, 0], [55, 0], [55, 38], [23.5, 38], [23.5, 24], [7.8, 24], [7.8, 12], [-7, 12]]), 0.8, 1.6, 48), panel = smooth(poly(curve([[-9, 0], [-9.5, 9], [-3, 18], [5, 23], [10, 32], [18, 38], [24, 48], [36, 55], [50, 55], [57, 48], [57, 0]], 12)), 0, 1.5);
  const side = (cs, w, b) => prism(cs, edge(w, b, b, 5)).rotate([90, 0, 90]);
  let m = side(steps, W, 0).translate([-W / 2, 0, 0]); for (const x of [-W / 2 - 4, W / 2]) m = m.add(side(panel, 4, 1).translate([x, 0, 0]));
  // A back wall that ends in a low arch, so the books have something behind them.
  const back = poly([[-W / 2, 0], [W / 2, 0], ...Array.from({ length: 41 }, (_, i) => { const x = W / 2 - W * i / 40; return [x, 47 + 9 * (1 - (x / (W / 2)) ** 2)]; })]); m = m.add(prism(back, edge(3, 0.8, 0.8, 4)).rotate([90, 0, 0]).translate([0, 56, 0]));
  const cuts = []; for (const r of Object.values(ROWS)) for (let i = 0; i < r.n; i++) { const x = r.x + (i - (r.n - 1) / 2) * r.step, b = (g, z0, z1) => Manifold.cube([r.t + 2 * g, r.w + 2 * g, z1 - z0], true).translate([x, r.y, (z0 + z1) / 2]); cuts.push(b(0, r.z - r.deep, r.z + 1), Manifold.hull([b(0, r.z - 1.2, r.z - 1.1), b(0.8, r.z, r.z + 0.1)])); }
  // Hollow from below with a pointed roof, so it needs little filament and no supports.
  const tunnel = poly([[-15, -1], [15, -1], [15, 1], [1, 15.5], [-1, 15.5], [-15, 1]]).extrude(W - 10).rotate([90, 0, 90]).translate([-W / 2 + 5, 38.5, 0]);
  return m.subtract(Manifold.union(cuts)).subtract(tunnel);
}
const CARD = { sd: [32, 24, 2.1, "#2f6fc4"], usb: [48, 12, 4.5, "#c9cdd0"], micro: [15, 11, 1, "#4c555d"], sim: [12.3, 8.8, 0.67, "#f4c81e"] };
export const cards = () => Object.entries(ROWS).flatMap(([k, r]) => Array.from({ length: r.n }, (_, i) => [CARD[k][3], Manifold.cube([CARD[k][2], CARD[k][1], CARD[k][0]], true).translate([r.x + (i - (r.n - 1) / 2) * r.step, r.y, r.z - r.deep + 0.05 + CARD[k][0] / 2])]));
export const assembled = () => [["#a34a35", shelf()], ...cards().filter((_, i) => i % 4 !== 2)];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const m = shelf(); save("tiny-library", m); console.log("cards touch", cards().reduce((s, [, c]) => s + c.intersect(m).volume(), 0).toFixed(3)); }
