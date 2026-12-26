// Focus mask for stars, after Pavel Bahtinov: three fields of slits make a cross with a middle line that sits in the centre only when the star is sharp. Clips into the filter thread. Prints flat, with the clips up.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, box2, cyl, disc, filterThread, poly, soft } from "./camera.mjs";
import { load, rays } from "./measure-optics.mjs";
import { build, clear, done, holds, PETG, stops, within } from "./set.mjs";

/** Filter thread and focal length. A slit and a bar together are the focal length / 150 to 200; that is too fine to print for a camera lens, so it is three times as much, which uses the third line of the pattern. */
export const LENS = { 85: 1.6, 135: 2.4, 200: 3.4, 300: 5 };
export const SIZES = [[52, 85], [58, 85], [62, 135], [67, 85], [67, 135], [67, 200], [72, 135], [72, 200], [77, 135], [77, 200], [77, 300], [82, 135], [82, 200]];
const PLATE = 1.4, TALL = 9, OFF = 6.4, T = 0.95, TILT = 20, SPINE = 1.8, N = 12; // ours. The clips go TALL - OFF = 2.6 mm into the lens: filters take about 2 mm, and glass can sit close behind
const R0 = (d) => d / 2 + 2;
export function mask(d, f) {
  const p = LENS[f], open = d / 2 - 2.6, R = d / 2 + 2, bars = (a) => CrossSection.union(Array.from({ length: Math.ceil(2 * d / p) }, (_, i) => box2(2 * d, p / 2).translate([0, (i - Math.ceil(d / p)) * p + p / 4]))).rotate(a);
  const round = disc(open, 256), half = SPINE / 2, left = poly([[-d, -d], [-half, -d], [-half, d], [-d, d]]), up = poly([[half, half], [d, half], [d, d], [half, d]]), low = poly([[half, -d], [d, -d], [d, -half], [half, -half]]);
  const slits = CrossSection.union([bars(0).intersect(left), bars(TILT).intersect(up), bars(-TILT).intersect(low)]).intersect(round).offset(-0.15, "Miter", 2).offset(0.15, "Miter", 2).decompose().filter((c) => c.area() > 1.2);
  // A tab to hold it by, in the dark and with gloves on.
  const tab = CrossSection.hull([disc(7, 96).translate([R + 4.5, 0]), disc(14, 128).translate([R - 15, 0])]), plan = disc(R, 256).add(tab).offset(3, "Round", 2, 96).offset(-3, "Round", 2, 96);
  let s = soft(plan, PLATE, { top: 0.3, bottom: 0.4, round: false }).subtract(CrossSection.union(slits).extrude(9).translate([0, 0, -3])).subtract(CrossSection.hull([disc(2.2, 48).translate([R + 5.5, 0])]).extrude(9).translate([0, 0, -3]));
  // Twelve springy clips with a round ridge that drops into the thread.
  const r = d / 2 - 0.62, z = PLATE + TALL, tube = Manifold.revolve(poly([[r - T - 0.5, 0.5], [r, 0.5], [r, z - 2.7], [r + 0.52, z - 1.9], [r + 0.52, z - 1.6], [r - 0.1, z - 0.5], [r - 0.4, z], [r - T, z], [r - T, PLATE + 0.7]]), 256);
  const gaps = CrossSection.union(Array.from({ length: N / 2 }, (_, i) => box2(2 * d, 2.6).rotate((i + 0.5) * 360 / N)));
  // A low wall rests on the front of the lens and gives the clips room to bend.
  s = s.add(soft(disc(R, 256).subtract(disc(d / 2 + 0.3, 256)), PLATE + OFF, { top: 0.4, bottom: 0.4, round: false }));
  return s.add(tube.subtract(gaps.extrude(30).translate([0, 0, PLATE])));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [d, f] of SIZES) {
    const m = mask(d, f); build("x", [{ file: `star-focus-mask-${d}-${f}`, at: m }], { whole: false });
    const lens = cyl(d / 2 + 1.5, 8, 180).subtract(filterThread(d, 8.4, { male: false, play: 0 }).translate([0, 0, -0.2])).translate([0, 0, PLATE + OFF + 0.02]);
    const p = LENS[f]; within(`${d}/${f}: focal length / slit and bar, tripled`, 3 * f / p, 150, 181, ""); within(`${d}/${f}: bar`, p / 2, 0.8, 3);
    // The file: where the ridge sits behind the rim, how far the clips reach, and the slits.
    { const s = load(`star-focus-mask-${d}-${f}`), H = s.boundingBox().max[2], x = s.boundingBox().min[0] + R0(d), rim = PLATE + OFF; let best = [0, 0]; for (let z = rim; z < H; z += 0.02) { const r = rays(s, z, 60, x).filter((q) => q < d / 2 + 0.2).at(-1) ?? 0; if (r > best[1] + 1e-4) best = [z, r]; }
      within(`${d}/${f}: ridge behind the rim, in the first turns`, best[0] - rim, 0.5, 1.2); within(`${d}/${f}: ridge catches the thread, a side`, best[1] - (d / 2 - 0.311), 0.1, 0.35); within(`${d}/${f}: clips reach into the lens`, H - rim, 2, 2.8);
      const y = rays(s, 0.8, 90, x - d / 8), g = y.slice(1).map((q, i) => q - y[i]); within(`${d}/${f}: slit and bar in the file`, g[1] + g[2], p - 0.02, p + 0.02); }
    if (d === 52 || d === 82) { within(`${d}: ridges sit in the thread`, m.intersect(lens).volume(), 0.5, 30, "mm3"); stops(`${d}: it doesn't fall out`, m, lens, [0, 0, -0.5], 2); holds(`${d}: clips bent on the way in`, 100 * 1.5 * T * (0.52 - 0.62 + 0.406) / (TALL - 1.8) ** 2, 100 * PETG.across * 2, "%", 2.5); }
  }
  build("star-focus-mask", [{ file: "star-focus-mask-77-200", at: mask(77, 200).rotate([-90, 0, 0]).rotate([0, 180, 0]), lay: [0, 0, 0] }], { only: true }); done();
}
