// Dune Tray: a tray for keys, coins and a watch by the door, with wind ripples of sand as its floor. One long crest parts it in two.
import { pathToFileURL } from "node:url";
import { Manifold } from "./kit.mjs";
import { dish, mix, pebble, smooth01, tip } from "./house.mjs";
import { build, done, within } from "./set.mjs";

export const D = { a: 95, b: 62, h: 24, floor: 2.6, n: 2.7 };
const d = D, out = pebble(d.a, d.b, d.n);
/** Profile of a dune: a long climb and a short fall, both without a corner. */
const dune = (p) => { const f = p - Math.floor(p); return f < 0.7 ? smooth01(f / 0.7) : 1 - smooth01((f - 0.7) / 0.3); };
export function tray() {
  const top = (x, y, s) => {
    // The crest wanders across the tray and fades to its ends; ripples follow it.
    const bend = 13 * Math.sin(y / 27 + 0.5) + 0.0022 * y * y, u = x + 14 - bend, edge = 1 - smooth01((s - 0.72) / 0.2);
    const crest = 11 * Math.exp(-((u < 0 ? u / 19 : u / 8.5) ** 2)), fine = 1.5 * dune((u + 200 + 2.2 * Math.sin(y / 11)) / 10.5) * (1 - 0.6 * Math.exp(-((u / 11) ** 2)));
    const floor = d.floor + (crest + fine) * edge, wall = (d.h - 1.8 * Math.sin(3 * Math.atan2(y / d.b, x / d.a) + 0.8) - 2) * smooth01((s - 0.74) / 0.22) ** 1.15;
    const lip = s > 0.965 ? 1.6 * ((s - 0.965) / 0.035) ** 2 : 0; return Math.max(1, floor + wall - lip); };
  return dish(out, top, { n: 360, rings: 130, foot: 1 });
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const t = tray(); build("dune-tray", [{ file: "dune-tray", at: t }], { whole: false });
  let thin = Infinity; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const x = mix(-60, 60, i / 39), y = mix(-38, 38, j / 39); thin = Math.min(thin, t.intersect(Manifold.cube([0.2, 0.2, 60]).translate([x, y, 0])).boundingBox().max[2]); } within("thinnest place of the floor", thin, 2.2, 9);
  within("tips over when keys of 250 g lie on the rim, at", tip(t, { density: 0.6, loads: [[0.25, 0, -d.b + 6, 22]] }).degrees, 10, 90, "degrees"); done();
}
