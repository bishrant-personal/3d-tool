// Shapes that hold two cut faces together. Everything here has the cut lying flat: z points through the joint, x and y run along it.
// Sizes and where they come from are listed in docs/JOINTS.md.
import type { CrossSection, Manifold, ManifoldToplevel, Mat4 } from "manifold-3d/manifold.js";
import type { Kind } from "./joints.ts";

type Spot = [number, number];
/** A loose part to print, or something to buy when it has no `make`. */
export type Loose = { key: string; name: string; tag?: string; count: number; note?: string; round?: { diameter: number; length: number }; make?: () => Manifold };
export type Hold = "strong" | "fair" | "weak";
export type Placed = { kind: Kind; count: number; depth: number; diameter: number; hold: Hold; why: string; /** cut out of both sides */ sunk: Manifold[]; /** moulded onto the lower side, and cut out of the upper side only */ knobs?: { solid: Manifold; socket: Manifold }[]; loose: Loose[]; /** what it takes up on the face */ foot: CrossSection };
export type Site = {
  g: ManifoldToplevel; lo: Manifold; hi: Manifold; /** height of the cut */ at: number; /** the uncut part, to see whether a tool gets in from outside */ whole: Manifold;
  /** cuts across this one, as [0 for x or 1 for y, place] */ planes: [0 | 1, number][];
  /** how deep anything may go into either side before it meets the next cut */ most: number;
  clearance: number; resin: boolean; /** weight bends this joint */ side: boolean; /** a fixed size, mm */ size?: number;
  /** whether a knob this long still leaves a piece that fits the printer */ longer: (depth: number) => boolean;
};

const RAD = Math.PI / 180, SEGMENTS = 48;
/** Sizes of loose things come in few steps, so that a part doesn't need ten kinds of pin. */
const ROUND = [12, 10, 8, 6, 5, 4, 3], WIDE = [40, 30, 20, 16, 12, 8, 6], THICK = [10, 8, 6, 5, 4, 3, 2.5, 2];
/** Material left around a hole: three or four lines of a 0.4 mm nozzle. Resin is solid, so it needs less. */
const wallFor = (s: Site, size: number) => s.resin ? size <= 4 ? 1 : 1.4 : size <= 3 ? 1.2 : 1.6;

/** Points of a grid that lie inside a region. A slim one gets a finer grid along each of its parts. */
export function inside(region: CrossSection): Spot[] {
  if (region.isEmpty()) return [];
  const coarse = sample(region, 0.4, 1600);
  return coarse.length > 40 ? coarse : region.decompose().sort((a, b) => b.area() - a.area()).slice(0, 12).flatMap((part) => sample(part, 0.1, 4000));
}
function sample(region: CrossSection, finest: number, most: number): Spot[] {
  const { min, max } = region.bounds(), w = max[0] - min[0], h = max[1] - min[1], step = Math.max(finest, Math.sqrt(w * h / most));
  const pts: Spot[] = [];
  for (let x = min[0] + (w % step) / 2; x <= max[0]; x += step) for (let y = min[1] + (h % step) / 2; y <= max[1]; y += step) pts.push([x, y]);
  if (!pts.length) pts.push([(min[0] + max[0]) / 2, (min[1] + max[1]) / 2]);
  const n = region.windingNumber(pts);
  return pts.filter((_, i) => n[i] > 0);
}
/** Picks points far from each other. */
export function spread<T extends readonly [number, number, ...unknown[]]>(pts: T[], count: number, gap: number): T[] {
  if (!pts.length) return [];
  const c = [0, 1].map((k) => pts.reduce((a, p) => a + (p[k] as number), 0) / pts.length);
  const away = (p: T, x: number, y: number) => Math.hypot(p[0] - x, p[1] - y);
  // A single one belongs in the middle, several belong near the ends.
  const far = pts.map((p) => away(p, c[0], c[1])), out = [pts[far.indexOf(count === 1 ? Math.min(...far) : Math.max(...far))]];
  const near = pts.map((p) => away(p, out[0][0], out[0][1]));
  while (out.length < count) {
    const i = near.reduce((b, d, k) => d > near[b] ? k : b, 0);
    if (near[i] < gap) break;
    out.push(pts[i]);
    pts.forEach((p, k) => { near[k] = Math.min(near[k], away(p, pts[i][0], pts[i][1])); });
  }
  return out;
}
/** Twice the largest distance from a point of the region to its edge: the thickness of the wall there. */
export function thickness(region: CrossSection): number {
  const { min, max } = region.bounds();
  let lo = 0, hi = Math.min(max[0] - min[0], max[1] - min[1]) / 2;
  for (let i = 0; i < 8 && hi - lo > 0.1; i++) { const m = (lo + hi) / 2; if (region.offset(-m).isEmpty()) hi = m; else lo = m; }
  return 2 * lo;
}

