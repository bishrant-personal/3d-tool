// Clip that snaps on a rod or a tripod leg and holds two cables. Drawn from the end of the rod and printed flat, so it bends along the layers.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { along, bar, cut, mesh } from "./measure.mjs";
import { CrossSection, Manifold, box2, cyl, disc, hits, poly, smooth, soft } from "./camera.mjs";

export const SIZES = [15, 22, 25, 28], DEEP = 11, CABLE = 6.6, MOUTH = 4.6;
/** Real legs each size takes. Rods 15 mm; Manfrotto legs 22.5 and 26 (190 aluminium), 24.8 and 29.2 mm (055 and 190 carbon). */
export const TAKES = { 15: [14.9, 15.1], 22: [21.8, 22.8], 25: [24.8, 26], 28: [27.8, 29.2] };
const wall = (d) => 2.1 + d / 40, half = 54 * Math.PI / 180; // half the opening of the C
/** The rod is at 0, 0 and goes in from the left. */
export function clip(d) {
  const r = d / 2 - 0.1, w = wall(d), R = r + w, far = R * 3, m = r + w / 2;
  const wedge = poly([[0, 0], [-far * Math.cos(half), far * Math.sin(half)], [-far * 2, far * Math.sin(half)], [-far * 2, -far * Math.sin(half)], [-far * Math.cos(half), -far * Math.sin(half)]]);
  const tips = [1, -1].map((s) => disc(w * 0.72, 96).translate([-(m + 0.5) * Math.cos(half), s * (m + 0.5) * Math.sin(half)]));
  // A soft bar behind the C with a pocket for a cable at each end.
  const cx = R + CABLE / 2 + 0.6, cy = CABLE / 2 + 1.6, bar = CrossSection.hull([disc(CABLE / 2 + 2, 128).translate([cx, cy]), disc(CABLE / 2 + 2, 128).translate([cx, -cy])]);
  const root = box2(6, 9).translate([R, 0]);
  const cut = [1, -1].flatMap((s) => [disc(CABLE / 2, 128).translate([cx, s * cy]), box2(MOUTH, 14).translate([cx, s * (cy + 7)])]);
  const flat = disc(R, 256).subtract(wedge).add(CrossSection.union(tips)).add(bar).add(root);
  return soft(smooth(smooth(flat, 2.5, 0).subtract(disc(r, 256)).subtract(CrossSection.union(cut)), 0, 0.75), DEEP, { top: 0.7, bottom: 0.5 });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = [];
  for (const d of SIZES) {
    const c = clip(d); save(`rig-cable-clip-${d}`, c.simplify(0.006)); out.push(c);
    let gap = 0; while (hits(c, Manifold.cube([200, gap + 0.1, 40], true).translate([-100, 0, 5])) < 0.01) gap += 0.1;
    const R = d / 2 + wall(d) / 2, bend = (d - gap) / 2;
    console.log({ d, mouth_mm: +gap.toFixed(1), opensEachSide_mm: +bend.toFixed(2), strain_percent: +(100 * wall(d) * bend / (4.71 * R * R)).toFixed(2), rod: hits(c, cyl(d / 2 - 0.12, 40)) });
  }
  // The finished files on the thickest leg: strain on the way over it, and stress that stays (PETG keeps 8.5 MPa for good).
  for (const d of SIZES) { const cs = cut(mesh(`rig-cable-clip-${d}`), 5), b = cs.bounds(); let bore = 0, at = 0; for (let x = b.min[0] + d / 2 - 3; x < b.min[0] + d / 2 + 6; x += 0.05) { const q = bar(cs, x, 0, d + 4); if (q > bore) { bore = q; at = x; } } let gap = 99; for (let x = b.min[0]; x < at - 2; x += 0.2) { const q = along(cs, x, 0, 90, 30)[0]; if (q) gap = Math.min(gap, 2 * q[0]); }
    const most = TAKES[d][1], w = wall(d), R = d / 2 + w / 2, snap = 100 * w * (most - gap) / 2 / (4.71 * R * R), stay = 1810 * w / 2 * Math.max(0, 1 / (bore / 2 + w / 2) - 1 / (most / 2 + w / 2)); console.log(`  ${d}: bore ${bore}, mouth ${gap.toFixed(1)}, on ${most} mm: snap ${snap.toFixed(2)} % of 2, stays ${stay.toFixed(1)} MPa of 8.5`); if (snap > 1.5 || stay > 8.5) throw new Error(`${d} too tight`); }
  // Only what is printed: the pair, as it sits along a rod.
  save("../whole/rig-cable-clip", Manifold.union([out[0], out[0].translate([0, 0, 23])]).rotate([90, 0, 0]).simplify(0.01));
}
