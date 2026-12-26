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

/** Turns that lay the largest slanted faces flat on the plate. */
function slanted(bodies: Indexed[], share = 0.05, most = 4): typeof SIDES {
  const faces = new Map<string, { n: number[]; area: number }>();
  let all = 0;
  for (const { points: p, triangles: t } of bodies) for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3], u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n);
    if (!size) continue;
    all += size;
    if (n.some((x) => Math.abs(x) > 0.9998 * size)) continue;
    const key = n.map((x) => Math.round(x / size * 100)).join(), had = faces.get(key);
    if (had) { had.area += size; n.forEach((x, k) => { had.n[k] += x; }); } else faces.set(key, { n, area: size });
  }
  return [...faces.values()].filter((f) => f.area > share * all).sort((a, b) => b.area - a.area).slice(0, most).map(({ n }) => {
    // The face looks down, and the part's own axis nearest to level runs along the plate.
    const long = Math.hypot(...n), z = n.map((x) => -x / long), k = z.map(Math.abs).indexOf(Math.min(...z.map(Math.abs))), flat = z.map((x, i) => (i === k ? 1 : 0) - z[k] * x), l = Math.hypot(...flat), x = flat.map((c) => c / l);
    return { name: "on its slanted face", matrix: [...x, z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0], ...z] };
  });
}
export type Box = { min: readonly number[]; max: readonly number[] };
/** Triangles that lie wholly in one of these places, such as pin holes, which print without support. */
const within = ({ points: p, triangles: t }: Indexed, boxes: Box[]) => Uint8Array.from({ length: t.length / 3 }, (_, i) => +boxes.some((b) => [0, 1, 2].every((c) => [0, 1, 2].every((k) => { const x = p[t[i * 3 + c] * 3 + k]; return x >= b.min[k] - 0.02 && x <= b.max[k] + 0.02; }))));

/** Where a part lying on a side hangs over: the middle and flat area of each such triangle, largest first. */
export function hanging(m: Indexed, side: Side, holes: Box[]): { at: number[]; area: number }[] {
  const { points: p, triangles: t } = m, skip = within(m, holes), r = side.matrix, corner = (i: number) => [0, 1, 2].map((k) => p[t[i] * 3 + k]), turn = (c: number[]) => [0, 1, 2].map((k) => r[k * 3] * c[0] + r[k * 3 + 1] * c[1] + r[k * 3 + 2] * c[2]);
  let low = Infinity;
  for (let v = 0; v < p.length; v += 3) low = Math.min(low, r[6] * p[v] + r[7] * p[v + 1] + r[8] * p[v + 2]);
  const out: { at: number[]; area: number }[] = [];
  for (let i = 0; i < t.length; i += 3) {
    if (skip[i / 3]) continue;
    const c = [corner(i), corner(i + 1), corner(i + 2)], [a, b, d] = c.map(turn), u = b.map((x, k) => x - a[k]), v = d.map((x, k) => x - a[k]), flat = (u[1] * v[0] - u[0] * v[1]) / 2;
    if (flat > 0 && Math.max(a[2], b[2], d[2]) >= low + 0.05 && flat > 0.71 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], 2 * flat) / 2) out.push({ at: [0, 1, 2].map((k) => (c[0][k] + c[1][k] + c[2][k]) / 3), area: flat });
  }
  return out.sort((a, b) => b.area - a.area);
}

/** Prefers little overhang, then a broad base, then a low part. `fits` can rule sides out, and overhang in `holes` doesn't count. */
export function bestSide(bodies: Indexed[], fits: (size: number[]) => boolean = () => true, holes: Box[] = []): Side { const { score: _, ...best } = ranked(bodies, fits, holes, slanted(bodies))[0]; return best; }
function ranked(bodies: Indexed[], fits: (size: number[]) => boolean, holes: Box[], more: typeof SIDES): (Side & { score: number })[] {
  const skips = bodies.map((b) => holes.length ? within(b, holes) : undefined);
  const all = [...SIDES, ...more].map(({ name, matrix: m }): Side & { score: number } => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const at = (p: Float32Array, v: number, r: number) => m[r * 3] * p[v * 3] + m[r * 3 + 1] * p[v * 3 + 1] + m[r * 3 + 2] * p[v * 3 + 2];
    for (const { points } of bodies) for (let v = 0; v < points.length / 3; v++) for (let k = 0; k < 3; k++) { const c = at(points, v, k); if (c < min[k]) min[k] = c; if (c > max[k]) max[k] = c; }
    let contact = 0, overhang = 0;
    for (const [n, { points: p, triangles: t }] of bodies.entries()) for (let i = 0; i < t.length; i += 3) {
      if (skips[n]?.[i / 3]) continue;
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
  return all;
}

/** Degrees about X, then Y, then Z that turn the same way as a matrix by rows. */
export function anglesOf(m: number[]): number[] {
  const y = Math.asin(Math.max(-1, Math.min(1, -m[6]))), [x, z] = Math.abs(m[6]) > 0.99999 ? [Math.atan2(-m[5], m[4]), 0] : [Math.atan2(m[7], m[8]), Math.atan2(m[3], m[0])];
  return [x, y, z].map((a) => Math.round(a * 180 / Math.PI * 100) / 100 + 0);
}
/** How to turn a part that lies badly in its file so that it prints well, or nothing if it is fine as it is.
 *  Like Tweaker-3, it looks for a side with a broad base and little hanging in the air. It also tries narrow flat rims, such as those of a lid. */
export function lieWell(bodies: Indexed[]): number[] | undefined {
  const floor = (s: Side) => s.size[0] * s.size[1], barely = (s: Side) => s.contact < 0.02 * floor(s);
  // A side that hardly touches the plate falls over, however little of it hangs.
  const all = ranked(bodies, () => true, [], slanted(bodies, 0.002, 32)).map((s) => ({ ...s, score: s.score + (barely(s) ? 3 * floor(s) : 0) })).sort((a, b) => a.score - b.score), now = all.find((s) => s.matrix === SIDES[0].matrix)!, best = all[0];
  // Who made the file mostly knew which way up it goes. Only one that stands on next to nothing, or hangs over far more than it has to, is turned.
  const shaky = barely(now) && best.contact > 3 * now.contact + 5, hangs = now.overhang > 2 * best.overhang && now.overhang - best.overhang > 0.3 * floor(now);
  if (best === now || !(shaky || hangs) || barely(best) || now.score - best.score < 100) return;
  return anglesOf(best.matrix);
}
