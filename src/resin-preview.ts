// Reads the layer pictures in PrusaSlicer's .sl1 archive and traces them for the 3D view.
import { closeSync, openSync, readSync, statSync } from "node:fs";
import { createInflate, inflateRawSync } from "node:zlib";
import { FEATURES, type Layer } from "./gcode.ts";
import type { Voxels } from "./drain.ts";
import type { Indexed } from "./solid.ts";

export type Archive = { names: string[]; read(name: string): Buffer; close(): void };
export function openZip(path: string): Archive {
  const fd = openSync(path, "r"), size = statSync(path).size;
  const at = (from: number, n: number) => { const b = Buffer.allocUnsafe(n); readSync(fd, b, 0, n, from); return b; };
  try {
    const tail = at(Math.max(0, size - 65_557), Math.min(size, 65_557)), end = tail.lastIndexOf("PK\x05\x06", "latin1");
    if (end < 0) throw new Error(`${path} is damaged`);
    const list = at(tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12)), files = new Map<string, { method: number; size: number; from: number }>();
    for (let o = 0; o + 46 <= list.length && list.readUInt32LE(o) === 0x02014b50;) {
      const n = list.readUInt16LE(o + 28);
      files.set(list.toString("utf8", o + 46, o + 46 + n), { method: list.readUInt16LE(o + 10), size: list.readUInt32LE(o + 20), from: list.readUInt32LE(o + 42) });
      o += 46 + n + list.readUInt16LE(o + 30) + list.readUInt16LE(o + 32);
    }
    return {
      names: [...files.keys()], close: () => closeSync(fd),
      read(name) {
        const f = files.get(name);
        if (!f) throw new Error(`${path} has no ${name}`);
        const head = at(f.from, 30), data = at(f.from + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), f.size);
        return f.method ? inflateRawSync(data) : data;
      },
    };
  } catch (e) { closeSync(fd); throw e; }
}
export const layerNames = (z: Archive) => z.names.filter((n) => /^[^/]*\d{5}\.png$/.test(n)).sort();

/** Calls back with each row of an 8-bit grey PNG. Rows are never held together: one 16K layer is 94 MB. */
export function pngRows(png: Buffer, row: (y: number, pixels: Buffer) => void): Promise<void> {
  const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
  if (png.readUInt32BE(24) !== 0x08000000 || png[28]) return Promise.reject(new Error("Unexpected layer picture: not plain 8-bit grey"));
  const data = createInflate({ chunkSize: 1 << 20 });
  let y = 0, rest: Buffer = Buffer.alloc(0), prev: Buffer = Buffer.alloc(width);
  const take = (line: Buffer) => {
    const px = line.subarray(1), filter = line[0];
    if (filter) for (let i = 0; i < width; i++) {
      const a = i ? px[i - 1] : 0, b = prev[i], c = i ? prev[i - 1] : 0;
      if (filter === 1) px[i] += a;
      else if (filter === 2) px[i] += b;
      else if (filter === 3) px[i] += a + b >> 1;
      else { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); px[i] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    }
    row(y++, prev = px);
  };
  return new Promise((resolve, reject) => {
    data.on("data", (d: Buffer) => {
      let o = 0;
      if (rest.length) {
        o = Math.min(d.length, width + 1 - rest.length);
        rest = Buffer.concat([rest, d.subarray(0, o)]);
        if (rest.length <= width) return;
        take(rest);
      }
      for (; o + width < d.length; o += width + 1) take(d.subarray(o, o + width + 1));
      rest = d.subarray(o);
    });
    data.on("error", reject);
    data.on("end", () => y === height ? resolve() : reject(new Error("A layer picture is cut short")));
    for (let o = 8; o + 12 <= png.length;) {
      const n = png.readUInt32BE(o);
      if (png.toString("latin1", o + 4, o + 8) === "IDAT") data.write(png.subarray(o + 8, o + 8 + n));
      o += 12 + n;
    }
    data.end();
  });
}

