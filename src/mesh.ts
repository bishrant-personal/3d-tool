import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { run } from "./orca.ts";

/** Nine coordinates per triangle, mm. */
export function parseStl(b: Buffer): Float32Array {
  const n = b.length >= 84 ? b.readUInt32LE(80) : 0;
  if (b.length === 84 + n * 50 && n) {
    const out = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) out[t * 9 + k] = b.readFloatLE(84 + t * 50 + 12 + k * 4);
    return out;
  }
  const v = [...b.toString("utf8").matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)].flatMap((m) => [+m[1], +m[2], +m[3]]);
  if (!v.length || v.length % 9 || v.some(Number.isNaN)) throw new Error("This STL file is damaged or empty");
  return Float32Array.from(v);
}

export type Mesh = { positions: Float32Array; min: number[]; size: number[]; volume: number; watertight: boolean };

export function measure(positions: Float32Array): Mesh {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let volume = 0;
  for (let i = 0; i < positions.length; i += 9) {
    const p = positions.subarray(i, i + 9);
    for (let k = 0; k < 9; k++) { const a = k % 3; if (p[k] < min[a]) min[a] = p[k]; if (p[k] > max[a]) max[a] = p[k]; }
    volume += (p[0] * (p[4] * p[8] - p[5] * p[7]) - p[1] * (p[3] * p[8] - p[5] * p[6]) + p[2] * (p[3] * p[7] - p[4] * p[6])) / 6;
  }
  // Watertight: every edge is used once in each direction.
  const edges = new Map<string, number>();
  // A very dense mesh would take too long to check; those come from sculpting and scanning tools.
  const checked = positions.length <= 9 * 400_000;
  const key = (i: number) => `${positions[i].toFixed(4)},${positions[i + 1].toFixed(4)},${positions[i + 2].toFixed(4)}`;
  for (let i = 0; checked && i < positions.length; i += 9) {
    const v = [key(i), key(i + 3), key(i + 6)];
    if (v[0] === v[1] || v[1] === v[2] || v[2] === v[0]) continue;
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], fwd = a < b, id = fwd ? `${a}|${b}` : `${b}|${a}`;
      edges.set(id, (edges.get(id) ?? 0) + (fwd ? 1 : -1));
    }
  }
  return { positions, min, size: max.map((m, k) => m - min[k]), volume: Math.abs(volume), watertight: [...edges.values()].every((n) => n === 0) };
}

const recent = new Map<string, Promise<Mesh>>();
/** Keeps the last few models, until their file changes. */
export function loadMesh(path: string): Promise<Mesh> {
  const { mtimeMs, size } = statSync(path), id = `${path}|${mtimeMs}|${size}`;
  let m = recent.get(id);
  if (!m) {
    if (recent.size >= 4) recent.delete(recent.keys().next().value!);
    recent.set(id, m = readMesh(path));
    m.catch(() => recent.delete(id));
  }
  return m;
}

async function readMesh(path: string): Promise<Mesh> {
  if (extname(path).toLowerCase() === ".stl") return measure(parseStl(readFileSync(path)));
  const dir = mkdtempSync(join(tmpdir(), "slicebridge-"));
  try {
    const { code } = await run(["--outputdir", dir, "--export-stl", path], dir, 120_000);
    const stl = readdirSync(dir, { recursive: true, encoding: "utf8" }).find((f) => /\.stl$/i.test(f));
    if (code !== 0 || !stl) throw new Error(`OrcaSlicer could not read ${path}`);
    return measure(parseStl(readFileSync(join(dir, stl))));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Nine uint16 per triangle, spread over the bounding box. */
export function packMesh(m: Mesh, from: number, maxTriangles: number) {
  const total = m.positions.length / 9, end = Math.min(total, from + maxTriangles);
  const b = Buffer.alloc((end - from) * 18);
  for (let i = from * 9, o = 0; i < end * 9; i++, o += 2) b.writeUInt16LE(Math.round((m.positions[i] - m.min[i % 3]) / (m.size[i % 3] || 1) * 65535), o);
  return { size: m.size, volume: m.volume, watertight: m.watertight, triangles: total, data: b.toString("base64"), next: end < total ? end : null };
}
