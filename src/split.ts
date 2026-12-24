// Cuts a part that is too big for the plate into pieces that fit, with dowel holes and joint numbers to put it back together.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { CrossSection, Manifold, ManifoldToplevel, Mat4 } from "manifold-3d/manifold.js";
import { settle, transform } from "./mesh.ts";
import { bestSide } from "./orient.ts";
import { flatten, fromSolid, geometry, toSolid, toStl, type Indexed } from "./solid.ts";

export type CutOptions = {
  /** Pieces along X, Y and Z. Worked out from the printer when left out. */
  grid?: number[];
  /** Exact cut positions in mm from the part's lowest corner, instead of a grid. */
  cuts?: { x?: number[]; y?: number[]; z?: number[] };
  connector?: "dowels" | "none";
  /** Dowel diameter, mm. Chosen from the size of each joint when left out. */
  dowel?: number;
  /** Gap all round between dowel and hole, mm. */
  clearance?: number;
  numbers?: boolean;
};
export type CutJob = { dir: string; name: string; bodies: Indexed[]; /** usable width, depth and height */ room: number[]; options: CutOptions };
export type Joint = { id: number; axis: "x" | "y" | "z"; pieces: number[]; dowels: number; diameter: number; numbered: boolean; area: number };
export type Piece = { id: number; name: string; file: string; /** in the assembled part's coordinates */ placed: string; size: number[]; at: number[]; volume: number; side: string; supports: boolean; brim: boolean; joints: number[]; advice: string[] };
export type Cut = { id: string; model: string; printer: string; size: number[]; grid: number[]; positions: { x: number[]; y: number[]; z: number[] }; pieces: Piece[]; joints: Joint[]; dowels: { diameter: number; length: number; count: number; file: string }[]; clearance: number; warnings: string[]; guide: string };

const AXES = ["x", "y", "z"] as const;
const DEEP = 0.6;
/** Material left around a dowel hole: three or four lines of a 0.4 mm nozzle. */
const wallFor = (dowel: number) => dowel <= 3 ? 1.2 : 1.6;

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

type Spot = [number, number];
/** Points of a grid that lie inside a region. */
function inside(region: CrossSection): Spot[] {
  if (region.isEmpty()) return [];
  const coarse = sample(region, 0.4, 1600);
  return coarse.length > 12 ? coarse : sample(region, 0.1, 30_000);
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
function spread(pts: Spot[], count: number, gap: number): Spot[] {
  if (!pts.length) return [];
  const c = [0, 1].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
  const far = pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
  const out = [pts[far.indexOf(Math.max(...far))]];
  const near = pts.map((p) => Math.hypot(p[0] - out[0][0], p[1] - out[0][1]));
  while (out.length < count) {
    const i = near.reduce((b, d, k) => d > near[b] ? k : b, 0);
    if (near[i] < gap) break;
    out.push(pts[i]);
    pts.forEach((p, k) => { near[k] = Math.min(near[k], Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])); });
  }
  return out;
}

/** Bars of a seven-segment digit, as x, y, width, height on a 4 by 7 field. */
const BARS = { a: [0, 6, 4, 1], b: [3, 3, 1, 4], c: [3, 0, 1, 4], d: [0, 0, 4, 1], e: [0, 0, 1, 4], f: [0, 3, 1, 4], g: [0, 3, 4, 1] } as const;
const DIGITS = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"];
function digits(g: ManifoldToplevel, n: number, tall: number): { shape: CrossSection; half: number } {
  const k = tall / 7, text = String(n), width = text.length * 5.4 - 1.4;
  const parts = [...text].flatMap((d, i) => [...DIGITS[+d]].map((b) => {
    const [x, y, w, h] = BARS[b as keyof typeof BARS];
    return g.CrossSection.square([w * k, h * k]).translate((x + i * 5.4 - width / 2) * k, (y - 3.5) * k);
  }));
  return { shape: g.CrossSection.union(parts), half: Math.hypot(width, 7) * k / 2 };
}

