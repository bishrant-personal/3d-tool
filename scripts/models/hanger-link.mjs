// Hanger Link: hangs one clothes hanger under another. Seen from the front, printed flat, so the load runs along the strands.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { poly } from "./house.mjs";
import { disc, pen, prism, smooth } from "./soft.mjs";
import { build, clear, done, G, holds, PETG, within } from "./set.mjs";

export const D = { t: 6, neck: 5.2, big: 12 };
const d = D;
export function link() {
  // A drop with a wide eye for the hook of the first hanger to pass, and a notch above it where the wire comes to rest; a round eye below for the next.
  const body = smooth(CrossSection.hull([disc(18, 0, 0, 192), disc(10.5, 0, 26, 192)]).add(CrossSection.hull([disc(13, 0, -12, 192), disc(14.6, 0, -40, 192)])), 14, 0);
  const eye = smooth(disc(d.big, 0, -1, 128).add(pen([[0, 8, d.neck / 2], [0, 26, d.neck / 2]], 64)), 1.6, 0), ring = disc(8, 0, -40, 128);
  const k = [[0, 1.4], [0.5, 0.6], [1.4, 0], [d.t - 1.4, 0], [d.t - 0.5, 0.6], [d.t, 1.4]];
  return prism(body, k).subtract(prism(eye, [[-0.01, -0.8], [0.8, 0], [d.t - 0.8, 0], [d.t + 0.01, -0.8]])).subtract(prism(ring, [[-0.01, -1.6], [0.7, -0.6], [1.8, 0], [d.t - 1.8, 0], [d.t - 0.7, -0.6], [d.t + 0.01, -1.6]]));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const l = link(); build("hanger-link", [{ file: "hanger-link", at: l }], { whole: false });
  const wire = (r, x, y) => Manifold.cylinder(40, r, r, 64, true).translate([x, y, d.t / 2]); clear("a wire of 4.4 mm at rest in the notch", l, wire(2.2, 0, 26.2)); clear("a hook of 23 mm goes through the wide eye", l, Manifold.cylinder(40, 11.5, 11.5, 96, true).translate([0, -1, 0]));
  const F = 5 * G; holds("strap above the wire", F * 12 / 8 / (d.t * 7.9 ** 2 / 6), PETG.steady[0]); holds("sides of the lower eye", F / 2 / (d.t * 5.5), PETG.steady[0]); holds("bow under the lower eye", F * 21 / 8 / (d.t * 6.6 ** 2 / 6), PETG.steady[0]); within("next hanger hangs lower by", 66, 45, 80); done();
}
