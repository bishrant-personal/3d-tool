// Swan Coat Hook: one flowing line from the wall to a round head for a hat, with a small hook below. Side view [y, z], the wall at y 0. Printed on its side, so the whole line is unbroken strands.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { curve, poly, RAD } from "./house.mjs";
import { pen, prism, smooth } from "./soft.mjs";
import { build, clear, done, G, holds, PETG, within } from "./set.mjs";

export const D = { wide: 24, h: 132, low: -24, screws: [119.5, -12] };
const d = D;
export function hook() {
  const back = pen(curve([[1.9, d.low + 2, 2], [2.7, d.screws[1], 2.9], [3.4, 20, 3.5], [3.6, 60, 3.7], [3.2, 104, 3.4], [2.7, d.screws[0], 2.9], [1.9, d.h - 2, 2]], 24), 96).add(poly([[-1, d.low + 0.6], [2, d.low + 0.6], [2, d.h - 0.6], [-1, d.h - 0.6]]));
  const neck = pen(curve([[5, 38, 5], [13, 33, 7.4], [28, 33, 7.4], [43, 42, 6.8], [50, 57, 6], [51, 74, 5.4], [56, 90, 5.4], [66, 99, 6.4], [69, 101, 7.4]], 28), 128);
  const low = pen(curve([[5, 46, 4], [10, 25, 4.6], [17, 11, 4.4], [28, 6.5, 4.2], [37, 13, 3.8], [39.5, 22, 3.8]], 28), 128);
  const all = smooth(back.add(neck).add(low), 5, 1.2).subtract(CrossSection.square([40, 400]).translate([-40, -200]));
  let m = prism(all, [[0, 1.5], [0.4, 0.9], [1.5, 0], [d.wide - 1.5, 0], [d.wide - 0.4, 0.9], [d.wide, 1.5]]);
  // Two screws, 4 mm with a flat head. Holes lie across the layers, so their upper side is a point of 45 degrees.
  for (const z of d.screws) { const shaft = Manifold.extrude(drop(2.2), 60, 0, 0, [1, 1], true), head = Manifold.extrude(drop(4.3), 2.1, 6, 0, [2.2 / 4.3, 2.2 / 4.3]).add(Manifold.extrude(drop(4.3), 60).translate([0, 0, -60])); m = m.subtract(shaft.add(head.translate([0, 0, -5.1])).transform([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, z, d.wide / 2, 1])); }
  return m;
}
/** A round hole with a pointed roof. Roof along +x here, which is up when it prints. */
function drop(r) { const p = []; for (let i = 0; i <= 48; i++) { const a = (45 + 270 * i / 48) * RAD; p.push([r * Math.cos(a), r * Math.sin(a)]); } p.push([r * 1.25, -r * 0.18], [r * 1.25, r * 0.18]); return poly(p); }
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const h = hook(); build("swan-coat-hook", [{ file: "swan-coat-hook", at: h }], { whole: false });
  const W = (t) => d.wide * t * t / 6, F = 8 * G; holds("neck, 8 kg hanging in the bow for good", F * 30 / W(14.8), PETG.steady[0]); holds("neck, someone pulls with 25 kg", 25 * G * 38 / W(14.8), PETG.pull[0]); holds("small hook, 4 kg", 4 * G * 23 / W(9), PETG.steady[0]);
  const top = (F * 28 + 4 * G * 22) / (d.screws[0] - d.low - 4); console.log(`  the upper screw is pulled out of the wall with ${top.toFixed(0)} N, and both together carry ${(12 * G).toFixed(0)} N down`); holds("plastic under the head of the upper screw", top / (Math.PI * (4.3 ** 2 - 2.2 ** 2)), PETG.crush);
  clear("screwdriver to the upper screw", h, Manifold.cylinder(80, 4, 4, 64).rotate([0, 90, 0]).translate([8, d.screws[0], d.wide / 2])); clear("screwdriver to the lower screw", h, Manifold.cylinder(80, 4, 4, 64).rotate([0, 90, 0]).translate([8, d.screws[1], d.wide / 2])); done();
}
