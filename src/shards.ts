// Cuts a closed surface along planes and closes every cut, so that each piece is a solid of its own.
import { Earcut } from "three/src/extras/Earcut.js";
import type { V3 } from "./play.ts";

export type Crack = { at: V3; way: V3 };
/** One closed solid out of the cutting. `mask` says on which side of each crack it lies. */
export type Chunk = { mask: number; shell: number; /** nine per triangle */ points: number[] };
type Poly = { p: number[]; mask: number };
const key = (p: ArrayLike<number>, o: number) => `${Math.fround(p[o])},${Math.fround(p[o + 1])},${Math.fround(p[o + 2])}`;
const before = (p: number[], a: number, b: number) => p[a] !== p[b] ? p[a] < p[b] : p[a + 1] !== p[b + 1] ? p[a + 1] < p[b + 1] : p[a + 2] < p[b + 2];

/** Fills the loops that a cut leaves, seen from where `way` points. Points that lie on a straight edge are kept, or the neighbours wouldn't meet. */
function fill(segments: number[][], { at, way }: Crack): number[][] {
  const next = new Map<string, { p: number[]; to: string }[]>(), u: V3 = Math.abs(way[0]) < 0.6 ? [0, way[2], -way[1]] : [-way[2], 0, way[0]], l = Math.hypot(...u); for (let k = 0; k < 3; k++) u[k] /= l;
  const v = [way[1] * u[2] - way[2] * u[1], way[2] * u[0] - way[0] * u[2], way[0] * u[1] - way[1] * u[0]];
  for (const s of segments) { const a = key(s, 0), b = key(s, 3); if (a === b) continue; const back = next.get(b), i = back ? back.findIndex((x) => x.to === a) : -1; if (i >= 0) { back!.splice(i, 1); continue; } const list = next.get(a); list ? list.push({ p: s.slice(0, 3), to: b }) : next.set(a, [{ p: s.slice(0, 3), to: b }]); }
  const loops: { p: number[][]; flat: number[][]; area: number }[] = [];
  for (const start of next.keys()) while (next.get(start)?.length) {
    // Where a loop crosses itself, what is inside the crossing becomes a loop of its own.
    const walk: number[][] = [], names: string[] = []; let now = start;
    for (;;) {
      const out = next.get(now)?.pop(); if (!out) break;
      walk.push(out.p); names.push(now); now = out.to; const i = names.lastIndexOf(now); if (i < 0) continue;
      const p = walk.splice(i); names.splice(i); if (p.length < 3) continue;
      const flat = p.map((q) => [0, 1].map((k) => [0, 1, 2].reduce((s, j) => s + (q[j] - at[j]) * (k ? v : u)[j], 0))); let area = 0; flat.forEach((a, k) => { const b = flat[(k + 1) % flat.length]; area += (a[0] * b[1] - b[0] * a[1]) / 2; }); loops.push({ p, flat, area });
      if (!walk.length) break;
    }
  }
  const within = (q: number[], l: number[][]) => { let odd = false; for (let i = 0, j = l.length - 1; i < l.length; j = i++) if (l[i][1] > q[1] !== l[j][1] > q[1] && q[0] < (l[j][0] - l[i][0]) * (q[1] - l[i][1]) / (l[j][1] - l[i][1]) + l[i][0]) odd = !odd; return odd; };
  const outer = loops.filter((x) => x.area > 0).sort((a, b) => a.area - b.area), holes = new Map(outer.map((x) => [x, [] as typeof loops])), out: number[][] = [];
  for (const x of loops) if (x.area <= 0) { const q = x.flat[0], home = outer.find((o) => within([(q[0] + x.flat[1][0]) / 2, (q[1] + x.flat[1][1]) / 2], o.flat)); if (home) holes.get(home)!.push(x); }
  for (const [x, inner] of holes) {
    const rings = [x, ...inner], all = rings.flatMap((r) => r.p), starts: number[] = []; let n = 0; for (const r of rings) { starts.push(n); n += r.p.length; }
    const after = (i: number) => { let r = starts.length - 1; while (starts[r] > i) r--; return i + 1 === (starts[r + 1] ?? n) ? starts[r] : i + 1; }, tri = Earcut.triangulate(rings.flatMap((r) => r.flat.flat()), starts.slice(1)), edges = new Set<number>();
    // They all turn the same way, and a sliver has no way of its own to tell it by.
    const flat = rings.flatMap((r) => r.flat); let turn = 0; for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [flat[tri[i]], flat[tri[i + 1]], flat[tri[i + 2]]]; turn += (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); }
    if (turn < 0) tri.reverse();
    for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) edges.add(tri[i + k] * n + tri[i + (k + 1) % 3]);
    // Points on a straight edge are left out by it, and sometimes a corner. What is still open is closed with slivers, so that every edge has its neighbour.
    const need = new Map<number, number[]>(), want = (a: number, b: number) => { const l = need.get(a); l ? l.push(b) : need.set(a, [b]); };
    for (let a = 0; a < n; a++) if (!edges.has(a * n + after(a))) want(a, after(a));
    for (const e of edges) { const a = Math.floor(e / n), b = e % n; if (after(a) !== b && !edges.has(b * n + a)) want(b, a); }
    for (const start of need.keys()) while (need.get(start)?.length) { const loop: number[] = []; for (let q: number | undefined = start; q !== undefined && loop.length <= 2 * n; q = need.get(q)?.pop()) { if (q === start && loop.length) break; loop.push(q); } for (let k = 1; k + 1 < loop.length; k++) tri.push(loop[0], loop[k], loop[k + 1]); }
    for (let i = 0; i < tri.length; i += 3) out.push([...all[tri[i]], ...all[tri[i + 1]], ...all[tri[i + 2]]]);
  }
  return out;
}

