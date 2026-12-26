// Land blocks: square pieces of landscape on plates that lock together and can always grow.
// Every lock sits on a 50 mm grid and every edge is the same, so squares of any size, from any set, fit each other whichever way they are turned.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d/manifold.js";
import atlas from "./circuits.json" with { type: "json" };
import { dataDir, replaceFile } from "./config.ts";
import { flatten, fromSolid, geometry, toStl } from "./solid.ts";
import { digits } from "./split.ts";

/** All in mm. Heights of a block count from the top of its plate. */
export const LAND = {
  /** distance between locks */ grid: 50, /** what most printers take */ square: 150, /** thickness of the plate */ plate: 8,
  /** the height of the land at every open edge, so that any two blocks meet */ ground: 12, /** the lowest land that still covers the locks */ least: 10,
  /** room between a lock and its place, each side. Printed holes come out 0.05 to 0.1 mm smaller each side, so whole faces never touch; narrow ribs take up what is left */ fit: 0.15,
  /** a block is this much smaller than its place, each side */ gap: 0.15, /** and a plate: the keys pull two plates together until their edges meet */ seam: 0.1,
};
/** The three places of the lock test: tight, as the ready plates are, and loose. */
export const FITS = [0.1, 0.15, 0.22];
const L = LAND;
/** Bow-tie key: half its length, half its width at the end and in the middle, the floor under it. */
export const KEY = { half: 8, wide: 4.8, neck: 2.3, floor: 2, height: 5.7, pry: 10.2, /** how far its four ribs stand out: a little more than the usual room, so they are squeezed */ rib: 0.22, /** where they stand, from the middle */ at: 4.6 };
/** Stud: a spring clip that stays in the plate. Its two hooks hold the block from inside, and lean on its slope a few hundredths of a mm, which pulls it down. */
export const STUD = { thick: 6, foot: 8.1, flange: 2, leg: 1.5, out: 5.85, peak: 6.85, /** the points at the ends of the foot */ nub: 0.37 };
/** The place for a stud under a block, and the two bars on the plate that keep the block from sliding. `rib`: how far the ribs on the bars stand out. They stay just short of the block, and touch only where a print came out fat. */
export const SEAT = { half: 6.2, bars: 3, wall: 3.6, inside: 7.5, high: 8, rib: 0.1 };

