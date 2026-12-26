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
  /** room between a lock and its place, each side. The ribs, nubs and tapers below take it up, so that nothing rattles */ fit: 0.08,
  /** a square is this much smaller than its place, each side */ gap: 0.15,
};
const L = LAND;
/** Bow-tie key: half its length, half its width at the end and in the middle, the floor under it. */
export const KEY = { half: 8, wide: 4.8, neck: 2.3, floor: 2, height: 5.7, pry: 10.2, /** how far its ribs stand out: a little more than the room, so they are squeezed */ rib: 0.14 };
/** Stud: a spring clip that stays in the plate. Its two hooks hold the block from inside, and lean on its slope a few hundredths of a mm, which pulls it down. */
export const STUD = { thick: 6, foot: 8.1, flange: 2, leg: 1.5, out: 5.85, peak: 6.85 };
/** The place for a stud under a block, and the two bars on the plate that keep the block from sliding. */
export const SEAT = { half: 6.2, bars: 3, wall: 3.6, inside: 7.5, high: 8 };

export type Kit = ReturnType<typeof kit>;
/** The locks, plates and blocks. `fit` is the room each side of a lock: more for a printer that prints fat. */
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
    // Two ribs on each slanted side. They start above the lower edge, so the key finds its place first and is then pressed home.
    const flank = (x: number) => KEY.neck + (KEY.wide - KEY.neck) * x / KEY.half, r = 0.5, dot = CrossSection.circle(r, 24), ribs = Manifold.union([2.6, 5.4].flatMap((x) => [-1, 1].map((s) => { const y = flank(x) + KEY.rib - r; return Manifold.hull([slab(dot.translate([x, s * (y - 0.3)]), 0.9, 1), slab(dot.translate([x, s * y]), 1.9, KEY.height)]); })));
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
    const nub = new CrossSection([[s.foot - 0.01, 0.5], [s.foot + 0.22 + fit, 1.1], [s.foot - 0.01, 1.7]]);
    return CrossSection.union([rect(2 * s.foot, s.flange).translate([0, s.flange / 2]), nub, nub.mirror([1, 0]), side, side.mirror([1, 0])]).extrude(s.thick);
  }
  /** The stud as it stands in its plate, with the plate's underside at 0. */
  const standing = () => stud().translate([0, 0, -STUD.thick / 2]).rotate([90, 0, 0]).translate([0, 0, 0.1]);

  function plate(square = L.square, deep = square): Manifold {
    const xs = middles(count(square)), ys = middles(count(deep)), cut: Manifold[] = [], bars: Manifold[] = [];
    const body = eased(rect(square - 2 * L.gap, deep - 2 * L.gap), 0, L.plate, 0.4, 0.4);
    const slot = 2 * fit + STUD.thick, place = Manifold.union([slab(rect(2 * (STUD.out + 0.25), slot), -1, 20), slab(rect(2 * (STUD.foot + 0.1 + fit), slot), -1, STUD.flange + 0.2)]);
    // The bars are wider at the foot, so a block goes on easily and sits tight once it is down.
    const y0 = slot / 2, barAt = (room: number, from: number, to: number) => { const y1 = SEAT.half - room; return slab(round(2 * y1, y1 - y0, 1.3).translate([0, (y0 + y1) / 2]), from, to); }, tight = fit / 2;
    const bar = Manifold.hull([barAt(tight, L.plate - 0.5, L.plate + 1), barAt(tight + 0.12, L.plate + SEAT.bars - 0.8, L.plate + SEAT.bars - 0.79), barAt(tight + 0.7, L.plate + SEAT.bars - 0.01, L.plate + SEAT.bars)]);
    for (const x of xs) for (const y of ys) { cut.push(place.translate([x, y, 0])); bars.push(bar.translate([x, y, 0]), bar.mirror([0, 1, 0]).translate([x, y, 0])); }
    // Open between the locks: 20 mm beams stay under every lock, with a softened edge above and below. It saves plastic and lets the plate lie flat.
    const window = (x: number, y: number, r: number) => { const w = round(x, y, r), edge = (z: number, up: number) => Manifold.hull([slab(w, z, z + 0.01), slab(w.offset(1, "Round", 2, 48), z + up, z + up + 0.01)]); return Manifold.union([slab(w, -1, 20), edge(L.plate - 1, 1.01), edge(0.99, -1.01)]); };
    const field = window(30, 30, 9), gaps = (all: number[]) => all.slice(1).map((v, i) => (v + all[i]) / 2);
    for (const x of gaps(xs)) for (const y of gaps(ys)) cut.push(field.translate([x, y, 0]));
    const side = window(26, 8, 3.9), strip = 10;
    for (const x of gaps(xs)) for (const s of [-1, 1]) cut.push(side.translate([x, s * (deep / 2 - strip), 0]));
    for (const y of gaps(ys)) for (const s of [-1, 1]) cut.push(side.rotate([0, 0, 90]).translate([s * (square / 2 - strip), y, 0]));
    // A slot for a screwdriver at the end of each key, to lift it out.
    const pocket = slab(wing(fit).add(rect(KEY.pry - 5, 3.6).translate([(KEY.pry + 5) / 2, 0])), KEY.floor, 20).add(eased(wing(fit).hull().offset(0.4, "Miter").intersect(rect(60, 60)), L.plate - 0.4, 20, 0.4, 0));
    for (const x of xs) cut.push(pocket.rotate([0, 0, 90]).translate([x, -deep / 2, 0]), pocket.rotate([0, 0, -90]).translate([x, deep / 2, 0]));
    for (const y of ys) cut.push(pocket.translate([-square / 2, y, 0]), pocket.rotate([0, 0, 180]).translate([square / 2, y, 0]));
    return body.subtract(Manifold.union(cut)).add(Manifold.union(bars));
  }
  /** What is taken out under a block for one lock. The same whichever way the block is turned. */
  function seat(): Manifold {
    const m = SEAT, at = (z: number, half: number) => slab(rect(2 * half, 2 * half), z, z + 0.01);
    return Manifold.union([Manifold.hull([at(-0.01, m.half + 0.5), at(0.5, m.half)]), slab(rect(2 * m.half, 2 * m.half), 0, m.wall), Manifold.hull([at(m.wall - 0.01, m.half), at(m.wall + m.inside - m.half, m.inside)]), slab(rect(2 * m.inside, 2 * m.inside), m.wall + m.inside - m.half, m.high)]);
  }
  /** Land from a height for every place, the middle of the square at 0, 0. */
  function ground(square: number, height: (x: number, y: number) => number, cell = 0.6): Manifold {
    const n = Math.max(2, Math.round(square / cell)), w = square - 2 * L.gap, at = (i: number) => (i / n - 0.5) * w, wide = n + 1, v = new Float32Array((wide * wide + 8 * n + 1) * 3), t: number[] = [];
    let p = 0; const put = (x: number, y: number, z: number) => { v[p * 3] = x; v[p * 3 + 1] = y; v[p * 3 + 2] = z; return p++; };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) put(at(i), at(j), height(at(i), at(j)));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * wide + i, b = a + 1, c = a + wide, d = c + 1; if (Math.abs(v[a * 3 + 2] - v[d * 3 + 2]) < Math.abs(v[b * 3 + 2] - v[c * 3 + 2])) t.push(a, b, d, a, d, c); else t.push(a, b, c, b, d, c); }
    // The sides, with a small step in at the bottom: the first layer spreads and would keep two blocks apart.
    const ring = Array.from({ length: 4 * n }, (_, k) => { const s = Math.floor(k / n), i = k % n; return s === 0 ? i : s === 1 ? i * wide + n : s === 2 ? n * wide + n - i : (n - i) * wide; });
    const lower = ring.map((q) => put(v[q * 3], v[q * 3 + 1], 0.4)), foot = ring.map((q) => put(v[q * 3] * (1 - 0.8 / w), v[q * 3 + 1] * (1 - 0.8 / w), 0)), mid = put(0, 0, 0);
    for (let k = 0; k < ring.length; k++) { const l = (k + 1) % ring.length; t.push(lower[k], lower[l], ring[l], lower[k], ring[l], ring[k], foot[k], foot[l], lower[l], foot[k], lower[l], lower[k], mid, foot[l], foot[k]); }
    return new Manifold(new g.Mesh({ numProp: 3, vertProperties: v, triVerts: Uint32Array.from(t) }));
  }
  /** Cuts the locks into the underside of anything as big as the square. Use it to put a model of your own on a plate. */
  function locked(land: Manifold, square = L.square, deep = square): Manifold {
    const s = seat(); return land.subtract(Manifold.union(middles(count(square)).flatMap((x) => middles(count(deep)).map((y) => s.translate([x, y, 0])))));
  }
  /** Cuts a number into the underside, to be read with north up once the block is turned over sideways. */
  const numbered = (block: Manifold, n: number) => block.subtract(digits(g, n, 9).shape.mirror([1, 0]).extrude(0.41).translate([0, square0(block), -0.01]));
  /** The middle of the free strip between the locks. */
  const square0 = (block: Manifold) => { const b = block.boundingBox(), n = Math.round((b.max[1] - b.min[1]) / L.grid); return n % 2 ? L.grid / 2 : 0; };
  /** A small corner of a plate and of a block: ten minutes of printing that show whether the locks fit. */
  const trial = () => ({ plate: plate(50), block: locked(ground(50, () => L.ground, 5), 50) });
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
export type Region = { /** middle */ lat: number; lon: number; /** metres, west to east and south to north */ wide: number; deep: number };
/** Heights in metres for a stretch of the earth, from the open Terrain Tiles. The answer takes metres east and north of the middle. */
export async function heights(r: Region, step: number): Promise<(east: number, north: number) => number> {
  if (Math.abs(r.lat) > 84) throw new Error("There are no heights this close to a pole");
  const zoom = Math.max(1, Math.min(14, Math.ceil(Math.log2(EQUATOR * Math.cos(r.lat * RAD) / 256 / step)))), perLon = EQUATOR / 360 * Math.cos(r.lat * RAD), perLat = EQUATOR / 360;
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
  return (e, n) => {
    const u = (across(r.lon + e / perLon, zoom) - x0) * 256 - 0.5, v = (down(r.lat + n / perLat, zoom) - y0) * 256 - 0.5, i = Math.floor(u), j = Math.floor(v);
    const row = (k: number) => curve(get(i - 1, k), get(i, k), get(i + 1, k), get(i + 2, k), u - i);
    return curve(row(j - 1), row(j), row(j + 1), row(j + 2), v - j);
  };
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
export type LandSet = { title: string; blocks: Block[]; squares: [number, number]; square: number; /** one to so many */ scale: number; steeper: number; highest: number; name?: string };
const ROAD = { half: 2.1, deep: 1.3, thick: 1.5, room: 0.12 };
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
    line = c.line.map(([x, y]) => [(x - lon) * EQUATOR / 360 * Math.cos(lat * RAD), (y - lat) * EQUATOR / 360]);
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
  blur(c ? 40 : 1);
  let low = Infinity, high = -Infinity; for (const z of T) { if (z < low) low = z; if (z > high) high = z; }
  // Flat land is drawn steeper, or nothing of it would be seen; a peak stays near its own shape.
  const steeper = o.steeper ?? Math.min(c ? 3 : 2.5, Math.max(1, (c ? 30 : 78) * Math.sqrt(S / 150) / Math.max(1, high - low)));
  const read = (x: number, y: number) => { const u = Math.min(nx - 1.001, Math.max(0, (x + W / 2 + pad) / cell)), v = Math.min(ny - 1.001, Math.max(0, (y + D / 2 + pad) / cell)), i = Math.floor(u), j = Math.floor(v), a = j * nx + i, s = u - i, t = v - j; return (T[a] * (1 - s) + T[a + 1] * s) * (1 - t) + (T[a + nx] * (1 - s) + T[a + nx + 1] * s) * t; };
  const rim = Math.min(c ? 20 : 17, S / 4), base = (x: number, y: number) => { const z = L.ground + (read(x, y) - low) * steeper; return meets ? L.ground + (z - L.ground) * step(0, rim, Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(y))) : z; };
  // Circuits stand on contour steps, as on an architect's model: gentle hills would hardly be seen otherwise. Each riser is as wide as one line of plastic.
  const RISE = 1.2, stepped = (x: number, y: number) => { const z = base(x, y), f = z / RISE, i = Math.floor(f), wide = Math.min(1, Math.max(0.02, Math.hypot(base(x + 1, y) - base(x - 1, y), base(x, y + 1) - base(x, y - 1)) / 2 * 0.7 / RISE)); return RISE * (i + step(1 - wide, 1, f - i)); };
  let height = base, roadAt: CrossSection | undefined, groove: CrossSection | undefined, toRoad = (_x: number, _y: number) => 99;
  if (c) {
    tell("Laying the track");
    // Corners of the map become bends, then the road gets one height across its width.
    let p = line.map(([x, y]) => [x / M, y / M]); if (Math.hypot(p[0][0] - p.at(-1)![0], p[0][1] - p.at(-1)![1]) < 1) p.pop();
    const n = p.length, fine: number[][] = [];
    for (let i = 0; i < n; i++) { const [a, b, d, e] = [p[(i + n - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]], len = Math.hypot(d[0] - b[0], d[1] - b[1]), m = Math.max(1, Math.ceil(len / 0.8)), la = Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1])), le = Math.max(0.01, Math.hypot(e[0] - d[0], e[1] - d[1]));
      const tan = (q: number) => [((b[q] - a[q]) / la * len + (d[q] - b[q]) / len * la) / (la + len) * len, ((d[q] - b[q]) / len * le + (e[q] - d[q]) / le * len) / (le + len) * len], tx = tan(0), ty = tan(1);
      for (let s = 0; s < m; s++) { const t = s / m, h1 = 2 * t ** 3 - 3 * t * t + 1, h2 = t ** 3 - 2 * t * t + t, h3 = 3 * t * t - 2 * t ** 3, h4 = t ** 3 - t * t; fine.push([h1 * b[0] + h2 * tx[0] + h3 * d[0] + h4 * tx[1], h1 * b[1] + h2 * ty[0] + h3 * d[1] + h4 * ty[1]]); } }
    let z = fine.map(([x, y]) => base(x, y)); for (let q = 0; q < 30; q++) z = z.map((v, i) => (z[(i + z.length - 1) % z.length] + 2 * v + z[(i + 1) % z.length]) / 4);
    const bins = new Map<number, number[]>(), B = 12, bin = (x: number, y: number) => Math.floor((x + 5000) / B) * 10000 + Math.floor((y + 5000) / B);
    fine.forEach(([x, y], i) => { const b = bin(x, y); (bins.get(b) ?? bins.set(b, []).get(b)!).push(i); });
    height = (x, y) => {
      let sum = 0, all = 0, near = 99;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of bins.get(bin(x + a * B, y + b * B)) ?? []) { const d = Math.hypot(fine[i][0] - x, fine[i][1] - y); if (d > 11) continue; near = Math.min(near, d); const w = 1 / (0.3 + d * d) ** 2; sum += w * z[i]; all += w; }
      const z0 = stepped(x, y); return all ? z0 + (sum / all - z0) * (1 - step(3.2, 5.5, near)) : z0;
    };
    toRoad = (x, y) => { let near = 99; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of bins.get(bin(x + a * B, y + b * B)) ?? []) near = Math.min(near, Math.hypot(fine[i][0] - x, fine[i][1] - y)); return near; };
    const pen = (r: number) => { const dots = fine.map(([x, y]) => g.CrossSection.circle(r, 32).translate([x, y])), bits: CrossSection[] = []; for (let i = 0; i < dots.length; i++) bits.push(g.CrossSection.hull([dots[i], dots[(i + 1) % dots.length]])); return g.CrossSection.union(bits).simplify(0.01); };
    roadAt = pen(ROAD.half); groove = pen(ROAD.half + ROAD.room);
  }
  // Woods: one place in each 6.5 mm, a little off the grid, and only where a slow wave says there is a wood.
  const chance = (i: number, j: number, k: number) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); }, woods: number[][] = [], STEP = 6.5;
  if (o.trees) for (let i = Math.ceil(-W / 2 / STEP); i * STEP < W / 2; i++) for (let j = Math.ceil(-D / 2 / STEP); j * STEP < D / 2; j++) {
    const x = (i + (chance(i, j, 1) - 0.5) * 0.7) * STEP, y = (j + (chance(i, j, 2) - 0.5) * 0.7) * STEP, wood = Math.sin(x / 23 + 1) + Math.sin(y / 19 + 2) + Math.sin((x + y) / 31);
    if (wood > 0.15 + chance(i, j, 3) * 0.5 && toRoad(x, y) > 7 && Math.min(W / 2 - Math.abs(x), D / 2 - Math.abs(y)) > 4) woods.push([x, y, 0.8 + chance(i, j, 4) * 0.5]);
  }
  const fir = g.Manifold.union([[1.9, 0.9, -1.2, 2.6], [1.5, 0.45, 1.3, 5.6]].map(([a, b, from, to]) => g.Manifold.cylinder(to - from, a, b, 8).translate([0, 0, from])));
  const blocks: Block[] = [], inside = S - 2 * L.gap;
  for (let row = 0; row < R; row++) for (let col = 0; col < C; col++) {
    tell(`Shaping square ${blocks.length + 1} of ${C * R}`);
    const cx = (col - (C - 1) / 2) * S, cy = (row - (R - 1) / 2) * S, h = (x: number, y: number) => Math.max(L.least, height(cx + x, cy + y)), whole = k.ground(S, h, cell);
    let land = whole, road: Manifold | undefined, laid: Manifold | undefined;
    const mine = (cs: CrossSection) => cs.translate([-cx, -cy]).intersect(g.CrossSection.square([inside, inside], true));
    if (roadAt && groove && mine(roadAt).area() > 6) {
      const top = 400, way = groove.translate([-cx, -cy]).intersect(g.CrossSection.square([S + 2, S + 2], true)).extrude(top), under = k.ground(S + 4, (x, y) => Math.max(L.least - 1, h(Math.min(inside / 2, Math.max(-inside / 2, x)), Math.min(inside / 2, Math.max(-inside / 2, y))) - ROAD.deep), cell);
      land = whole.subtract(way.subtract(under)); laid = mine(roadAt).extrude(top).subtract(under).intersect(under.translate([0, 0, ROAD.thick]));
      road = g.Manifold.union(mine(roadAt).decompose().filter((q) => q.area() > 6).map((q) => q.extrude(ROAD.thick)));
    }
    // A layer is 0.2 mm high: the surface may move by less than half of that to keep the file small.
    for (const mm of [0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08]) if (land.numTri() > (c ? 30_000 : 42_000)) land = land.simplify(mm);
    const mineToo = woods.filter(([x, y]) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) < S / 2 - 3);
    if (mineToo.length) land = land.add(g.Manifold.union(mineToo.map(([x, y, s]) => fir.scale([s, s, s]).translate([x - cx, y - cy, h(x - cx, y - cy)]))));
    const number = (R - 1 - row) * C + col + 1;
    blocks.push({ number, col, row, land: k.numbered(k.locked(land, S), number), ...(road ? { road, laid } : {}) });
  }
  blocks.sort((a, b) => a.number - b.number);
  return { title: c ? c.name : "", blocks, squares: [C, R], square: S, scale: Math.round(M * 1000), steeper: Math.round(steeper * 10) / 10, highest: Math.round(high * M) };
}
export const stlOf = (s: Manifold): Buffer => toStl(flatten(fromSolid(s)));
/** Words for where the shapes come from. The heights ask to be credited wherever they are used. */
export const CREDIT = {
  heights: "Heights: Terrain Tiles by Mapzen on AWS Open Data, https://registry.opendata.aws/terrain-tiles, built from SRTM, GMTED2010 and 3DEP (courtesy of the U.S. Geological Survey), EU-DEM (produced using Copernicus data and information funded by the European Union), ETOPO1 (NOAA) and others, https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
  circuits: "Track lines: f1-circuits by Tomislav Bacinger, MIT, https://github.com/bacinger/f1-circuits. Not official, and not approved by Formula One.",
};
