// Cable Fish: wind a cable round its waist and tuck the end into the tail. Prints flat in minutes, in three sizes.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { prism, edge, smooth, disc, pen } from "./soft.mjs";
import { curve, poly } from "./stand-kit.mjs";

export const SIZES = { small: 0.72, medium: 1, large: 1.35 };
/** Drawn in the middle size, 104 mm long. The cable's own sizes do not grow with the fish. */
export function fish(size) {
  const k = SIZES[size], S = (p) => p.map(([x, y]) => [x * k, y * k]);
  const top = [[-52, 1], [-45, 12], [-33, 21], [-24, 24], [-17, 22], [-9, 14], [6, 11.5], [18, 13], [25, 20], [36, 27], [50, 29], [48, 17], [43, 6], [42, 0]], line = curve(S(top), 14);
  let cs = smooth(poly([...line, ...[...line].reverse().map(([x, y]) => [x, -y])]), 3, 1.6, 96);
  // Where the cable starts: a slit in the back fin; where it ends: a slit in each half of the tail. 3.2 mm with a round bottom of 4 mm.
  const slit = (a, b) => pen([[...a, 1.6], [...b, 1.6]], 32).add(disc(2.1, ...b, 48)).add(poly([[a[0] - 3, a[1] + 1.2 * Math.sign(a[1])], [a[0] + 3, a[1] + 1.2 * Math.sign(a[1])], [a[0] + 1.4, a[1] - 3 * Math.sign(a[1])], [a[0] - 1.4, a[1] - 3 * Math.sign(a[1])]]));
  const cut = [slit([39 * k, 29 * k], [35.5 * k, 29 * k - 10]), slit([39 * k, -29 * k], [35.5 * k, -29 * k + 10]), slit([-27 * k, 25 * k], [-28 * k, 25 * k - 9])];
  cs = cs.subtract(cut.reduce((a, b) => a.add(b))).subtract(disc(2.6 * Math.sqrt(k), -40 * k, 5 * k, 64));
  let m = prism(smooth(cs, 0, 0.5, 48), edge(4.6, 0.7, 1.4, 6));
  // Gill and tail lines, pressed in.
  const mark = pen(curve(S([[-31, 14], [-28, 5], [-28, -5], [-31, -14]]), 10).map((p) => [...p, 0.8]), 24).add([-1, 1].map((s) => pen(S([[27, 6 * s], [40, 11 * s]]).map((p) => [...p, 0.7]), 24)).reduce((a, b) => a.add(b)));
  return m.subtract(mark.extrude(3).translate([0, 0, 3.8]));
}
export const assembled = () => [["#ee7b22", fish("medium")], ["#1e8c98", fish("small").rotate([0, 0, 180]).translate([0, 66, 0])], ["#1f3a78", fish("large").translate([0, -82, 0])]].map(([c, m]) => [c, m.rotate([0, 0, 90])]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) for (const s of Object.keys(SIZES)) save(`cable-fish-${s}`, fish(s));
