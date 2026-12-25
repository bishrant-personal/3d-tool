import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { run } from "./orca.ts";
import { decimate, flatten, isWatertight, weld, type Indexed } from "./solid.ts";

/** Nine coordinates per triangle, mm. */
export function parseStl(b: Buffer): Float32Array {
  let n = b.length >= 84 ? b.readUInt32LE(80) : 0;
  const whole = (b.length - 84) / 50, text = /^\s*(facet\s+normal|vertex)\s/im.test(b.toString("latin1", 0, 4096));
  if (n !== whole && whole > 0 && !text) {
    // Some programs leave the count empty or wrong, or fill the file up at the end. The length of the file decides, as in the slicers.
    if (n > whole && n < 1e8) throw new Error(`This STL file is cut short: it says it has ${n} triangles, and only ${Math.floor(whole)} are there. Download or export it again.`);
    if (Number.isInteger(whole)) { n = whole; while (n && b.subarray(34 + n * 50, 84 + n * 50).every((x) => !x)) n--; }
  }
  if (n && b.length >= 84 + n * 50 && (b.length - 84) % 50 === 0 && !(text && n !== whole)) {
    const out = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) out[t * 9 + k] = b.readFloatLE(84 + t * 50 + 12 + k * 4);
    if (!out.every(Number.isFinite)) throw new Error("This STL file is damaged: it has corners that are nowhere");
    return out;
  }
  const v: number[] = [];
  for (const m of b.toString("latin1").matchAll(/^\s*vertex\s+(\S+)\s+(\S+)\s+(\S+)/gm)) v.push(+m[1], +m[2], +m[3]);
  if (!v.length || v.length % 9 || !v.every(Number.isFinite)) throw new Error("This STL file is damaged or empty");
  return Float32Array.from(v);
}

export type Mesh = { /** Separate solids in the file, largest first. */ bodies: Indexed[]; triangles: number; min: number[]; size: number[]; volume: number; watertight: boolean; /** How many of the bodies belong to each object, when a 3MF has several. */ objects?: number[] };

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
  return about(bodies);
}
function about(bodies: Indexed[]): Mesh {
  if (!bodies.some((b) => b.triangles.length)) throw new Error("This model has no surfaces");
  const { min, max } = extent(bodies);
  return { bodies, triangles: bodies.reduce((n, b) => n + b.triangles.length / 3, 0), min, size: max.map((m, k) => m - min[k]), volume: bodies.reduce((v, b) => v + Math.abs(signedVolume(b)), 0), watertight: bodies.every(isWatertight) };
}
/** Several objects of one file, each where the file puts it. */
export function together(objects: Indexed[][]): Mesh {
  if (objects.reduce((n, o) => n + o.length, 0) > MOST_BODIES) objects = objects.map((o) => [merge(o)]);
  // What stands alone goes down to the plate, as the slicer does it. What lies on another object stays there.
  const boxes = objects.map(extent), low = Math.min(...boxes.map((b) => b.min[2]));
  objects.forEach((o, i) => {
    const a = boxes[i];
    if (a.min[2] > low && !boxes.some((b, j) => j !== i && [0, 1].every((k) => a.min[k] < b.max[k] && b.min[k] < a.max[k]))) for (const { points } of o) for (let v = 2; v < points.length; v += 3) points[v] -= a.min[2] - low;
  });
  // Slicers keep each plate of a project far from the next. That gap means nothing here.
  for (const k of [0, 1]) {
    let end = -Infinity, back = 0;
    for (const { o, min, max } of objects.map((o) => ({ o, ...extent(o) })).sort((a, b) => a.min[k] - b.min[k])) {
      if (end > -Infinity && min[k] - end > 50) back += min[k] - end - 10;
      end = Math.max(end, max[k]);
      if (back) for (const { points } of o) for (let i = k; i < points.length; i += 3) points[i] -= back;
    }
  }
  return { ...about(objects.flat()), objects: objects.map((o) => o.length) };
}
/** The bodies of each separate object. */
export function objectsOf(m: Pick<Mesh, "bodies" | "objects">): Indexed[][] {
  let from = 0;
  return m.objects ? m.objects.map((n) => m.bodies.slice(from, from += n)) : [m.bodies];
}
/** Whether a 3MF has colours painted on it, which only OrcaSlicer itself can read. */
export function painted(path: string): boolean {
  if (!/\.3mf$/i.test(path)) return false;
  const b = readFileSync(path);
  for (let at = b.length - 22; at >= 0 && at > b.length - 66_000; at--) if (b.readUInt32LE(at) === 0x06054b50) {
    for (let p = b.readUInt32LE(at + 16), n = b.readUInt16LE(at + 10); n--; p += 46 + b.readUInt16LE(p + 28) + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32)) {
      if (!/\.model$/i.test(b.toString("utf8", p + 46, p + 46 + b.readUInt16LE(p + 28)))) continue;
      const o = b.readUInt32LE(p + 42), from = o + 30 + b.readUInt16LE(o + 26) + b.readUInt16LE(o + 28), data = b.subarray(from, from + b.readUInt32LE(p + 20)), x = b.readUInt16LE(p + 10) === 8 ? inflateRawSync(data) : data;
      if (x.includes("paint_color=") || x.includes("mmu_segmentation=")) return true;
    }
    break;
  }
  return false;
}
/** OrcaSlicer on Windows can't open a path of 260 characters or more, so it gets a copy. */
export function reachable(path: string, dir: string): string {
  if (process.platform !== "win32" || path.length < 260) return path;
  const near = join(dir, `model${extname(path)}`);
  copyFileSync(path, near);
  return near;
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
    // It writes a file for each object, and would move them apart if it arranged them.
    const { code } = await run(["--arrange", "0", "--outputdir", dir, "--export-stl", reachable(path, dir)], dir, 300_000, false);
    const order = new Intl.Collator("en", { numeric: true }), stls = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.stl$/i.test(f)).sort(order.compare).map((f) => parseStl(readFileSync(join(dir, f))));
    if (code !== 0 || !stls.length) throw new Error(`OrcaSlicer could not read ${path}`);
    return stls.length === 1 ? measure(stls[0]) : together(stls.map((p) => shells(weld(p))));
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
