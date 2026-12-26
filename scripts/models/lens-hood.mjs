// Lens hood that screws into the filter thread. A cone of 24 degrees, so it never comes into the picture of a 50 mm lens or longer on full frame. Prints with its wide end on the plate and the thread on top.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, PITCH, box, cyl, disc, filterThread, poly } from "./camera.mjs";
import { LENS, load, rays, thread } from "./measure-optics.mjs";
import { build, clear, done, holds, G, PETG, stops, within } from "./set.mjs";

export const SIZES = [49, 52, 55, 58, 62, 67, 72, 77, 82];
const LONG = 26, THREAD = 2.4, WALL = 2, SLOPE = Math.tan(24 * Math.PI / 180), BAND = 7; // ours. Thread: filters screw in about 2 mm (Edmund mounts 1.8 to 2.3), so the shoulder has to meet the lens before a longer thread would touch bottom
/** z = 0 is the shoulder that meets the lens; the hood goes up from there and the thread hangs below. */
export function hood(d, long = LONG) {
  const r0 = d / 2 - 2, out = d / 2 + 2.8, tooth = 0.55, step = 1.6, inside = [];
  // Fine steps inside catch light that comes in from the side. Each one looks at the subject, not at the lens.
  for (let z = 0; z < long - 1.2; z += step) inside.push([r0 + 0.2 + z * SLOPE + tooth, z + 0.3], [r0 + 0.2 + (z + step) * SLOPE, z + step]);
  const rim = r0 + 0.2 + long * SLOPE + tooth, wall = (z) => Math.max(out, r0 + tooth + WALL + 0.4 + z * SLOPE);
  const back = [[rim - 0.35, long - 0.5], [rim + 0.3, long]], skin = [[wall(long) - 0.7, long], [wall(long), long - 0.8], [wall(BAND), BAND], [out, BAND - 0.8], [out, 0.6], [out - 0.6, 0]];
  const cone = long > 5 ? [[r0, 0], ...inside.filter(([, z]) => z < long - 0.7), ...back, ...skin] : [[r0, 0], [r0, long - 0.4], [r0 + 0.4, long], [out - 0.6, long], [out, long - 0.6], [out, 0.6], [out - 0.6, 0]];
  let s = Manifold.revolve(poly(cone), 192);
  // Flutes for the fingers round the part that is turned.
  const n = Math.round(d * 0.75), flutes = CrossSection.union(Array.from({ length: n }, (_, i) => { const a = i / n * 2 * Math.PI; return disc(0.9, 24).translate([(out + 0.45) * Math.cos(a), (out + 0.45) * Math.sin(a)]); }));
  s = s.subtract(flutes.extrude(6).translate([0, 0, -1]));
  const plug = filterThread(d, THREAD + 0.4).rotate([180, 0, 0]).translate([0, 0, 0.4]).subtract(cyl(r0, 20, 192).translate([0, 0, -10])).subtract(cyl(r0 + 0.3, 5, 192));
  return s.add(plug);
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const d of process.argv[2] ? [Number(process.argv[2])] : SIZES) {
    const h = hood(d), ring = hood(d, 3); build(`lens-hood~${d}`, [{ file: `lens-hood-${d}`, at: h, lay: [180, 0, 0], fine: 0.012 }], { whole: false }); build(`lens-hood~${d}`, [{ file: `lens-hood-${d}-ring`, at: ring, lay: [180, 0, 0], fine: 0.012 }], { whole: false });
    // The lens: a ring with the standard thread, without play. Turned until the threads meet.
    const lens = cyl(d / 2 + 1.5, 6, 180).subtract(filterThread(d, 6.5, { male: false, play: 0 })).translate([0, 0, -6]); let best = 1e9, at = 0;
    for (let a = 0; a < 360; a += 15) { const v = ring.intersect(lens.rotate([0, 0, a])).volume(); if (v < best) { best = v; at = a; } }
    clear(`${d}: screwed into the lens`, ring, lens.rotate([0, 0, at]), 0.3); stops(`${d}: it can't be pulled out`, ring, lens.rotate([0, 0, at]), [0, 0, 0.35], 1);
    // No part of the hood may come inside a cone of half the picture angle of a 50 mm lens that starts at the edge of the filter ring's opening.
    const see = Math.atan(Math.hypot(36, 24) / 2 / 50), cone = Manifold.cylinder(LONG + 2, d / 2 - 2.1, d / 2 - 2.1 + (LONG + 2) * Math.tan(see), 192); clear(`${d}: picture of a 50 mm lens`, h, cone.translate([0, 0, 0]), 0.02);
    for (const f of [`lens-hood-${d}`, `lens-hood-${d}-ring`]) { const m = load(f), H = m.boundingBox().max[2], t = thread(m, H - THREAD + 0.25, H - 0.75, (r) => r.at(-1)), L = LENS(d); // the file, against the ISO thread of a lens
      within(`${f}: pitch in the file`, t.pitch, 0.73, 0.77); within(`${f}: right-handed`, +t.right, 1, 1, ""); within(`${f}: room for a print that comes out large`, L.major - t.major, 0.25, 0.4); within(`${f}: thread overlaps the lens, a side, at the loosest lens`, (t.major - L.minor[1]) / 2, 0.12, 0.3);
      if (!f.endsWith("ring")) { let w = 90; for (let z = 0.6; z < H - THREAD; z += 0.2) w = Math.min(w, Math.atan((Math.min(...[0.7, 90.7, 180.7, 270.7].map((a) => rays(m, z, a)[0])) - (d / 2 - 2)) / (H - THREAD - z + 0.01)) * 180 / Math.PI); within(`${f}: free half angle; 50 mm on full frame sees 23.4`, w, 23.6, 27, "degrees"); } }
    if (d === 82) { const F = 20, M = F * LONG, r = d / 2 - 1; holds("82: pushed sideways with 2 kg at the rim, thread ring", M / (Math.PI * r ** 2 * 1.2), PETG.pull[1]); }
  }
  if (!process.argv[2]) build("lens-hood", [{ file: "lens-hood-67", at: hood(67).rotate([90, 0, 0]), lay: [90, 0, 0], fine: 0.012 }]);
  done();
}
