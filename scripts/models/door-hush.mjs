// Door Hush: a soft clip over the edge of a door. The round cushion stops the door before it slams or shuts on a finger. Seen from above [x, y], printed flat as it lies.
import { pathToFileURL } from "node:url";
import { curve } from "./house.mjs";
import { disc, pen, prism, smooth } from "./soft.mjs";
import { build, done, G, TPU, within } from "./set.mjs";
import { CrossSection } from "./kit.mjs";

export const D = { high: 34, arm: 7.5, long: 52, pinch: 4, gap: 34, sizes: [35, 40, 45] };
const d = D;
export function clip(door) {
  const w = door / 2, r = d.arm / 2;
  // Two arms that lean in towards their ends, joined by a bow behind the edge of the door; a round pillow with a hollow heart on one side.
  const arm = (s) => curve([[0, s * (w + r), r], [16, s * (w + r + 0.2), r], [34, s * (w + r - d.pinch / 2), r], [d.long - 7, s * (w + r - d.pinch), r], [d.long, s * (w + r - d.pinch + 2.4), r - 0.6]], 20);
  const body = pen([...arm(1).reverse(), ...curve([[0, w + r, r], [-7, w - 3, r + 0.6], [-9.5, 0, r + 1], [-7, -w + 3, r + 0.6], [0, -w - r, r]], 20), ...arm(-1)], 96);
  const R = d.gap / 2, cy = w + R + 1, heart = disc(R, 16, cy, 192), all = smooth(body.add(heart), 5, 0);
  const petals = CrossSection.union(Array.from({ length: 6 }, (_, i) => { const a = i / 6 * 2 * Math.PI + 0.3; return disc(4, 16 + 10 * Math.cos(a), cy + 10 * Math.sin(a), 48); }));
  return prism(all.subtract(petals), [[0, 1], [1, 0], [d.high - 1, 0], [d.high, 1]]);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const s of d.sizes) build(`door-hush-${s}`, [{ file: `door-hush-${s}`, at: clip(s) }], { whole: false });
  const c = clip(40);
  const I = d.high * d.arm ** 3 / 12, F = (off) => 3 * TPU.E[0] * I * (d.pinch + off / 2) / (d.long - 7) ** 3, g = c.volume() / 1000 * 1.22;
  for (const off of [-2, 0, 2]) { const grip = 2 * F(off) * 0.6; within(`door ${off} mm from the size: grip over its own weight`, grip / (g / 1000 * G), 1.5, 30, "times"); }
  within("strain of the arms on a door 2 mm too thick", 1.5 * d.arm * (1 + d.pinch) / (d.long - 7) ** 2 * 100, 0, 8, "%"); within("the door stays open by about", d.gap, 25, 45); done();
}
