// A steel 1/4-20 stud on an accessory shoe. Seen from behind: x across, y up, z from the front of the shoe to the back. The bolt slides in from the back; what you screw on pulls its head tight. Prints standing on its front, so the foot is made of whole layers.
import { pathToFileURL } from "node:url";
import { FOOT, Manifold, NUT, STUD, box, box2, cyl, disc, hex, poly, shoe, shoeFoot, smooth, soft } from "./camera.mjs";
import { X, Y, across, crossings, gap, part } from "./gauge.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

const N = NUT.quarter, HEAD = 4.2, BOLT = 12.7, FIT = 0.3; // hex bolt 1/4-20 x 1/2 in, head as in the tabletop tripod
export const DEEP = 20, WIDE = 25, FLOOR = 1.6, ROOF = BOLT - STUD, HIGH = FLOOR + HEAD + FIT + ROOF;
const lie = (m) => m.rotate([-90, 0, 0]); // a shape drawn upwards in z, stood up in y
export function adapter() {
  // Upright sides with large round corners.
  const side = smooth(poly([[-WIDE / 2, 0], [WIDE / 2, 0], [WIDE / 2, HIGH - 1.2], [WIDE / 2 - 1.2, HIGH], [-WIDE / 2 + 1.2, HIGH], [-WIDE / 2, HIGH - 1.2]]), 0, 0.6);
  const c = 5.5, h = WIDE / 2, plan = smooth(poly([[-h, c], [-h + c, 0], [h - c, 0], [h, c], [h, DEEP - c], [h - c, DEEP], [-h + c, DEEP], [-h, DEEP - c]]), 0, 6);
  let s = soft(side, DEEP, { top: 1, bottom: 0.8 }).intersect(plan.extrude(HIGH + 2).rotate([90, 0, 0]).translate([0, HIGH + 1, 0]));
  const mid = DEEP / 2, af = N.af + FIT, head = lie(hex(af, HEAD + FIT).rotate([0, 0, 30])).add(box(-af / 2, af / 2, 0, HEAD + FIT, 0, 30)).translate([0, FLOOR, mid]);
  // Round floor under the shank, open to the back. A bump on each side keeps the bolt from sliding out while nothing is on it.
  const shank = lie(cyl(N.hole / 2, 30, 64)).add(box(-N.hole / 2, N.hole / 2, 0, 30, 0, 30)).translate([0, FLOOR + 1, mid]);
  const bump = Manifold.union([-1, 1].map((k) => Manifold.hull([[0, 0], [-0.35, 1.1], [0, 2.2]].flatMap(([d, z]) => [FLOOR + 0.4, FLOOR + HEAD].flatMap((y) => [[k * (af / 2 + d), y, mid + af / Math.sqrt(3) + 0.3 + z], [k * (af / 2 + 0.6), y, mid + af / Math.sqrt(3) + 0.3 + z]])))));
  s = s.subtract(head).subtract(shank).add(bump);
  // Fine rings round the stud: they bite into the rubber or cork of what stands on it.
  const rings = Manifold.union([7.2, 9].map((r) => cyl(r + 0.45, 1, 128, r + 0.45).subtract(cyl(r - 0.45, 3, 128).translate([0, 0, -1]))));
  s = s.subtract(lie(rings).translate([0, HIGH - 0.4, mid]));
  return s.add(shoeFoot(DEEP));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = adapter(), mid = DEEP / 2, bolt = lie(hex(N.af, HEAD).rotate([0, 0, 30]).add(cyl(3.175, HEAD + BOLT, 64))).translate([0, FLOOR + FIT, mid]);
  build("shoe-stud", [{ file: "shoe-stud", at: a.rotate([90, 0, 0]), lay: [-90, 0, 0] }]);
  within("the bolt stands out", FLOOR + FIT + HEAD + BOLT - HIGH, 4.3, 4.7); clear("bolt in its place", a, bolt); clear("foot in a standard shoe, its ridges apart", a, shoe({ long: 25 }).translate([0, -0.1, 0]), 8);
  within("each ridge is pressed in by", FOOT.w / 2 + 0.25 - 9.3, 0.02, 0.2);
  let most = 0; for (let k = 0; k <= 30; k++) most = Math.max(most, a.intersect(bolt.translate([0, 0, k * 0.6])).volume()); within("bumps in the way of the bolt", most, 0.3, 4, "mm3");
  stops("the head can't come up", bolt, a, [0, 1, 0]); stops("the bolt can't turn", bolt.translate([0, 0, -mid]).rotate([0, 12, 0]).translate([0, 0, mid]), a, [0, 0, 0], 0.5); stops("it can't lift out of the shoe", a, shoe({ long: 25 }), [0, 0.8, 0]);
  { const f = "shoe-stud", y0 = part(f).solid.boundingBox().min[1], g = crossings(f, [8, -99, 6], Y).map((v) => v - 99 - y0); within("file: foot, how thick (slot 2.0 to 2.15)", g[1] - g[0], 1.75, 1.85); within("file: room for the lips of the shoe (1.5 at most)", g[2] - g[1], 1.6, 1.8); within("file: foot, how wide without the ridges (slot 18.6 to 18.8)", across(f, [-99, y0 + 0.4, 6], X), 18.1, 18.3); within("file: neck (opening 12.5 to 12.9)", across(f, [-99, y0 + 2.6, 6], X), 11.9, 12.1);
    const up = crossings(f, [4.5, y0 + 3.5 + FLOOR + 1.5, mid], Y).filter((v) => v > 0); within("file: a head of 3.81 to 4.14 mm with 12.7 mm of thread stands out", 12.7 - (up[1] - up[0]), 4.3, 4.7); within("file: pocket for a head of 10.87 to 11.13 mm", gap(f, [0, y0 + 3.5 + FLOOR + 2, mid], X), 11.35, 11.5); }
  // 150 g with its middle 45 mm above the shoe, shaken sideways at five times its weight; then held out level for good.
  const kg = 0.15, arm = 45, M = kg * G * 5 * arm, still = kg * G * arm, wing = (FOOT.w - FOOT.neck) / 2, W = DEEP * FOOT.t ** 2 / 6, away = 15;
  holds("shake, neck of the foot", M / (DEEP * FOOT.neck ** 2 / 6), PETG.pull[0]); holds("shake, one lip of the foot", M / away * wing / W, PETG.pull[0], "MPa", 3); holds("held level for good, lip", still / away * wing / W, PETG.steady[0]);
  holds("shake to the front, between the layers", M / (FOOT.neck * DEEP ** 2 / 6), PETG.pull[1]); holds("tightened to 200 N, plastic under the head", 200 / (0.6 * 0.866 * N.af ** 2 - Math.PI * 3.35 ** 2), PETG.crush);
  const ridge = 2 * 0.3 * 8; console.log(`  the ridges hold it with a few N at most (about ${ridge.toFixed(0)}, a guess from 8 N a side); 150 g weighs ${(kg * G).toFixed(1)} N`);
  done();
}
