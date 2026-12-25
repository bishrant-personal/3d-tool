// Cuts a part that is too big for the plate into pieces that fit, with something to hold each joint and numbers to put it back together.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CrossSection, Manifold, ManifoldToplevel, Mat4 } from "manifold-3d/manifold.js";
import { bowties, clips, Face, inside, keys, pins, screws, thickness, type Hold, type Loose, type Placed, type Site } from "./connect.ts";
import { isThin, jointName, suggest, type Connector, type Extra, type Kind, type Look } from "./joints.ts";
import { placement, settle, transform } from "./mesh.ts";
import { bestSide, hanging, type Box } from "./orient.ts";
import { flatten, fromSolid, geometry, toSolid, toStl, type Indexed } from "./solid.ts";

export { JOINTS, suggest } from "./joints.ts";

export type CutOptions = {
  /** Pieces along X, Y and Z. Worked out from the printer when left out. */
  grid?: number[];
  /** Exact cut positions in mm from the part's lowest corner, instead of a grid. */
  cuts?: { x?: number[]; y?: number[]; z?: number[] };
  /** How the pieces hold together. auto picks for each joint. */
  connector?: Connector;
  /** Width of a pin, thickness of a key, half the length of a bow-tie key or thread of a screw, mm. Chosen for each joint when left out. */
  size?: number;
  /** The older name of `size`. */
  dowel?: number;
  /** Gap all round between a pin and its hole, mm. */
  clearance?: number;
  numbers?: boolean;
};
export type CutJob = { dir: string; name: string; bodies: Indexed[]; /** usable width, depth and height */ room: number[]; resin?: boolean; options: CutOptions };
export type Joint = { id: number; axis: "x" | "y" | "z"; pieces: number[]; /** loose round pins */ dowels: number; diameter: number; numbered: boolean; area: number; kind: Kind; count: number; /** mm into each side */ depth: number; hold: Hold; why: string };
export type Piece = { id: number; name: string; file: string; /** in the assembled part's coordinates */ placed: string; size: number[]; at: number[]; volume: number; side: string; supports: boolean; /** support may stand on the plate only, so that none gets into the holes */ fromPlate?: boolean; brim: boolean; joints: number[]; advice: string[] };
export type Cut = { id: string; model: string; printer: string; size: number[]; grid: number[]; positions: { x: number[]; y: number[]; z: number[] }; pieces: Piece[]; joints: Joint[]; dowels: { diameter: number; length: number; count: number; file: string }[]; /** width, depth and height the printer has for a piece */ room?: number[]; /** everything loose except the round pins in `dowels` */ extras: Extra[]; clearance: number; warnings: string[]; suggestion: { connector: Connector; why: string }; /** what to push onto what, in order */ steps: string[]; guide: string };
export type Report = (part: number, step: string) => void;

const AXES = ["x", "y", "z"] as const;
const DEEP = 0.6;

/** The fewest pieces that each fit the room, turned whichever way works; ties go to the least cut area. */
export function planGrid(size: number[], room: number[]): number[] {
  const need = [...room].sort((a, b) => a - b);
  let best: { n: number[]; count: number; area: number } | undefined;
  const most = size.map((s) => Math.ceil(s / need[0]) + 1);
  for (let i = 1; i <= most[0]; i++) for (let j = 1; j <= most[1]; j++) for (let k = 1; k <= most[2]; k++) {
    const count = i * j * k;
    if (best && count > best.count) break;
    if (![size[0] / i, size[1] / j, size[2] / k].sort((a, b) => a - b).every((d, q) => d <= need[q] + 1e-6)) continue;
    const area = (i - 1) * size[1] * size[2] + (j - 1) * size[0] * size[2] + (k - 1) * size[0] * size[1];
    if (!best || count < best.count || area < best.area) best = { n: [i, j, k], count, area };
  }
  if (!best) throw new Error("The part is too big to cut into a reasonable number of pieces");
  return best.n;
}

/** Turns axis `a` to point up, keeping the frame right-handed: (x,y,z) becomes the next two axes, then `a`. */
const up = (a: number): Mat4 => { const m = Array(16).fill(0); m[15] = 1; [(a + 1) % 3, (a + 2) % 3, a].forEach((from, row) => { m[from * 4 + row] = 1; }); return m as unknown as Mat4; };
const down = (a: number): Mat4 => { const m = Array(16).fill(0); m[15] = 1; [(a + 1) % 3, (a + 2) % 3, a].forEach((from, row) => { m[row * 4 + from] = 1; }); return m as unknown as Mat4; };

