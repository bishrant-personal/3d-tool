// Where things stand on the plate. Used by the panel and by both slicers, so what is shown is what gets sliced.

/** One object on the plate. `at` is its middle, in mm from the middle of the plate. */
export type Place = { at?: number[]; rotate?: number[]; scale?: number };

const WAYS = Array.from({ length: 32 }, (_, i) => [Math.cos(i * Math.PI / 16), Math.sin(i * Math.PI / 16)]);
/** The outline seen from above, as the outermost point in each of 32 directions. `m` turns and scales the points first, by rows. */
export function footprint(sets: ArrayLike<number>[], m?: number[]): number[][] {
  const far = WAYS.map(() => -Infinity), at = WAYS.map(() => [0, 0]);
  for (const p of sets) for (let i = 0; i < p.length; i += 3) {
    const x = m ? m[0] * p[i] + m[1] * p[i + 1] + m[2] * p[i + 2] : p[i], y = m ? m[3] * p[i] + m[4] * p[i + 1] + m[5] * p[i + 2] : p[i + 1];
    for (let k = 0; k < 32; k++) { const d = WAYS[k][0] * x + WAYS[k][1] * y; if (d > far[k]) { far[k] = d; at[k] = [x, y]; } }
  }
  return at.filter((p, i) => { const q = at[(i + 31) % 32]; return p[0] !== q[0] || p[1] !== q[1]; });
}
/** Whether two outlines come within `gap` of each other. */
export function overlap(a: number[][], b: number[][], [bx, by]: number[], gap = 0): boolean {
  for (const [p, q] of [[a, b], [b, a]]) for (let i = 0; i < p.length; i++) {
    const [x, y] = p[i], [x2, y2] = p[(i + 1) % p.length], nx = y2 - y, ny = x - x2, n = Math.hypot(nx, ny);
    if (!n) continue;
    const span = (s: number[][]) => { let low = Infinity, high = -Infinity; for (const [u, v] of s) { const d = (u * nx + v * ny) / n; low = Math.min(low, d); high = Math.max(high, d); } return [low, high]; };
    const [a0, a1] = span(a), [b0, b1] = span(b), by_ = (bx * nx + by * ny) / n;
    if (b0 + by_ >= a1 + gap || a0 >= b1 + by_ + gap) return false;
  }
  return true;
}
/** Rows of parts, centred on the plate, or undefined if they don't fit. */
export function arrange(items: { i: number; w: number; d: number }[], width: number, depth: number, gap: number) {
  const rows: { items: typeof items; w: number; d: number }[] = [];
  for (const it of [...items].sort((a, b) => b.d - a.d)) {
    if (it.w > width || it.d > depth) return;
    const row = rows.find((r) => r.w + gap + it.w <= width);
    if (row) { row.items.push(it); row.w += gap + it.w; } else rows.push({ items: [it], w: it.w, d: it.d });
  }
  const total = rows.reduce((n, r) => n + r.d, 0) + gap * (rows.length - 1), wide = Math.max(...rows.map((r) => r.w));
  if (total > depth) return;
  let y = -total / 2;
  return rows.flatMap((r) => { let x = -wide / 2; const out = r.items.map((it) => { const at = { i: it.i, x: x + it.w / 2, y: y + it.d / 2 }; x += it.w + gap; return at; }); y += r.d + gap; return out; });
}

/** Objects of one model that are turned and scaled alike. */
export type Group = { rotate: number[]; scale: number; count: number; at: number[][] };
export function groupsOf(x: { places?: Place[]; copies?: number; rotate?: number[]; scale?: number }): Group[] {
  if (!x.places?.length) return [{ rotate: x.rotate ?? [0, 0, 0], scale: x.scale ?? 1, count: x.copies ?? 1, at: [] }];
  const out = new Map<string, Group>();
  for (const p of x.places) {
    const rotate = p.rotate ?? x.rotate ?? [0, 0, 0], scale = p.scale ?? x.scale ?? 1, key = JSON.stringify([rotate, scale]);
    const g = out.get(key) ?? { rotate, scale, count: 0, at: [] };
    g.count++; if (p.at) g.at.push(p.at);
    out.set(key, g);
  }
  return [...out.values()];
}
/** Positions only count when every object has one. Otherwise the plate is arranged. */
export const allPlaced = (groups: Group[]) => groups.every((g) => g.at.length === g.count);
/** Whether a plate is a circle: its outline leaves out much of the square around it. */
export function isRound(area: number[][]): boolean {
  if (area.length < 6) return false;
  const [w, d] = [0, 1].map((k) => { const p = area.map((q) => q[k]); return Math.max(...p) - Math.min(...p); });
  return Math.abs(area.reduce((sum, [x, y], i) => { const [u, v] = area[(i + 1) % area.length]; return sum + x * v - u * y; }, 0)) / 2 < 0.85 * w * d;
}
/** Refuses what hangs over the edge, also of a round plate, and says how many pairs overlap. */
export function checkPlate(things: { name: string; size: number[]; outline: number[][]; at: number[] }[], width: number, depth: number, round = false): number {
  for (const t of things) if (round ? t.outline.some(([x, y]) => Math.hypot(x + t.at[0], y + t.at[1]) > Math.min(width, depth) / 2 + 0.05) : Math.abs(t.at[0]) + t.size[0] / 2 > width / 2 + 0.05 || Math.abs(t.at[1]) + t.size[1] / 2 > depth / 2 + 0.05) throw new Error(`${t.name} hangs over the edge of the plate. Move it back, or arrange the plate again.`);
  let n = 0;
  things.forEach((a, i) => { for (const b of things.slice(i + 1)) if (overlap(a.outline, b.outline, [b.at[0] - a.at[0], b.at[1] - a.at[1]])) n++; });
  return n;
}
export const overlapped = (n: number) => `${n === 1 ? "Two objects overlap" : `${n} pairs of objects overlap`} on the plate`;