/** The face of a joint, and which of it has solid material behind it on both sides down to some depth. */
export class Face {
  private shades = new Map<number, CrossSection>(); private shapes = new Map<number, CrossSection>();
  readonly area: number; readonly thick: number;
  readonly s: Site; readonly island: CrossSection;
  constructor(s: Site, island: CrossSection) { this.s = s; this.island = island = island.simplify(0.01); this.area = island.area(); this.thick = thickness(island); }
  /** Exact: everything hollow within that depth is projected onto the face. */
  solid(depth: number): CrossSection {
    const key = Math.round(depth * 20) / 20, had = this.shades.get(key);
    if (had) return had;
    const { g, lo, hi, at } = this.s, { min, max } = this.island.bounds(), w = max[0] - min[0] + 2, h = max[1] - min[1] + 2;
    const block = (z: number) => g.Manifold.cube([w, h, key]).translate(min[0] - 1, min[1] - 1, z);
    // Closing up by a hair drops the slivers that rounding leaves along straight walls.
    const gone = g.CrossSection.union([block(at + 0.02).subtract(hi).project(), block(at - 0.02 - key).subtract(lo).project()]).offset(-0.01, "Miter").offset(0.01, "Miter");
    const left = this.island.subtract(gone).simplify(0.01);
    this.shades.set(key, left);
    return left;
  }
  /** All of the part within that height of the cut, seen from above. */
  around(height: number): CrossSection {
    const had = this.shapes.get(height);
    if (had) return had;
    const { g, whole, at } = this.s, { min, max } = this.island.bounds(), pad = 30;
    const seen = whole.intersect(g.Manifold.cube([max[0] - min[0] + 2 * pad, max[1] - min[1] + 2 * pad, 2 * height]).translate(min[0] - pad, min[1] - pad, at - height)).project().simplify(0.02);
    this.shapes.set(height, seen);
    return seen;
  }
  /** Room for something this deep, kept this far from cuts still to come. */
  room(depth: number, off: number): CrossSection {
    const { g, planes } = this.s, r = this.solid(depth);
    return planes.length && off > 0 ? r.subtract(g.CrossSection.union(planes.map(([k, q]) => g.CrossSection.square(k ? [1e4, 2 * off] : [2 * off, 1e4], true).translate(k ? 0 : q, k ? q : 0)))) : r;
  }
}

