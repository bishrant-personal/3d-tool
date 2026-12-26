// Gyro Bloom: four rings round a star, each cut from a ball, one inside the other. They come off the plate loose and turn in every direction. Flat, their grooves make one flower.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { curve, poly, RAD } from "./house.mjs";
import { pen, disc, smooth } from "./soft.mjs";
import { build, done, stops, within } from "./set.mjs";

export const D = { h: 16, gap: 0.42, out: [13.6, 21.2, 28.8, 36.4], last: 44.4, wall: 5 };
const d = D, ball = (r, n = 192) => Manifold.sphere(r, n);
/** Grooves along the arms of a spiral, the same on both faces. */
const petals = (() => { const arm = (s, k) => pen(Array.from({ length: 30 }, (_, i) => { const r = 6 + 40 * i / 29, a = (k * 30 + s * 1.55 * r) * RAD; return [r * Math.cos(a), r * Math.sin(a), 0.55 + 0.012 * r]; }), 20); return CrossSection.union(Array.from({ length: 12 }, (_, k) => [arm(1, k), arm(-1, k)]).flat()); })();
export function rings() {
  const slab = Manifold.cylinder(d.h, 60, 60, 8, true), R = [...d.out, d.last], out = R.map((r, i) => {
    let m = i < 4 ? ball(r) : Manifold.revolve(poly([[0, -d.h / 2], [r - 1.6, -d.h / 2], [r, -d.h / 2 + 1.6], [r, d.h / 2 - 1.6], [r - 1.6, d.h / 2], [0, d.h / 2]]), 256); m = m.intersect(slab);
    if (i) m = m.subtract(ball(d.out[i - 1] + d.gap)); return m; });
  out[0] = out[0].subtract(CrossSection.union([disc(4.6, 0, 0, 64), ...[0, 1, 2, 3, 4, 5].map((k) => disc(1.7, 5.4 * Math.cos(k * 60 * RAD), 5.4 * Math.sin(k * 60 * RAD), 32))]).extrude(60, 0, 0, [1, 1], true));
  const cut = petals.extrude(1.4), both = cut.translate([0, 0, d.h / 2 - 0.8]).add(cut.translate([0, 0, -d.h / 2 - 0.6]));
  return out.map((m) => m.subtract(both));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const r = rings(); build("gyro-bloom", [{ file: "gyro-bloom", at: Manifold.union(r), solids: 5 }], { whole: false });
  for (let i = 1; i < 5; i++) { within(`gap of ring ${i}`, r[i].minGap(r[i - 1], 3), 0.34, 0.5); stops("  it can't fall out", r[i - 1], r[i], [0, 0, 6], 2); stops("  nor when it stands across", r[i - 1].rotate([90, 0, 0]), r[i], [0, 0, 6], 0.5);
    let most = 0; for (let k = 0; k < 90; k++) most = Math.max(most, r[i].intersect(r[i - 1].rotate([k * 47 % 360, k * 83 % 360, k * 29 % 360])).volume()); within("  90 positions in every direction, overlap", most, 0, 0.02, "mm3"); }
  within("steepest overhang, at the edge of the smallest", Math.asin(d.h / 2 / d.out[0]) / RAD, 0, 45, "degrees"); done();
}
