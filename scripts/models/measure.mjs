// Measures finished STL files, not the scripts that drew them. Shared by the checks of the video parts.
import { join } from "node:path";
import { CrossSection, Manifold, READY } from "./kit.mjs";
import { read } from "./whole.mjs";
export const mesh = (file) => read(join(READY, `${file}.stl`));
/** The flat shape at a height. */
export const cut = (m, z) => m.slice(z);
/** Loops of a cut as { area, w, h, x, y, r }: holes have a negative area; r is the radius of a circle with that area. */
export const loops = (cs) => cs.toPolygons().map((p) => { let a = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; p.forEach((q, i) => { const n = p[(i + 1) % p.length]; a += (q[0] * n[1] - n[0] * q[1]) / 2; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }); return { area: +a.toFixed(2), w: +(x1 - x0).toFixed(3), h: +(y1 - y0).toFixed(3), x: +((x0 + x1) / 2).toFixed(3), y: +((y0 + y1) / 2).toFixed(3), r: +Math.sqrt(Math.abs(a) / Math.PI).toFixed(3) }; });
/** Free stretches along a line in a flat shape: from [x, y] in direction deg, as [start, end] pairs of plastic. */
export function along(cs, x, y, deg, long = 300) { const b = cs.translate([-x, -y]).rotate(-deg).intersect(CrossSection.square([long, 0.01]).translate([0, -0.005])); return b.decompose().map((c) => { const q = c.bounds(); return [+q.min[0].toFixed(3), +q.max[0].toFixed(3)]; }).sort((a, c) => a[0] - c[0]); }
/** Turned so that a cut can be made across another axis. */
export const about = (m, r) => m.rotate(r);
/** Biggest round bar that fits at a point of a flat shape. */
export const bar = (cs, x, y, top = 60) => { let lo = 0, hi = top; for (let i = 0; i < 24; i++) { const d = (lo + hi) / 2; if (cs.intersect(CrossSection.circle(d / 2, 256).translate([x, y])).isEmpty()) lo = d; else hi = d; } return +lo.toFixed(3); };
export { Manifold };