const wanted = (area: number) => area < 1500 ? 2 : area < 6000 ? 3 : area < 20000 ? 4 : 6;
const stack = (g: ManifoldToplevel, a: CrossSection, za: number, b: CrossSection, zb: number) => g.Manifold.hull([a.extrude(0.01).translate(0, 0, za), b.extrude(0.01).translate(0, 0, zb - 0.01)]);
/** A straight hole into both sides, with a small countersink so a squashed first layer doesn't block it. */
function hole(s: Site, shape: CrossSection, depth: number): Manifold[] {
  const wide = shape.offset(s.clearance + 0.5, "Round", 2, SEGMENTS).simplify(0.01), fit = shape.offset(s.clearance, "Round", 2, SEGMENTS).simplify(0.01);
  return [fit.extrude(2 * depth).translate(0, 0, s.at - depth), stack(s.g, fit, s.at - 0.5, wide, s.at), stack(s.g, wide, s.at, fit, s.at + 0.5)];
}
/** A knob that stands on the lower side, with a thicker root and a tapered tip. */
function knob(s: Site, shape: CrossSection, depth: number): { solid: Manifold; socket: Manifold } {
  const top = s.at + depth - 0.5, taper = Math.min(1, depth / 4);
  const solid = s.g.Manifold.union([shape.extrude(depth - 0.5 - taper + 1).translate(0, 0, s.at - 1), stack(s.g, shape, top - taper, shape.offset(-taper / 2), top), stack(s.g, shape.offset(0.4, "Round", 2, SEGMENTS).simplify(0.01), s.at - 0.3, shape, s.at + 0.4)]);
  return { solid, socket: s.g.Manifold.union(hole(s, shape, depth)).trimByPlane([0, 0, 1], s.at) };
}
const circle = (s: Site, d: number, [x, y]: Spot) => s.g.CrossSection.circle(d / 2, SEGMENTS).translate(x, y);
const tongue = (g: ManifoldToplevel, w: number, t: number) => { const r = Math.min(1, t / 4); return g.CrossSection.square([w - 2 * r, t - 2 * r], true).offset(r, "Round", 2, SEGMENTS); };
const share = (part: number, f: Face) => part / f.area;
const pct = (n: number) => `${Math.max(1, Math.round(n * 100))}%`;

/** Loose round pins. `from` and `to` are how many diameters they go into each side. */
export function pins(f: Face, kind: "dowels" | "deep" | "pegs", from: number, to: number): Placed | undefined {
  const { s } = f, best: { d: number; depth: number; spots: Spot[] } = { d: 0, depth: 0, spots: [] };
  search: for (const d of s.size ? [s.size] : kind === "dowels" ? [...ROUND, 2] : ROUND) {
    if (!s.size && (d > 0.45 * Math.sqrt(f.area) || d > 10 && f.area < 40 * d * d)) continue;
    const wall = wallFor(s, d), r = d / 2 + s.clearance + wall;
    for (let k = to; k >= from - 1e-6; k -= 0.5) {
      const depth = Math.round(k * d * 2) / 2;
      if (depth > s.most || kind === "pegs" && !s.longer(depth)) continue;
      // Clear of pins that will cross here if there is room for that, or else only of the cuts themselves
      for (const off of [depth + r, r]) {
        const spots = spread(inside(f.room(depth + wall, off - r).offset(-r)), wanted(f.area), 2.5 * d);
        if (spots.length > best.spots.length) Object.assign(best, { d, depth, spots });
        if (spots.length >= 2) break search;
      }
    }
  }
  const { d, depth, spots } = best, n = spots.length;
  if (!n) return;
  const part = share(n * Math.PI * d * d / 4, f), long = depth >= 2.9 * d, shapes = spots.map((p) => circle(s, d, p)), soft = kind === "pegs" && !s.resin;
  const hold: Hold = n < 2 || part < 0.015 ? "weak" : soft || part < 0.03 || s.side && !long ? "fair" : "strong";
  const why = n < 2 ? "There is room for only one, so the pieces can twist on it until the glue sets." : part < 0.015 ? `They fill only ${pct(part)} of the joint, so the glue does most of the work.` : soft ? "The knobs line the pieces up, but printed layers can snap across, so glue them." : s.side && !long ? "They are short for a joint that weight can bend." : part < 0.03 ? "They are thin for this joint, so glue it well." : s.side ? `They go ${(depth / d).toFixed(1)} times their width into each side, so they resist bending.` : "They fill enough of the joint, and weight presses it together.";
  const foot = s.g.CrossSection.union(shapes).offset(s.clearance + 0.5, "Round", 2, SEGMENTS), base = { kind, count: n, depth, diameter: d, hold, why, foot };
  if (kind === "pegs") return { ...base, sunk: [], knobs: shapes.map((c) => knob(s, c, depth)), loose: [] };
  const length = 2 * depth - 1;
  return { ...base, sunk: shapes.flatMap((c) => hole(s, c, depth)), loose: [{ key: `d${d}x${length}`, name: `Pin ${d} × ${length} mm`, count: n, round: { diameter: d, length } }] };
}