/** Cuts one shell and gives back its closed parts. */
export function cut(skin: ArrayLike<number>, from: number, to: number, shell: number, cracks: Crack[]): Chunk[] {
  let polys: Poly[] = []; for (let o = from; o < to; o += 9) polys.push({ p: Array.from({ length: 9 }, (_, i) => skin[o + i]), mask: 0 });
  cracks.forEach((c, i) => {
    const kept: Poly[] = [], open = new Map<number, number[][]>(), side = (p: number[], k: number) => (p[k] - c.at[0]) * c.way[0] + (p[k + 1] - c.at[1]) * c.way[1] + (p[k + 2] - c.at[2]) * c.way[2];
    for (const { p, mask } of polys) {
      const d: number[] = []; let high = 0; for (let k = 0; k < p.length; k += 3) { const v = side(p, k); d.push(v); if (v > 0) high++; }
      if (!high) { kept.push({ p, mask }); continue; } if (high === d.length) { kept.push({ p, mask: mask | 1 << i }); continue; }
      const under: number[] = [], over: number[] = []; let leaves: number[] | undefined, comes: number[] | undefined;
      for (let k = 0; k < d.length; k++) {
        const n = (k + 1) % d.length; (d[k] <= 0 ? under : over).push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); if (d[k] <= 0 === d[n] <= 0) continue;
        // Worked out from the same end for both triangles on an edge, so that they get the very same point.
        const [a, b] = before(p, k * 3, n * 3) ? [k, n] : [n, k], q = d[a] / (d[a] - d[b]), x = [0, 1, 2].map((j) => Math.fround(p[a * 3 + j] + (p[b * 3 + j] - p[a * 3 + j]) * q)); under.push(...x); over.push(...x); if (d[k] <= 0) leaves = x; else comes = x;
      }
      kept.push({ p: under, mask }, { p: over, mask: mask | 1 << i });
      if (leaves && comes) { const l = open.get(mask), s = [...comes, ...leaves]; l ? l.push(s) : open.set(mask, [s]); }
    }
    for (const [mask, segments] of open) for (const p of fill(segments, c)) kept.push({ p, mask }, { p: [...p.slice(0, 3), ...p.slice(6, 9), ...p.slice(3, 6)], mask: mask | 1 << i });
    polys = kept;
  });
  // What hangs together is one solid.
  const masks = new Map<number, number[]>(); for (const { p, mask } of polys) { let l = masks.get(mask); if (!l) masks.set(mask, l = []); for (let k = 3; k + 5 < p.length; k += 3) { const t = [p[0], p[1], p[2], p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4], p[k + 5]]; if (key(t, 0) !== key(t, 3) && key(t, 3) !== key(t, 6) && key(t, 6) !== key(t, 0)) for (const v of t) l.push(v); } }
  return [...masks].flatMap(([mask, points]) => {
    const n = points.length / 9, up = Int32Array.from({ length: n }, (_, i) => i), root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, seen = new Map<string, number>();
    if (cracks.length) for (let t = 0; t < n; t++) for (let k = 0; k < 9; k += 3) { const id = key(points, t * 9 + k), was = seen.get(id); if (was === undefined) seen.set(id, t); else up[root(t)] = root(was); }
    const by = new Map<number, number[]>(); for (let t = 0; t < n; t++) { const r = cracks.length ? root(t) : 0; let l = by.get(r); if (!l) by.set(r, l = []); for (let k = 0; k < 9; k++) l.push(points[t * 9 + k]); }
    return [...by.values()].map((p) => ({ mask, shell, points: p }));
  });
}
