// Which side of a part to lay on the plate.
import type { Indexed } from "./solid.ts";

/** Rows of a rotation that turns each side to face down. */
const SIDES: { name: string; matrix: number[] }[] = [
  { name: "as it is", matrix: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
  { name: "upside down", matrix: [1, 0, 0, 0, -1, 0, 0, 0, -1] },
  { name: "on its left side", matrix: [0, 0, -1, 0, 1, 0, 1, 0, 0] },
  { name: "on its right side", matrix: [0, 0, 1, 0, 1, 0, -1, 0, 0] },
  { name: "on its front", matrix: [1, 0, 0, 0, 0, -1, 0, 1, 0] },
  { name: "on its back", matrix: [1, 0, 0, 0, 0, 1, 0, -1, 0] },
];
export type Side = { name: string; matrix: number[]; /** mm² touching the plate */ contact: number; /** mm² steeper than 45° that would print in the air */ overhang: number; size: number[] };

/** Prefers little overhang, then a broad base, then a low part. `fits` can rule sides out. */
export function bestSide(bodies: Indexed[], fits: (size: number[]) => boolean = () => true): Side {
  const all = SIDES.map(({ name, matrix: m }): Side & { score: number } => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const at = (p: Float32Array, v: number, r: number) => m[r * 3] * p[v * 3] + m[r * 3 + 1] * p[v * 3 + 1] + m[r * 3 + 2] * p[v * 3 + 2];
    for (const { points } of bodies) for (let v = 0; v < points.length / 3; v++) for (let k = 0; k < 3; k++) { const c = at(points, v, k); if (c < min[k]) min[k] = c; if (c > max[k]) max[k] = c; }
    let contact = 0, overhang = 0;
    for (const { points: p, triangles: t } of bodies) for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [t[i], t[i + 1], t[i + 2]], za = at(p, a, 2), zb = at(p, b, 2), zc = at(p, c, 2);
      const ax = at(p, a, 0), ay = at(p, a, 1), ux = at(p, b, 0) - ax, uy = at(p, b, 1) - ay, vx = at(p, c, 0) - ax, vy = at(p, c, 1) - ay;
      const flat = (ux * vy - uy * vx) / 2; // seen from above; negative faces down
      if (flat >= 0) continue;
      const uz = zb - za, vz = zc - za, whole = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, 2 * flat) / 2;
      if (Math.max(za, zb, zc) < min[2] + 0.05) contact -= flat;
      else if (-flat > 0.71 * whole) overhang -= flat;
    }
    const size = max.map((x, k) => x - min[k]);
    const unsteady = contact < 0.03 * size[0] * size[1] ? 0.5 * size[0] * size[1] : 0;
    return { name, matrix: m, contact, overhang, size, score: 1.5 * overhang - 0.5 * contact + unsteady + 0.15 * size[2] * Math.sqrt(size[0] * size[1]) };
  }).filter((s) => fits(s.size)).sort((a, b) => a.score - b.score);
  if (!all.length) throw new Error("This doesn't fit the printer on any side");
  const { score, ...best } = all[0];
  return best;
}