type Lying = readonly [number, number, number];
/** Where the middle of something `t` thick may be, with the direction of the nearest edge. */
function along(room: CrossSection, t: number): Lying[] {
  const all = inside(room.offset(-t / 2)), step = Math.max(1, Math.floor(all.length / 80));
  const edges = room.simplify(0.05).toPolygons().flatMap((p) => p.map((a, i) => [a, p[(i + 1) % p.length]] as const));
  return all.filter((_, i) => i % step === 0).map(([x, y]) => {
    let near = Infinity, angle = 0;
    for (const [a, b] of edges) {
      const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      // Between two edges as near, the longer one is the wall
      const d = Math.hypot(x - a[0] - k * dx, y - a[1] - k * dy) - 0.02 * Math.min(10, Math.hypot(dx, dy));
      if (d < near) { near = d; angle = Math.atan2(dy, dx) / RAD; }
    }
    return [x, y, angle];
  });
}
/** Those where a rectangle fits, far from each other. */
function lying(g: ManifoldToplevel, room: CrossSection, spots: Lying[], w: number, t: number, count: number): Lying[] {
  const shape = g.CrossSection.square([w, t], true), size = w * t - 0.02;
  return spread(spots.filter(([x, y, angle]) => shape.rotate(angle).translate(x, y).intersect(room).area() > size), count, 1.7 * w);
}

/** A flat key that lies in the wall: loose, or moulded onto one piece. */
export function keys(f: Face, moulded: boolean): Placed | undefined {
  const { s } = f;
  let best: { t: number; w: number; depth: number; at: Lying[]; score: number } | undefined;
  const thin = THICK.filter((t) => t <= f.thick - 2 * (s.clearance + wallFor(s, t)) + 0.05), chosen = s.size && !moulded ? thin.filter((t) => t <= s.size!).slice(0, 1) : thin.slice(0, 4);
  for (const t of chosen) {
    const wall = wallFor(s, t), more = 2 * (s.clearance + wall);
    // Three times the thickness into each side, less only where the part is shallow
    for (const depth of new Set([3, 2.5, 2, 1.5].map((k) => Math.round(Math.max(5, Math.min(30, k * t)))))) {
      if (depth > s.most || moulded && !s.longer(depth)) continue;
      const rooms = [depth, 0].map((off) => { const room = f.room(depth + wall, off); return { room, spots: along(room, t + more) }; });
      let found = false;
      for (const w of WIDE) {
        if (w < 1.9 * t || w > 8 * t || w * t > 0.45 * f.area) continue;
        // The roof of a slot that prints lying down has to be bridged.
        if (!s.resin && Math.min(w, depth) > 24) continue;
        const many = f.area / f.thick > 5 * w ? wanted(f.area) : 1, worth = w * t * Math.min(1, depth / (2.4 * t));
        if (best && many * worth <= best.score) continue;
        let at: Lying[] = [];
        for (const { room, spots } of rooms) { const fit = lying(s.g, room, spots, w + more, t + more, many); if (fit.length > at.length) at = fit; if (at.length === many) break; }
        const score = at.length * worth;
        if (at.length && (!best || score > best.score)) best = { t, w, depth, at, score };
        found ||= at.length > 0;
      }
      if (found) break;
    }
  }
  if (!best) return;
  const { t, w, depth, at } = best, n = at.length, part = share(n * w * t, f), long = depth >= 2.4 * t, soft = moulded && !s.resin;
  const shapes = at.map(([x, y, a]) => tongue(s.g, w, t).rotate(a).translate(x, y)), foot = s.g.CrossSection.union(shapes).offset(s.clearance + 0.5, "Round", 2, SEGMENTS);
  const hold: Hold = part < 0.04 ? "weak" : soft || part < 0.1 || !long ? "fair" : "strong";
  const why = part < 0.04 ? `Only ${pct(part)} of the joint has room, so the glue does most of the work.` : soft ? "The knobs line the pieces up, but printed layers can snap across, so glue them." : !long ? "The part is too shallow here for a longer one." : part < 0.1 ? n > 1 ? "They are small for this joint, so glue it well." : "It is small for this joint, so glue it well." : `Flat and wide, ${n > 1 ? "they fill" : "it fills"} ${pct(part)} of the wall and can't twist.`;
  const base = { kind: moulded ? "pegs" as const : "key" as const, count: n, depth, diameter: t, hold, why, foot };
  if (moulded) return { ...base, sunk: [], knobs: shapes.map((c) => knob(s, c, depth)), loose: [] };
  const length = 2 * depth - 1;
  return { ...base, sunk: shapes.flatMap((c) => hole(s, c, depth)), loose: [{ key: `k${w}x${t}x${length}`, tag: `key_${w}x${t}x${length}mm`, name: `Flat key ${w} × ${t} × ${length} mm`, count: n, make: () => {
    const c = tongue(s.g, w, t), tip = c.offset(-0.5);
    // Printed lying flat, so the layers run along it and it doesn't snap.
    return s.g.Manifold.hull([c.extrude(length - 1.2).translate(0, 0, 0.6), tip.extrude(length)]).rotate(90, 0, 0);
  } }] };
}