export type Kit = ReturnType<typeof kit>;
/** The locks, plates and blocks. `fit` is the room each side of a lock: more for a printer that prints fat. Only the plate changes with it, so every key, stud and block goes with every plate. */
export function kit(g: ManifoldToplevel, fit = L.fit) {
  const { Manifold, CrossSection } = g;
  const slab = (cs: CrossSection, from: number, to: number) => cs.extrude(to - from).translate([0, 0, from]);
  /** A slab whose lower and upper edges are cut off at 45 degrees, for outlines without hollows. */
  const eased = (cs: CrossSection, from: number, to: number, low: number, high: number) => Manifold.hull([slab(cs.offset(-low, "Miter"), from, from + 0.01), slab(cs, from + low, to - high), slab(cs.offset(-high, "Miter"), to - 0.01, to)]);
  const rect = (x: number, y: number) => CrossSection.square([x, y], true);
  const round = (x: number, y: number, r: number) => rect(x - 2 * r, y - 2 * r).offset(r, "Round", 2, 64);
  const middles = (squares: number) => Array.from({ length: squares }, (_, i) => (i - (squares - 1) / 2) * L.grid);
  const count = (square: number) => { const n = square / L.grid; if (!Number.isInteger(n) || n < 1 || n > 8) throw new Error("A square is 50, 100, 150, 200, 250, 300, 350 or 400 mm"); return n; };
  /** One half of the bow-tie, from the middle towards +x, grown by `more`. */
  const wing = (more: number) => new CrossSection([[-0.01, -KEY.neck], [KEY.half, -KEY.wide], [KEY.half, KEY.wide], [-0.01, KEY.neck]]).offset(-1, "Round", 2, 48).offset(1 + more, "Round", 2, 48).add(rect(2, 2 * (KEY.neck + more)).translate([0.99, 0]));

  /** Holds two plates together. It drops in from above and the blocks keep it there. */
  function key(): Manifold {
    // One rib on each slanted side. It starts above the lower edge, so the key finds its place first and is then pressed home.
    const y = KEY.neck + (KEY.wide - KEY.neck) * KEY.at / KEY.half + KEY.rib, r = 0.5, dot = (m: number, a: number) => slab(CrossSection.circle(r, 32).translate([KEY.at, y - r - m]), a, a + 0.01), rib = Manifold.hull([dot(0.3, 0.9), dot(0, 2), dot(0, 4.4), dot(0.3, 5.2)]), ribs = rib.add(rib.mirror([0, 1, 0]));
    const half = wing(0).intersect(rect(40, 40).translate([20, 0])), one = Manifold.union([slab(half.offset(-0.4, "Miter").add(rect(1, 2 * KEY.neck - 0.8).translate([0.5, 0])), 0, 0.4), slab(half, 0.4, KEY.height), ribs]);
    return one.add(one.rotate([0, 0, 180]));
  }
  /** Fills a key place on the outside of the landscape. */
  function cap(): Manifold { return key().trimByPlane([1, 0, 0], L.gap); }
  /** Seen from the side, then as thick as the clip is wide: it prints lying down, so its legs bend along the layers. */
  function stud(): Manifold {
    const s = STUD, up = L.plate + 3.1, root = s.out - s.leg;
    const leg = new CrossSection([[root, 1], [s.out, 1], [s.out, up], [s.peak, up + s.peak - s.out], [s.peak, up + 1.6], [s.out - 0.9, up + 3.9], [root, up + 3.9]]);
    const side = leg.add(new CrossSection([[root - 1.6, s.flange - 0.01], [root + 0.01, s.flange - 0.01], [root + 0.01, s.flange + 1.6]]));
    // A point at each end of the foot is squeezed by the plate, so a clip doesn't drop out before a block is on.
    const nub = new CrossSection([[s.foot - 0.01, 0.5], [s.foot + s.nub, 1.1], [s.foot - 0.01, 1.7]]);
    return CrossSection.union([rect(2 * s.foot, s.flange).translate([0, s.flange / 2]), nub, nub.mirror([1, 0]), side, side.mirror([1, 0])]).extrude(s.thick);
  }
  /** The stud as it stands in its plate, with the plate's underside at 0. */
  const standing = () => stud().translate([0, 0, -STUD.thick / 2]).rotate([90, 0, 0]).translate([0, 0, 0.1]);

  /** The place for one stud, open from below. */
  const place = (room: number) => { const slot = 2 * room + STUD.thick; return Manifold.union([slab(rect(2 * (STUD.out + 0.1 + room), slot), -1, 20), slab(rect(2 * (STUD.foot + 0.1 + room), slot), -1, STUD.flange + 0.2)]); };
  /** The two bars beside it. Upright ribs do the touching, one on every side that meets the block. */
  function bars(room: number): Manifold {
    const y0 = room + STUD.thick / 2, z = L.plate, top = z + SEAT.bars, at = (more: number, a: number, b = a + 0.01) => { const y1 = SEAT.half - room - more; return slab(round(2 * y1, y1 - y0, 1).translate([0, (y0 + y1) / 2]), a, b); };
    const y = SEAT.half - room, r = 0.4, dot = (px: number, py: number, m: number, a: number, b = a + 0.01) => slab(CrossSection.circle(r, 32).translate([px * (1 - m / Math.max(1, Math.abs(px))), py - (px ? 0 : m)]), a, b), rib = (px: number, py: number) => Manifold.hull([dot(px, py, 0, z - 0.5, z + 1.2), dot(px, py, SEAT.rib + 0.1, z + 2)]);
    const out = y + SEAT.rib - r, one = Manifold.union([Manifold.hull([at(0, z - 0.5, z + 1.6), at(0.12, z + 2.2), at(0.7, top - 0.01)]), rib(0, out), rib(out, (y0 + y) / 2), rib(-out, (y0 + y) / 2)]);
    return one.add(one.mirror([0, 1, 0]));
  }
  /** Half a key place, from the edge at x 0 inwards, with a slot for a screwdriver at its end, to lift the key out. */
  const pocket = (room: number) => slab(wing(room).add(rect(KEY.pry - 5, 3.6).translate([(KEY.pry + 5) / 2, 0])), KEY.floor, 20).add(eased(wing(room).hull().offset(0.4, "Miter").intersect(rect(60, 60)), L.plate - 0.4, 20, 0.4, 0));

  function plate(square = L.square, deep = square): Manifold {
    const xs = middles(count(square)), ys = middles(count(deep)), cut: Manifold[] = [], bar: Manifold[] = [], stand = bars(fit), hole = place(fit), key = pocket(fit);
    const body = eased(rect(square - 2 * L.seam, deep - 2 * L.seam), 0, L.plate, 0.4, 0.4);
    for (const x of xs) for (const y of ys) { cut.push(hole.translate([x, y, 0])); bar.push(stand.translate([x, y, 0])); }
    // Open between the locks: 20 mm beams stay under every lock, with a softened edge above and below. It saves plastic and lets the plate lie flat.
    const window = (x: number, y: number, r: number) => { const w = round(x, y, r), edge = (z: number, up: number) => Manifold.hull([slab(w, z, z + 0.01), slab(w.offset(1, "Round", 2, 48), z + up, z + up + 0.01)]); return Manifold.union([slab(w, -1, 20), edge(L.plate - 1, 1.01), edge(0.99, -1.01)]); };
    const field = window(30, 30, 9), gaps = (all: number[]) => all.slice(1).map((v, i) => (v + all[i]) / 2);
    for (const x of gaps(xs)) for (const y of gaps(ys)) cut.push(field.translate([x, y, 0]));
    const side = window(26, 8, 3.9), strip = 10;
    for (const x of gaps(xs)) for (const s of [-1, 1]) cut.push(side.translate([x, s * (deep / 2 - strip), 0]));
    for (const y of gaps(ys)) for (const s of [-1, 1]) cut.push(side.rotate([0, 0, 90]).translate([s * (square / 2 - strip), y, 0]));
    for (const x of xs) cut.push(key.rotate([0, 0, 90]).translate([x, -deep / 2, 0]), key.rotate([0, 0, -90]).translate([x, deep / 2, 0]));
    for (const y of ys) cut.push(key.translate([-square / 2, y, 0]), key.rotate([0, 0, 180]).translate([square / 2, y, 0]));
    return body.subtract(Manifold.union(cut)).add(Manifold.union(bar));
  }
  /** What is taken out under a block for one lock. The same whichever way the block is turned. */
  function seat(): Manifold {
    const m = SEAT, at = (z: number, half: number) => slab(rect(2 * half, 2 * half), z, z + 0.01);
    return Manifold.union([Manifold.hull([at(-0.01, m.half + 0.5), at(0.5, m.half)]), slab(rect(2 * m.half, 2 * m.half), 0, m.wall), Manifold.hull([at(m.wall - 0.01, m.half), at(m.wall + m.inside - m.half, m.inside)]), slab(rect(2 * m.inside, 2 * m.inside), m.wall + m.inside - m.half, m.high)]);
  }
  /**
   * Land from a height for every place, the middle of the square at 0, 0. Large triangles where the land is even and small ones where it isn't, all within `off` mm of the heights.
   * Every point along the four sides is kept, so two blocks that were given the same heights along a side meet point for point, and the sides are flat.
   */
  function ground(square: number, height: (x: number, y: number) => number, cell = 0.6, off = 0, most = Infinity): Manifold {
    const n = 2 ** Math.max(1, Math.min(9, Math.ceil(Math.log2(square / cell) - 0.001))), w = square - 2 * L.gap, at = (i: number) => (i / n - 0.5) * w, wide = n + 1, z = new Float32Array(wide * wide), err = new Float32Array(wide * wide);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { z[j * wide + i] = height(at(i), at(j)); if (!i || !j || i === n || j === n) err[j * wide + i] = 1e9; }
    // Halving right triangles (as in martini by Mapbox): the error of each middle also holds that of all smaller ones, so neighbours always split alike and leave no cracks.
    for (let size = 1; size < n; size *= 2) {
      const s = size * 2, worse = (m: number, a: number, b: number, kids: number[]) => { let e = Math.max(err[m], Math.abs((z[a] + z[b]) / 2 - z[m])); for (const k of kids) if (k >= 0) e = Math.max(e, err[k]); err[m] = e; }, id = (i: number, j: number) => i < 0 || j < 0 || i > n || j > n ? -1 : j * wide + i, q = size / 2;
      // the middles of straight sides, then those of slanted ones
      for (let j = 0; j <= n; j += size) for (let i = j % s ? 0 : size; i <= n; i += s) { const flat = j % s === 0, a = flat ? id(i - size, j) : id(i, j - size), b = flat ? id(i + size, j) : id(i, j + size); worse(id(i, j), a, b, size > 1 ? [id(i - q, j - q), id(i + q, j - q), id(i - q, j + q), id(i + q, j + q)] : []); }
      for (let j = size; j < n; j += s) for (let i = size; i < n; i += s) { const down = ((i - size) / s + (j - size) / s) % 2 === 0; worse(id(i, j), down ? id(i - size, j - size) : id(i + size, j - size), down ? id(i + size, j + size) : id(i - size, j + size), [id(i - size, j), id(i + size, j), id(i, j - size), id(i, j + size)]); }
    }
    const mesh = (limit: number) => { const t: number[] = [], split = (a: number, b: number, c: number) => { const ax = a % wide, ay = (a - ax) / wide, bx = b % wide, by = (b - bx) / wide, m = (ay + by) / 2 * wide + (ax + bx) / 2; if (Math.abs(ax - (c % wide)) + Math.abs(ay - Math.floor(c / wide)) > 1 && err[m] > limit) { split(c, a, m); split(b, c, m); } else t.push(a, b, c); }; split(0, n * wide + n, n * wide); split(n * wide + n, 0, n); return t; };
    let t = mesh(off); for (let limit = Math.max(off, 0.01); t.length / 3 > most && limit < 0.1; limit += 0.01) t = mesh(limit);
    const ids = new Int32Array(wide * wide).fill(-1), v: number[] = []; let p = 0;
    const put = (x: number, y: number, up: number) => { v.push(x, y, up); return p++; };
    // Seen from above the corners go round to the left.
    for (let i = 0; i < t.length; i++) { const q = t[i]; if (ids[q] < 0) ids[q] = put(at(q % wide), at(Math.floor(q / wide)), z[q]); t[i] = ids[q]; }
    for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3]; if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]) < 0) [t[i + 1], t[i + 2]] = [t[i + 2], t[i + 1]]; }
    // The sides, with a small step in at the bottom: the first layer spreads and would keep two blocks apart.
    const h = w / 2, corners = [[-h, -h], [h, -h], [h, h], [-h, h]], lower = corners.map(([x, y]) => put(x, y, 0.4)), foot = corners.map(([x, y]) => put(x - Math.sign(x) * 0.4, y - Math.sign(y) * 0.4, 0));
    const rim = [(i: number) => i, (i: number) => i * wide + n, (i: number) => n * wide + n - i, (i: number) => (n - i) * wide];
    for (let s = 0; s < 4; s++) {
      const e = (s + 1) % 4, up = Array.from({ length: wide }, (_, i) => ids[rim[s](n - i)]), all = [lower[s], lower[e], ...up], flat = all.map((q): [number, number] => { const [x, y, high] = [v[q * 3], v[q * 3 + 1], v[q * 3 + 2]]; return [s === 0 ? x : s === 1 ? y : s === 2 ? -x : -y, high]; });
      for (const q of g.triangulate([flat], 1e-6)) t.push(...q.map((k) => all[k]));
      t.push(foot[s], foot[e], lower[e], foot[s], lower[e], lower[s]);
    }
    t.push(foot[0], foot[2], foot[1], foot[0], foot[3], foot[2]);
    return new Manifold(new g.Mesh({ numProp: 3, vertProperties: Float32Array.from(v), triVerts: Uint32Array.from(t) }));
  }
  /** Cuts the locks into the underside of anything as big as the square. Use it to put a model of your own on a plate. */
  function locked(land: Manifold, square = L.square, deep = square): Manifold {
    const s = seat(); return land.subtract(Manifold.union(middles(count(square)).flatMap((x) => middles(count(deep)).map((y) => s.translate([x, y, 0])))));
  }
  /** Cuts a number into the underside, to be read with north up once the block is turned over sideways. */
  const numbered = (block: Manifold, n: number) => block.subtract(digits(g, n, 9).shape.mirror([1, 0]).extrude(0.41).translate([0, square0(block), -0.01]));
  /** The middle of the free strip between the locks. */
  const square0 = (block: Manifold) => { const b = block.boundingBox(), n = Math.round((b.max[1] - b.min[1]) / L.grid); return n % 2 ? L.grid / 2 : 0; };
  /** Print this first: three places for a stud, and three for a key on both long sides, each with the room of `FITS`, marked with one, two and three pits. Two strips and a small block tell which fit suits a printer. */
  function trial() {
    const wide = 26, deep = 40, at = (i: number) => (i - 1) * wide, body = eased(rect(3 * wide, deep - 2 * L.seam), 0, L.plate, 0.4, 0.4), pit = Manifold.cylinder(1, 0.9, 1, 32).translate([0, 0, L.plate - 0.6]);
    const cut = FITS.flatMap((f, i) => [place(f).translate([at(i), 0, 0]), pocket(f).rotate([0, 0, 90]).translate([at(i), -deep / 2, 0]), pocket(f).rotate([0, 0, -90]).translate([at(i), deep / 2, 0]), ...Array.from({ length: i + 1 }, (_, k) => pit.translate([at(i) + 10.2, (k - i / 2) * 3, 0]))]);
    return { strip: body.subtract(Manifold.union(cut)).add(Manifold.union(FITS.map((f, i) => bars(f).translate([at(i), 0, 0])))), block: eased(round(24, 24, 3), 0, L.ground, 0.4, 0.4).subtract(seat()) };
  }
  return { key, cap, stud, standing, plate, seat, ground, locked, numbered, trial };
}

