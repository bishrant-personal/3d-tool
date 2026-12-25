// Camera plate with a 38 mm, 45 degree dovetail. Drawn from the end (x across, y up to the camera) and printed standing on its end, so the layers run across the dovetail lips.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { CrossSection, Manifold, STUD, box, box2, cyl, disc, hits, poly, smooth, soft } from "./camera.mjs";

export const L = 56, H = 10.6, HALF = 19, DECK = 5.5, HEAD = 17.5, SLIDE = 7;
export function plate() {
  // Lip: 1.8 mm upright edge, then 45 degrees in to a neck 32 mm wide, then out again under the camera.
  const half = [[0, 0], [HALF - 0.7, 0], [HALF, 0.7], [HALF, 1.8], [HALF - 3.2, 5], [HALF - 3.2, 5.6], [HALF - 0.6, 8.2], [HALF - 0.6, H], [0, H]], side = poly([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])]);
  // Fine grooves give the camera base some grip and keep the top flat.
  const cut = []; for (let x = -15; x <= 15.1; x += 2.5) cut.push(poly([[x - 0.75, H + 0.15], [x - 0.6, H], [x, H - 0.6], [x + 0.6, H], [x + 0.75, H + 0.15]]));
  let s = soft(smooth(side, 0.4, 0.3), L, { top: 1, bottom: 0.8, round: false });
  // Corners cut at 45 degrees seen from the camera, so the end on the plate prints clean.
  const c = 6, plan = smooth(poly([[-HALF - 1, c], [-HALF + c - 1, 0], [HALF - c + 1, 0], [HALF + 1, c], [HALF + 1, L - c], [HALF - c + 1, L], [-HALF + c - 1, L], [-HALF - 1, L - c]]), 0, 2.5);
  const fromTop = (cs, y0, y1) => cs.extrude(y1 - y0).rotate([90, 0, 0]).translate([0, y1, 0]); // plan [x, z]
  s = s.intersect(fromTop(plan, -1, H + 1)).subtract(CrossSection.union(cut).extrude(L + 2).translate([0, 0, -1]));
  const oval = (r) => CrossSection.hull([disc(r, 128).translate([0, L / 2 - SLIDE]), disc(r, 128).translate([0, L / 2 + SLIDE])]);
  // Roofs of the slots run to a point where they would hang.
  const roof = (r) => { const y = L / 2 + SLIDE, k = r * Math.SQRT1_2; return oval(r).add(poly([[-k, y + k], [k, y + k], [k - 0.45 * r, y + k + 0.45 * r], [-k + 0.45 * r, y + k + 0.45 * r]])); };
  return s.subtract(fromTop(roof(HEAD / 2), -1, H - DECK)).subtract(fromTop(roof(3.35), -2, H + 1));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = plate(); save("arca-plate", p.simplify(0.008));
  save("../whole/arca-plate", p.rotate([90, 0, 0]).simplify(0.01));
  const screw = (z) => cyl(3.175, DECK + STUD).add(cyl(7.5, 4).translate([0, 0, -4])).rotate([-90, 0, 0]).translate([0, H - DECK, z]);
  // A clamp jaw: 45 degree faces that close on both lips.
  const jaw = poly([[HALF + 0.05, -0.1], [HALF + 0.05, 1.85], [HALF - 2.9, 4.8], [HALF + 6, 4.8], [HALF + 6, -0.1]]).extrude(L), g = 9.81;
  console.log({ screw: [L / 2 - SLIDE, L / 2, L / 2 + SLIDE].map((z) => hits(p, screw(z))), headBelowBase_mm: H - DECK - 4, jaw: hits(p, jaw), acrossLayers_MPa: 1.5 * g * 3 * 60 / ((38 - HEAD) * H ** 2 / 6), lipForce_N: 1.5 * g * 3 * 60 / 34 });
}