/** How far each arm of a clip bends to pass, mm. */
export const BITE = 0.5;
const CLIPS = [{ w: 16, t: 6, depth: 21 }, { w: 12, t: 5, depth: 17 }, { w: 10, t: 4, depth: 15 }, { w: 8, t: 3, depth: 13 }];
/** Bending at the root of an arm: 1.5 x thickness x travel / length². */
export const strain = (w: number, depth: number) => 1.5 * 0.3 * w * BITE / (depth - 2.2) ** 2;
/** Flat clips with two springy arms at each end, that click into a wider spot in the hole. */
export function clips(f: Face): Placed | undefined {
  const { s } = f, { g, clearance: c } = s;
  for (const { w, t, depth } of CLIPS) {
    if (depth > s.most || s.size && t > s.size) continue;
    const wall = wallFor(s, t), barb = BITE + c, out = barb + 0.2, room = f.room(depth + wall, 0);
    const at = lying(g, room, along(room, t + 2 * (c + wall)), w + 2 * (out + wall), t + 2 * (c + wall), wanted(f.area));
    if (!at.length) continue;
    const L = depth - 0.5, b = L - 4.5, h = w / 2;
    /** One end of the clip, seen from its flat side. */
    const end = new g.CrossSection([[[-h, 0], [h, 0], [h, b - barb], [h + barb, b], [h + barb, b + 0.6], [h - 1, L], [-h + 1, L], [-h - barb, b + 0.6], [-h - barb, b], [-h, b - barb]]]);
    const slit = g.CrossSection.square([0.4 * w, L]).translate(-0.2 * w, 1.5 + 0.2 * w).add(g.CrossSection.circle(0.2 * w, SEGMENTS).translate(0, 1.5 + 0.2 * w));
    const half = end.subtract(slit), profile = half.add(half.mirror([0, 1]));
    const x = h + out, bed = new g.CrossSection([[[-h - c, 0], [h + c, 0], [h + c, b - BITE - 0.1], [x, b + 0.1], [x, b + 1.2], [h + c, b + 1.2 + x - h - c], [h + c, depth], [-h - c, depth], [-h - c, b + 1.2 + x - h - c], [-x, b + 1.2], [-x, b + 0.1], [-h - c, b - BITE - 0.1]]]);
    const both = bed.add(bed.mirror([0, 1])).extrude(t + 2 * c, 0, 0, undefined, true).rotate(90, 0, 0);
    const mouth = g.CrossSection.square([w + 2 * c, t + 2 * c], true), wide = mouth.offset(0.5);
    const sunk = at.map(([px, py, a]) => g.Manifold.union([both, stack(g, mouth, -0.5, wide, 0), stack(g, wide, 0, mouth, 0.5)]).rotate(0, 0, a).translate(px, py, s.at));
    const foot = g.CrossSection.union(at.map(([px, py, a]) => g.CrossSection.square([w + 2 * out, t + 2 * c + 1], true).rotate(a).translate(px, py))), part = share(at.length * 0.6 * w * t, f);
    return { kind: "snap", count: at.length, depth, diameter: t, hold: part < 0.015 ? "weak" : "fair", why: part < 0.015 ? "The clips are small for this joint, so use them only to keep it closed." : "The clips keep the joint closed and let go when pulled hard.", sunk, foot,
      loose: [{ key: `c${w}`, tag: `clip_${w}x${t}mm`, name: `Snap clip ${w} × ${t} × ${2 * L} mm`, count: at.length, note: "Print in PETG or another tough filament. PLA arms can break.", make: () => profile.extrude(t) }] };
  }
}

