// Ripple Coasters: two sets of rings that meet, cut into the top. The glass stands on the crests, the drops run into the valleys. A stand holds four.
import { pathToFileURL } from "node:url";
import { Manifold } from "./kit.mjs";
import { dish, tip } from "./house.mjs";
import { rect, slab } from "./soft.mjs";
import { build, done, within } from "./set.mjs";

export const D = { r: 48, h: 5.6, rim: 7, step: 5.2, deep: 1.5 };
const d = D;
export const coaster = () => dish(() => d.r, (x, y, s) => {
  const r = s * d.r, wave = (px, py) => Math.cos(2 * Math.PI * Math.hypot(x - px, y - py) / d.step), w = (wave(-17, -11) + wave(26, 15)) / 2;
  const inner = d.h - 1.4 - d.deep + d.deep * Math.min(1, Math.max(0, 0.5 + 0.95 * w)); // crests end in one plane, so a glass stands still
  if (r < d.r - 5) return inner; const t = (r - (d.r - 5)) / 5; return t < 0.45 ? inner + (d.h - inner) * (t / 0.45) ** 2 * (3 - 2 * t / 0.45) : d.h - 1.1 * Math.max(0, (t - 0.72) / 0.28) ** 2;
}, { n: 300, rings: 120, foot: 0.7 });
export const STEP = 7.2, W = 72;
/** A round cradle: two cheeks with half round grooves for the edges of four coasters. x runs through the pile. */
export function stand() {
  const L = 4 * STEP + 9, R = d.r + 0.6, bottom = 4;
  const body = slab(rect(W, L, 14, 192), 46, 0.8, 4, 10).rotate([0, 0, 90]);
  const bay = (x, w, r) => Manifold.cylinder(w, r, r, 256, true).rotate([0, 90, 0]).translate([x, 0, bottom + R]);
  let s = body.subtract(bay(0, 4 * STEP - 1.4, R - 3)); // open in the middle, so little plastic is used
  for (let i = 0; i < 4; i++) s = s.subtract(bay((i - 1.5) * STEP, d.h + 0.6, R));
  // The way in from above, and a wide bow in both cheeks.
  return s.subtract(Manifold.cylinder(100, 27, 27, 192, true).rotate([0, 90, 0]).translate([0, 0, 49]));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const c = coaster(), s = stand(), at = (i) => c.translate([0, 0, -d.h / 2]).rotate([0, 90, 0]).translate([(i - 1.5) * STEP, 0, 4 + d.r + 0.6 + 0.0]);
  build("ripple-coasters", [{ file: "ripple-coasters-stand", at: s }, ...[0, 1, 2, 3].map((i) => ({ file: "ripple-coasters-coaster", at: at(i), lay: [0, -90, 0], way: [[0, 0, 70]] }))]);
  const plate = Manifold.cylinder(3, 31, 31, 128).translate([0, 0, d.h - 1.4 - 0.05]), on = c.intersect(plate).volume() / 0.05, room = Math.PI * 43 ** 2 * (d.h - 1.4) - c.intersect(Manifold.cylinder(d.h - 1.4, 43, 43, 128)).volume();
  within("part of a 62 mm glass foot that touches", on / (Math.PI * 31 ** 2) * 100, 8, 60, "%"); within("room for drops in the valleys", room / 1000, 2.5, 8, "ml");
  const four = Manifold.union([s, ...[0, 1, 2, 3].map(at)]); within("tips over at", tip(four, { density: 1 }).degrees, 10, 90, "degrees"); done();
}
