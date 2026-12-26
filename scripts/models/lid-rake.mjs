// Lid Rake: arched fins that slot across two rails, so lids of food boxes, baking trays or cutting boards stand in a row. Move the fins as you like.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, rect, smooth, disc } from "./soft.mjs";
import { poly } from "./stand-kit.mjs";

export const R = { long: 200, wide: 14, high: 14, step: 10, slot: 2.9, cut: 8, gap: 96 }, FIN = { t: 2.6, w: 140, h: 118, play: 0.15 };
const key = (g) => smooth(rect(5 + 2 * g, 6, 0.4).add(rect(9 + 2 * g, 3.6 + 2 * g, 1.4).translate([0, 3.6])), 0.5, 0);
/** A rail, lying as it stands: a comb with a slot every 10 mm, and a joint at its ends for the next rail. */
export function rail() {
  let m = prism(rect(R.long, R.wide, 1), edge(R.high, 0.5, 0.9, 3));
  const slot = Manifold.cube([R.slot, 40, 20]).translate([-R.slot / 2, -20, R.high - R.cut]).add(Manifold.hull([Manifold.cube([R.slot, 40, 0.1], true), Manifold.cube([R.slot + 2.4, 40, 0.1], true).translate([0, 0, 1.3])]).translate([0, 0, R.high - 1.2]));
  const n = Math.round(R.long / R.step); for (let i = 0; i < n; i++) m = m.subtract(slot.translate([(i + 0.5 - n / 2) * R.step, 0, 0]));
  return m.add(prism(key(0), [[0, 0.3], [0.3, 0], [4.6, 0]]).rotate([0, 0, -90]).translate([R.long / 2 - 0.5, 0, 0])).subtract(prism(key(0.2), [[-0.1, 0], [5.4, 0]]).rotate([0, 0, -90]).translate([-R.long / 2 - 0.5, 0, 0]));
}
/** A fin, lying flat: x across, y up. */
export function fin() {
  const w = FIN.w / 2, arch = poly([[-w, 0], [w, 0], ...Array.from({ length: 61 }, (_, i) => { const a = i / 60 * Math.PI, c = Math.cos(a); return [w * Math.sign(c) * Math.abs(c) ** 0.8, 26 + (FIN.h - 26) * Math.sin(a) ** 0.85]; })]);
  // Leaf windows: light, quick to print and you see what stands behind.
  const leaf = (l, r) => disc(r, r - l, 0, 160).intersect(disc(r, l - r, 0, 160)), vein = [0, 1, -1].map((k) => leaf(11.5, 46).translate([0, k ? 58 : 66]).translate([k * 34, 0]).rotate(0)).reduce((a, b) => a.add(b));
  const feet = [-1, 1].map((s) => rect(R.wide + 2 * FIN.play, 2 * (R.high - R.cut + 0.2), 0.3).translate([s * R.gap / 2, 0])).reduce((a, b) => a.add(b)), under = rect(R.gap - R.wide - 14, 24, 11).translate([0, 0]);
  return prism(smooth(arch.subtract(under), 0, 2).subtract(feet).subtract(vein), edge(FIN.t, 0.4, 0.4, 1));
}
const stood = (x) => fin().rotate([90, 0, 90]).translate([x - FIN.t / 2, 0, 0]);
export const pieces = (at = [-95, -65, -45, -25, 5, 35, 65, 95]) => [rail().translate([0, R.gap / 2, 0]), rail().translate([0, -R.gap / 2, 0]), ...at.map(stood)];
export const assembled = () => pieces().map((m, i) => [i < 2 ? "#7a4a2b" : "#e9dcc0", m.rotate([0, 0, 40])]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const p = pieces(); save("lid-rake-rail", rail()); save("lid-rake-fin", fin()); save("../whole/lid-rake", Manifold.union(p)); console.log("overlap", p.slice(2).map((f) => (f.intersect(p[0]).volume() + f.intersect(p[1]).volume()).toFixed(3)).join(" "), "rail to rail", rail().intersect(rail().translate([R.long, 0, 0])).volume().toFixed(3)); }