/** How the screen's pixels lie over the plate. Sizes are along the plate's own X and Y. */
export type Screen = { pixels: number[]; size: number[]; mirror: boolean[]; portrait: boolean };
/** Plate position, in mm, of a pixel's middle: `axis` 0 is the picture's column, 1 its row. */
function onPlate(s: Screen, axis: number): { along: number; at: (i: number) => number; count: number } {
  // Found by slicing a lopsided part every way: rows run from the back of the plate, and portrait pictures are turned a quarter.
  const along = s.portrait ? 1 - axis : axis, count = s.pixels[along], step = s.size[along] / count;
  const flip = axis || s.portrait ? !s.mirror[axis] : s.mirror[0];
  return { along, count, at: (i) => (flip ? count - 1 - i + 0.5 : i + 0.5) * step };
}

/** Part of the plate in square cells. */
export type Grid = { x: number; y: number; cell: number; w: number; h: number };
/** How much of each cell is lit, 0 to 1. */
function reader(s: Screen, g: Grid) {
  const axes = [0, 1].map((axis) => {
    const { along, at, count } = onPlate(s, axis), step = Math.max(1, Math.floor(g.cell / (s.size[along] / count) / 3));
    const pixels: number[] = [], offsets: number[] = [], hits = new Float32Array(along ? g.h : g.w);
    for (let i = step >> 1; i < count; i += step) {
      const c = Math.floor((at(i) - (along ? g.y : g.x)) / g.cell);
      if (c >= 0 && c < hits.length) { pixels.push(i); offsets.push(along ? c * g.w : c); hits[c]++; }
    }
    return { along, pixels: Int32Array.from(pixels), offsets: Int32Array.from(offsets), hits };
  });
  const [cols, rows] = axes, across = cols.along ? rows.hits : cols.hits, up = cols.along ? cols.hits : rows.hits;
  return async (png: Buffer): Promise<Float32Array> => {
    const out = new Float32Array(g.w * g.h);
    let k = 0;
    await pngRows(png, (y, px) => {
      if (rows.pixels[k] !== y) return;
      const base = rows.offsets[k++], at = cols.pixels, to = cols.offsets;
      for (let i = 0; i < at.length; i++) { const v = px[at[i]]; if (v) out[base + to[i]] += v; }
    });
    for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) out[y * g.w + x] /= Math.max(1, across[x] * up[y]) * 255;
    return out;
  };
}

/** Where anything is lit, in mm on the plate: from x, from y, to x, to y. */
export async function litArea(png: Buffer, s: Screen): Promise<number[] | undefined> {
  const [col, row] = [onPlate(s, 0), onPlate(s, 1)];
  let left = Infinity, right = -1, top = -1, bottom = -1;
  await pngRows(png, (y, px) => {
    let a = px.length; // most rows are empty, and reading them eight bytes at a time is much quicker
    if (px.compare(blank(px.length)) !== 0) a = px.findIndex((v) => v > 0);
    if (a >= px.length) return;
    let b = px.length - 1; while (!px[b]) b--;
    if (top < 0) top = y;
    bottom = y; left = Math.min(left, a); right = Math.max(right, b);
  });
  if (top < 0) return;
  const out = [0, 0, 0, 0];
  for (const [axis, i, j] of [[col, left, right], [row, top, bottom]] as const) { const p = [axis.at(i), axis.at(j)].sort((a, b) => a - b); out[axis.along] = p[0]; out[axis.along + 2] = p[1]; }
  return out;
}
let zeros = Buffer.alloc(0);
const blank = (n: number) => zeros.length === n ? zeros : zeros = Buffer.alloc(n);

