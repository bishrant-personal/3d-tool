// Turns G-code into printed line segments per layer for the 3D preview.

export const FEATURES = ["Outer wall", "Inner wall", "Overhang wall", "Sparse infill", "Internal solid infill", "Top surface", "Bottom surface", "Bridge", "Internal Bridge", "Gap infill", "Skirt", "Brim", "Support", "Support interface", "Support transition", "Prime tower", "Ironing", "Custom", "Other"] as const;
const INDEX = new Map<string, number>(FEATURES.map((f, i) => [f, i]));
const OTHER = FEATURES.length - 1;

export type Layer = { z: number; height: number; /** x1,y1,x2,y2,width per segment, mm */ segments: number[]; features: number[]; /** filament used, from 0 */ tools: number[] };

export function parseGcode(text: string): Layer[] {
  const layers: Layer[] = [];
  let layer: Layer | undefined;
  let x = 0, y = 0, z = 0, e = 0, absE = true, absXY = true, width = 0.45, height = 0.2, feature = INDEX.get("Custom")!, tool = 0;
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    if (!layer) return; // start-up purge lines, before the first layer
    layer.segments.push(x1, y1, x2, y2, width);
    layer.features.push(feature);
    layer.tools.push(tool);
  };
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf("\n", start);
    if (end < 0) end = text.length;
    const line = text.slice(start, end).trim();
    start = end + 1;
    if (!line) continue;
    if (line[0] === ";") {
      // Bambu flavour: "; FEATURE: x". Other flavours: ";TYPE:x".
      const m = /^; ?(CHANGE_LAYER|LAYER_CHANGE|FEATURE|TYPE|LINE_WIDTH|WIDTH|LAYER_HEIGHT|HEIGHT|Z_HEIGHT|Z)(?:: ?(.*))?$/.exec(line);
      if (!m) continue;
      const v = m[2] ?? "";
      switch (m[1]) {
        case "CHANGE_LAYER": case "LAYER_CHANGE": layers.push(layer = { z, height, segments: [], features: [], tools: [] }); break;
        case "FEATURE": case "TYPE": feature = INDEX.get(v) ?? OTHER; break;
        case "LINE_WIDTH": case "WIDTH": width = Number(v) || width; break;
        case "Z_HEIGHT": case "Z": if (layer) layer.z = Number(v); break;
        default: height = Number(v) || height; if (layer && !layer.features.length) layer.height = height;
      }
      continue;
    }
    // Numbers from 64 up are printer commands, such as Bambu's T255 for "unload".
    if (line[0] === "T") { const t = Number(/^T(\d+)/.exec(line)?.[1] ?? 99); if (t < 64) tool = t; continue; }
    const code = /^([GM]\d+(?:\.\d+)?)/.exec(line)?.[1];
    if (!code) continue;
    if (code === "M83") { absE = false; continue; }
    if (code === "M82") { absE = true; continue; }
    if (code === "G91") { absXY = false; continue; }
    if (code === "G90") { absXY = true; continue; }
    if (code !== "G0" && code !== "G1" && code !== "G2" && code !== "G3" && code !== "G92") continue;
    const comment = line.indexOf(";");
    const p: Record<string, number> = {};
    for (const m of (comment < 0 ? line : line.slice(0, comment)).slice(code.length).matchAll(/([XYZEIJ])(-?\d*\.?\d+)/g)) p[m[1]] = Number(m[2]);
    if (code === "G92") { e = p.E ?? e; x = p.X ?? x; y = p.Y ?? y; z = p.Z ?? z; continue; }
    const nx = p.X === undefined ? x : absXY ? p.X : x + p.X;
    const ny = p.Y === undefined ? y : absXY ? p.Y : y + p.Y;
    if (p.Z !== undefined) z = absXY ? p.Z : z + p.Z;
    const de = p.E === undefined ? 0 : absE ? p.E - e : p.E;
    if (p.E !== undefined) e = absE ? p.E : e + p.E;
    if (de > 0) {
      if (code === "G2" || code === "G3") arc(x, y, nx, ny, p.I ?? 0, p.J ?? 0, code === "G2", add);
      else if (nx !== x || ny !== y) add(x, y, nx, ny);
    }
    x = nx; y = ny;
  }
  return layers.filter((l) => l.features.length);
}

function arc(x: number, y: number, nx: number, ny: number, i: number, j: number, clockwise: boolean, add: (a: number, b: number, c: number, d: number) => void) {
  const cx = x + i, cy = y + j, r = Math.hypot(i, j);
  const a0 = Math.atan2(y - cy, x - cx);
  let sweep = Math.atan2(ny - cy, nx - cx) - a0;
  if (clockwise && sweep >= -1e-9) sweep -= 2 * Math.PI;
  if (!clockwise && sweep <= 1e-9) sweep += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(sweep) / Math.max(0.05, Math.min(0.5, Math.sqrt(0.08 / Math.max(r, 0.1))))));
  let px = x, py = y;
  for (let k = 1; k <= n; k++) {
    const a = a0 + sweep * k / n;
    const qx = k === n ? nx : cx + r * Math.cos(a), qy = k === n ? ny : cy + r * Math.sin(a);
    add(px, py, qx, qy);
    px = qx; py = qy;
  }
}

/** The same bytes, arranged so they squeeze to about a third: each line is given from the end of the one before, and like bytes stand together. */
export function columns(b: Buffer): Buffer {
  const n = b.length / 12, out = Buffer.allocUnsafe(b.length);
  let px = 0, py = 0;
  for (let i = 0, o = 0; i < n; i++, o += 12) {
    const x1 = b.readUInt16LE(o), y1 = b.readUInt16LE(o + 2), x2 = b.readUInt16LE(o + 4), y2 = b.readUInt16LE(o + 6), d = [x1 - px, y1 - py, x2 - x1, y2 - y1];
    for (let k = 0; k < 4; k++) { out[k * 2 * n + i] = d[k]; out[(k * 2 + 1) * n + i] = d[k] >> 8; }
    for (let k = 8; k < 12; k++) out[k * n + i] = b[o + k];
    px = x2; py = y2;
  }
  return out;
}

/** 12 bytes a segment: four uint16 positions in 0.01 mm offset by 50 mm, uint16 width in 0.001 mm, uint8 feature, uint8 filament. */
export function packLayers(layers: Layer[], from: number, maxBytes: number, far = false) {
  const out: { z: number; height: number; count: number }[] = [];
  const parts: Buffer[] = [];
  let bytes = 0, i = from;
  for (; i < layers.length; i++) {
    const l = layers[i], n = l.features.length;
    if (parts.length && bytes + n * 12 > maxBytes) break;
    const b = Buffer.alloc(n * 12);
    const q = (mm: number) => Math.max(0, Math.min(65535, Math.round((mm + 50) * 100)));
    for (let s = 0; s < n; s++) {
      for (let k = 0; k < 4; k++) b.writeUInt16LE(q(l.segments[s * 5 + k]), s * 12 + k * 2);
      b.writeUInt16LE(Math.min(65535, Math.round(l.segments[s * 5 + 4] * 1000)), s * 12 + 8);
      b[s * 12 + 10] = l.features[s];
      b[s * 12 + 11] = l.tools[s];
    }
    parts.push(b); bytes += b.length;
    out.push({ z: l.z, height: l.height, count: n });
  }
  return { layers: out, data: (far ? columns(Buffer.concat(parts)) : Buffer.concat(parts)).toString("base64"), ...(far ? { columns: true } : {}), next: i < layers.length ? i : null, total: layers.length };
}
