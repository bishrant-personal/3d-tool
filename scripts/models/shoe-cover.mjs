// Cover for an empty hot shoe. Seen from behind: x across, y up, z from the front of the shoe to the back. It prints standing on its front end, so the thin foot is made of whole layers.
import { pathToFileURL } from "node:url";
import { CrossSection, FOOT, Manifold, box, poly, shoe, smooth, soft } from "./camera.mjs";
import { X, Y, across, crossings, part } from "./gauge.mjs";
import { build, clear, done, holds, PETG, stops, within } from "./set.mjs";

/** People who printed covers needed them 2 and 3.5 percent wider on some cameras. */
export const SIZES = [[100, 1], [102, 1.02], [104, 1.035]];
const LONG = 18.5, FEET = 14, CAP = 20.6, T = 1.7, GAP = 1.6, HIGH = 2.3, LEAF = 0.8, SLIT = 0.6, PROUD = 0.3; // ours: leaf, slit and how far the spring stands out
const plan = (cs, y0, y1) => cs.extrude(y1 - y0).rotate([90, 0, 0]).translate([0, y1, 0]); // cs is [x, z]
export function cover(k) {
  const w = FOOT.w * k, n = FOOT.neck / 2, arc = Array.from({ length: 41 }, (_, i) => { const x = CAP / 2 - i / 40 * CAP; return [x, HIGH - 0.7 * (2 * x / CAP) ** 2]; });
  let cap = soft(smooth(poly([[-CAP / 2, 0], [CAP / 2, 0], ...arc]), 0, 0.5), LONG, { top: 0.6, bottom: 0.6 });
  // Corners as 45 degree cuts, softened, so the end on the plate prints clean.
  const c = 4.2, h = CAP / 2; cap = cap.intersect(plan(smooth(poly([[-h, c], [-h + c, 0], [h - c, 0], [h, c], [h, LONG - c], [h - c, LONG], [-h + c, LONG], [-h, LONG - c]]), 0, 3), -1, 5));
  // Three fine grooves at the back for a fingernail.
  cap = cap.subtract(grooves());
  const foot = soft(smooth(poly([[-w / 2, -GAP - T], [-5.7, -GAP - T], [-5.2, -GAP - T + 0.5], [5.2, -GAP - T + 0.5], [5.7, -GAP - T], [w / 2, -GAP - T], [w / 2, -GAP], [n, -GAP], [n, 1], [-n, 1], [-n, -GAP], [-w / 2, -GAP]]), 0.25, 0.2), FEET, { top: 0.4, bottom: 0.4, round: false });
  const slits = [-1, 1].map((s) => plan(CrossSection.hull([[1.3, 0], [FEET - 1.3, 0]].map(([z]) => CrossSection.square([SLIT, 0.4], true).translate([s * (w / 2 - LEAF - SLIT / 2), z]))), -GAP - T - 1, -GAP + 0.01));
  const bumps = [-1, 1].map((s) => Manifold.hull([4.2, FEET / 2 - 0.8, FEET / 2 + 0.8, FEET - 4.2].flatMap((z, i) => [-GAP - T + 0.35, -GAP - 0.35].flatMap((y) => [[s * (w / 2 - 0.3), y, z], [s * (w / 2 + (i % 3 ? PROUD : -0.05)), y, z]]))));
  return cap.add(foot.subtract(Manifold.union(slits)).add(Manifold.union(bumps)));
}
function grooves() { return Manifold.union([13.6, 15, 16.4].map((z) => Manifold.hull([[HIGH - 0.45, 0], [HIGH + 0.3, -0.75], [HIGH + 0.3, 0.75]].flatMap(([y, d]) => [-5.5, 5.5].map((x) => [x, y, z + d]))))); }
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, k] of SIZES) {
    const c = cover(k), w = FOOT.w * k; build(`shoe-cover~${name}`, [{ file: `shoe-cover-${name}`, at: c.rotate([90, 0, 0]), lay: [-90, 0, 0] }], { whole: false });
    const real = Math.max(18.6, w + 0.2), s = shoe({ w: real }).translate([0, -0.05, 0]);
    { const f = `shoe-cover-${name}`, y0 = part(f).solid.boundingBox().min[1], g = crossings(f, [7.5, -99, 7], Y).map((v) => v - 99 - y0); within(`${name}: file, foot, how thick (slot 2.0 to 2.15)`, g[1] - g[0], 1.65, 1.75); within(`${name}: file, over the springs`, across(f, [-99, y0 + T / 2, 7], X), w + 0.5, w + 0.7); within(`${name}: file, middle stays off the contacts by`, crossings(f, [0, -99, 7], Y)[0] - 99 - y0, 0.45, 0.55); }
    // Without the bumps nothing may touch. With them each side leaf bends in by what is left.
    clear(`${name}: in a shoe ${real.toFixed(1)} wide, the bumps apart`, c, s, 14 * 0.6);
    const bend = (w + 2 * PROUD - real) / 2, L = FEET - 2.6; within(`${name}: each spring bends in by`, bend, 0.03, SLIT - 0.15);
    holds(`${name}: strain of the spring`, 100 * 12 * bend * LEAF / L ** 2, 100 * PETG.across * 2, "%", 2);
    console.log(`  grip about ${(2 * 0.3 * 192 * PETG.E[1] * ((T - 0.7) * LEAF ** 3 / 12) * bend / L ** 3).toFixed(1)} N, its weight ${(c.volume() * 1.28e-3 * 9.81e-3).toFixed(3)} N`);
    stops(`${name}: up`, c, shoe({ w: real }), [0, 0.6, 0]);
  }
  build("shoe-cover", [{ file: "shoe-cover-100", at: cover(1).rotate([90, 0, 0]), lay: [-90, 0, 0] }]);
  done();
}
