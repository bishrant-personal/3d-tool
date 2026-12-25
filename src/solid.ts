// Indexed meshes and solid geometry. Everything here is meant to stay quick at millions of triangles.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { ManifoldToplevel, Manifold } from "manifold-3d/manifold.js";

export type Indexed = { points: Float32Array; triangles: Uint32Array };

/** Joins corners at exactly the same place, and drops triangles that collapse. */
export function weld(positions: Float32Array): Indexed {
  const corners = positions.length / 3;
  let bits = 1; while (1 << bits < corners) bits++;
  const mask = (1 << bits) - 1, table = new Int32Array(1 << bits).fill(-1);
  const p = new Float32Array(positions.length);
  for (let i = 0; i < p.length; i++) p[i] = positions[i] + 0; // -0 and 0 are the same place
  const raw = new Int32Array(p.buffer), points = new Float32Array(p.length), ids = new Uint32Array(corners);
  let n = 0;
  for (let c = 0; c < corners; c++) {
    const a = raw[c * 3], b = raw[c * 3 + 1], d = raw[c * 3 + 2];
    let h = Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77) ^ Math.imul(d, 0xc2b2ae3d);
    h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = (h ^ h >>> 13) & mask;
    for (; ; h = (h + 1) & mask) {
      const v = table[h];
      if (v < 0) { table[h] = n; points.set(p.subarray(c * 3, c * 3 + 3), n * 3); ids[c] = n++; break; }
      if (points[v * 3] === p[c * 3] && points[v * 3 + 1] === p[c * 3 + 1] && points[v * 3 + 2] === p[c * 3 + 2]) { ids[c] = v; break; }
    }
  }
  let o = 0;
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i], b = ids[i + 1], c = ids[i + 2];
    if (a !== b && b !== c && c !== a) { ids[o++] = a; ids[o++] = b; ids[o++] = c; }
  }
  return { points: points.slice(0, n * 3), triangles: ids.slice(0, o) };
}

/** True when every edge is used as often in one direction as in the other. */
export function isWatertight({ points, triangles }: Indexed): boolean {
  const n = points.length / 3;
  let bits = 4; while (1 << bits < triangles.length) bits++;
  const mask = (1 << bits) - 1, keys = new Float64Array(1 << bits).fill(-1), sum = new Int8Array(1 << bits);
  for (let i = 0; i < triangles.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = triangles[i + k], b = triangles[i + (k + 1) % 3], lo = a < b ? a : b, hi = a < b ? b : a, key = lo * n + hi;
    let h = Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi, 0x85ebca77);
    h = (h ^ h >>> 15) & mask;
    while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) & mask;
    keys[h] = key; sum[h] += a < b ? 1 : -1;
  }
  return triangles.length > 0 && sum.every((x) => x === 0);
}

/** A lighter copy for the 3D view only: corners in the same small cell become one. */
export function decimate(m: Indexed, min: number[], size: number[], budget: number): Indexed {
  if (m.triangles.length / 3 <= budget) return m;
  let cells = Math.sqrt(budget) * 0.8;
  for (; ; cells *= 0.85) {
    const step = Math.max(...size) / cells, nx = Math.floor(size[0] / step) + 1, ny = Math.floor(size[1] / step) + 1;
    const at = new Map<number, number>(), of = new Uint32Array(m.points.length / 3), sums: number[] = [];
    for (let v = 0; v < of.length; v++) {
      const x = m.points[v * 3], y = m.points[v * 3 + 1], z = m.points[v * 3 + 2];
      const key = Math.floor((x - min[0]) / step) + nx * (Math.floor((y - min[1]) / step) + ny * Math.floor((z - min[2]) / step));
      let c = at.get(key);
      if (c === undefined) { at.set(key, c = at.size); sums.push(0, 0, 0, 0); }
      sums[c * 4] += x; sums[c * 4 + 1] += y; sums[c * 4 + 2] += z; sums[c * 4 + 3]++;
      of[v] = c;
    }
    const triangles: number[] = [];
    for (let i = 0; i < m.triangles.length; i += 3) {
      const a = of[m.triangles[i]], b = of[m.triangles[i + 1]], c = of[m.triangles[i + 2]];
      if (a !== b && b !== c && c !== a) triangles.push(a, b, c);
    }
    if (triangles.length / 3 > budget) continue;
    const points = new Float32Array(at.size * 3);
    for (let c = 0; c < at.size; c++) for (let k = 0; k < 3; k++) points[c * 3 + k] = sums[c * 4 + k] / sums[c * 4 + 3];
    return { points, triangles: Uint32Array.from(triangles) };
  }
}

/** Three corners per triangle, as STL and the viewer want. */
export function flatten({ points, triangles }: Indexed): Float32Array {
  const out = new Float32Array(triangles.length * 3);
  for (let i = 0; i < triangles.length; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = points[triangles[i] * 3 + k];
  return out;
}

/** Slicers take an STL for text unless one of the 128 bytes after its 80 byte title is over 127, and whole-millimetre parts may have none there. A first normal of -0 always gives one. */
export const markBinary = (stl: Buffer): Buffer => { if (stl.length > 84) stl.writeFloatLE(-0, 84); return stl; };
export function toStl(p: Float32Array): Buffer {
  const n = p.length / 9, b = Buffer.alloc(84 + n * 50);
  b.writeUInt32LE(n, 80); markBinary(b);
  for (let t = 0, o = 84; t < n; t++, o += 50) for (let k = 0; k < 9; k++) b.writeFloatLE(p[t * 9 + k], o + 12 + k * 4);
  return b;
}

let loaded: Promise<ManifoldToplevel> | undefined;
export function geometry(): Promise<ManifoldToplevel> {
  return loaded ??= (async () => {
    // In a build the library sits beside the server.
    const beside = join(import.meta.dirname, "manifold", "manifold.js");
    const { default: load } = await import(existsSync(beside) ? pathToFileURL(beside).href : "manifold-3d/manifold.js") as { default: () => Promise<ManifoldToplevel> };
    const m = await load();
    m.setup();
    return m;
  })();
}

export async function toSolid(bodies: Indexed[]): Promise<Manifold> {
  const g = await geometry();
  const one = (m: Indexed) => new g.Manifold(new g.Mesh({ numProp: 3, vertProperties: m.points, triVerts: m.triangles }));
  try { return bodies.length === 1 ? one(bodies[0]) : g.Manifold.union(bodies.map(one)); }
  catch { throw new Error("This model isn't a clean solid: it has holes, or surfaces that meet along an edge. Repair it first (in OrcaSlicer: right-click, Fix Model), or export it again from the design tool."); }
}
export function fromSolid(s: Manifold): Indexed {
  const { numProp, vertProperties, triVerts } = s.getMesh();
  if (numProp === 3) return { points: vertProperties, triangles: triVerts };
  const points = new Float32Array(vertProperties.length / numProp * 3);
  for (let i = 0; i < points.length / 3; i++) for (let k = 0; k < 3; k++) points[i * 3 + k] = vertProperties[i * numProp + k];
  return { points, triangles: triVerts };
}