// ---- Real land

/** Reads an 8-bit colour PNG without the help of a library. */
export function readPng(b: Buffer): { width: number; height: number; channels: number; data: Uint8Array } {
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  const width = b.readUInt32BE(16), height = b.readUInt32BE(20), channels = b[25] === 2 ? 3 : b[25] === 6 ? 4 : 0, parts: Buffer[] = [];
  if (b[24] !== 8 || !channels || b[28]) throw new Error("a kind of PNG this can't read");
  for (let o = 8; o + 8 <= b.length;) { const n = b.readUInt32BE(o); if (b.toString("latin1", o + 4, o + 8) === "IDAT") parts.push(b.subarray(o + 8, o + 8 + n)); o += 12 + n; }
  const raw = inflateSync(Buffer.concat(parts)), line = width * channels, data = new Uint8Array(line * height);
  for (let y = 0, i = 0; y < height; y++) {
    const how = raw[i++];
    for (let x = 0; x < line; x++) {
      const o = y * line + x, a = x >= channels ? data[o - channels] : 0, u = y ? data[o - line] : 0, c = x >= channels && y ? data[o - line - channels] : 0;
      let add = 0;
      if (how === 1) add = a; else if (how === 2) add = u; else if (how === 3) add = a + u >> 1; else if (how === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); add = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      data[o] = raw[i++] + add;
    }
  }
  return { width, height, channels, data };
}
const RAD = Math.PI / 180, EQUATOR = 40075016.7, TILES = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const across = (lon: number, z: number) => (lon + 180) / 360 * 2 ** z, down = (lat: number, z: number) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * 2 ** z;
/** Metres in one degree to the east and to the north, on the earth as it is, a little flat at the poles (WGS 84). */
export const perDegree = (lat: number) => { const c = (n: number) => Math.cos(n * lat * RAD); return { east: 111412.84 * c(1) - 93.5 * c(3) + 0.118 * c(5), north: 111132.92 - 559.82 * c(2) + 1.175 * c(4) }; };
/** Summits whose measured heights are published. A map with a point every 30 m cuts sharp tops off, by up to 100 m. Places and heights from Wikipedia. */
const SUMMITS: [name: string, lat: number, lon: number, metres: number][] = [
  ["Everest", 27.98833, 86.92528, 8849], ["K2", 35.8825, 76.51333, 8611], ["Kangchenjunga", 27.7025, 88.14667, 8586], ["Lhotse", 27.9617, 86.9333, 8516], ["Makalu", 27.88972, 87.08889, 8485], ["Cho Oyu", 28.09417, 86.66083, 8188],
  ["Dhaulagiri", 28.69611, 83.49528, 8167], ["Manaslu", 28.54944, 84.56194, 8163], ["Nanga Parbat", 35.2375, 74.58917, 8125], ["Annapurna", 28.59611, 83.82028, 8091], ["Gasherbrum I", 35.72444, 76.69639, 8080], ["Broad Peak", 35.81361, 76.56528, 8051],
  ["Gasherbrum II", 35.75833, 76.65333, 8034], ["Shishapangma", 28.35222, 85.77972, 8027], ["Nuptse", 27.96639, 86.89, 7861], ["Changtse", 28.02528, 86.91417, 7543], ["Pumori", 28.01556, 86.82806, 7165], ["Baruntse", 27.87167, 86.98, 7162], ["Ama Dablam", 27.86111, 86.86111, 6812],
];
export type Region = { /** middle */ lat: number; lon: number; /** metres, west to east and south to north */ wide: number; deep: number };
/** Heights in metres for a stretch of the earth, from the open Terrain Tiles. The answer takes metres east and north of the middle. */
export async function heights(r: Region, step: number): Promise<(east: number, north: number) => number> {
  if (Math.abs(r.lat) > 84) throw new Error("There are no heights this close to a pole");
  const zoom = Math.max(1, Math.min(14, Math.ceil(Math.log2(EQUATOR * Math.cos(r.lat * RAD) / 256 / step)))), { east: perLon, north: perLat } = perDegree(r.lat);
  const west = across(r.lon - r.wide / 2 / perLon, zoom), east = across(r.lon + r.wide / 2 / perLon, zoom), north = down(r.lat + r.deep / 2 / perLat, zoom), south = down(r.lat - r.deep / 2 / perLat, zoom);
  const x0 = Math.floor(west - 0.01), x1 = Math.floor(east + 0.01), y0 = Math.floor(north - 0.01), y1 = Math.floor(south + 0.01), nx = x1 - x0 + 1, ny = y1 - y0 + 1;
  if (nx * ny > 400) throw new Error("That is too much land in this detail. Take a smaller stretch");
  const W = nx * 256, all = new Float32Array(W * ny * 256), dir = join(dataDir(), "terrain"), todo = Array.from({ length: nx * ny }, (_, i) => [i % nx, Math.floor(i / nx)]);
  mkdirSync(dir, { recursive: true });
  const one = async ([i, j]: number[]) => {
    const n = 2 ** zoom, x = ((x0 + i) % n + n) % n, y = y0 + j, file = join(dir, `${zoom}-${x}-${y}.png`);
    let b: Buffer;
    try { b = readFileSync(file); readPng(b); } catch {
      let a: Response | undefined;
      for (let k = 0; k < 3 && !a?.ok; k++) a = await fetch(`${TILES}/${zoom}/${x}/${y}.png`, { signal: AbortSignal.timeout(20_000) }).catch(() => undefined);
      if (!a?.ok) throw new Error("The heights could not be fetched. Check the internet connection and try again");
      b = Buffer.from(await a.arrayBuffer()); replaceFile(file, b);
    }
    const { channels, data } = readPng(b);
    for (let v = 0; v < 256; v++) for (let u = 0; u < 256; u++) { const o = (v * 256 + u) * channels; all[(j * 256 + v) * W + i * 256 + u] = data[o] * 256 + data[o + 1] + data[o + 2] / 256 - 32768; }
  };
  await Promise.all(Array.from({ length: 8 }, async () => { for (let t; (t = todo.shift());) await one(t); }));
  const H = ny * 256, get = (u: number, v: number) => all[Math.min(H - 1, Math.max(0, v)) * W + Math.min(W - 1, Math.max(0, u))];
  // Between the points a smooth curve, so that a block doesn't show the squares of the map.
  const curve = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  const map = (e: number, n: number) => {
    const u = (across(r.lon + e / perLon, zoom) - x0) * 256 - 0.5, v = (down(r.lat + n / perLat, zoom) - y0) * 256 - 0.5, i = Math.floor(u), j = Math.floor(v);
    const row = (k: number) => curve(get(i - 1, k), get(i, k), get(i + 1, k), get(i + 2, k), u - i);
    return curve(row(j - 1), row(j), row(j + 1), row(j + 2), v - j);
  };
  // Raise the tops that are known to their real height, fading out over a few hundred metres.
  const tops = step > 125 ? [] : SUMMITS.flatMap(([, lat, lon, metres]) => {
    const e0 = (lon - r.lon) * perLon, n0 = (lat - r.lat) * perLat; if (Math.abs(e0) > r.wide / 2 - 300 || Math.abs(n0) > r.deep / 2 - 300) return [];
    let z = -Infinity, e = 0, n = 0; for (let a = -240; a <= 240; a += 15) for (let b = -240; b <= 240; b += 15) { const h = map(e0 + a, n0 + b); if (h > z) { z = h; e = e0 + a; n = n0 + b; } }
    const more = metres - z; return more > 0 && more < 250 ? [{ e, n, more }] : [];
  });
  return tops.length ? (e, n) => { let z = map(e, n); for (const t of tops) { const d = (e - t.e) ** 2 + (n - t.n) ** 2; if (d < 1e6) z += t.more * Math.exp(-d / 40_000); } return z; } : map;
}