type Edge = { x: number; y: number; /** points out of the part */ nx: number; ny: number };
/** Places along the outline of a face where something `w` wide can enter from outside and go `deep` in. */
function openings(f: Face, w: number, deep: number, height: number, ahead: number): (readonly [number, number, Edge])[] {
  const { s } = f, { g } = s, room = f.room(height, 0.5), out: (readonly [number, number, Edge])[] = [];
  const near = f.around(Math.ceil(height / 12) * 12);
  for (const p of f.island.simplify(0.05).toPolygons()) for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.5 * w) continue;
    // Outlines run anticlockwise around material, so outside is to the right.
    const tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len, nx = ty, ny = -tx, turn = Math.atan2(-nx, ny) / RAD, n = Math.min(24, Math.max(1, Math.round(len / Math.max(1.5, w / 4))));
    for (let k = 0; k < n; k++) {
      const x = a[0] + tx * len * (k + 0.5) / n, y = a[1] + ty * len * (k + 0.5) / n;
      const strip = (from: number, to: number, wide: number) => g.CrossSection.square([wide, to - from]).translate(-wide / 2, from).rotate(turn).translate(x, y);
      if (strip(-deep, -0.3, w).subtract(room).area() < 0.02 && strip(0.3, ahead, w).intersect(near).area() < 0.02) out.push([x, y, { x, y, nx, ny }]);
    }
  }
  return out;
}
/** Turns a shape drawn with x along the edge, y up through the joint and z out of the part, to its place. */
const seat = ({ x, y, nx, ny }: Edge, at: number): Mat4 => [-ny, nx, 0, 0, 0, 0, 1, 0, nx, ny, 0, 0, x, y, at, 1] as unknown as Mat4;

/** Bow-tie keys that drop into a pocket from outside, once the two faces are together. */
export function bowties(f: Face): Placed | undefined {
  const { s } = f, { g } = s, slack = 0.6 * s.clearance;
  for (const L of s.size ? [s.size] : [16, 12, 10, 8, 6]) {
    if (L + 2 > s.most || !s.size && L > 0.5 * Math.sqrt(f.area)) continue;
    const wall = wallFor(s, 4), a = 0.35 * L, b = a + L * Math.tan(20 * RAD);
    for (const h of [0.6 * L, 0.45 * L, 0.3 * L].map((x) => Math.round(x * 2) / 2)) {
      if (h < 3 || h > 10) continue;
      const at = spread(openings(f, 2 * (b + wall), h + 0.2 + wall, L + wall, h + 3), wanted(f.area), 3 * b);
      if (!at.length) continue;
      const shape = new g.CrossSection([[[b, -L], [a, 0], [b, L], [-b, L], [-a, 0], [-b, -L]]]), bed = shape.offset(slack, "Miter", 4), n = at.length, part = share(n * 2 * a * h, f);
      const sunk = at.map(([, , e]) => bed.extrude(h + 1.2).translate(0, 0, -h - 0.2).transform(seat(e, s.at)));
      const foot = g.CrossSection.union(at.map(([x, y, e]) => g.CrossSection.square([2 * b + 1, 2 * h + 2], true).rotate(Math.atan2(e.nx, -e.ny) / RAD).translate(x, y)));
      return { kind: "dovetail", count: n, depth: L, diameter: h, sunk, foot, hold: part < 0.02 ? "weak" : n > 1 && part >= 0.05 ? "strong" : "fair",
        why: part < 0.02 ? "The keys are small for this joint, so glue it well." : n > 1 && part >= 0.05 ? "The wide ends stop the pieces pulling apart, even before the glue sets." : n > 1 ? "The wide ends stop the pieces pulling apart, but glue the faces for bending." : "One key stops the pieces pulling apart, but they can still turn a little.",
        loose: [{ key: `b${L}x${h}`, tag: `bowtie_${L}x${h}mm`, name: `Bow-tie key ${2 * L} × ${(2 * b).toFixed(0)} × ${h} mm`, count: n, note: "Drop in from outside after the faces are together.", make: () => g.Manifold.union([shape.offset(-0.3, "Miter", 4).extrude(h), shape.extrude(h - 0.4).translate(0, 0, 0.4)]) }] };
    }
  }
}

