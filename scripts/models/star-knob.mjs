// Star knob that locks in a steel hexagon bolt, for 1/4-20, M6, M5 and M4. Prints with the side the bolt comes out of on the plate, the cap upside down.
import { BOLT as USUAL, STAR, cyl, hex, star, starCap } from "./camera.mjs";
import { Z, crossings } from "./gauge.mjs";
import { build, clear, done, holds, PETG, stops, within } from "./set.mjs";

/** The highest heads the standard allows (ISO 4017, product grade A: 2.925, 3.65 and 4.15 mm; ASME B18.2.1: 4.14 mm), so that the cap always closes. */
const BOLT = { ...USUAL, m6: { ...USUAL.m6, t: 4.2 }, m5: { ...USUAL.m5, t: 3.7 }, m4: { ...USUAL.m4, t: 2.95 } };
for (const [id, b] of Object.entries(BOLT)) {
  const k = star(b), c = starCap(b), bolt = hex(b.af, b.t).add(cyl(b.d / 2, 40).translate([0, 0, -40])).translate([0, 0, STAR.floor + 0.02]);
  build(`star-knob~${id}`, [{ file: `star-knob-${id}`, at: k }, { file: `star-knob-${id}-cap`, at: c, lay: [180, 0, 0], way: [[0, 0, 14]] }], { whole: false });
  clear(`${id}: bolt`, k.add(c), bolt); stops(`${id}: bolt can't turn`, bolt.rotate([0, 0, 12]), k, [0, 0, 0], 0.5); stops(`${id}: bolt can't fall out`, bolt, c, [0, 0, 0.4], 2);
  const c0 = crossings(`star-knob-${id}-cap`, [0.5, 0, -9], Z), low = Math.max(...crossings(`star-knob-${id}`, [b.af / 2 - 0.9, 0.9, -9], Z)); within(`${id}: file, floor under the head`, low - 9, STAR.floor - 0.02, STAR.floor + 0.02);
  within(`${id}: file, room for the head under the cap`, STAR.h - STAR.floor - (c0[1] - c0[0]), { quarter: 4.14, m6: 4.15, m5: 3.65, m4: 2.925 }[id], b.t + 0.1);
  // 1 Nm by hand: the corners of the head press on six flats.
  const r = b.af / 2, side = b.af / Math.sqrt(3); holds(`${id}: 1 Nm on the pocket`, 1000 / (6 * (side / 2) * b.t * r * 0.5), PETG.crush * 4, "MPa", 2);
  holds(`${id}: floor under the head, 400 N`, 400 / (Math.PI * b.af * STAR.floor), PETG.pull[1] * 0.58, "MPa", 2); within(`${id}: wall round the pocket`, 10.5 - (b.af / Math.sqrt(3) + 1.6), 2, 9);
}
build("star-knob", [{ file: "x", at: star(BOLT.quarter) }, { file: "x", at: starCap(BOLT.quarter) }], { only: true, order: false }); done();
