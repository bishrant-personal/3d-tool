// Finds hollows that nothing can drain from, and the best places to open them.
import { deflateRawSync, crc32 } from "node:zlib";
import type { Indexed } from "./solid.ts";

/** Solid cells of a sliced print, layer by layer. Position is that of the first cell's corner. */
export type Voxels = { x: number; y: number; cell: number; w: number; h: number; /** middle of each layer, mm */ z: number[]; solid: Uint8Array[] };
export type Hollow = { /** mm³ */ volume: number; /** z * w * h + y * w + x */ cells: Int32Array };

/** Air that can't reach the open. The plate counts as closed. */
export function sealed(v: Voxels, least = 10): Hollow[] {
  const { w, h, solid } = v, n = w * h, depth = solid.length, seen = new Uint8Array(n * depth), stack = new Int32Array(n * depth);
  const step = depth > 1 ? (v.z[depth - 1] - v.z[0]) / (depth - 1) : 1;
  let top = 0;
  const visit = (i: number, z: number) => { const c = z * n + i; if (!seen[c] && !solid[z][i]) { seen[c] = 1; stack[top++] = c; } };
  const flood = () => {
    for (let k = 0; k < top; k++) {
      const c = stack[k], z = Math.floor(c / n), i = c - z * n, x = i % w;
      if (x) visit(i - 1, z);
      if (x < w - 1) visit(i + 1, z);
      if (i >= w) visit(i - w, z);
      if (i < n - w) visit(i + w, z);
      if (z) visit(i, z - 1);
      if (z < depth - 1) visit(i, z + 1);
    }
    const cells = stack.slice(0, top);
    top = 0;
    return cells;
  };
  for (let z = 0; z < depth; z++) { for (let x = 0; x < w; x++) { visit(x, z); visit(n - w + x, z); } for (let y = 0; y < h; y++) { visit(y * w, z); visit(y * w + w - 1, z); } }
  for (let i = 0; i < n; i++) visit(i, depth - 1);
  flood();
  const out: Hollow[] = [];
  for (let z = 0; z < depth; z++) for (let i = 0; i < n; i++) if (!seen[z * n + i] && !solid[z][i]) {
    visit(i, z);
    const cells = flood(), volume = cells.length * v.cell * v.cell * step;
    if (volume >= least) out.push({ volume, cells });
  }
  return out.sort((a, b) => b.volume - a.volume);
}

/** `at` is on the outside, `direction` points into the part. */
export type Hole = { at: number[]; direction: number[]; diameter: number; depth: number };

const round = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i * Math.PI / 4);
/** Two holes for a hollow: one by its lowest point, to drain, and one at the far end, to let air in. Fewer if there is no thin wall to go through. */
export function drainHoles(v: Voxels, hollow: Hollow, diameter: number, onPlate: boolean): Hole[] {
  const { w, h, cell } = v, n = w * h, r = diameter / 2, step = cell * 0.7, layer = (v.z.at(-1)! - v.z[0]) / Math.max(1, v.z.length - 1);
  const point = (c: number) => { const z = Math.floor(c / n), i = c - z * n; return [v.x + (i % w + 0.5) * cell, v.y + (Math.floor(i / w) + 0.5) * cell, v.z[z]]; };
  const isSolid = (p: number[]) => { const x = Math.floor((p[0] - v.x) / cell), y = Math.floor((p[1] - v.y) / cell), z = Math.round((p[2] - v.z[0]) / layer); return x >= 0 && y >= 0 && z >= 0 && x < w && y < h && z < v.solid.length && v.solid[z][y * w + x] === 1; };
  const inside = new Set(hollow.cells), index = (p: number[]) => { const x = Math.floor((p[0] - v.x) / cell), y = Math.floor((p[1] - v.y) / cell), z = Math.round((p[2] - v.z[0]) / layer); return x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= v.solid.length ? -1 : z * n + y * w + x; };
  let low = Infinity, high = -Infinity;
  for (const c of hollow.cells) { const z = v.z[Math.floor(c / n)]; if (z < low) low = z; if (z > high) high = z; }
  const reach = Math.max(diameter * 4, 12);

  const find = (bottom: boolean, away?: number[]): Hole | undefined => {
    const wanted = bottom ? Math.min(low + r, (low + high) / 2) : Math.max(high - r, (low + high) / 2);
    const near = hollow.cells.filter((c) => Math.abs(v.z[Math.floor(c / n)] - wanted) <= Math.max(layer, 0.15 * (high - low))), every = Math.max(1, Math.floor(near.length / 900));
    let best = Infinity, hole: Hole | undefined;
    for (let k = 0; k < near.length; k += every) {
      const p = point(near[k]);
      for (const slope of bottom ? [0, -45, -90] : [0, 45, 90]) for (const turn of Math.abs(slope) === 90 ? [0] : round) {
        // Straight up or down would meet support tips, or show. Of the sides, the back is seen least.
        const cost = Math.abs(slope) / (bottom ? 20 : 30) + Math.abs(p[2] - wanted) + (turn === round[2] ? 0 : 0.2) - (away ? Math.min(20, Math.hypot(...p.map((a, i) => a - away[i]))) * 0.3 : 0);
        if (cost >= best) continue;
        const e = slope * Math.PI / 180, d = [Math.cos(e) * Math.cos(turn), Math.cos(e) * Math.sin(turn), Math.sin(e)], a = [-Math.sin(turn), Math.cos(turn), 0], b = [-Math.sin(e) * Math.cos(turn), -Math.sin(e) * Math.sin(turn), Math.cos(e)];
        let from = Infinity, to = 0, wall = 0, clear = true;
        for (const q of [undefined, ...round]) { // the middle of the hole, then its rim
          const s = p.map((c, i) => c + (q === undefined ? 0 : r * (Math.cos(q) * a[i] + Math.sin(q) * b[i])));
          let first = -1, last = -1, t = 0;
          for (; t < reach + 40; t += step) {
            const at = s.map((c, i) => c + t * d[i]);
            if (isSolid(at)) { if (first < 0) first = t; last = t; }
            else if (first >= 0 && inside.has(index(at))) { first = last = -1; } // passed a rib and is back in the same hollow
            if (last >= 0 && t - last > 4) break;
          }
          if (first < 0) { clear = false; break; }
          from = Math.min(from, first); to = Math.max(to, last + step + cell); wall = Math.max(wall, last - first);
          if (wall > reach || cost + wall >= best) { clear = false; break; }
        }
        if (!clear) continue;
        const at = p.map((c, i) => c + to * d[i]);
        if (onPlate && at[2] - r * Math.abs(Math.cos(e)) < 0.3) continue; // the plate would close it
        // The wall was measured on a coarse grid, so the hole goes on for up to 1 mm where the hollow does.
        let open = from;
        for (let t = 0; open < 1 && inside.has(index(p.map((c, i) => c - t * d[i]))); t += step) open = from + t;
        best = cost + wall; hole = { at, direction: d.map((c) => -c), diameter, depth: to - from + Math.min(1, open) };
      }
    }
    return hole;
  };
  const first = find(true), second = find(false, first?.at);
  return [first, second].filter((x) => x !== undefined);
}

