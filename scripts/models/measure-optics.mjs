// Reads a finished STL back and measures it, so a check compares the file that prints with the real thing and not with the numbers it was drawn from.
import { join } from "node:path";
import { READY } from "./kit.mjs";
import { read } from "./whole.mjs";

export const load = (file) => read(join(READY, `${file}.stl`));
/** Where a ray from (x, y) at `a` degrees crosses the outline at height z, nearest first. */
export function rays(s, z, a, x = 0, y = 0) {
  const c = Math.cos(a * Math.PI / 180), q = Math.sin(a * Math.PI / 180), out = [];
  for (const p of s.slice(z).toPolygons()) for (let i = 0; i < p.length; i++) {
    const [A, B] = [p[i], p[(i + 1) % p.length]].map(([u, w]) => [(u - x) * c + (w - y) * q, (w - y) * c - (u - x) * q]);
    if ((A[1] > 0) !== (B[1] > 0)) { const r = A[0] + (B[0] - A[0]) * A[1] / (A[1] - B[1]); if (r > 0) out.push(r); }
  }
  return out.sort((m, n) => m - n);
}
/** Free width of a gap round (x, y), in the direction of `a` degrees. */
export const gap = (s, z, a, x = 0, y = 0) => rays(s, z, a, x, y)[0] + rays(s, z, a + 180, x, y)[0];
/** Largest and smallest diameter of a thread between two heights, and the rise of one turn. */
export function thread(s, z0, z1, pick) {
  const at = (a) => { const r = []; for (let z = z0; z <= z1; z += 0.02) r.push([z, pick(rays(s, z, a))]); return r; }, p = at(0.7), big = Math.max(...p.map((x) => x[1])), small = Math.min(...p.map((x) => x[1])), mid = (big + small) / 2;
  const up = (r) => r.filter((x, i) => i && x[1] >= mid && r[i - 1][1] < mid).map((x) => x[0]), t = up(p), pitch = (t.at(-1) - t[0]) / (t.length - 1), q = up(at(90.7))[0];
  return { major: 2 * big, minor: 2 * small, pitch, right: (((q - t[0]) / pitch) % 1 + 1) % 1 < 0.5 };
}
/** ISO metric thread in the lens, basic sizes and the 6H limit of the inner diameter for a pitch of 0.75 (ISO 965-1: 0.19 mm). */
export const LENS = (d) => ({ major: d, minor: [d - 0.812, d - 0.622] });
