// Camera plate with a 38 mm, 45 degree dovetail, after the drawing Really Right Stuff publishes of its 1.5 inch dovetail: 36.73 to 36.88 mm across the slanted faces 2.54 mm up, corners rounded 1.6 mm below, slanted to at least 4.83 mm. Drawn from the end (x across, y up to the camera) and printed standing on its end, so the layers run across the dovetail lips.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { X, across, crossings } from "./gauge.mjs";
import { clear, done, holds, PETG, within } from "./set.mjs";
import { CrossSection, Manifold, STUD, box, box2, cyl, disc, drop, hits, poly, smooth, soft } from "./camera.mjs";

export const L = 76, H = 10.6, HALF = 19, DECK = 5.5, HEAD = 17.5, SLIDE = 7, CORD = 12.5, STOP = 5.5; // STOP: a screw M3 this far from each end, whose head stands out below and stops the plate from sliding out
export function plate() {
  // Lip: rounded below, upright to 1.9 mm, then 45 degrees in to a neck 31.6 mm wide, then out again under the camera. Prints come out up to 0.2 mm wider than drawn, so the drawing sits at the lower end of the real sizes.
  const half = [[0, 0], ...Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI / 2; return [HALF - 1.6 + 1.6 * Math.sin(a), 1.6 - 1.6 * Math.cos(a)]; }), [HALF, 1.9], [HALF - 3.2, 5.1], [HALF - 3.2, 5.6], [HALF - 0.6, 8.2], [HALF - 0.6, H], [0, H]], side = poly([...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y])]);
  // Fine grooves keep the top flat. Two deeper ones hold a rubber cord of 2 mm that stands out 0.35 mm, so the camera can't turn on the plate.
  const cut = [-CORD, CORD].map((x) => disc(1.05, 48).translate([x, H - 0.6]).add(box2(1.75, 1).translate([x, H]))); for (let x = -15; x <= 15.1; x += 2.5) if (Math.abs(Math.abs(x) - CORD) > 1.6) cut.push(poly([[x - 0.75, H + 0.15], [x - 0.6, H], [x, H - 0.6], [x + 0.6, H], [x + 0.75, H + 0.15]]));
  let s = soft(smooth(side, 0.4, 0.3), L, { top: 1, bottom: 0.8, round: false });
  // Corners cut at 45 degrees seen from the camera, so the end on the plate prints clean.
  const c = 6, plan = smooth(poly([[-HALF - 1, c], [-HALF + c - 1, 0], [HALF - c + 1, 0], [HALF + 1, c], [HALF + 1, L - c], [HALF - c + 1, L], [-HALF + c - 1, L], [-HALF - 1, L - c]]), 0, 2.5);
  const fromTop = (cs, y0, y1) => cs.extrude(y1 - y0).rotate([90, 0, 0]).translate([0, y1, 0]); // plan [x, z]
  s = s.intersect(fromTop(plan, -1, H + 1)).subtract(CrossSection.union(cut).extrude(L + 2).translate([0, 0, -1]));
  const oval = (r) => CrossSection.hull([disc(r, 128).translate([0, L / 2 - SLIDE]), disc(r, 128).translate([0, L / 2 + SLIDE])]);
  // Roofs of the slots run to a point where they would hang.
  const roof = (r) => { const y = L / 2 + SLIDE, k = r * Math.SQRT1_2; return oval(r).add(poly([[-k, y + k], [k, y + k], [k - 0.45 * r, y + k + 0.45 * r], [-k + 0.45 * r, y + k + 0.45 * r]])); };
  s = s.subtract(Manifold.union([STOP, L - STOP].map((z) => fromTop(drop(1.3).translate([0, z]), -1, 8.4))));
  return s.subtract(fromTop(roof(HEAD / 2), -1, H - DECK)).subtract(fromTop(roof(3.35), -2, H + 1));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = plate(); save("arca-plate", p.simplify(0.008));
  save("../whole/arca-plate", p.rotate([90, 0, 0]).simplify(0.01));
  const screw = (z) => cyl(3.175, DECK + STUD).add(cyl(7.5, 4).translate([0, 0, -4])).rotate([-90, 0, 0]).translate([0, H - DECK, z]);
  // A clamp jaw: 45 degree faces that close on both lips.
  const jaw = poly([[HALF + 0.05, -0.1], [HALF + 0.05, 1.95], [HALF - 2.8, 4.8], [HALF + 6, 4.8], [HALF + 6, -0.1]]).extrude(L), g = 9.81, W = 1.5, m = W * g * 3 * 60;
  for (const z of [L / 2 - SLIDE, L / 2, L / 2 + SLIDE]) clear(`camera screw at ${z}`, p, screw(z)); clear("clamp jaw", p, jaw); within("head of the camera screw stays inside", H - DECK - 4, 0.5, 3);
  within("room between the heads of the stops, for the clamp", L - 2 * STOP - 5.6, 58, 70);
  // The finished file, against the drawing.
  const y0 = -H / 2, wide = (y) => across("arca-plate", [-99, y0 + y, 20], X);
  within("file: across the slanted faces 2.54 mm up, printed 0 to 0.2 wider", wide(2.54) + 0.1, 36.73, 36.88); within("file: widest", wide(1.75), 37.9, 38.1); within("file: slant, mm in for each mm up", (wide(2.4) - wide(4.8)) / 2 / 2.4, 0.983, 1.017); within("file: slanted up to 4.83 at least", (38.1 - wide(4.83)) / 2, 2.8, 3.3);
  { const c = crossings("arca-plate", [6, -99, L / 2], [0, 1, 0]); within("file: plastic under the camera, for a 10 mm screw", c.at(-1) - c[0], 5.4, 5.6); }
  // Bent along its length the pull goes across the layers, because it prints standing on its end.
  holds("plate bent, 1.5 kg three times over, 60 mm off the clamp, between the layers", m / ((38 - HEAD) * H ** 2 / 6), PETG.pull[1], "MPa", 2); holds("the same held for hours, once", m / 3 / ((38 - HEAD) * H ** 2 / 6), PETG.steady[1], "MPa", 1.5);
  holds("a stop screw pushed sideways by 1.5 kg three times over", W * g * 3 / (3 * 7), PETG.crush, "MPa", 2); done();
}