/** Which cells are inside the model at each height, from the mesh itself. Heights are from the model's lowest point. */
export function sections(parts: Indexed[], heights: number[], g: Grid): Uint8Array[] {
  const cuts: number[][] = heights.map(() => []);
  for (const { points: p, triangles: t } of parts) for (let i = 0; i < t.length; i += 3) {
    const v = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3], lo = Math.min(p[v[0] + 2], p[v[1] + 2], p[v[2] + 2]), hi = Math.max(p[v[0] + 2], p[v[1] + 2], p[v[2] + 2]);
    let a = 0, b = heights.length;
    while (a < b) { const m = a + b >> 1; if (heights[m] < lo) a = m + 1; else b = m; }
    for (; a < heights.length && heights[a] < hi; a++) {
      const z = heights[a], ends = [0, 0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const q = v[k], r = v[(k + 1) % 3], up = p[q + 2] <= z;
        if (up === p[r + 2] <= z) continue;
        const f = (z - p[q + 2]) / (p[r + 2] - p[q + 2]), o = up ? 0 : 2;
        ends[o] = p[q] + f * (p[r] - p[q]); ends[o + 1] = p[q + 1] + f * (p[r + 1] - p[q + 1]);
      }
      cuts[a].push(...ends);
    }
  }
  return cuts.map((lines) => {
    const turns = new Int16Array((g.w + 1) * g.h), out = new Uint8Array(g.w * g.h);
    for (let i = 0; i < lines.length; i += 4) {
      const y1 = (lines[i + 1] - g.y) / g.cell - 0.5, y2 = (lines[i + 3] - g.y) / g.cell - 0.5, x1 = (lines[i] - g.x) / g.cell - 0.5, x2 = (lines[i + 2] - g.x) / g.cell - 0.5;
      const way = y1 < y2 ? 1 : -1, from = Math.max(0, Math.ceil(Math.min(y1, y2))), to = Math.min(g.h, Math.ceil(Math.max(y1, y2)));
      for (let y = from; y < to; y++) turns[y * (g.w + 1) + Math.max(0, Math.min(g.w, Math.ceil(x1 + (y - y1) / (y2 - y1) * (x2 - x1))))] += way;
    }
    for (let y = 0; y < g.h; y++) for (let x = 0, n = 0; x < g.w; x++) { n += turns[y * (g.w + 1) + x]; if (n) out[y * g.w + x] = 1; }
    return out;
  });
}