export async function cutUp(job: CutJob): Promise<Omit<Cut, "id" | "model" | "printer">> {
  const g = await geometry(), o = job.options, warnings: string[] = [];
  const whole = await toSolid(job.bodies);
  const box = whole.boundingBox(), low = [...box.min], size = box.max.map((m, i) => m - box.min[i]);
  const clearance = o.clearance ?? 0.15;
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
  const positions = AXES.map((_, a) => {
    if (exact) return [...chosen[a] ?? []].sort((x, y) => x - y).map((p) => {
      if (p <= 1 || p >= size[a] - 1) throw new Error(`A cut at ${AXES[a]} = ${p} is outside the part, which is ${size[a].toFixed(1)} mm that way`);
      return low[a] + p;
    });
    const slack = Math.min(cell[a] * 0.2, Math.max(0, (limit[a] - cell[a]) / 2));
    return Array.from({ length: grid[a] - 1 }, (_, i) => {
      const even = low[a] + cell[a] * (i + 1);
      const tries = slack < 1 ? [0] : [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1].map((t) => t * slack);
      const scored = tries.map((t) => {
        const s = standing[a].slice(even + t), area = s.area(), solid = s.offset(-4.6).area();
        // A smaller joint is less to glue and shows less, but it needs room for dowels.
        return { at: even + t, area, score: area + (solid < 40 ? 1e9 : 0) + Math.abs(t) / slack * 0.1 * area };
      });
      return scored.reduce((b, s) => s.score < b.score ? s : b).at;
    });
  });

  // Cut, and work on each joint while both sides are at hand
  type Joining = Joint & { probe: number[]; span: number };
  const joints: Joining[] = [], pins = new Map<string, { diameter: number; length: number; count: number }>();
  let pieces: Manifold[] = [whole], removed = 0;
  for (let a = 0; a < 3; a++) for (const at of positions[a]) {
    const next: Manifold[] = [];
    for (const p of pieces) {
      const b = p.boundingBox();
      if (b.min[a] >= at - 1e-3 || b.max[a] <= at + 1e-3) { next.push(p); continue; }
      let [hi, lo] = p.transform(up(a)).splitByPlane([0, 0, 1], at);
      if (hi.isEmpty() || lo.isEmpty()) { next.push(p); continue; }
      const before = hi.volume() + lo.volume();
      const u = (a + 1) % 3, v = (a + 2) % 3;
      const keepOff = (r: CrossSection, by: number) => {
        // Stay clear of cuts still to come and of the dowels that will cross them.
        const strips = ([[u, 0], [v, 1]] as const).flatMap(([axis, k]) => positions[axis].map((q) => g.CrossSection.square(k ? [1e4, 2 * by] : [2 * by, 1e4], true).translate(k ? 0 : q, k ? q : 0)));
        return strips.length ? r.subtract(g.CrossSection.union(strips)) : r;
      };
      const through = (depth: number) => [0.02, depth / 3, depth * 2 / 3, depth].flatMap((t) => [lo.slice(at - t), hi.slice(at + t)]).reduce((x, y) => x.intersect(y));
      const face = lo.slice(at - 0.02).intersect(hi.slice(at + 0.02));
      const holes: Manifold[] = [];
      // Cuts still to come divide this face, and every pair of pieces needs dowels of its own.
      const later = ([[u, 0], [v, 1]] as const).flatMap(([axis, k]) => axis < a ? [] : positions[axis].map((q) => g.CrossSection.square(k ? [1e4, 0.02] : [0.02, 1e4], true).translate(k ? 0 : q, k ? q : 0)));
      for (const island of (later.length ? face.subtract(g.CrossSection.union(later)) : face).decompose()) {
        const area = island.area();
        if (area < 4) { warnings.push(`A joint of only ${area.toFixed(1)} mm² is too small to hold anything. Move that cut, or use a bigger printer.`); continue; }
        const j: Joining = { id: joints.length + 1, axis: AXES[a], pieces: [], dowels: 0, diameter: 0, numbered: false, area: Math.round(area), probe: [], span: 0 };
        let spots: Spot[] = [], depth = 0;
        if (o.connector !== "none") for (const d of o.dowel ? [o.dowel] : [10, 8, 6, 5, 4, 3, 2]) {
          if (!o.dowel && d > 0.45 * Math.sqrt(area)) continue;
          const deep = 2 * d, wall = wallFor(d), r = d / 2 + clearance + wall;
          const region = keepOff(island.intersect(through(deep + wall)).offset(-r), deep + r);
          const s = spread(inside(region), area < 1500 ? 2 : area < 6000 ? 3 : area < 20000 ? 4 : 6, 2.5 * d);
          if (s.length > spots.length) { spots = s; depth = deep; j.diameter = d; }
          if (spots.length >= 2) break;
        }
        j.dowels = spots.length;
        for (const [x, y] of spots) {
          const r = j.diameter / 2 + clearance, wide = r + 0.5;
          // Blind on both sides, with a small countersink so a squashed first layer doesn't block the dowel.
          holes.push(g.Manifold.cylinder(2 * depth, r, r, undefined, true).translate(x, y, at), g.Manifold.cylinder(0.5, r, wide).translate(x, y, at - 0.5), g.Manifold.cylinder(0.5, wide, r).translate(x, y, at));
        }
        if (spots.length) {
          const key = `${j.diameter}`, had = pins.get(key);
          pins.set(key, { diameter: j.diameter, length: 2 * depth - 1, count: (had?.count ?? 0) + spots.length });
        }
        if (o.numbers !== false) for (const tall of [8, 6, 4.5]) {
          const { shape, half } = digits(g, j.id, tall);
          let region = keepOff(island.intersect(through(DEEP + 1.6)).offset(-(half + 1)), half + 1);
          if (spots.length) region = region.subtract(g.CrossSection.union(spots.map(([x, y]) => g.CrossSection.circle(j.diameter / 2 + clearance + half + 1).translate(x, y))));
          const where = inside(region);
          if (!where.length) continue;
          const c = [0, 1].map((k) => where.reduce((s, p) => s + p[k], 0) / where.length);
          const [x, y] = where.reduce((b, p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < Math.hypot(b[0] - c[0], b[1] - c[1]) ? p : b);
          const cut = shape.extrude(DEEP + 0.5);
          // Each number reads the right way round when you look at its own face.
          lo = lo.subtract(cut.translate(x, y, at - DEEP));
          hi = hi.subtract(shape.mirror([1, 0]).extrude(DEEP + 0.5).translate(x, y, at - 0.5));
          j.numbered = true;
          break;
        }
        // A spot of solid material on both sides, to tell later which pieces this joint belongs to.
        const span = spots.length ? depth + 0.6 : 0.05;
        const spot = spots[0] ?? inside(island)[0];
        if (spot) { const q = [0, 0, 0]; q[u] = spot[0]; q[v] = spot[1]; q[a] = at; j.probe = q; j.span = span; joints.push(j); }
        if (o.connector !== "none" && spots.length < 2) warnings.push(`Joint ${j.id} has room for ${spots.length ? "only one dowel, so it can twist" : "no dowels"}. Line it up by hand and clamp it while the glue sets.`);
      }
      if (holes.length) { const h = g.Manifold.union(holes); lo = lo.subtract(h); hi = hi.subtract(h); }
      removed += before - lo.volume() - hi.volume();
      next.push(lo.transform(down(a)), hi.transform(down(a)));
    }
    pieces = next;
  }

  // A cut can leave a piece in several separate parts
  let solids = pieces.flatMap((p) => p.decompose());
  const total = whole.volume(), crumbs = solids.filter((s) => s.volume() < Math.min(20, total * 1e-4));
  solids = solids.filter((s) => !crumbs.includes(s));
  if (crumbs.length) warnings.push(`${crumbs.length} crumb${crumbs.length > 1 ? "s" : ""} under 20 mm³ left by the cuts ${crumbs.length > 1 ? "were" : "was"} dropped.`);
  const kept = [...solids, ...crumbs].reduce((v, s) => v + s.volume(), 0) + removed;
  if (Math.abs(kept - total) > Math.max(1, total * 2e-3)) throw new Error("The pieces don't add up to the whole part, so the cut was thrown away. Repair the model, or cut it somewhere else.");
  // Bottom layer first, then front to back and left to right: the order to build it in
  const middle = solids.map((s) => { const b = s.boundingBox(); return b.min.map((m, i) => (m + b.max[i]) / 2); });
  const cellOf = (c: number[]) => [2, 1, 0].map((a) => positions[a].filter((p) => p < c[a]).length);
  const rank = solids.map((_, i) => i).sort((i, j) => { const [a, b] = [cellOf(middle[i]), cellOf(middle[j])]; return a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || middle[i][0] - middle[j][0]; });

  mkdirSync(job.dir, { recursive: true });
  const out: Piece[] = [];
  for (const [n, i] of rank.entries()) {
    const id = n + 1, mesh = fromSolid(solids[i]), name = `${job.name}_piece_${String(id).padStart(2, "0")}`;
    for (const j of joints) {
      const a = AXES.indexOf(j.axis), ends = [-1, 1].map((s) => j.probe.map((c, k) => k === a ? c + s * j.span : c) as [number, number, number]);
      if (solids[i].windingNumber(ends).some((w) => w > 0) && !j.pieces.includes(id)) j.pieces.push(id);
    }
    const b = solids[i].boundingBox(), span = b.max.map((m, k) => m - b.min[k]);
    if (!fits(span)) throw new Error(`These cuts leave a piece of ${span.map((n) => n.toFixed(0)).join(" × ")} mm, and the printer takes up to ${job.room.map((n) => n.toFixed(0)).join(" × ")} mm. Cut it further, or let SliceBridge choose where to cut.`);
    const side = bestSide([mesh], (s) => (s[0] <= job.room[0] && s[1] <= job.room[1] || s[1] <= job.room[0] && s[0] <= job.room[1]) && s[2] <= job.room[2]);
    const turned = transform(mesh, side.matrix), extent = settle([turned]);
    const file = join(job.dir, `${name}.stl`), placed = join(job.dir, `placed_${id}.stl`);
    writeFileSync(file, toStl(flatten(turned)));
    writeFileSync(placed, toStl(flatten(mesh)));
    const supports = side.overhang > Math.max(60, 0.01 * extent[0] * extent[1]), foot = Math.sqrt(side.contact);
    const brim = side.contact < 400 || extent[2] > 4 * foot;
    const mine = joints.filter((j) => j.pieces.includes(id)).map((j) => j.id);
    const advice = [side.name === "as it is" ? "Print it the way up it has in the whole part." : `Print it ${side.name} compared with the whole part. The file is already turned that way.`];
    if (supports) advice.push(`It needs support under about ${Math.round(side.overhang / 100)} cm² of overhang.`);
    if (brim) advice.push("Use a brim: it stands on a small area for its height.");
    out.push({ id, name, file, placed, size: extent, at: b.min.map((m, k) => (m + b.max[k]) / 2), volume: solids[i].volume(), side: side.name, supports, brim, joints: mine, advice });
  }

  const dowels = [...pins.values()].map(({ diameter, length, count }) => {
    const file = join(job.dir, `${job.name}_dowel_${diameter}mm.stl`), r = diameter / 2;
    // Printed lying down on a small flat, so the layers run along the dowel and it doesn't snap.
    const round = g.Manifold.union([g.Manifold.cylinder(length - 1, r, r, undefined, true), g.Manifold.cylinder(length, r - 0.5, r - 0.5, undefined, true)]).hull();
    const pin = round.rotate(0, 90, 0).trimByPlane([0, 0, 1], -0.82 * r);
    const m = fromSolid(pin);
    settle([m]);
    writeFileSync(file, toStl(flatten(m)));
    return { diameter, length, count, file };
  });
  const cut = { size, grid, positions: Object.fromEntries(AXES.map((a, i) => [a, positions[i].map((p) => Math.round((p - low[i]) * 100) / 100)])) as Cut["positions"], pieces: out, joints: joints.map(({ probe, span, ...j }) => j), dowels, clearance, warnings, guide: join(job.dir, "ASSEMBLY.md") };
  writeFileSync(cut.guide, guide(job.name, cut));
  return cut;
}

export function guide(name: string, c: Omit<Cut, "id" | "model" | "printer">): string {
  const mm = (s: number[]) => s.map((n) => n.toFixed(1)).join(" × ");
  const done = new Set<number>(), steps: string[] = [];
  // Always add a piece that joins what is already built, when there is one
  const left = [...c.pieces];
  while (left.length) {
    const joined = left.findIndex((p) => c.joints.some((j) => j.pieces.includes(p.id) && j.pieces.some((x) => done.has(x))));
    const [p] = left.splice(Math.max(0, joined), 1);
    const with_ = c.joints.filter((j) => j.pieces.includes(p.id) && j.pieces.some((x) => x !== p.id && done.has(x)));
    steps.push(with_.length ? `Add piece ${p.id} at ${with_.map((j) => `joint ${j.id} (piece ${j.pieces.filter((x) => x !== p.id && done.has(x)).join(", ")}, ${j.dowels ? `${j.dowels} dowels of ${j.diameter} mm` : "no dowels"})`).join(" and ")}.` : `${done.size ? "Set out" : "Start with"} piece ${p.id}.`);
    done.add(p.id);
  }
  return `# Putting ${name} together

The whole part is ${mm(c.size)} mm, in ${c.pieces.length} pieces with ${c.joints.length} joints.

## Print

| Piece | Size as printed (mm) | Support | Brim | Joints |
|---|---|---|---|---|
${c.pieces.map((p) => `| ${p.id} | ${mm(p.size)} | ${p.supports ? "yes" : "no"} | ${p.brim ? "yes" : "no"} | ${p.joints.join(", ") || "none"} |`).join("\n")}

- Every file is already turned the way it should print.
- Use the same filament, spool and settings for all pieces, so they match in colour and size.
- Use at least 4 walls: dowel holes hold in the walls, not in the infill.
${c.dowels.map((d) => `- Print ${d.count} dowels of ${d.diameter} mm, plus a spare or two, lying down as in the file, with 100% infill.`).join("\n")}

Print one dowel and one piece first and try the fit. The holes are ${(2 * c.clearance).toFixed(2)} mm wider than the dowels. If they are tight, cut again with more clearance.

## Assemble

${c.joints.some((j) => j.numbered) ? "Matching faces carry the same number.\n\n" : ""}${steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}

Try everything dry before gluing. Then roughen the faces with 120 grit, glue, press together and clamp until set.

- PLA and PETG: two-part epoxy, or thick superglue for small joints.
- ABS and ASA: a solvent cement made for them, with good ventilation.
- Nylon and polypropylene hardly take glue. Use screws.

A glued joint is usually weaker than the solid part. Don't rely on it for loads that could hurt someone if it broke.
${c.warnings.length ? `\n## Watch out for\n\n${c.warnings.map((w) => `- ${w}`).join("\n")}\n` : ""}`;
}
