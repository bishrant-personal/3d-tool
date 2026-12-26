// Case for 3 or 5 rolls of 35 mm film, printed open in one piece with a hinge that works straight off the plate. Each roll lies in its own hollow, so nothing rattles; four 6 x 3 mm magnets keep it shut.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, box, box2, cyl, disc, poly, soft } from "./camera.mjs";
import { gap, load } from "./measure-optics.mjs";
import { build, clear, done, stops, within } from "./set.mjs";

/** The film magazine of ISO 1007:1979, table 3: 24.9 to 25.3 round, at most 25.4 high with its lip, 46.9 to 48.0 long, shell at most 44.4. The lip is a square corner: it stands in the corner of a 25.4 mm square, 18 mm from the middle, so it needs a square corner to lie in. */
export const ISO = { round: 25.3, high: 25.4, long: 48, shell: 44.4, lip: 2.4 };
export const ROLL = [26.4, 52]; // 4 mm longer than the roll, so its far end passes the edge of the lid as that swings shut
const GAP = 1.6, WALL = 2.2, FLOOR = 1.8, HALF = FLOOR + ROLL[0] / 2, R = 3.3, AX = R + 0.45, PLAY = 0.35, MAG = [6.2, 3.2], LIP = 9.4;
const wide = (n) => n * ROLL[0] + (n - 1) * GAP + 2 * WALL, Y = ROLL[1] / 2 + WALL; // hinge axis: y = Y + AX, z = HALF
/** The end view of a hollow, middle at 0, 0: round below, square above for the lip of the film. */
const view = (over = 0) => CrossSection.union([disc(ROLL[0] / 2, 128), box2(ROLL[0], ROLL[0], 1.2).intersect(CrossSection.square([99, 99]).translate([-49.5, 0])), box2(ROLL[0], 2 * over).translate([0, 0])]);
/** One half, open side up, its hinge side at +y. `odd` has the outer knuckles. */
function shell(n, odd) {
  const W = wide(n), front = -Y - LIP + WALL, plan = box2(W, 2 * Y, 6).add(box2(W - 12, 10).translate([0, -Y + 5]));
  let s = soft(plan, HALF, { top: 0.3, round: false, bottom: 2.4 });
  // A lip along the front for the magnets and a thumb; it grows out of the wall at 45 degrees.
  const lip = (y, z) => soft(box2(W, 12, 5).translate([0, y + 6]), 0.6, { top: 0, bottom: 0 }).translate([0, 0, z]);
  s = s.add(Manifold.hull([lip(front, HALF - 0.9), lip(front, HALF - 5), lip(-Y, HALF - 5 - (-Y - front))]).intersect(box(-99, 99, -99, 0, 0, HALF)));
  const pocket = Manifold.union([view().scale([1, odd ? 1 : -1]).extrude(ROLL[1]).rotate([90, 0, 0]).translate([0, ROLL[1] / 2, HALF]).intersect(box(-99, 99, -99, 99, 0, HALF + 0.01)), Manifold.hull([0, 0.7].map((d) => box2(ROLL[0] + 2 * d, ROLL[1] + 2 * d, 1.5).extrude(0.01).translate([0, 0, HALF - 0.7 + d])))]);
  for (let i = 0; i < n; i++) s = s.subtract(pocket.translate([(i - (n - 1) / 2) * (ROLL[0] + GAP), 0, 0]));
  const mx = W / 2 - 9; for (const k of [-1, 1]) s = s.subtract(cyl(MAG[0] / 2, 9, 48).translate([k * mx, front + 4.7, HALF - MAG[1]]));
  // A scoop in the middle of the lip for the thumb.
  s = s.subtract(cyl(16, 6, 128, 19).translate([0, front - 13, HALF - 3]));
  // Knuckles with cones in cups. Each hangs on the wall by a 45 degree web.
  const K = 5, run = Math.min(W - 16, 74), one = run / K; let hinge = [];
  for (let i = 0; i < K; i++) { if ((i % 2 === 0) !== odd) continue; const x0 = -run / 2 + i * one + PLAY / 2, x1 = x0 + one - PLAY, y = Y + AX;
    let k = CrossSection.hull([disc(R, 64).translate([y, HALF]), box2(0.1, 0.1).translate([y, HALF])]).add(poly([[Y - 0.5, HALF - 0.3], [y, HALF - 0.3], [y + R * Math.SQRT1_2, HALF - R * Math.SQRT1_2], [Y - 0.5, HALF - R * Math.SQRT1_2 - AX - R * Math.SQRT1_2 - 0.5]])).extrude(x1 - x0).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x0, 0, 0, 1]);
    const cone = (x, dir, r) => Manifold.cylinder(r, r, 0.35, 64).rotate([0, dir * 90, 0]).translate([x, y, HALF]);
    if (i > 0) k = k.subtract(cone(x0 - 0.01, 1, 2.5)); if (i < K - 1) k = k.add(cone(x1 - 0.01, 1, 2.5 - 0.02)); hinge.push(k); }
  return s.add(Manifold.union(hinge));
}
/** The film roll itself, at the largest the standard allows, for checks. Its lip points up and to one side. */
const magazine = (k) => disc(ISO.round / 2, 96).extrude(ISO.shell).add(CrossSection.square([ISO.lip + 0.5, ISO.high / 2]).translate([ISO.round / 2 - ISO.lip - 0.5, 0]).translate([0, ISO.high - ISO.round / 2 - ISO.high / 2]).extrude(ISO.shell)).add(cyl(5.7, ISO.long).translate([0, 0, ISO.shell - ISO.long])).translate([0, 0, -(ISO.shell - (ISO.long - ISO.shell)) / 2]).rotate([90, 0, 0]).scale([k, 1, 1]);
export const base = (n) => shell(n, true), lidOpen = (n) => shell(n, false).mirror([0, 1, 0]).translate([0, 2 * (Y + AX), 0]);
/** The lid turned about the hinge: 0 is flat on the plate, 180 is shut. */
export const lidAt = (n, a) => lidOpen(n).translate([0, -Y - AX, -HALF]).rotate([a, 0, 0]).translate([0, Y + AX, HALF]);
/** A flat gauge: the hole has the shape of a shut hollow, the plate is as long. */
export const gauge = () => soft(box2(ROLL[0] + 8, ROLL[1], 4).subtract(view().translate([0, 6])), 2.4, { top: 0.5, bottom: 0.4 });
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const n of [3, 5]) {
    const b = base(n), l = lidOpen(n); build(`film-roll-case~${n}`, [{ file: `film-roll-case-${n}`, at: b.add(l), solids: 2 }], { whole: false });
    clear(`${n}: the halves are loose from each other`, b, l, 0.001); for (const a of [30, 60, 90, 120, 150, 179.4]) clear(`${n}: turned ${a}`, b, lidAt(n, a), 0.05);
    stops(`${n}: hinge can't slide`, b, l, [0.9, 0, 0], 0.5); stops(`${n}: hinge can't part`, b, l, [0, 1, 0], 0.5); stops(`${n}: hinge can't lift`, b, l, [0, 0, 1], 0.5);
    const rolls = Array.from({ length: n }, (_, i) => magazine(i % 2 ? -1 : 1).translate([(i - (n - 1) / 2) * (ROLL[0] + GAP), 0, HALF])); clear(`${n}: rolls with their lips up, shut`, b.add(lidAt(n, 180)), Manifold.union(rolls)); for (const a of [100, 130, 150, 165, 172]) clear(`${n}: rolls while the lid comes down, ${a}`, lidAt(n, a), Manifold.union(rolls));
    const m = load(`film-roll-case-${n}`), y = m.boundingBox().min[1] - b.boundingBox().min[1]; within(`${n}: hollow in the file, across`, gap(m, HALF - 1, 0, 0, y) - ISO.high, 0.7, 1.3); within(`${n}: hollow in the file, along`, gap(m, HALF - 1, 90, 0, y) - ISO.long, 3, 4.5);
    console.log("  shut", b.add(lidAt(n, 180)).boundingBox().max.map((v, k) => +(v - b.boundingBox().min[k]).toFixed(1)).join(" x "));
  }
  build("x", [{ file: "film-roll-case-gauge", at: gauge() }], { whole: false });
  within("room round a roll", ROLL[0] - ISO.high, 0.8, 1.2);
  build("film-roll-case", [{ file: "x", at: base(3) }, { file: "x", at: lidAt(3, 78) }], { only: true, order: false }); done();
}