/** Closed outlines of the lit cells, in cells, as x,y pairs. */
export function outlines(v: Float32Array, w: number, h: number): Float64Array[] {
  // Marching squares between cell middles, with an empty ring around. Edge ids: 2n is the edge right of point n, 2n + 1 the one above it.
  const W = w + 2, next = new Int32Array(W * (h + 2) * 2).fill(-1), starts: number[] = [];
  const at = (x: number, y: number) => x < 1 || y < 1 || x > w || y > h ? 0 : v[(y - 1) * w + x - 1];
  for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
    const code = (a >= 0.5 ? 1 : 0) | (b >= 0.5 ? 2 : 0) | (c >= 0.5 ? 4 : 0) | (d >= 0.5 ? 8 : 0);
    if (!code || code === 15) continue;
    const n = y * W + x, below = 2 * n, right = 2 * (n + 1) + 1, above = 2 * (n + W), left = 2 * n + 1;
    const go = (from: number, to: number) => { next[from] = to; starts.push(from); };
    // Lit cells stay on the left of the line.
    switch (code) {
      case 1: go(below, left); break; case 2: go(right, below); break; case 3: go(right, left); break; case 4: go(above, right); break;
      case 6: go(above, below); break; case 7: go(above, left); break; case 8: go(left, above); break; case 9: go(below, above); break;
      case 11: go(right, above); break; case 12: go(left, right); break; case 13: go(below, right); break; case 14: go(left, below); break;
      default: {
        const joined = (a + b + c + d) / 4 >= 0.5;
        if (code === 5) { go(below, joined ? right : left); go(above, joined ? left : right); }
        else { go(left, joined ? below : above); go(right, joined ? above : below); }
      }
    }
  }
  const out: Float64Array[] = [];
  for (const s of starts) {
    if (next[s] < 0) continue;
    const loop: number[] = [];
    for (let e = s; next[e] >= 0;) {
      const n = e >> 1, x = n % W, y = (n - x) / W, p = at(x, y), q = e & 1 ? at(x, y + 1) : at(x + 1, y), f = (0.5 - p) / (q - p);
      loop.push(e & 1 ? x : x + f, e & 1 ? y + f : y);
      const to = next[e]; next[e] = -1; e = to;
    }
    out.push(thin(loop, 0.3).map((c) => c - 0.5)); // point 1 is the middle of cell 0
  }
  return out;
}
/** Drops points of a closed outline that lie within `by` of the line without them. */
function thin(loop: number[], by: number): Float64Array {
  const n = loop.length / 2, keep = new Uint8Array(n), X = (i: number) => loop[i % n * 2], Y = (i: number) => loop[i % n * 2 + 1];
  let far = 0;
  for (let i = 1, best = 0; i < n; i++) { const d = Math.hypot(X(i) - X(0), Y(i) - Y(0)); if (d > best) { best = d; far = i; } }
  keep[0] = keep[far] = 1;
  const stack = [[0, far], [far, n]];
  for (let s; s = stack.pop();) {
    const [a, b] = s, dx = X(b) - X(a), dy = Y(b) - Y(a), len = Math.hypot(dx, dy);
    let worst = by, m = -1;
    for (let i = a + 1; i < b; i++) { const d = len ? Math.abs(dx * (Y(i) - Y(a)) - dy * (X(i) - X(a))) / len : Math.hypot(X(i) - X(a), Y(i) - Y(a)); if (d > worst) { worst = d; m = i; } }
    if (m >= 0) { keep[m] = 1; stack.push([a, m], [m, b]); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(X(i), Y(i));
  return Float64Array.from(out);
}

const WALL = FEATURES.indexOf("Outer wall"), TOP = FEATURES.indexOf("Top surface"), SUPPORT = FEATURES.indexOf("Support");
const MOST_LAYERS = 250, MOST_CELLS = 800;

export type Preview = { layers: Layer[]; /** for each part, how much of it was found in the pictures, 0 to 1 */ found: number[]; /** the lit part of the plate reaches the screen's edge */ touches: boolean; /** solid cells of about `coarse` mm, if asked for */ voxels?: Voxels };
/** `parts` are where the slicer was told to put each one, on the plate. `lift` is how far their lowest point stands above it. */
export async function preview(sl1: string, screen: Screen, layerHeight: number, parts: Indexed[], lift: number, origin: number[], coarse?: number): Promise<Preview> {
  const zip = openZip(sl1);
  try {
    const names = layerNames(zip), every = Math.ceil(names.length / MOST_LAYERS), wanted: number[] = [];
    for (let i = names.length - 1; i > 0; i -= every) wanted.unshift(i);
    if (wanted[0] !== 0) wanted.unshift(0);
    const boxes = parts.map(({ points: p }) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 2; k++) { b[k] = Math.min(b[k], p[i + k]); b[k + 2] = Math.max(b[k + 2], p[i + k]); } return b; });
    // The first layer holds the feet of the supports, so with the parts it covers everything.
    const base = await litArea(zip.read(names[0]), screen), all = base ? [...boxes, base] : boxes, pixel = screen.size.map((s, k) => s / screen.pixels[k]);
    const from = [0, 1].map((k) => Math.max(0, Math.min(...all.map((b) => b[k])) - 1)), to = [0, 1].map((k) => Math.min(screen.size[k], Math.max(...all.map((b) => b[k + 2])) + 1));
    const cell = Math.max(1.5 * Math.max(...pixel), 0.05, // each cell must hold a pixel's middle, or it would read as empty
      Math.max(to[0] - from[0], to[1] - from[1]) / MOST_CELLS);
    const g: Grid = { x: from[0], y: from[1], cell, w: Math.ceil((to[0] - from[0]) / cell), h: Math.ceil((to[1] - from[1]) / cell) };
    const read = reader(screen, g), heights = wanted.map((i) => (i + 0.5) * layerHeight - lift), solid = sections(parts, heights, g);
    const spans = boxes.map((b) => [Math.max(0, Math.floor((b[0] - g.x) / cell)), Math.max(0, Math.floor((b[1] - g.y) / cell)), Math.min(g.w, Math.ceil((b[2] - g.x) / cell)), Math.min(g.h, Math.ceil((b[3] - g.y) / cell))]);
    const meant = parts.map(() => 0), lit = parts.map(() => 0), layers: Layer[] = [], width = Math.max(0.12, cell * 1.2), X = g.x - origin[0], Y = g.y - origin[1];
    const k = coarse ? Math.max(1, Math.floor(coarse / cell)) : 1, voxels: Voxels | undefined = coarse ? { x: g.x, y: g.y, cell: k * cell, w: Math.ceil(g.w / k), h: Math.ceil(g.h / k), z: wanted.map((i) => (i + 0.5) * layerHeight), solid: [] } : undefined;
    const isModel = (mask: Uint8Array, x: number, y: number) => {
      for (let j = Math.floor(y - 1.2); j <= y + 1.2; j++) for (let i = Math.floor(x - 1.2); i <= x + 1.2; i++) if (i >= 0 && j >= 0 && i < g.w && j < g.h && mask[j * g.w + i]) return true;
      return false;
    };
    const trace = (n: number, v: Float32Array, above?: Float32Array) => {
      const mask = solid[n], layer: Layer = { z: (wanted[n] + 1) * layerHeight, height: (wanted[n] - (wanted[n - 1] ?? -1)) * layerHeight, segments: [], features: [], tools: [] };
      const add = (x1: number, y1: number, x2: number, y2: number, w: number, feature: number) => { layer.segments.push(X + x1 * cell, Y + y1 * cell, X + x2 * cell, Y + y2 * cell, w); layer.features.push(feature); layer.tools.push(0); };
      spans.forEach(([x1, y1, x2, y2], k) => { for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) if (mask[y * g.w + x]) { meant[k]++; if (v[y * g.w + x]) lit[k]++; } });
      for (const loop of outlines(v, g.w, g.h)) for (let i = 0, m = loop.length; i < m; i += 2) {
        const x1 = loop[i], y1 = loop[i + 1], x2 = loop[(i + 2) % m], y2 = loop[(i + 3) % m];
        add(x1, y1, x2, y2, width, isModel(mask, (x1 + x2) / 2, (y1 + y2) / 2) ? WALL : SUPPORT);
      }
      // Outlines alone would look hollow from above, so whatever nothing covers is filled in.
      for (let y = 0; y < g.h; y += 2) for (let x = 0; x < g.w; x++) {
        const start = x;
        while (x < g.w && v[y * g.w + x] >= 0.5 && !(above && above[y * g.w + x] >= 0.5)) x++;
        if (x - start > 3) add(start + 0.5, y + 0.5, x - 0.5, y + 0.5, 2.1 * cell, isModel(mask, (start + x) / 2, y + 0.5) ? TOP : SUPPORT);
      }
      layers.push(layer);
      if (voxels) {
        const solid = new Uint8Array(voxels.w * voxels.h);
        for (let y = 0, i = 0; y < g.h; y++) for (let x = 0; x < g.w; x++, i++) if (v[i] >= 0.3) solid[Math.floor(y / k) * voxels.w + Math.floor(x / k)] = 1;
        voxels.solid.push(solid);
      }
    };
    let held: Float32Array | undefined;
    for (let i = 0; i < wanted.length; i += 4) {
      for (const [k, v] of (await Promise.all(wanted.slice(i, i + 4).map((w) => read(zip.read(names[w]))))).entries()) {
        if (held) trace(i + k - 1, held, v);
        held = v;
      }
    }
    trace(wanted.length - 1, held!);
    const edge = screen.size.map((s, k) => base ? Math.min(base[k], s - base[k + 2]) : Infinity);
    return { layers, found: meant.map((m, k) => m ? lit[k] / m : 1), touches: edge.some((e, k) => e < 1.5 * pixel[k]), voxels };
  } finally { zip.close(); }
}