/** Socket head screws and plain nuts. `seat` is from the cut to under the head, `nut` from the cut to the middle of the nut, along the screw. */
const SCREWS = [{ m: 5, length: 30, seat: 13, nut: 11.5, shank: 5.5, head: 9.4, flats: 8, high: 5 }, { m: 4, length: 25, seat: 11, nut: 9.5, shank: 4.5, head: 7.8, flats: 7, high: 3.5 }, { m: 3, length: 20, seat: 9, nut: 7.5, shank: 3.4, head: 6.3, flats: 5.5, high: 2.7 }];
const SLANT = 25 * RAD;
/** Screws at a slant, like pocket holes in wood: the head and the nut both go in from outside, however long the pieces are. */
export function screws(f: Face): Placed | undefined {
  const { s } = f, { g } = s, sin = Math.sin(SLANT), cos = Math.cos(SLANT);
  for (const k of SCREWS) {
    if (s.size && k !== SCREWS.reduce((a, b) => Math.abs(b.m - s.size!) < Math.abs(a.m - s.size!) ? b : a)) continue;
    if (!s.size && k.m > 3 && f.area < 60 * k.m * k.m) continue;
    const under = 1 + k.head / 2 * cos + k.seat * sin, tip = k.length - k.seat + 1.5, deep = under + tip * sin + k.shank / 2 + 1.6;
    const exit = (under + k.head / 2 * cos) / sin, height = exit * cos + 2, w = Math.max(k.head, k.flats + 0.4) + 2 * 1.8;
    if (height > s.most || deep > f.thick) continue;
    /** From along the screw to the frame of `seat`: z becomes the way the screw came in. */
    const lean = (m: Manifold) => m.rotate(-90 + 25, 0, 0).translate(0, 0, -under);
    const rod = (d: number, from: number, to: number) => lean(g.Manifold.cylinder(to - from, d / 2, d / 2, SEGMENTS).translate(0, 0, from));
    const trap = lean(g.Manifold.cube([k.flats + 0.3, k.flats / Math.sqrt(3) + 0.3 + (under + k.nut * sin) / cos + 4, k.high + 0.4]).translate(-k.flats / 2 - 0.15, -(under + k.nut * sin) / cos - 4, -k.nut - k.high / 2 - 0.2));
    const cut = g.Manifold.union([rod(k.shank, -tip, k.seat + 0.1), rod(k.head, k.seat, exit + 2), trap]), key = rod(k.head, exit + 2, exit + 45);
    // The driver needs a clear way in over the whole part, so each place is tried for real.
    const free = openings(f, w, deep, height, 6), at: typeof free = [];
    for (const p of spread(free, 10, 1.5 * w)) { if (at.length < (f.area < 6000 ? 2 : 4) && s.whole.intersect(key.transform(seat(p[2], s.at))).isEmpty()) at.push(p); }
    if (!at.length) continue;
    const foot = g.CrossSection.union(at.map(([x, y, e]) => g.CrossSection.square([w, 2 * deep], true).rotate(Math.atan2(e.nx, -e.ny) / RAD).translate(x, y)));
    return { kind: "bolts", count: at.length, depth: Math.round((k.length - k.seat) * cos * 10) / 10, diameter: k.m, hold: at.length > 1 ? "strong" : "fair", why: at.length > 1 ? `M${k.m} screws pull the faces together, and the joint can be undone.` : "One screw pulls the faces together, but the pieces can turn on it, so add glue.", sunk: at.map(([, , e]) => cut.transform(seat(e, s.at))), foot,
      loose: [{ key: `s${k.m}`, name: `M${k.m} × ${k.length} mm socket head screw`, count: at.length, note: "To buy" }, { key: `n${k.m}`, name: `M${k.m} nut`, count: at.length, note: "To buy. Slide it into its slot before the screw goes in." }] };
  }
}