/** Bars of a seven-segment digit, as x, y, width, height on a 4 by 7 field. */
const BARS = { a: [0, 6, 4, 1], b: [3, 3, 1, 4], c: [3, 0, 1, 4], d: [0, 0, 4, 1], e: [0, 0, 1, 4], f: [0, 3, 1, 4], g: [0, 3, 4, 1] } as const;
const DIGITS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];
export function digits(g: ManifoldToplevel, n: number, tall: number): { shape: CrossSection; half: number } {
  const k = tall / 7, text = String(n), width = text.length * 5.4 - 1.4;
  const parts = [...text].flatMap((d, i) => [...DIGITS[+d]].map((b) => {
    const [x, y, w, h] = BARS[b as keyof typeof BARS];
    return g.CrossSection.square([w * k, h * k]).translate((x + i * 5.4 - width / 2) * k, (y - 3.5) * k);
  }));
  return { shape: g.CrossSection.union(parts), half: Math.hypot(width, 7) * k / 2 };
}

/** What to try, best first, when a kind has no room. */
const INSTEAD: Record<Kind, Kind[]> = { dowels: ["key"], deep: ["key", "dowels"], pegs: ["key", "deep", "dowels"], key: ["deep", "dowels"], dovetail: ["key", "deep", "dowels"], snap: ["key", "deep", "dowels"], bolts: ["key", "deep", "dowels"], none: [] };
const RANK = { strong: 2, fair: 1, weak: 0 };

function make(f: Face, kind: Kind): Placed | undefined {
  const { resin } = f.s;
  switch (kind) {
    case "dowels": return pins(f, "dowels", 2, 2);
    case "deep": return pins(f, "deep", 3, 4);
    case "key": return keys(f, false);
    // Printed knobs stand on their layers, so short stout ones break less.
    case "pegs": {
      const ways = [() => pins(f, "pegs", 1.5, resin ? 3 : 1.5), () => keys(f, true)], [first, second] = isThin({ area: f.area, thick: f.thick, side: false }) ? ways.reverse() : ways, a = first();
      return a && a.hold !== "weak" && a.depth >= 1.5 * a.diameter ? a : better([a, second()]);
    }
    case "dovetail": return bowties(f);
    case "snap": return resin ? undefined : clips(f);
    case "bolts": return screws(f);
  }
}
/** The one that holds best; the earlier one when they are alike. */
const better = (all: (Placed | undefined)[]) => all.reduce((a, b) => !a || b && RANK[b.hold] > RANK[a.hold] ? b : a, undefined);
function choose(f: Face, asked: Connector, look: Look): Placed | undefined {
  if (asked === "none") return;
  const first = asked === "auto" ? undefined : make(f, asked);
  if (first) return first;
  const order: Kind[] = asked !== "auto" ? INSTEAD[asked] : f.s.resin ? ["pegs", "key", "deep", "dowels"] : isThin(look) ? ["key", "deep", "dowels"] : look.side ? ["deep", "key", "dowels"] : ["dowels", "key", "deep"];
  let best: Placed | undefined;
  for (const k of order) { best = better([best, make(f, k)]); if (best?.hold === "strong") break; }
  // A size that fits nowhere is better changed than left out.
  return best ?? (f.s.size ? choose(new Face({ ...f.s, size: undefined }, f.island), asked, look) : undefined);
}

const listed = (n: (number | string)[]) => n.length < 2 ? `${n[0] ?? ""}` : `${n.slice(0, -1).join(", ")} and ${n.at(-1)}`;

/** Six times the volume; negative when the triangles face inward. */
function signed({ points: p, triangles: t }: Indexed): number {
  let v = 0;
  for (let i = 0; i < t.length; i += 3) { const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); }
  return v;
}
/** A point well inside a region, as far from its edge as is quick to find. */
function deepest(region: CrossSection): number[] | undefined {
  for (const d of [4, 2, 1, 0.5, 0.25, 0.1, 0]) { const p = inside(d ? region.offset(-d) : region)[0]; if (p) return p; }
}