// ---- Sets

export type Circuit = { id: string; place: string; name: string; length: number; line: number[][] };
export const CIRCUITS = atlas.circuits as Circuit[];
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function circuit(name: string): Circuit {
  const q = plain(name), hit = q ? CIRCUITS.filter((c) => c.id === name || plain(`${c.place} ${c.name}`).includes(q)) : [];
  const exact = hit.filter((c) => c.id === name || plain(c.place) === q || plain(c.name) === q);
  if (exact.length === 1) return exact[0];
  if (hit.length === 1) return hit[0];
  throw new Error(`${hit.length ? `"${name}" could be several circuits` : `There is no circuit called "${name}"`}. Choose from: ${(hit.length ? hit : CIRCUITS).map((c) => `${c.name} (${c.place})`).join(", ")}`);
}
export type Order = {
  /** a circuit by name, or a stretch of land */ circuit?: string; land?: { lat: number; lon: number; /** km from west to east */ km: number };
  /** mm */ square?: number; /** squares from west to east and from south to north */ squares?: [number, number];
  /** how many times steeper than it is; left out, it is chosen */ steeper?: number; /** the outer edges come down to the common height, so other sets join; off, the land is cut off where it ends */ meets?: boolean; fit?: number;
  /** fir trees beside the track, placed by eye and not from a map */ trees?: boolean;
};
export type Block = { /** cut into the underside: 1 is the north-west corner, then as one reads */ number: number; col: number; row: number; land: Manifold; /** pieces of road, printed flat and pressed in */ road?: Manifold; /** the same road as it lies in the land, for pictures */ laid?: Manifold };
export type LandSet = { /** a circuit as it was laid, in metres of real life: once round, and from its lowest to its highest point */ track?: { length: number; rise: number }; title: string; blocks: Block[]; squares: [number, number]; square: number; /** one to so many */ scale: number; steeper: number; highest: number; name?: string };
const ROAD = { half: 2.1, deep: 1.4, thick: 1.6, room: 0.15 };
const step = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Builds the blocks of a circuit or a stretch of land. */
export async function makeLand(o: Order, tell: (t: string) => void = () => {}): Promise<LandSet> {
  if (!o.circuit === !o.land) throw new Error("Name a circuit, or give the middle and width of a stretch of land");
  const g = await geometry(), k = kit(g, o.fit), S = o.square ?? L.square, meets = o.meets ?? true;
  if (S % L.grid || S < 100 || S > 400) throw new Error("Land blocks are 100, 150, 200, 250, 300, 350 or 400 mm square");
  const c = o.circuit ? circuit(o.circuit) : undefined;
  let lat: number, lon: number, line: number[][] = [], M: number, C: number, R: number;
  if (c) {
    const la = c.line.map((p) => p[1]), lo = c.line.map((p) => p[0]); lat = (Math.min(...la) + Math.max(...la)) / 2; lon = (Math.min(...lo) + Math.max(...lo)) / 2;
    const { east, north } = perDegree(lat); line = c.line.map(([x, y]) => [(x - lon) * east, (y - lat) * north]);
    const w = 2 * Math.max(...line.map((p) => Math.abs(p[0]))), h = 2 * Math.max(...line.map((p) => Math.abs(p[1]))), scaleFor = (a: number, b: number) => Math.max(w / (a * S - 44), h / (b * S - 44));
    // Two squares for the short side, and as many for the long side as still make the track larger.
    if (o.squares) [C, R] = o.squares; else { [C, R] = [2, 2]; const long = Math.max(w, h) / Math.min(w, h) > 1.3; if (long) { if (w > h) C = 3; else R = 3; } }
    M = scaleFor(C, R);
  } else { ({ lat, lon } = o.land!); [C, R] = o.squares ?? [2, 2]; if (!(o.land!.km > 0)) throw new Error("The width of the land has to be more than 0 km"); M = o.land!.km * 1000 / (C * S); }
  if (![C, R].every((n) => Number.isInteger(n) && n >= 1 && n <= 12) || C * R > 48) throw new Error("A set has 1 to 12 squares each way, and 48 at most. Make the next stretch as a set of its own");
  const W = C * S, D = R * S;
  tell("Fetching the heights");
  const metres = await heights({ lat, lon, wide: (W + 12) * M, deep: (D + 12) * M }, M * 0.6);
  // A table of heights in mm of model, a little smoothed for circuits, whose hills are small and whose data is coarse.
  const cell = 0.6, pad = 6, nx = Math.round((W + 2 * pad) / cell) + 1, ny = Math.round((D + 2 * pad) / cell) + 1;
  let T = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) T[j * nx + i] = metres((i * cell - pad - W / 2) * M, (j * cell - pad - D / 2) * M) / M;
  const blur = (times: number) => { for (let q = 0; q < times; q++) for (const d of [1, nx]) { const t = T.slice(); for (let i = d; i < t.length - d; i++) t[i] = (T[i - d] + 2 * T[i] + T[i + d]) / 4; T = t; } };
  if (c) blur(40);
  let low = Infinity, high = -Infinity; for (let j = pad / cell; j < ny - pad / cell; j++) for (let i = pad / cell; i < nx - pad / cell; i++) { const z = T[j * nx + i]; if (z < low) low = z; if (z > high) high = z; }
  // Flat land is drawn steeper, or nothing of it would be seen; a peak stays near its own shape.
  const steeper = o.steeper ?? Math.round(10 * Math.min(c ? 3 : 2.5, Math.max(1, (c ? 30 : 78) * Math.sqrt(S / 150) / Math.max(1, high - low)))) / 10;
  const read = !c ? (x: number, y: number) => Math.max(low, metres(x * M, y * M) / M) : (x: number, y: number) => { const u = Math.min(nx - 1.001, Math.max(0, (x + W / 2 + pad) / cell)), v = Math.min(ny - 1.001, Math.max(0, (y + D / 2 + pad) / cell)), i = Math.floor(u), j = Math.floor(v), a = j * nx + i, s = u - i, t = v - j; return (T[a] * (1 - s) + T[a + 1] * s) * (1 - t) + (T[a + nx] * (1 - s) + T[a + nx + 1] * s) * t; };
  const rim = Math.min(c ? 20 : 17, S / 4), base = (x: number, y: number) => { const z = L.ground + (read(x, y) - low) * steeper; return meets ? L.ground + (z - L.ground) * step(0, rim, Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(y))) : z; };
  // Circuits stand on contour steps, as on an architect's model: gentle hills would hardly be seen otherwise. Six layers of 0.2 mm each.
  const RISE = 1.2, stepped = (x: number, y: number) => RISE * Math.floor(base(x, y) / RISE + 1e-6);
  let track: LandSet["track"], height = base, roadAt: CrossSection | undefined, groove: CrossSection | undefined, verge: CrossSection | undefined, toRoad = (_x: number, _y: number) => 99;
  if (c) {
    tell("Laying the track");
    // Corners of the map become bends, then the road gets one height across its width.
    let p = line.map(([x, y]) => [x / M, y / M]); if (Math.hypot(p[0][0] - p.at(-1)![0], p[0][1] - p.at(-1)![1]) < 1) p.pop();
    const n = p.length, fine: number[][] = [];
    for (let i = 0; i < n; i++) { const [a, b, d, e] = [p[(i + n - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]], len = Math.hypot(d[0] - b[0], d[1] - b[1]), m = Math.max(1, Math.ceil(len / 0.8)), la = Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1])), le = Math.max(0.01, Math.hypot(e[0] - d[0], e[1] - d[1]));
      const tan = (q: number) => [((b[q] - a[q]) / la * len + (d[q] - b[q]) / len * la) / (la + len) * len, ((d[q] - b[q]) / len * le + (e[q] - d[q]) / le * len) / (le + len) * len], tx = tan(0), ty = tan(1);
      for (let s = 0; s < m; s++) { const t = s / m, h1 = 2 * t ** 3 - 3 * t * t + 1, h2 = t ** 3 - 2 * t * t + t, h3 = 3 * t * t - 2 * t ** 3, h4 = t ** 3 - t * t; fine.push([h1 * b[0] + h2 * tx[0] + h3 * d[0] + h4 * tx[1], h1 * b[1] + h2 * ty[0] + h3 * d[1] + h4 * ty[1]]); } }
    let z = fine.map(([x, y]) => base(x, y)); for (let q = 0; q < 30; q++) z = z.map((v, i) => (z[(i + z.length - 1) % z.length] + 2 * v + z[(i + 1) % z.length]) / 4);
    track = { length: Math.round(fine.reduce((a, [x, y], i) => { const [u, v] = fine[(i + 1) % fine.length]; return a + Math.hypot(u - x, v - y); }, 0) * M), rise: Math.round((Math.max(...z) - Math.min(...z)) / steeper * M) };
    const bins = new Map<number, number[]>(), B = 12, bin = (x: number, y: number) => Math.floor((x + 5000) / B) * 10000 + Math.floor((y + 5000) / B);
    fine.forEach(([x, y], i) => { const b = bin(x, y); (bins.get(b) ?? bins.set(b, []).get(b)!).push(i); });
    height = (x, y) => {
      let sum = 0, all = 0, near = 99;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of bins.get(bin(x + a * B, y + b * B)) ?? []) { const d = Math.hypot(fine[i][0] - x, fine[i][1] - y); if (d > 11) continue; near = Math.min(near, d); const w = 1 / (0.3 + d * d) ** 2; sum += w * z[i]; all += w; }
      const z0 = base(x, y); return all ? z0 + (sum / all - z0) * (1 - step(3.2, 5.5, near)) : z0;
    };
    toRoad = (x, y) => { let near = 99; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of bins.get(bin(x + a * B, y + b * B)) ?? []) near = Math.min(near, Math.hypot(fine[i][0] - x, fine[i][1] - y)); return near; };
    const pen = (r: number) => { const dots = fine.map(([x, y]) => g.CrossSection.circle(r, 32).translate([x, y])), bits: CrossSection[] = []; for (let i = 0; i < dots.length; i++) bits.push(g.CrossSection.hull([dots[i], dots[(i + 1) % dots.length]])); return g.CrossSection.union(bits).simplify(0.01); };
    roadAt = pen(ROAD.half); groove = pen(ROAD.half + ROAD.room); verge = pen(5.5);
  }
  // Woods: one place in each 6.5 mm, a little off the grid, and only where a slow wave says there is a wood.
  const chance = (i: number, j: number, k: number) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); }, woods: number[][] = [], STEP = 6.5;
  if (o.trees) for (let i = Math.ceil(-W / 2 / STEP); i * STEP < W / 2; i++) for (let j = Math.ceil(-D / 2 / STEP); j * STEP < D / 2; j++) {
    const x = (i + (chance(i, j, 1) - 0.5) * 0.7) * STEP, y = (j + (chance(i, j, 2) - 0.5) * 0.7) * STEP, wood = Math.sin(x / 23 + 1) + Math.sin(y / 19 + 2) + Math.sin((x + y) / 31);
    if (wood > 0.15 + chance(i, j, 3) * 0.5 && toRoad(x, y) > 7 && Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(y)) > 4) woods.push([x, y, 0.8 + chance(i, j, 4) * 0.5]);
  }
  const fir = g.Manifold.union([[1.9, 0.9, -1.2, 2.6], [1.5, 0.45, 1.3, 5.6]].map(([a, b, from, to]) => g.Manifold.cylinder(to - from, a, b, 12).translate([0, 0, from])));
  const blocks: Block[] = [], inside = S - 2 * L.gap;
  for (let row = 0; row < R; row++) for (let col = 0; col < C; col++) {
    tell(`Shaping square ${blocks.length + 1} of ${C * R}`);
    const cx = (col - (C - 1) / 2) * S, cy = (row - (R - 1) / 2) * S, f = S / inside, h = (x: number, y: number) => Math.max(L.least, height(cx + x * f, cy + y * f));
    const here = (cs: CrossSection) => cs.translate([-cx, -cy]).scale(1 / f), mine = (cs: CrossSection) => here(cs).intersect(g.CrossSection.square([inside, inside], true));
    // Both sides of a seam get the heights of the seam itself, so nothing steps between two blocks.
    let whole = k.ground(S, h, cell, 0.02, 60_000);
    if (verge) {
      // The steps are cut along the contour lines themselves, so their edges run clean. A strip beside the road keeps its smooth slope.
      const hills = k.ground(S, (x, y) => Math.max(L.least, base(cx + x * f, cy + y * f)), cell, 0.01), strip = here(verge).extrude(400), first = Math.round(L.ground / RISE), top = hills.boundingBox().max[2], steps = [k.ground(S, () => L.ground, 10)];
      for (let i = first + 1; i * RISE < top; i++) steps.push(hills.slice(i * RISE).simplify(0.015).extrude(RISE + 0.01).translate([0, 0, (i - 1) * RISE - 0.01]));
      whole = g.Manifold.union(steps).subtract(strip).add(whole.intersect(strip));
    }
    let land = whole, road: Manifold | undefined, laid: Manifold | undefined;
    if (roadAt && groove && mine(roadAt).area() > 6) {
      const top = 400, way = here(groove).intersect(g.CrossSection.square([S + 2, S + 2], true)).extrude(top), under = k.ground(S + 4, (x, y) => Math.max(L.least - 1, h(Math.min(inside / 2, Math.max(-inside / 2, x)), Math.min(inside / 2, Math.max(-inside / 2, y))) - ROAD.deep), cell, 0.02);
      land = whole.subtract(way.subtract(under)); laid = mine(roadAt).extrude(top).subtract(under).intersect(under.translate([0, 0, ROAD.thick]));
      road = g.Manifold.union(mine(roadAt).decompose().filter((q) => q.area() > 6).map((q) => q.extrude(ROAD.thick)));
    }
    const mineToo = woods.filter(([x, y]) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) < S / 2 - 3);
    if (mineToo.length) land = land.add(g.Manifold.union(mineToo.map(([x, y, s]) => fir.scale([s, s, s]).translate([x - cx, y - cy, c ? stepped(x, y) : h(x - cx, y - cy)]))));
    const number = (R - 1 - row) * C + col + 1;
    blocks.push({ number, col, row, land: k.numbered(k.locked(land, S), number), ...(road ? { road, laid } : {}) });
  }
  blocks.sort((a, b) => a.number - b.number);
  return { ...(track ? { track } : {}), title: c ? c.name : "", blocks, squares: [C, R], square: S, scale: Math.round(M * 1000), steeper, highest: Math.round(high * M) };
}
export const stlOf = (s: Manifold): Buffer => toStl(flatten(fromSolid(s)));
/** Words for where the shapes come from. The heights ask to be credited wherever they are used. */
export const CREDIT = {
  heights: "Heights: Terrain Tiles by Mapzen on AWS Open Data, https://registry.opendata.aws/terrain-tiles, built from SRTM, GMTED2010 and 3DEP (courtesy of the U.S. Geological Survey), EU-DEM (produced using Copernicus data and information funded by the European Union), ETOPO1 (NOAA) and others, https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
  circuits: "Track lines: f1-circuits by Tomislav Bacinger, MIT, https://github.com/bacinger/f1-circuits. Not official, and not approved by Formula One.",
};
