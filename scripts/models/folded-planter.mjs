// Folded planter: a pleated pot for a 90 to 100 mm nursery pot and the saucer that finishes it. Heights are in the assembled position, saucer on the table at 0.
import { pathToFileURL } from "node:url";
import { Manifold, loft, save } from "./kit.mjs";

const PLEATS = 18, SEG = PLEATS * 20, AMP = 3, TOP = 116, WALL = 2.6;
const RIM = 16, GAP = 3.4;             // saucer height, and the shadow gap above it
const FOOT = 44.5, PLAY = 1.2;        // foot of the pot, and its room inside the saucer
const FLOOR = 2.6, RIB = 5, BASE = 3; // saucer floor, ribs that keep the pot out of the water, pot floor
const FLARE = 0.84;                   // how fast the underside of the pot opens: 40 degrees from upright
const SIT = FLOOR + RIB;

/** A folded sheet seen from its edge: straight sides, rounded folds. -1 to 1. */
const fold = (a) => Math.asin(0.94 * Math.sin(a)) / Math.asin(0.94);
/** The pleats lean one way, then fold back the other way. */
const TURN = 50, soft = (z) => Math.sqrt((z - TURN) ** 2 + 20);
const lean = (z) => soft(z) * 0.40 / 58;
const mean = (z) => 50 + 13.5 * Math.pow(z / TOP, 1.25);
const skin = (a, z) => mean(z) + AMP * fold(PLEATS * (a + lean(z)));

/** Points follow the folds up, so the fold lines stay clean. */
const ring = (z, r) => Array.from({ length: SEG }, (_, j) => { const a = j / SEG * 2 * Math.PI - lean(Math.max(z, 0)), q = r(a, z); return [q * Math.cos(a), q * Math.sin(a), z]; });
const steps = (from, to, by) => { const n = Math.ceil((to - from) / by); return Array.from({ length: n + 1 }, (_, i) => from + (to - from) * i / n); };
/** Closer together where the pleats turn back. */
const heights = (from) => [...steps(from, TURN - 14, 1.8), ...steps(TURN - 13.4, TURN + 14, 0.8), ...steps(TURN + 15.5, TOP - 0.6, 2.4)];
const cyl = (r, h, z, x = 0, y = 0, r2 = r, n = 64) => Manifold.cylinder(h, r, r2, n).translate([x, y, z]);

const lip = RIM + GAP, under = (a, z) => Math.min(skin(a, Math.max(z, lip)), Math.max(FOOT, skin(a, lip) - (lip - z) * FLARE));
export function pot() {
  const outer = loft([ring(SIT, () => FOOT - 0.5), ring(SIT + 0.5, () => FOOT), ...steps(SIT + 0.8, lip, 0.6).map((z) => ring(z, under)), ...heights(lip + 1.5).map((z) => ring(z, skin)), ring(TOP, (a) => skin(a, TOP) - 0.6)]);
  // Inside: a plain round well at the bottom, then the folds show through.
  const inside = (a, z) => Math.max(FOOT - WALL, Math.min(under(a, z - 1.5), skin(a, z)) - WALL);
  const inner = loft([...heights(SIT + BASE).map((z) => ring(z, inside)), ring(TOP, (a) => skin(a, TOP) - WALL + 0.6), ring(TOP + 1, (a) => skin(a, TOP) - WALL + 0.6)]);
  const cut = [cyl(4, 9, SIT - 3)];
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
    cut.push(cyl(4, 9, SIT - 3, 27 * c, 27 * s));
    // Shallow channels, so water finds the holes under a flat nursery pot.
    cut.push(Manifold.cube([40, 3, 5], true).translate([20, 0, SIT + BASE + 1.3]).rotate([0, 0, (i + 0.5) * 60]));
  }
  return outer.subtract(inner).subtract(Manifold.union(cut));
}

export function saucer() {
  const well = FOOT + PLAY;
  const outer = loft([ring(0, (a) => skin(a, 0) - 0.5), ...steps(0.5, RIM - 0.5, 1.5).map((z) => ring(z, skin)), ring(RIM, (a) => skin(a, RIM) - 0.5)]);
  const inner = loft([ring(FLOOR, () => well - 1.5), ring(FLOOR + 1.5, () => well), ...steps(FLOOR + 2, RIM, 0.6).map((z) => ring(z, (a) => Math.max(well, under(a, z) + 1.3))), ring(RIM + 1, (a) => Math.max(well, under(a, RIM) + 1.3))]);
  const ribs = [];
  for (let i = 0; i < 6; i++) ribs.push(Manifold.hull([cyl(1.8, RIB + 0.5, FLOOR - 0.5, 16, 0, 1.4, 32), cyl(1.8, RIB + 0.5, FLOOR - 0.5, 38, 0, 1.4, 32)]).rotate([0, 0, i * 60]));
  return outer.subtract(inner).add(Manifold.union(ribs));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const p = pot(), s = saucer();
  save("folded-planter-pot", p); save("folded-planter-saucer", s); save("../whole/folded-planter", p.add(s).simplify(0.2));
  // The nursery pots it must take: a 100 mm one, 95 mm high, and the short 105 mm one.
  const nursery = (top, base, h) => cyl(base / 2, h, SIT + BASE + 0.01, 0, 0, top / 2, 128);
  const free = (h) => Math.PI * (FOOT + PLAY) ** 2 * h / 1000;
  console.log({ potInSaucer_mm3: p.intersect(s).volume(), sidePlay_mm: [0, 1, 2, 3, 4, 5].map((i) => { let d = 0; while (d < 3 && p.translate([d * Math.cos(i * Math.PI / 3), d * Math.sin(i * Math.PI / 3), 0.01]).intersect(s).volume() < 0.01) d += 0.1; return +d.toFixed(1); }), nursery100: p.intersect(nursery(100, 80, 95)).volume(), nursery105: p.intersect(nursery(105, 80, 80)).volume(), waterUnderPot_ml: +free(RIB).toFixed(0), rimOverNursery_mm: TOP - SIT - BASE - 95 });
}
