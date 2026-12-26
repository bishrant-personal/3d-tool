// Halo: a holder for a round wireless charger. The lip plugs in at six heights, so the middle of a small or a large phone lands on the charger.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, smooth, rect } from "./soft.mjs";
import { across, blend, checkStand, clamp, facing, field, frame, GAP, PHONES } from "./stand-kit.mjs";

const DEG = 68, GRAMS = 83, ORIGIN = [-22, 16], f = frame(ORIGIN, DEG), COIL = 100, PUCK = { small: { d: 56.5, deep: 4.4 }, large: { d: 60.6, deep: 5.2 } }, T = 13;
/** Peg rows, 8 mm apart; the lip has its shelf 2 mm off its pegs, so turned over it gives the heights in between. */
export const ROWS = [18, 26, 34], PEG = { s: 5, l: 9.6, y: 13, play: 0.15 }, OFF = 2, SHELF = 5;
const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
export function board(size = "small") {
  const k = PUCK[size], both = (a, b, r) => r - Math.hypot(Math.max(r - a, 0), Math.max(r - b, 0)) + Math.min(0, 0) + Math.max(0, Math.min(a, b) - r);
  const body = ([x, y, z]) => {
    const dx = x - ORIGIN[0], dz = z - ORIGIN[1], u = dx * f.c + dz * f.s, n = -dx * f.s + dz * f.c;
    const head = 38 - Math.hypot(u - COIL, y), t = clamp((u + 10) / COIL), neck = 21 + 5 * (1 - t) ** 2 - Math.abs(y), stem = Math.min(neck, u + 24, COIL - u);
    const slab = both(blend(head, stem, 14), T / 2 - Math.abs(n + T / 2), 3.4);
    // A round foot, thick in the middle, and a soft root behind the board.
    const r = Math.hypot((x - 16) / 1.04, y), pad = both(56 - r, 7 - z, 3.5), root = 20 - Math.hypot((x - 2) / 1.25, y / 1.5, (z - 4) / 1.1);
    return blend(blend(slab, root, 12), pad, 9);
  };
  let m = field(body, [-60, -60, -2], [90, 60, 150], 1.3, 0.03);
  const cut = [Manifold.cylinder(30, k.d / 2, k.d / 2, 160).translate([0, 0, -k.deep]).rotate([0, 0, 0]).translate([COIL, 0, 0]), Manifold.cylinder(60, 9, 9, 96).translate([COIL, 0, -40])];
  cut.push(box(20, COIL, -2.6, 2.6, -5, 30), box(-6, 40, -80, 80, 0, 60)); // groove for the cable down the front
  for (const u of ROWS) for (const s of [1, -1]) { const w = PEG.s / 2 + PEG.play; cut.push(box(u - w, u + w, s * PEG.y - w, s * PEG.y + w, -PEG.l - 0.6, 5)); }
  m = m.subtract(Manifold.union(cut).transform(f.m));
  // The cable leaves through the board to the back, above the foot.
  const way = Manifold.hull([box(20, 27, -3.6, 3.6, -5, -4.9), box(4, 11, -3.6, 3.6, -46, -45.9)]).transform(f.m); m = m.subtract(way);
  return m.decompose().sort((a, b) => b.volume() - a.volume())[0];
}
/** The lip, drawn as [u, n], middle of its pegs at u = 0. It prints on its front face with the pegs up. */
export function lip() {
  const w = 58, t = GAP + 0.4, shelf = rect(SHELF, t + 5, 0.5).translate([OFF, (t + 5) / 2]), rim = rect(18, 4.4, 1).translate([OFF, t + 2.2]);
  let m = across(prism(smooth(shelf.add(rim), 2.4, 0, 48), edge(w, 0.9, 0.9, 1)), w);
  m = m.subtract(prism(rect(20, t - 4, 6).translate([-11.5, (t + 1) / 2]).add(rect(20, t - 4, 6).translate([11.5, (t + 1) / 2])), edge(60, 0, 0)).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -30, 0, 0, 1])); // two windows for the sound
  const p = PEG.s; for (const s of [1, -1]) m = m.add(Manifold.hull([box(-p / 2, p / 2, s * PEG.y - p / 2, s * PEG.y + p / 2, -PEG.l + 0.8, 0.02), box(-p / 2 + 0.7, p / 2 - 0.7, s * PEG.y - p / 2 + 0.7, s * PEG.y + p / 2 - 0.7, -PEG.l, 0)]));
  return m;
}
export const HEIGHTS = ROWS.flatMap((u) => [u - OFF + SHELF / 2, u + OFF + SHELF / 2]).sort((a, b) => a - b);
export const lipAt = (h) => { const u = ROWS.find((r) => Math.abs(r + OFF + SHELF / 2 - h) < 0.01), v = ROWS.find((r) => Math.abs(r - OFF + SHELF / 2 - h) < 0.01), m = lip(); return (u !== undefined ? m.translate([u, 0, 0]) : m.rotate([0, 0, 180]).translate([v, 0, 0])).transform(f.m); };
const puck = () => Manifold.cylinder(4.38, 27.75, 27.75, 128).translate([COIL, 0, -4.4]).transform(f.m);
/** For each phone the height that brings its middle closest to the charger. */
export const best = (p, cased) => { const want = COIL - p.l / 2 - (cased ? 3 : 0), h = HEIGHTS.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a); return { h, off: want - h }; };
export const STAND = (h = HEIGHTS[3], b = board()) => ({ solid: b.add(lipAt(h)).add(puck()), seat: f.at(h, 0), deg: DEG, grams: GRAMS });
export const assembled = () => [["#dfe3e6", board()], ["#2f6f73", lipAt(HEIGHTS[3])], ["#ffffff", puck()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = board(); console.log("lip in board", HEIGHTS.map((h) => `${h}: ${b.intersect(lipAt(h)).volume().toFixed(2)}`).join(", "));
  const far = PHONES.flatMap((p) => [false, true].map((c) => ({ p: p.name, c, ...best(p, c) }))), off = far.filter((x) => Math.abs(x.off) > 2.05); console.log("middle within 2 mm:", far.length - off.length, "of", far.length, off.map((x) => `${x.p}${x.c ? " cased" : ""} ${x.off.toFixed(1)}`).join("; "));
  save("halo-charger-board-56", b); save("halo-charger-board-60", board("large")); save("halo-charger-lip", lip().rotate([180, 0, 0])); save("../whole/halo-charger", facing(b.add(lipAt(HEIGHTS[3]))));
  checkStand("halo-charger low", STAND(HEIGHTS[0], b)); checkStand("halo-charger high", STAND(HEIGHTS.at(-1), b));
}
