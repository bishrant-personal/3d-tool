// Clover Slots: flat flowers and leaves with slits that push into each other at a right angle. Big pieces for small hands. Printed flat.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { RAD } from "./house.mjs";
import { disc, pen, prism, smooth } from "./soft.mjs";
import { build, clear, done, holds, within } from "./set.mjs";
import { PLA } from "./house.mjs";

export const D = { t: 4, fit: 0.16, deep: 13, r: 34 };
const d = D, prof = [[0, 0.5], [0.5, 0], [d.t - 0.7, 0], [d.t - 0.2, 0.25], [d.t, 0.7]];
/** A slit from the edge inwards, at an angle, with a wide mouth. */
const slit = (r) => { const w = (d.t + d.fit) / 2; return new CrossSection([[[r - d.deep, -w], [r - 2.6, -w], [r + 2, -w - 1.7], [r + 2, w + 1.7], [r - 2.6, w], [r - d.deep, w]]]); };
const six = (cs, n = 6, off = 0) => CrossSection.union(Array.from({ length: n }, (_, i) => cs.rotate(off + i * 360 / n)));
/** Six petals, each with a slit in the middle of it. */
export const flower = () => { const petals = smooth(six(disc(13, d.r - 13, 0, 96)).add(disc(20, 0, 0, 96)), 3.5, 0), holes = disc(6, 0, 0, 96).add(six(disc(2.1, 15.2, 0, 48), 6, 30)); return prism(petals.subtract(six(slit(d.r))).subtract(holes), prof); };
/** A long leaf with a slit at each end and two at its sides. */
export const leaf = () => { const a = 46, b = 17, plan = new CrossSection([Array.from({ length: 200 }, (_, i) => { const t = i / 200 * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); return [a * Math.sign(c) * Math.abs(c) ** 0.9, b * Math.sign(s) * Math.abs(s) ** 0.95]; })]); return prism(plan.subtract(slit(a)).subtract(slit(a).rotate(180)).subtract(CrossSection.union([1, -1].map((s) => slit(b).translate([0, 0]).intersect(CrossSection.square([60, 60]).translate([b - 9, -30])).rotate(s * 90)))).subtract(disc(3.6, 21, 0, 64)).subtract(disc(3.6, -21, 0, 64)), prof); };
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const f = flower(), l = leaf(), mid = (m) => m.translate([0, 0, -d.t / 2]);
  // A leaf stands across a petal, both pushed in to the bottom of their slits.
  const across = (m) => mid(m).rotate([90, 0, 0]), at = d.r - d.deep + 46 - d.deep; const stand = across(l).rotate([0, 0, 0]).translate([at, 0, 0]);
  const parts = [{ file: "clover-slots-flower", at: mid(f) }]; for (const a of [0, 120, 240]) parts.push({ file: "clover-slots-leaf", at: stand.rotate([0, 0, a]), lay: [0, 0, -a], way: [[40 * Math.cos(a * RAD), 40 * Math.sin(a * RAD), 0]] });
  parts.forEach((p, i) => { if (i) p.lay = undefined; }); build("clover-slots", [{ file: "clover-slots-flower", at: f }], { whole: false }); build("clover-slots", [{ file: "clover-slots-leaf", at: l }], { whole: false });
  clear("leaf in a petal, both to the bottom", mid(f), stand); within("room in the slit", d.fit, 0.1, 0.3); within("depth both share", 2 * d.deep, 20, 30);
  holds("a petal beside its slit, 10 N at the edge", 10 * d.deep / ((13 - 2.1) * d.t ** 2 / 6), PLA.pull[0]); within("smallest side of a piece, no small part", Math.min(f.boundingBox().max[0] * 2, 34), 32, 100); done();
}