export async function cutUp(job: CutJob, report: Report = () => {}, /** no knobs, because one made a piece too long */ plain = false): Promise<Omit<Cut, "id" | "model" | "printer">> {
  const g = await geometry(), o = job.options, resin = !!job.resin, warnings: string[] = [];
  let reached = 0;
  const tell = (part: number, step: string) => { reached = Math.max(reached, Math.min(1, part)); report(reached, step); };
  tell(0.01, "Reading the shape");
  // A file drawn inside out has all its triangles the wrong way round, and nothing would be left of it.
  const inward = job.bodies.reduce((v, b) => v + signed(b), 0) < 0;
  const whole = await toSolid(inward ? job.bodies.map(({ points, triangles }) => ({ points, triangles: triangles.map((_, i) => triangles[i - i % 3 + 2 - i % 3]) })) : job.bodies);
  const box = whole.boundingBox(), low = [...box.min], size = box.max.map((m, i) => m - box.min[i]);
  const clearance = o.clearance ?? (resin ? 0.1 : 0.15), asked = o.connector ?? "auto", fixed = o.size ?? o.dowel;
  const need = [...job.room].sort((a, b) => a - b);
  const fits = (s: number[]) => [...s].sort((a, b) => a - b).every((d, i) => d <= need[i] + 0.01);

  // Where to cut
  const chosen = AXES.map((a) => o.cuts?.[a]);
  const exact = chosen.some((c) => c?.length);
  const grid = exact ? chosen.map((c) => (c?.length ?? 0) + 1) : o.grid ?? planGrid(size, job.room);
  if (grid.reduce((a, b) => a * b) > 125) throw new Error("That is more than 125 pieces. Scale the part down, or use a bigger printer.");
  if (grid.every((n) => n === 1)) throw new Error("This part already fits, so it doesn't need cutting. Give a grid or cut positions to cut it anyway.");
  const standing = AXES.map((_, a) => whole.transform(up(a)));
  // Each cell may be stretched up to the room its shape leaves it, so a cut can move to a better place.
  const cell = size.map((s, a) => s / grid[a]), order = [0, 1, 2].sort((a, b) => cell[a] - cell[b]), limit = [0, 0, 0];
  order.forEach((a, i) => { limit[a] = need[i]; });
  for (const c of chosen) { const s = [...c ?? []].sort((a, b) => a - b); if (s.some((x, i) => i && x > s[i - 1] && x - s[i - 1] < 2)) throw new Error("Two cuts are less than 2 mm apart, which leaves a sliver. Move them further apart, or leave one out."); }
  const places = grid.reduce((a, n) => a + n - 1, 0);
  /** Lines where other cuts cross this one, as thin strips to take away. */
  const lines = (a: number, at: number[][], from: number) => [(a + 1) % 3, (a + 2) % 3].flatMap((axis, k) => axis < from ? [] : at[axis].map((q) => g.CrossSection.square(k ? [1e4, 0.02] : [0.02, 1e4], true).translate(k ? 0 : q, k ? q : 0)));
  const even = AXES.map((_, a) => Array.from({ length: grid[a] - 1 }, (_, i) => low[a] + cell[a] * (i + 1)));
  let looked = 0;
  const positions = AXES.map((_, a) => {
    if (exact) return [...chosen[a] ?? []].sort((x, y) => x - y).map((p) => {
      if (p <= 1 || p >= size[a] - 1) throw new Error(`A cut at ${AXES[a]} = ${p} is outside the part, which is ${size[a].toFixed(1)} mm that way`);
      return low[a] + p;
    });
    const slack = Math.min(cell[a] * 0.2, Math.max(0, (limit[a] - cell[a]) / 2)), across = lines(a, even, 0);
    return even[a].map((at) => {
      tell(0.03 + 0.17 * looked++ / places, "Looking for good places to cut");
      const tries = slack < 1 ? [0] : [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1].map((t) => t * slack);
      const scored = tries.map((t) => {
        const s = standing[a].slice(at + t), area = s.area();
        // A smaller joint is less to glue and shows less, but every pair of pieces needs a wall with room for a key, and pins need more.
        const faces = (across.length ? s.subtract(g.CrossSection.union(across)) : s).decompose().filter((f) => f.area() >= 4);
        const bare = faces.filter((f) => f.offset(-2.3).isEmpty()).length, thin = faces.reduce((sum, f) => sum + (f.offset(-4.6).isEmpty() ? f.area() : 0), 0);
        return { at: at + t, score: area + 0.5 * thin + (area ? 1e6 * bare : 1e9) + Math.abs(t) / (slack || 1) * 0.1 * area };
      });
      return scored.reduce((b, s) => s.score < b.score ? s : b).at;
    });
  });

  // Cut, and work on each joint while both sides are at hand
  type Joining = Joint & { probe: number[]; asked: boolean };
  const knobs: { solid: Box; socket: Box }[] = [], holes: Box[] = [], empty = (m: Manifold, a: number) => { holes.push(m.transform(down(a)).boundingBox()); };
  const joints: Joining[] = [], looks: Look[] = [], loose = new Map<string, Loose>();
  let pieces: Manifold[] = [whole], removed = 0, cuts = 0;
  for (let a = 0; a < 3; a++) for (const at of positions[a]) {
    const next: Manifold[] = [], order = positions[a].indexOf(at), start = 0.2 + 0.55 * cuts / places, slice = 0.55 / places, label = `Cut ${++cuts} of ${places}`;
    tell(start, label);
    for (const [q, p] of pieces.entries()) {
      const b = p.boundingBox();
      if (b.min[a] >= at - 1e-3 || b.max[a] <= at + 1e-3) { next.push(p); continue; }
      let [hi, lo] = p.transform(up(a)).splitByPlane([0, 0, 1], at);
      if (hi.isEmpty() || lo.isEmpty()) { next.push(p); continue; }
      const before = hi.volume() + lo.volume();
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const face = lo.slice(at - 0.02).intersect(hi.slice(at + 0.02));
      // Cuts still to come divide this face, and every pair of pieces needs a joint of its own.
      const later = lines(a, positions, a), planes = ([[u, 0], [v, 1]] as const).flatMap(([axis, k]) => axis < a ? [] : positions[axis].map((x): [0 | 1, number] => [k, x]));
      const islands = (later.length ? face.subtract(g.CrossSection.union(later)) : face).decompose();
      const gaps = [at - (positions[a][order - 1] ?? -Infinity), (positions[a][order + 1] ?? Infinity) - at];
      for (const [i, island] of islands.entries()) {
        const area = island.area();
        tell(start + slice * (q + i / islands.length) / pieces.length, `${label}, joint ${joints.length + 1}`);
        if (area < 4) { warnings.push(`A joint of only ${area.toFixed(1)} mm² is too small to hold anything. Move that cut, or use a bigger printer.`); continue; }
        const middle = island.bounds(), here = [0, 0, 0];
        here[u] = (middle.min[0] + middle.max[0]) / 2; here[v] = (middle.min[1] + middle.max[1]) / 2; here[a] = at - 0.1;
        // The cell below the cut, which a knob makes longer
        const span = AXES.map((_, k) => { const edges = [low[k], ...positions[k], low[k] + size[k]]; return Math.min(...edges.filter((e) => e > here[k])) - Math.max(...edges.filter((e) => e <= here[k])); });
        const site: Site = {
          g, lo: lo.trimByPlane([0, 0, 1], at - 75), hi: hi.trimByPlane([0, 0, -1], -at - 75), at, whole: standing[a], planes, most: Math.min(...gaps) / 2 - 1,
          clearance, resin, side: a < 2, size: fixed, longer: (depth) => !plain && fits(span.map((s, k) => k === a ? s + depth : s)),
        };
        const f = new Face(site, island), look: Look = { area, thick: f.thick, side: a < 2 }, held = choose(f, asked, look);
        looks.push(look);
        const j: Joining = { id: joints.length + 1, axis: AXES[a], pieces: [], dowels: 0, diameter: held?.diameter ?? 0, numbered: false, area: Math.round(area), kind: held?.kind ?? "none", count: held?.count ?? 0, depth: held?.depth ?? 0, hold: held?.hold ?? "weak", why: held?.why ?? (asked === "none" ? "Only glue holds flat faces." : "The wall is too thin here for a pin or key, so only glue holds it."), probe: [], asked: asked === "auto" || asked === (held?.kind ?? "none") };
        let used = held?.foot;
        if (held) {
          // Bow-tie pockets are wide and open to the outside, so support in them is needed and comes out.
          if (held.kind !== "dovetail") for (const m of held.sunk) empty(m, a);
          if (held.sunk.length) { const h = g.Manifold.union(held.sunk); lo = lo.subtract(h); hi = hi.subtract(h); }
          for (const k of held.knobs ?? []) knobs.push({ solid: k.solid.transform(down(a)).boundingBox(), socket: k.socket.transform(down(a)).boundingBox() });
          if (held.knobs) { lo = g.Manifold.union([lo, ...held.knobs.map((k) => k.solid)]); hi = hi.subtract(g.Manifold.union(held.knobs.map((k) => k.socket))); }
          for (const l of held.loose) { const had = loose.get(l.key); if (had) had.count += l.count; else loose.set(l.key, { ...l }); if (l.round) j.dowels = l.count; }
        }
        if (o.numbers !== false) for (const tall of [8, 6, 4.5]) {
          const { shape, half } = digits(g, j.id, tall);
          let region = f.solid(DEEP + 1.6).offset(-(half + 1));
          if (used) region = region.subtract(used.offset(half + 1));
          const where = inside(region);
          if (!where.length) continue;
          const c = [0, 1].map((k) => where.reduce((s, p) => s + p[k], 0) / where.length);
          const [x, y] = where.reduce((b, p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < Math.hypot(b[0] - c[0], b[1] - c[1]) ? p : b);
          // Each number reads the right way round when you look at its own face.
          const [below, above] = [shape.extrude(DEEP + 0.5).translate(x, y, at - DEEP), shape.mirror([1, 0]).extrude(DEEP + 0.5).translate(x, y, at - 0.5)];
          lo = lo.subtract(below); hi = hi.subtract(above);
          empty(below, a); empty(above, a);
          const plate = g.CrossSection.circle(half + 0.3).translate(x, y);
          used = used ? used.add(plate) : plate;
          j.numbered = true;
          break;
        }
        // A bare spot of the face, to tell later which pieces this joint belongs to.
        const spot = (used && deepest(island.subtract(used))) ?? deepest(island);
        if (spot) { const q = [0, 0, 0]; q[u] = spot[0]; q[v] = spot[1]; q[a] = at; j.probe = q; joints.push(j); }
      }
      removed += before - lo.volume() - hi.volume();
      next.push(lo.transform(down(a)), hi.transform(down(a)));
    }
    pieces = next;
  }
  const several = (ids: number[]) => `Joint${ids.length > 1 ? "s" : ""} ${listed(ids)}`, was = (kind: Kind) => jointName(kind).toLowerCase();
  for (const kind of new Set(joints.filter((j) => !j.asked && j.kind !== "none").map((j) => j.kind))) {
    const ids = joints.filter((j) => !j.asked && j.kind === kind).map((j) => j.id);
    const all = ids.length === joints.length && ids.length > 1;
    warnings.push(resin && asked === "snap" ? `${several(ids)}: snap clips break in resin, so ${ids.length > 1 ? "these use" : "this uses"} ${was(kind)}.` : all ? `No joint has room for ${was(asked as Kind)}, so all use ${was(kind)}.` : `${several(ids)}: no room for ${was(asked as Kind)}, so ${ids.length > 1 ? "these use" : "this uses"} ${was(kind)}.`);
  }
  const weak = joints.filter((j) => j.hold === "weak" && j.kind !== "snap").map((j) => j.id);
  if (asked !== "none" && weak.length) warnings.push(`${several(weak)} ${weak.length > 1 ? "hold" : "holds"} weakly. Line ${weak.length > 1 ? "them" : "it"} up by hand and clamp while the glue sets.`);

  // A cut can leave a piece in several separate parts
  tell(0.75, "Checking the pieces");
  let solids = pieces.flatMap((p) => p.decompose());
  const total = whole.volume(), crumbs = solids.filter((s) => s.volume() < Math.min(20, total * 1e-4));
  solids = solids.filter((s) => !crumbs.includes(s));
  if (!solids.length) throw new Error("Nothing was left after cutting, so the model isn't a solid part. Repair it first, or export it again from the design tool.");
  if (crumbs.length) warnings.push(`${crumbs.length} crumb${crumbs.length > 1 ? "s" : ""} under 20 mm³ left by the cuts ${crumbs.length > 1 ? "were" : "was"} dropped.`);
  const kept = [...solids, ...crumbs].reduce((v, s) => v + s.volume(), 0) + removed;
  if (Math.abs(kept - total) > Math.max(1, total * 2e-3)) throw new Error("The pieces don't add up to the whole part, so the cut was thrown away. Repair the model, or cut it somewhere else.");
  const spans = solids.map((s) => { const b = s.boundingBox(); return b.max.map((m, k) => m - b.min[k]); }), long = spans.find((s) => !fits(s));
  if (long && !plain && joints.some((j) => j.kind === "pegs")) return cutUp(job, (_, step) => tell(reached, step), true);
  if (long) throw new Error(`These cuts leave a piece of ${long.map((n) => n.toFixed(0)).join(" × ")} mm, and the printer takes up to ${job.room.map((n) => n.toFixed(0)).join(" × ")} mm. Cut it further, or let SliceBridge choose where to cut.`);
  // Bottom layer first, then front to back and left to right: the order to build it in
  const middle = solids.map((s) => { const b = s.boundingBox(); return b.min.map((m, i) => (m + b.max[i]) / 2); });
  const cellOf = (c: number[]) => [2, 1, 0].map((a) => positions[a].filter((p) => p < c[a]).length);
  const rank = solids.map((_, i) => i).sort((i, j) => { const [a, b] = [cellOf(middle[i]), cellOf(middle[j])]; return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || middle[i][0] - middle[j][0]; });

  mkdirSync(job.dir, { recursive: true });
  const out: Piece[] = [];
  for (const [n, i] of rank.entries()) {
    tell(0.78 + 0.2 * n / rank.length, `Writing piece ${n + 1} of ${rank.length}`);
    const id = n + 1, mesh = fromSolid(solids[i]), name = `${job.name}_piece_${String(id).padStart(2, "0")}`;
    for (const j of joints) {
      const a = AXES.indexOf(j.axis), ends = [-0.05, 0.05].map((s) => j.probe.map((c, k) => k === a ? c + s : c) as [number, number, number]);
      if (solids[i].windingNumber(ends).some((w) => w > 0) && !j.pieces.includes(id)) j.pieces.push(id);
    }
    const b = solids[i].boundingBox();
    // A knob and its socket share a place, so which of the two this piece has decides what is hollow in it.
    const own = knobs.filter(({ solid: k }) => solids[i].windingNumber([k.min.map((m, c) => (m + k.max[c]) / 2) as [number, number, number]])[0] > 0), hollow = [...holes, ...knobs.filter((k) => !own.includes(k)).map((k) => k.socket)];
    const side = bestSide([mesh], (s) => (s[0] <= job.room[0] && s[1] <= job.room[1] || s[1] <= job.room[0] && s[0] <= job.room[1]) && s[2] <= job.room[2], hollow);
    let turned = transform(mesh, side.matrix), extent = settle([turned]);
    if (extent[0] > job.room[0] || extent[1] > job.room[1]) { turned = transform(turned, [0, -1, 0, 1, 0, 0, 0, 0, 1]); extent = settle([turned]); }
    // PrusaSlicer 2.9.8 never finishes placing resin supports under some rounded feet of a model. A slight tilt avoids that, and resin prints better with it. Cut faces are flat and don't need it.
    const under = side.matrix.slice(6), dir = under.map(Math.abs).indexOf(Math.max(...under.map(Math.abs))), bottom = under[dir] > 0 ? b.min[dir] : b.max[dir];
    let tilted = false;
    if (resin && !positions[dir].some((p) => Math.abs(p - bottom) < 0.02)) {
      const leant = transform(turned, placement([TILT, 0, 0], 1)), size = settle([leant]);
      if (size.every((s, k) => s <= job.room[k])) { turned = leant; extent = size; tilted = true; }
    }
    const file = join(job.dir, `${name}.stl`), placed = join(job.dir, `placed_${id}.stl`);
    writeFileSync(file, toStl(flatten(turned)));
    writeFileSync(placed, toStl(flatten(mesh)));
    // A knob that sticks out sideways starts in the air, however small it is.
    const over = hanging(mesh, side, hollow), aloft = over.reduce((s, h) => s + (own.some(({ solid: k }) => h.at.every((x, c) => x > k.min[c] - 0.01 && x < k.max[c] + 0.01)) ? h.area : 0), 0);
    const supports = side.overhang > Math.max(60, 0.01 * extent[0] * extent[1]) || aloft > 15, foot = Math.sqrt(side.contact);
    // Where most of what hangs has nothing below it, support on the plate alone does, and the holes stay clean.
    const hung = supports ? over.slice(0, 400) : [], [dx, dy, dz] = side.matrix.slice(6), all = hung.reduce((s, h) => s + h.area, 0);
    const fromPlate = supports && hung.reduce((s, { at: [x, y, z], area }) => s + (solids[i].rayCast([x - 0.05 * dx, y - 0.05 * dy, z - 0.05 * dz], [x - 2000 * dx, y - 2000 * dy, z - 2000 * dz]).length ? area : 0), 0) < 0.15 * all;
    const brim = side.contact < 400 || extent[2] > 4 * foot;
    const mine = joints.filter((j) => j.pieces.includes(id)).map((j) => j.id);
    const advice = [side.name === "as it is" ? "Print it the way up it has in the whole part." : `Print it ${side.name} compared with the whole part. The file is already turned that way.`];
    if (tilted) advice.push(`It leans ${TILT}°, so its supports hold a rounded foot.`);
    if (supports) advice.push(`${side.overhang < 100 ? "It needs a little support." : `It needs support under about ${Math.round(side.overhang / 100)} cm² of overhang.`}${fromPlate ? " Support on the plate only is enough, and keeps the holes clean." : mine.length ? " Clear any support out of the holes before you join it." : ""}`);
    if (brim) advice.push("Use a brim: it stands on a small area for its height.");
    out.push({ id, name, file, placed, size: extent, at: b.min.map((m, k) => (m + b.max[k]) / 2), volume: solids[i].volume(), side: side.name, supports, fromPlate, brim, joints: mine, advice });
  }

  tell(0.98, "Writing the pins and the guide");
  const write = (tag: string, m: Manifold) => { const file = join(job.dir, `${job.name}_${tag}.stl`), mesh = fromSolid(m), size = settle([mesh]); writeFileSync(file, toStl(flatten(mesh))); return { file, size }; };
  const dowels: Cut["dowels"] = [], extras: Extra[] = [], sizes = new Map<number, number>();
  for (const { round, make, name, count, note, tag } of loose.values()) {
    if (round) {
      const { diameter, length } = round, r = diameter / 2, again = sizes.get(diameter);
      sizes.set(diameter, length);
      // Printed lying down on a small flat, so the layers run along the dowel and it doesn't snap.
      const pin = g.Manifold.union([g.Manifold.cylinder(length - 1, r, r, undefined, true), g.Manifold.cylinder(length, r - 0.5, r - 0.5, undefined, true)]).hull().rotate(0, 90, 0).trimByPlane([0, 0, 1], -0.82 * r);
      dowels.push({ diameter, length, count, file: write(`dowel_${diameter}mm${again ? `_${length}long` : ""}`, pin).file });
    } else extras.push({ name, count, ...(make ? write(tag!, make()) : {}), ...(note ? { note } : {}) });
  }
  const plan = joints.map(({ probe, asked, ...j }) => j);
  const cells = new Map(rank.map((i, n) => [n + 1, cellOf(middle[i]).reverse()]));
  const cut = { size, grid, positions: Object.fromEntries(AXES.map((a, i) => [a, positions[i].map((p) => Math.round((p - low[i]) * 100) / 100)])) as Cut["positions"], pieces: out, joints: plan, dowels, extras, room: job.room, clearance, warnings, suggestion: suggest(looks, resin), steps: assembly(cells, plan).map((s) => s.text), guide: join(job.dir, "ASSEMBLY.md") };
  writeFileSync(cut.guide, guide(job.name, cut, resin));
  tell(1, "Done");
  return cut;
}

/** How far a resin piece leans when it would stand on the model's own surface, in degrees. */
const TILT = 5;
/** Which joint suits a part, from where it would be cut into equal pieces. Nothing is cut. */
export async function suggestFor({ bodies, room, resin }: Pick<CutJob, "bodies" | "room" | "resin">): Promise<ReturnType<typeof suggest>> {
  const whole = await toSolid(bodies), box = whole.boundingBox(), size = box.max.map((m, i) => m - box.min[i]), grid = planGrid(size, room), some = grid.some((n) => n > 1);
  const looks = AXES.flatMap((_, a) => { const n = some ? grid[a] : 2, s = whole.transform(up(a)); return Array.from({ length: n - 1 }, (_, i) => s.slice(box.min[a] + size[a] * (i + 1) / n)).flatMap((c) => c.decompose()).filter((c) => c.area() >= 4).map((c): Look => ({ area: c.area(), thick: thickness(c), side: a < 2 })); });
  return looks.length ? suggest(looks, !!resin) : { connector: "auto", why: "Every joint gets what fits it best." };
}

/** The way the high side of a cut moves, seen from the front. */
const TOWARDS = ["left", "to the front", "down"];
export type Step = { axis: number; /** pieces on the low side, and on the high side */ a: number[]; b: number[]; joints: number[]; text: string };
/** The cuts undone, last one first. Everything on one side of a cut then moves straight onto the other side, so no joint ever blocks another. */
export function assembly(cells: Map<number, number[]>, joints: Joint[]): Step[] {
  const steps: Step[] = [], group = new Map([...cells.keys()].map((id) => [id, [id]]));
  for (const axis of [2, 1, 0]) {
    // Cuts were made along x, then y, then z, so what shares the earlier cells comes together first.
    const blocks = new Map<string, number[]>();
    for (const [id, c] of cells) { const key = c.slice(0, axis).join(); blocks.set(key, [...blocks.get(key) ?? [], id]); }
    for (const ids of blocks.values()) for (let k = 0; k < Math.max(...ids.map((i) => cells.get(i)![axis])); k++) {
      const mine = joints.filter((j) => j.axis === AXES[axis] && j.pieces.some((p) => ids.includes(p) && cells.get(p)![axis] === k) && j.pieces.some((p) => ids.includes(p) && cells.get(p)![axis] === k + 1));
      if (!mine.length) continue;
      const side = (at: number) => [...new Set(mine.flatMap((j) => j.pieces.filter((p) => cells.get(p)![axis] === at)).map((p) => group.get(p)!))];
      const [a, b] = [side(k), side(k + 1)], name = (g: number[][]) => listed(g.map((x) => x.length > 1 ? `the block of ${listed(x)}` : `piece ${x[0]}`));
      const what = mine.length > 1 ? `joints ${listed(mine.map((j) => j.id))}` : `joint ${mine[0].id} (${jointText(mine[0])})`;
      const after = mine.some((j) => j.kind === "dovetail" || j.kind === "bolts");
      const text = `${axis === 2 ? `Set ${name(b)} straight down onto ${name(a)}` : `Push ${name(b)} straight ${TOWARDS[axis]} against ${name(a)}`}, at ${what}.${a.length + b.length > 2 ? " Line them all up first and close them in one go." : ""}${after ? ` Then put in the ${listed([...new Set(mine.filter((j) => j.kind === "dovetail" || j.kind === "bolts").map((j) => j.kind === "bolts" ? "screws" : "bow-tie keys"))])} from outside.` : ""}`;
      const all = [...new Set([...a, ...b])].flat().sort((x, y) => x - y);
      steps.push({ axis, a: a.flat(), b: b.flat(), joints: mine.map((j) => j.id), text });
      for (const p of all) group.set(p, all);
    }
  }
  return steps;
}
const jointText = (j: Joint) => { const one = j.count === 1; switch (j.kind) {
  case "none": return "flat faces";
  case "key": return `${j.count} flat key${one ? "" : "s"}, ${j.diameter} mm thick`;
  case "pegs": return `${j.count} knob${one ? "" : "s"}, moulded on`;
  case "dovetail": return `${j.count} bow-tie key${one ? "" : "s"}`;
  case "snap": return `${j.count} snap clip${one ? "" : "s"}`;
  case "bolts": return `${j.count} M${j.diameter} screw${one ? "" : "s"}`;
  default: return `${j.count} pin${one ? "" : "s"} of ${j.diameter} mm`;
} };

export function guide(name: string, c: Omit<Cut, "id" | "model" | "printer">, resin = false): string {
  const mm = (s: number[]) => s.map((n) => n.toFixed(1)).join(" × "), has = (k: Kind) => c.joints.some((j) => j.kind === k), loose = c.dowels.length + c.extras.filter((e) => e.file).length;
  const undone = c.joints.length > 0 && c.joints.every((j) => j.kind === "snap" || j.kind === "bolts");
  const make = [...c.dowels.map((d) => `- Print ${d.count} pins of ${d.diameter} × ${d.length} mm, plus a spare or two${resin ? "." : ", lying down as in the file, with 100% infill."}`), ...c.extras.map((e) => e.file ? `- Print ${e.count} × ${e.name}, plus a spare${resin ? "" : ", lying flat as in the file, with 100% infill"}.${e.note ? ` ${e.note}` : ""}` : `- Buy ${e.count} × ${e.name}.${e.note?.replace(/^To buy\.? ?/, " ").trimEnd() ?? ""}`)];
  const first = loose ? "Print one loose part and one piece first and try the fit." : has("pegs") ? "Print two pieces that join first and try the fit." : "";
  return `# Putting ${name} together

The whole part is ${mm(c.size)} mm, in ${c.pieces.length} pieces with ${c.joints.length} joints.

## Print

| Piece | Size as printed (mm) | Support | Brim | Joints |
|---|---|---|---|---|
${c.pieces.map((p) => `| ${p.id} | ${mm(p.size)} | ${p.supports ? "yes" : "no"} | ${p.brim ? "yes" : "no"} | ${p.joints.join(", ") || "none"} |`).join("\n")}

- Every file is already turned the way it should print.
- Use the same ${resin ? "resin" : "filament, spool"} and settings for all pieces, so they match in colour and size.
- ${resin ? "Print pins, keys and knobs solid, and wash the sockets out well before curing. Cure pieces only after the parts fit." : "Use at least 4 walls: joints hold in the walls, not in the infill."}
${make.join("\n")}
${first ? `\n${first} Holes are ${(2 * c.clearance).toFixed(2)} mm wider than what goes in them. If they are tight, cut again with more clearance.\n` : ""}
## Joints

| Joint | Pieces | What holds it | Goes in (mm) | Hold | Why |
|---|---|---|---|---|---|
${c.joints.map((j) => `| ${j.id} | ${j.pieces.join(", ")} | ${jointText(j)} | ${j.depth || "0"} | ${j.hold} | ${j.why} |`).join("\n")}

## Assemble

${c.joints.some((j) => j.numbered) ? "Matching faces carry the same number.\n\n" : ""}Keep to this order. Each step moves straight along one line, so no pin blocks another.

${c.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}

${undone ? "Nothing here needs glue, so it can come apart again. Try every joint dry first." : `Try everything dry before gluing. Then roughen the faces with 120 grit, glue, press together and clamp until set.${has("snap") || has("bolts") ? " Leave the glue out where screws or clips must come apart again." : ""}

${resin ? "- Resin: thick superglue, or two-part epoxy where you need time to line things up." : `- PLA and PETG: two-part epoxy, or thick superglue for small joints.
- ABS and ASA: a solvent cement made for them, with good ventilation.
- Nylon and polypropylene hardly take glue. Use screws.`}`}

"Strong" and "weak" compare the joints of this part with each other. They come from sizes, not from a load test. A joint is usually weaker than the solid part, so don't rely on it for loads that could hurt someone if it broke.
${c.warnings.length ? `\n## Watch out for\n\n${c.warnings.map((w) => `- ${w}`).join("\n")}\n` : ""}`;
}