/** A model file with drain holes, which only PrusaSlicer's 3MF can carry. Holes count from the middle of the model, so it is written around that point. */
export function to3mf(parts: Indexed[], holes: Hole[]): Buffer {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const { points: p } of parts) for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < min[k]) min[k] = p[i]; if (p[i] > max[k]) max[k] = p[i]; }
  const mid = min.map((m, k) => (m + max[k]) / 2), xml: Buffer[] = [], mm = (n: number) => n.toFixed(5);
  let text = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>`;
  const add = (s: string) => { text += s; if (text.length > 1 << 20) { xml.push(Buffer.from(text)); text = ""; } };
  for (const { points: p } of parts) for (let i = 0; i < p.length; i += 3) add(`<vertex x="${mm(p[i] - mid[0])}" y="${mm(p[i + 1] - mid[1])}" z="${mm(p[i + 2] - mid[2])}"/>`);
  add("</vertices><triangles>");
  let base = 0;
  for (const { points, triangles: t } of parts) { for (let i = 0; i < t.length; i += 3) add(`<triangle v1="${base + t[i]}" v2="${base + t[i + 1]}" v3="${base + t[i + 2]}"/>`); base += points.length / 3; }
  add(`</triangles></mesh></object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 ${mid.map(mm).join(" ")}"/></build></model>`);
  xml.push(Buffer.from(text));
  return zip({
    "[Content_Types].xml": Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
    "_rels/.rels": Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    "3D/3dmodel.model": Buffer.concat(xml),
    ...(holes.length ? { "Metadata/Slic3r_PE_sla_drain_holes.txt": Buffer.from(`drain_holes_format_version=1\nobject_id=1|${holes.flatMap((h) => [...h.at.map((c, k) => c - mid[k]), ...h.direction, h.diameter / 2, h.depth]).map((n) => n.toFixed(6)).join(" ")}`) } : {}),
  });
}

function zip(files: Record<string, Buffer>): Buffer {
  const out: Buffer[] = [], list: Buffer[] = [];
  let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const packed = deflateRawSync(data, { level: 1 }), title = Buffer.from(name), head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(8, 4); head.writeUInt16LE(0x21, 8);
    head.writeUInt32LE(crc32(data), 10); head.writeUInt32LE(packed.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(title.length, 22);
    out.push(Buffer.from("PK\x03\x04"), head, title, packed);
    const end = Buffer.alloc(14);
    end.writeUInt32LE(at, 10);
    list.push(Buffer.from("PK\x01\x02\x14\x00"), head, end, title);
    at += 30 + title.length + packed.length;
  }
  const n = Object.keys(files).length, size = list.reduce((s, b) => s + b.length, 0), end = Buffer.alloc(18);
  end.writeUInt16LE(n, 4); end.writeUInt16LE(n, 6); end.writeUInt32LE(size, 8); end.writeUInt32LE(at, 12);
  return Buffer.concat([...out, ...list, Buffer.from("PK\x05\x06"), end]);
}
