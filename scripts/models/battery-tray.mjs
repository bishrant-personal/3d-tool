// Desk tray for camera batteries and memory cards, with a flag to slide for each battery: full or empty. z up, front towards -y. Prints the way it stands.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, box, box2, cyl, disc, poly, smooth, soft } from "./camera.mjs";
import { build, clear, done, stops, within } from "./set.mjs";

/** Batteries stand on their contacts: width, thickness, height. Makers' figures; an L-series pack is 38.2 to 39.3 wide and comes in three thicknesses, so those share one long bay. */
export const SIZES = { fz100: [38.7, 22.7, 51.7], lpe6: [38.4, 21, 56.8], enel15: [40, 20.5, 56], npf: [39.3, 0, 70.8] };
const N = 4, PLAY = 1, WALL = 2.8, FLOOR = 2.4, HIGH = 30, STEP = 17, RAIL = 13, LEAN = 12, SD = [24, 2.1], CFB = [29.8, 3.8], CFA = [20, 2.8]; // SD 24 x 32, CFexpress B 29.8 x 38.5, A 20 x 28
const W = N * (40 + PLAY) + (N + 1) * WALL + 0.6, GROOVE = [9, 2.6];
const plan = (id) => { const [w, t] = SIZES[id], deep = id === "npf" ? w + PLAY : t + PLAY, front = 25, L = front + RAIL + deep + WALL + 1; return { w, t, deep, L, y0: -L / 2, rail: -L / 2 + front + RAIL / 2, bat: -L / 2 + front + RAIL + deep / 2 }; };
/** The groove the flags slide in: wide at the bottom, 45 degrees up to a narrower mouth. */
const rail = (g) => poly([[-GROOVE[0] / 2 - g, 0], [GROOVE[0] / 2 + g, 0], [GROOVE[0] / 2 + g, 0.7 + g], [GROOVE[0] / 2 - 1.9 + g, GROOVE[1] + g * 0.4], [-GROOVE[0] / 2 + 1.9 - g, GROOVE[1] + g * 0.4], [-GROOVE[0] / 2 - g, 0.7 + g]]);
export function tray(id) {
  const p = plan(id), { L, y0 } = p, back = box2(W, L - 25, 7).translate([0, 12.5]);
  let s = soft(box2(W, L, 7), STEP, { top: 1.6, bottom: 1 }).add(soft(back, HIGH, { top: 1.6, bottom: 1 }));
  const cut = [], mouth = (cs, z) => Manifold.union([0, 1, 2, 3].map((i) => cs.offset(0.25 * (i + 1), "Round", 2, 32).extrude(9).translate([0, 0, z - 0.75 + 0.25 * i])));
  const hole = (cs, z, top) => cut.push(cs.extrude(60).translate([0, 0, z]), mouth(cs, top));
  if (id === "npf") hole(box2(W - 2 * WALL - 1, p.deep, 3).translate([0, p.bat]), FLOOR, HIGH);
  else for (let i = 0; i < N; i++) hole(box2(p.w + PLAY, p.deep, 2.6).translate([(i - (N - 1) / 2) * (40 + PLAY + WALL), p.bat]), FLOOR, HIGH);
  // Cards lean back a little. A slot is 0.7 mm wider than the card: an SD card may be 2.25 thick, and slots print 0.1 to 0.4 small.
  const slots = (sizes, y, deep) => { const all = sizes.reduce((a, [w]) => a + w + 0.8, 0), gap = (W - all) / (sizes.length + 1); let x = -W / 2 + gap; for (const [w, t] of sizes) { const c = box2(w + 0.8, t + 0.7, 0.4); cut.push(Manifold.union([c.extrude(50), Manifold.hull([c.extrude(0.01).translate([0, 0, deep - 0.6]), c.offset(0.8, "Round", 2, 32).extrude(0.01).translate([0, 0, deep + 0.3]), c.offset(0.8, "Round", 2, 32).extrude(8).translate([0, 0, deep + 0.3])])]).rotate([-LEAN, 0, 0]).translate([x + (w + 0.8) / 2, y, STEP - deep])); x += w + 0.8 + gap; } };
  slots([SD, SD, SD, SD, SD, SD], y0 + 14.5, 13); slots([CFB, CFB, CFB, CFA, CFA, CFA], y0 + 4.6, 13);
  // Rail for the flags, open at both ends of the tray, and what they cover: a full battery on the left, an empty one on the right.
  cut.push(rail(0).extrude(W + 20).rotate([90, 0, 90]).translate([-W / 2 - 10, p.rail, HIGH - GROOVE[1]]));
  const cell = (full) => { const o = box2(8.4, 4.4, 0.8).add(box2(1.4, 2).translate([4.7, 0])); return full ? o : o.subtract(o.offset(-0.8, "Round", 2, 16)); };
  for (let i = 0; i < N; i++) { const x = (i - (N - 1) / 2) * (40 + PLAY + WALL); cut.push(cell(true).extrude(3).translate([x - 9, p.rail, HIGH - GROOVE[1] - 0.6]), cell(false).extrude(3).translate([x + 8.6, p.rail, HIGH - GROOVE[1] - 0.6])); }
  return s.subtract(Manifold.union(cut));
}
/** Slides in from the end of the rail. The two long springs at its sides rub just enough to stay where it is put. */
export function flag() {
  const long = 15.5, body = rail(-0.18).extrude(long).rotate([90, 0, 90]).translate([-long / 2, 0, 0]);
  const slits = [-1, 1].map((k) => box2(long - 4, 0.6, 0.29).extrude(9).translate([0, k * 2.05, -1])), rub = Manifold.union([-1, 1].map((k) => Manifold.hull([[-2.5, 0], [-0.7, 0.3], [0.7, 0.3], [2.5, 0]].flatMap(([x, o]) => [0.25, 0.5].map((z) => [x, k * (GROOVE[0] / 2 - 0.18 + o), z]).concat([[x, k * (GROOVE[0] / 2 - 1), 0.25], [x, k * (GROOVE[0] / 2 - 1), 0.5]])))));
  const grip = Manifold.union([-3, 0, 3].map((x) => soft(box2(1.2, 2.4, 0.5), 1.4, { top: 0.4, bottom: 0 }).translate([x, 0, GROOVE[1] - 0.6])));
  return body.subtract(Manifold.union(slits)).add(rub).add(grip);
}
/** One pocket, 6 mm high, to try a battery in before the whole tray is printed. */
export const ring = (id) => { const p = plan(id), c = box2(p.w + PLAY, id === "npf" ? 24 : p.deep, 2.6); return soft(c.offset(2.4, "Round", 2, 64).subtract(c), 6, { top: 0.6, bottom: 0.4 }); };
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const id of Object.keys(SIZES)) {
    const p = plan(id), t = tray(id), f = flag(), at = (x) => f.translate([x, p.rail, HIGH - GROOVE[1] + 0.1]);
    const flags = [1, 2, 0, 3].map((i) => (i - (N - 1) / 2) * (40 + PLAY + WALL) + (i % 2 ? 8.6 : -9));
    build(`battery-tray~${id}`, [{ file: `battery-tray-${id}`, at: t }, ...flags.map((x) => ({ file: "battery-tray-flag", at: at(x), way: [[(x < 0 ? -W / 2 - 14 : W / 2 + 14) - x, 0, 0]], rest: 1.2, snap: 1.5 }))], { whole: false });
    build("x", [{ file: `battery-tray-${id}-ring`, at: ring(id) }], { whole: false });
    stops(`${id}: a flag can't lift out`, at(0), t, [0, 0, 0.8], 0.5);
    const things = id === "npf" ? [box2(150, p.w, 3).extrude(70).translate([0, p.bat, FLOOR])] : flags.map((_, i) => box2(p.w, p.t, 2).extrude(SIZES[id][2]).translate([(i - 1.5) * (40 + PLAY + WALL), p.bat, FLOOR])); clear(`${id}: batteries`, t.add(at(-9)), Manifold.union(things));
    within(`${id}: play of a battery`, p.deep - (p.t || p.w), 0.8, 1.2); within(`${id}: thinnest wall`, WALL, 1.6, 4);
    if (id === "fz100") build("battery-tray", [{ file: "x", at: t }, ...flags.map((x) => ({ file: "x", at: at(x) }))], { only: true, order: false });
  }
  done();
}
