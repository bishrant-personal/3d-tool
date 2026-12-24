import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { run } from "./orca.ts";
import { decimate, flatten, isWatertight, weld, type Indexed } from "./solid.ts";

/** Nine coordinates per triangle, mm. */
export function parseStl(b: Buffer): Float32Array {
  const n = b.length >= 84 ? b.readUInt32LE(80) : 0;
  if (b.length === 84 + n * 50 && n) {
    const out = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) out[t * 9 + k] = b.readFloatLE(84 + t * 50 + 12 + k * 4);
    if (!out.every(Number.isFinite)) throw new Error("This STL file is damaged: it has corners that are nowhere");
    return out;
  }
  const v: number[] = [];
  for (const m of b.toString("latin1").matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) v.push(+m[1], +m[2], +m[3]);
  if (!v.length || v.length % 9 || !v.every(Number.isFinite)) throw new Error("This STL file is damaged or empty");
  return Float32Array.from(v);
}

export type Mesh = { /** Separate solids in the file, largest first. */ bodies: Indexed[]; triangles: number; min: number[]; size: number[]; volume: number; watertight: boolean };

function extent(bodies: Indexed[]) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { points } of bodies) for (let i = 0; i < points.length; i++) { const k = i % 3; if (points[i] < min[k]) min[k] = points[i]; if (points[i] > max[k]) max[k] = points[i]; }
  return { min, max };
}
export function signedVolume({ points: p, triangles: t }: Indexed): number {
  let v = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

const MOST_BODIES = 64;
/** Splits a mesh into its connected shells. A cavity stays with the solid around it. */
export function shells(m: Indexed): Indexed[] {
  const parent = Int32Array.from({ length: m.points.length / 3 }, (_, i) => i);
  const root = (i: number) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const t = m.triangles;
  for (let i = 0; i < t.length; i += 3) { const a = root(t[i]); parent[root(t[i + 1])] = a; parent[root(t[i + 2])] = a; }
  const count = new Map<number, number>();
  for (let i = 0; i < t.length; i += 3) { const r = root(t[i]); count.set(r, (count.get(r) ?? 0) + 3); }
  if (count.size === 1 || count.size > MOST_BODIES * 4) return [m];
  const parts = new Map([...count].map(([r, n]) => [r, { triangles: new Uint32Array(n), n: 0 }]));
  for (let i = 0; i < t.length; i += 3) { const p = parts.get(root(t[i]))!; p.triangles[p.n++] = t[i]; p.triangles[p.n++] = t[i + 1]; p.triangles[p.n++] = t[i + 2]; }
  const all = [...parts.values()].map(({ triangles }) => {
    const points = compact({ points: m.points, triangles });
    return { ...points, volume: signedVolume(points), box: extent([points]) };
  });
  const solids = all.filter((s) => s.volume > 0).sort((a, b) => a.volume - b.volume);
  if (!solids.length || solids.length > MOST_BODIES) return [m];
  const extra = new Map<typeof all[number], Indexed[]>();
  for (const s of all) if (s.volume <= 0) {
    const home = solids.find((b) => [0, 1, 2].every((k) => b.box.min[k] <= s.box.min[k] && b.box.max[k] >= s.box.max[k])) ?? solids.at(-1)!;
    extra.set(home, [...extra.get(home) ?? [], s]);
  }
  return solids.reverse().map((s) => merge([s, ...extra.get(s) ?? []]));
}
function compact({ points, triangles }: Indexed): Indexed {
  const to = new Int32Array(points.length / 3).fill(-1), out: number[] = [], t = new Uint32Array(triangles.length);
  for (let i = 0; i < triangles.length; i++) {
    const v = triangles[i];
    if (to[v] < 0) { to[v] = out.length / 3; out.push(points[v * 3], points[v * 3 + 1], points[v * 3 + 2]); }
    t[i] = to[v];
  }
  return { points: Float32Array.from(out), triangles: t };
}
export function merge(parts: Indexed[]): Indexed {
  if (parts.length === 1) return { points: parts[0].points, triangles: parts[0].triangles };
  const points = new Float32Array(parts.reduce((n, p) => n + p.points.length, 0)), triangles = new Uint32Array(parts.reduce((n, p) => n + p.triangles.length, 0));
  let v = 0, t = 0;
  for (const p of parts) { points.set(p.points, v * 3); for (let i = 0; i < p.triangles.length; i++) triangles[t++] = p.triangles[i] + v; v += p.points.length / 3; }
  return { points, triangles };
}

/** `counts` says how many triangles belong to each solid, when the design file knew. */
export function measure(positions: Float32Array, counts?: number[]): Mesh {
  let bodies: Indexed[];
  if (counts && counts.length > 1 && counts.length <= MOST_BODIES) {
    let from = 0;
    bodies = counts.map((n) => weld(positions.subarray(from * 9, (from += n) * 9))).filter((b) => b.triangles.length);
  } else bodies = shells(weld(positions));
  if (!bodies.some((b) => b.triangles.length)) throw new Error("This model has no surfaces");
  const { min, max } = extent(bodies);
  return { bodies, triangles: bodies.reduce((n, b) => n + b.triangles.length / 3, 0), min, size: max.map((m, k) => m - min[k]), volume: bodies.reduce((v, b) => v + Math.abs(signedVolume(b)), 0), watertight: bodies.every(isWatertight) };
}

const recent = new Map<string, Promise<Mesh>>();
/** Keeps the last few models, until their file changes. */
export function loadMesh(path: string): Promise<Mesh> {
  const { mtimeMs, size } = statSync(path), id = `${path}|${mtimeMs}|${size}`;
  let m = recent.get(id);
  if (!m) {
    if (recent.size >= 3) recent.delete(recent.keys().next().value!);
    recent.set(id, m = readMesh(path));
    m.catch(() => recent.delete(id));
  }
  return m;
}

async function readMesh(path: string): Promise<Mesh> {
  const known = `${path}.bodies.json`; // written when a STEP file is converted
  if (extname(path).toLowerCase() === ".stl") return measure(parseStl(readFileSync(path)), existsSync(known) ? JSON.parse(readFileSync(known, "utf8")) : undefined);
  const dir = mkdtempSync(join(tmpdir(), "slicebridge-"));
  try {
    const { code } = await run(["--outputdir", dir, "--export-stl", path], dir, 300_000);
    const stl = readdirSync(dir, { recursive: true, encoding: "utf8" }).find((f) => /\.stl$/i.test(f));
    if (code !== 0 || !stl) throw new Error(`OrcaSlicer could not read ${path}`);
    return measure(parseStl(readFileSync(join(dir, stl))));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Most triangles the 3D view gets. The slicer always gets every one. */
const VIEW_BUDGET = 260_000;
export type View = { min: number[]; size: number[]; /** nine per triangle */ positions: Float32Array; /** triangles in each body */ counts: number[]; simplified: boolean };
const views = new WeakMap<object, View>();
export function viewOf(m: Pick<Mesh, "bodies" | "triangles" | "min" | "size">, budget = VIEW_BUDGET): View {
  let v = views.get(m);
  if (!v) {
    const parts = m.bodies.map((b) => flatten(m.triangles <= budget ? b : decimate(b, extent([b]).min, m.size, Math.max(500, Math.floor(budget * b.triangles.length / 3 / m.triangles)))));
    const positions = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { positions.set(p, o); o += p.length; }
    views.set(m, v = { min: m.min, size: m.size, positions, counts: parts.map((p) => p.length / 9), simplified: m.triangles > budget });
  }
  return v;
}

/** Nine uint16 per triangle, spread over the bounding box. */
export function packView(v: View, from: number, maxTriangles: number) {
  const total = v.positions.length / 9, end = Math.min(total, from + maxTriangles);
  const b = Buffer.alloc((end - from) * 18);
  for (let i = from * 9, o = 0; i < end * 9; i++, o += 2) b.writeUInt16LE(Math.max(0, Math.min(65535, Math.round((v.positions[i] - v.min[i % 3]) / (v.size[i % 3] || 1) * 65535))), o);
  return { data: b.toString("base64"), next: end < total ? end : null };
}

/** Rotation about X, then Y, then Z, then scaling: the order the panel and tools describe. */
export function placement([x, y, z]: number[], scale: number): number[] {
  const [a, b, c] = [x, y, z].map((d) => d * Math.PI / 180);
  const [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  return [cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa, sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa, -sb, cb * sa, cb * ca].map((v) => v * scale);
}
export function transform(b: Indexed, m: number[]): Indexed {
  const p = b.points, out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = m[k * 3] * p[i] + m[k * 3 + 1] * p[i + 1] + m[k * 3 + 2] * p[i + 2];
  return { points: out, triangles: b.triangles };
}
/** Moves bodies together, in place, so they are centred on X and Y and stand on Z = 0. Returns their size. */
export function settle(bodies: Indexed[]): number[] {
  const { min, max } = extent(bodies), by = [-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]];
  for (const { points } of bodies) for (let i = 0; i < points.length; i++) points[i] += by[i % 3];
  return max.map((m, k) => m - min[k]);
}
export { extent };
