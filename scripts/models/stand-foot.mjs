// Foot for the leg of a light stand or tripod: a stiff core that takes the tube, in a soft boot of TPU with a round end. Legs never stand upright: those of a photo tripod lean about 25 degrees, those of a light stand far more. A flat sole would touch with its edge only, a ball touches the same way at any angle. The core prints standing on its small end, the boot upside down on its opening.
import { Manifold, box2, cyl, poly, soft } from "./camera.mjs";
import { Z, crossings, gap, part } from "./gauge.mjs";
import { build, clear, done, G, holds, PETG, stops, TPU, within } from "./set.mjs";

export const TUBES = [19, 22, 25];
const IN = 24, WALL = 2.6, SKIN = 3, PLAY = 0.3, TIP = 6; // ours. TIP: half the width of the flat end the core stands on
const shape = (d) => { const r = d / 2 + PLAY / 2, R = r + WALL, cone = R - TIP, floor = r - TIP + 4.3, ring = cone + 1.2; return { r, R, cone, floor, ring, h: floor + IN, out: R + SKIN, top: ring + 11 }; }; // floor: 3 mm of plastic between the cone and the end of the tube
/** The core: a cup on a 45 degree cone, with three crush ribs that hold it on the tube, and a ring round the outside that locks it in the boot. */
export function core(d) {
  const { r, R, cone, floor, ring, h } = shape(d);
  const s = Manifold.revolve(poly([[0, 0], [TIP, 0], [R, cone], [R, ring], [R + 1.1, ring + 1.1], [R + 1.1, ring + 2.1], [R, ring + 3.6], [R, h - 0.6], [R - 0.6, h], [r + 1, h], [r, h - 1], [r, floor], [0, floor]]), 192);
  const rib = Manifold.hull([[0.4, floor], [0.4, h - 3], [-0.35, floor], [-0.35, h - 6]].flatMap(([o, z]) => [-1, 1].map((k) => [r + o, k * (o > 0 ? 0.9 : 0.25), z])));
  // A slit lets it open a little for the tube; the boot pulls it shut again.
  return s.add(Manifold.union([0, 120, 240].map((a) => rib.rotate([0, 0, a])))).subtract(box2(R + 9, 1.6).extrude(99).translate([-(R + 9) / 2, 0, floor + 2]));
}
export function boot(d) {
  const { R: wide, cone, ring, out, top } = shape(d), R = wide - 0.12, ball = Array.from({ length: 49 }, (_, i) => { const a = i / 48 * Math.PI / 2; return [out * Math.sin(a), cone - out * Math.cos(a)]; });
  // Inside, the cone runs on to a small point, so its roof prints without support.
  return Manifold.revolve(poly([...ball, [out, top - 1], [out - 1, top], [R + 0.8, top], [R, top - 0.8], [R, ring + 3.6], [R + 1.1, ring + 2.1], [R + 1.1, ring + 1.1], [R, ring], [R, cone], [1.5, 1.5 - TIP], [0, 1.5 - TIP]]), 192);
}
if (process.argv[1].endsWith("stand-foot.mjs")) {
  for (const d of TUBES) {
    const { r, R, cone, floor, h, out, top } = shape(d), c = core(d), b = boot(d); build(`stand-foot~${d}`, [{ file: `stand-foot-${d}-boot`, at: b, lay: [180, 0, 0] }, { file: `stand-foot-${d}-core`, at: c, way: [[0, 0, 46]], rest: 420, snap: 900 }], { whole: false });
    stops(`${d}: core can't pull out of the boot`, c, b, [0, 0, 2], 20); const bite = c.intersect(cyl(d / 2, 40, 192).translate([0, 0, floor + 0.1])).volume(); within(`${d}: ribs that are pressed flat on the tube`, bite, 0.5, 20, "mm3");
    // What stands on the floor when the leg leans: the lowest point has to be the ball, with soft plastic behind it.
    const f = `stand-foot-${d}-boot`, H = part(f).solid.boundingBox().max[2], mid = top - cone; // the file lies upside down: its ball is up, its middle `mid` above the plate
    for (const a of [0, 25, 45, 60, 80]) { const w = a * Math.PI / 180, way = [Math.sin(w), 0, Math.cos(w)], low = Math.min(...part(f).t.flat().map((p) => -(p[0] * way[0] + (p[2] - mid) * way[2]))), skin = crossings(f, [0, 0, mid], way).filter((v) => v > 0); within(`${d}: file, leg leaning ${a} degrees stands on the ball, off by`, Math.abs(-low - out), 0, 0.05); within(`${d}: file, soft plastic under it`, skin.at(-1) - skin.at(-2), 2.9, 12); }
    within(`${d}: file, bore for the tube, ribs apart`, gap(`stand-foot-${d}-core`, [0, 0, floor + 12], [Math.cos(Math.PI / 6), 0.5, 0]), d + 0.2, d + 0.4); within(`${d}: file, core stands on`, 2 * TIP, 11, 14); within(`${d}: file, plastic below the tube`, crossings(`stand-foot-${d}-core`, [0.5, 2, -9], Z)[1] - 9, 7, 15);
    holds(`${d}: 5 kg on this foot, on its floor`, 5 * G / (Math.PI * d * 3), PETG.steady[1], "MPa", 5); holds(`${d}: core opened by the ribs`, 100 * 2 * (WALL / 2) * 0.2 / (d / 2 + WALL / 2) ** 2, 100 * PETG.across, "%", 2);
    const a = Math.cbrt(3 * 5 * G * out * 0.75 / (4 * TPU.E[1])); within(`${d}: ball pressed in under 5 kg`, a * a / out, 0, 1.5); console.log(`  touches the floor over ${(2 * a).toFixed(1)} mm`);
  }
  build("stand-foot", [{ file: "x", at: boot(22) }, { file: "x", at: core(22) }], { only: true, order: false }); done();
}
