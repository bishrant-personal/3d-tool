// Keeps a lens cap on the camera strap: a ring with a filter thread that the cap clips into, and a slot on each side for the strap. Nothing bends, so nothing wears out. Prints flat.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, box2, cyl, disc, filterThread, soft } from "./camera.mjs";
import { SIZES } from "./lens-hood.mjs";
import { build, clear, done, G, holds, PETG, within } from "./set.mjs";

const STRAP = 45, SLOT = [STRAP + 2, 5], BAR = 5.5, FLOOR = 2.6, DEEP = 6, WALL = 2.4; // ours: straps 38 to 45 mm wide, up to 4 mm thick
const at = (d) => d / 2 + WALL + 1.2 + SLOT[1] / 2;
export function holder(d) {
  const y = at(d), end = y + SLOT[1] / 2 + BAR, wide = SLOT[0] + 11, R = d / 2 + WALL + 0.6;
  const plan = CrossSection.hull([disc(R, 256), box2(wide, 2 * end, 7)]), slots = CrossSection.union([-1, 1].map((s) => box2(...SLOT, 2.4).translate([0, s * y])));
  const ring = soft(disc(R, 256), DEEP + FLOOR, { top: 0.8, bottom: 0 }), base = soft(plan.subtract(slots), FLOOR, { top: 1, bottom: 0.6 });
  // Thread for the cap, and a hollow under it for its springs. A round window saves plastic and lets water out.
  return base.add(ring).subtract(filterThread(d, 4.2, { male: false, play: 0.1 }).translate([0, 0, DEEP + FLOOR - 4])).subtract(cyl(d / 2 - 0.35, 30, 256).translate([0, 0, FLOOR])).subtract(soft(disc(d / 2 - 9, 192), 9, { top: 0, bottom: 0 }).translate([0, 0, -3]));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const d of SIZES) {
    const h = holder(d), y = at(d); build("x", [{ file: `strap-cap-holder-${d}`, at: h, fine: 0.012 }], { whole: false });
    const strap = Manifold.union([-1, 1].map((s) => box2(STRAP, 4, 1).extrude(20).translate([0, s * y, -10]))); clear(`${d}: strap in both slots`, h, strap);
    clear(`${d}: a cap that reaches 4.5 mm into the ring`, h, cyl(d / 2 - 0.45, 4.5, 128).translate([0, 0, DEEP + FLOOR - 4.5]));
    if (d === 82) { const F = 30; holds("bar pulled with 30 N by the strap", F * STRAP / 8 / (FLOOR * BAR ** 2 / 6), PETG.pull[0]); }
  }
  build("strap-cap-holder", [{ file: "strap-cap-holder-67", at: holder(67), fine: 0.012 }]);
  done();
}
