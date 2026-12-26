// Petal Lantern: a pleated shade that turns as it rises, over an LED tea light. The light stands in a small dish, and the shade is set on top.
import { pathToFileURL } from "node:url";
import { cyl, mix, RAD, smooth01, tip, turned } from "./house.mjs";
import { build, clear, done, within } from "./set.mjs";

export const D = { h: 128, wall: 1.2, petals: 14, base: 13, led: 40, play: 0.35 };
const R = 36.5; // of the step the shade sits round
const d = D, N = 392;
/** Radius of the shade: slim below, full in the middle, drawn in above, with pleats that lean one way and then the other. */
const radius = (a, z, less = 0) => { const t = z / d.h, r = 38 + 17 * Math.sin(Math.PI * Math.min(1, t * 1.02 + 0.06)) ** 0.9 - 3 * t, turn = 0.62 * Math.sin(Math.PI * t) , p = (a + turn) * d.petals / 2, deep = 5.2 * smooth01(t * 6) * (0.55 + 0.45 * Math.sin(Math.PI * t)), fold = Math.abs(Math.cos(p)) ** 0.8; return r - deep * (1 - fold) - less; };
export function shade() {
  const lines = (less, z0, z1) => Array.from({ length: 73 }, (_, i) => [less, mix(z0, z1, i / 72)]);
  const out = turned(lines(0, 0, d.h), (a, _l, z) => radius(a, Math.min(z, d.h)), N), inn = turned(lines(d.wall, -0.5, d.h + 0.5), (a, l, z) => radius(a, Math.min(d.h, Math.max(0, z)), l * 1.08), N);
  // A stiff ring inside at the bottom sits round the dish.
  return out.subtract(inn).add(cyl(60, 6).subtract(cyl(R + d.play, 30, 160).translate([0, 0, -5])).intersect(out));
}
export function base() {
  const r = R, plate = turned([[45.2, 0], [46, 0.8], [46, 3.2], [45.2, 4], [r, 4], [r, d.base - 1], [r - 1, d.base], [1, d.base]], (a, q, z) => z < 4.5 && q > 40 ? q - 1.2 * (1 - Math.abs(Math.cos(a * 20))) : q, 480);
  // Room for the light, a finger notch, and slots that let air and light through.
  return plate.subtract(cyl(d.led / 2, 30, 160).translate([0, 0, 2])).subtract(cyl(9, 30, 96).translate([0, -d.led / 2 - 3, 4]));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const b = base(), s = shade().translate([0, 0, 4.05]); build("petal-lantern", [{ file: "petal-lantern-base", at: b }, { file: "petal-lantern-shade", at: s, way: [[0, 0, 40]], fine: 0.025 }], { picture: 0.05 });
  clear("LED tea light, 39 mm wide and 60 mm high with its flame", b.add(s), cyl(19.5, 60).translate([0, 0, 2.05]));
  let steep = 0; for (let i = 0; i < 200; i++) for (const a of [0, 0.05, 0.11, 0.17, 0.22, 0.3, 0.37, 0.44]) { const z = i / 200 * d.h; steep = Math.max(steep, (radius(a, z + 0.6) - radius(a, z)) / 0.6); } within("steepest overhang", Math.atan(steep) / RAD, 0, 52, "degrees");
  within("tips over at", tip(b.add(s), { density: 1.2 }).degrees, 10, 90, "degrees"); done();
}
