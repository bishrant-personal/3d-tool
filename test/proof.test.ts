// The Play tab against formulas and second methods. Every line says what was expected, what came out and how far off it is.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { asBroken, broken, expected, type Broken } from "../src/bar.ts";
import { bars, keepBar } from "../src/bars.ts";
import type { Matter } from "../src/matter.ts";
import { measure, parseStl, viewOf } from "../src/mesh.ts";
import { moves, swung, type Place } from "../src/moves.ts";
import { BEND, GRAVITY, MATTER, Rigid, STEP, around, blocks, finish, flip, heft, mul, outline, times, solve, stance, stressOf, type Inside, type V3 } from "../src/play.ts";
import { trial, type Ask, type Dropped, type Loaded, type Tipped } from "../src/trials.ts";
import { falling, landed, parted } from "../src/fall.ts";
import { outer } from "../src/pile.ts";
import { depth, solid, watch } from "./overlap.ts";

const FULL: Inside = { wall: 0, skin: 0, fill: 1 }, NORMAL: Inside = { wall: 0.87, skin: 0.6, top: 1, fill: 0.15 }, EVEN: Matter = { name: "Even", density: 1.24, stiff: [2500, 2500], pull: [50, 50], bend: [80, 80] }, table: string[] = [];
after(() => console.log(["", "Check | Expected | Got | Off", ...table].join("\n")));
/** `by` is how far off it may be, as a share. */
const check = (what: string, should: number, is: number, by: number) => { const off = should ? is / should - 1 : is; table.push(`${what} | ${+should.toPrecision(4)} | ${+is.toPrecision(4)} | ${(100 * off).toFixed(1)}%`); assert.ok(Math.abs(off) <= by, `${what}: expected ${should}, got ${is}`); };
const below = (what: string, most: number, is: number) => { table.push(`${what} | under ${most} | ${+is.toPrecision(3)} | `); assert.ok(is < most, `${what}: ${is}, and ${most} is the most`); };

const box = ([x0, y0, z0]: V3, [x1, y1, z1]: V3) => { const p = (i: number) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]; return [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]].flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(p)); };
/** Turned around the upright axis: pairs of radius and height, from the bottom up, starting and ending at radius 0. */
const lathe = (line: number[][], n = 96) => { const o: number[] = [], at = ([r, z]: number[], i: number) => [r * Math.cos(2 * Math.PI * (i % n) / n), r * Math.sin(2 * Math.PI * (i % n) / n), z]; for (let k = 0; k + 1 < line.length; k++) for (let i = 0; i < n; i++) { const [a, b, c, d] = [at(line[k], i), at(line[k], i + 1), at(line[k + 1], i + 1), at(line[k + 1], i)]; if (line[k][0]) o.push(...a, ...b, ...c); if (line[k + 1][0]) o.push(...a, ...c, ...d); } return o; };
const ball = (r: number, n = 96) => lathe(Array.from({ length: n / 2 + 1 }, (_, i) => { const a = Math.PI * i / (n / 2); return [i % (n / 2) ? r * Math.sin(a) : 0, r - r * Math.cos(a)]; }), n);
const library = (name: string) => { const v = viewOf(measure(parseStl(readFileSync(join(import.meta.dirname, `../models/ready/${name}.stl`)))), 1e9); return { points: v.positions, counts: v.counts }; };
const model = (p: number[] | Float32Array, inner = FULL, matter = EVEN) => ({ points: Float32Array.from(p), counts: [p.length / 9], inner, matter });
const run = (m: ReturnType<typeof model>, ask: Ask) => finish(trial(m, ask, MATTER)) as any;

/** Volume, middle and inertia of a closed surface, from sums over its triangles (Mirtich 1996, Eberly 2002): each makes a pyramid with the origin, and those outside take away again. */
function exact(p: ArrayLike<number>, density: number) {
  let v = 0; const m = [0, 0, 0], s = new Array<number>(9).fill(0);
  for (let i = 0; i < p.length; i += 9) { const a = [p[i], p[i + 1], p[i + 2]], b = [p[i + 3], p[i + 4], p[i + 5]], c = [p[i + 6], p[i + 7], p[i + 8]], d = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); v += d / 6; for (let k = 0; k < 3; k++) { m[k] += d * (a[k] + b[k] + c[k]) / 24; for (let l = 0; l < 3; l++) s[k * 3 + l] += d / 120 * (a[k] * a[l] + b[k] * b[l] + c[k] * c[l] + (a[k] + b[k] + c[k]) * (a[l] + b[l] + c[l])); } }
  const mid = m.map((x) => x / v), kg = density * 1e-6, C = s.map((x, i) => x - v * mid[Math.floor(i / 3)] * mid[i % 3]), I = [0, 1, 2].map((k) => (C[0] + C[4] + C[8] - C[k * 4]) * kg); return { volume: v, mass: v * kg, middle: mid, inertia: I };
}
test("1. matter: volume, weight, middle and inertia", () => {
  const R = 10, H = 30, kg = 1.24e-6, cylinder = lathe([[0, 0], [R, 0], [R, H], [0, H]], 256), sphere = ball(15, 192), hole = box([5, 5, 5], [35, 25, 15]).map((_, i, a) => a[Math.floor(i / 9) * 9 + [0, 1, 2, 6, 7, 8, 3, 4, 5][i % 9]]);
  const cases: [string, number[], number, number[]][] = [["Box 40 × 30 × 20", box([0, 0, 0], [40, 30, 20]), 24_000, [30 ** 2 + 20 ** 2, 40 ** 2 + 20 ** 2, 40 ** 2 + 30 ** 2].map((x) => 24_000 * kg * x / 12)], ["Cylinder", cylinder, Math.PI * R * R * H, [1, 1, 0].map((side) => Math.PI * R * R * H * kg * (side ? (3 * R * R + H * H) / 12 : R * R / 2))], ["Ball", sphere, 4 / 3 * Math.PI * 15 ** 3, [1, 1, 1].map(() => 4 / 3 * Math.PI * 15 ** 3 * kg * 0.4 * 225)],
    ["Hollow box", [...box([0, 0, 0], [40, 30, 20]), ...hole], 24_000 - 6000, [[30, 20, 20, 10], [40, 20, 30, 10], [40, 30, 30, 20]].map(([a, b, c, d]) => kg * (24_000 * (a * a + b * b) - 6000 * (c * c + d * d)) / 12)]];
  for (const [name, p, volume, inertia] of cases) {
    const e = exact(p, 1.24); check(`${name}: volume by its triangles, mm³`, volume, e.volume, 0.002); inertia.forEach((v, k) => check(`${name}: inertia around ${"XYZ"[k]} by its triangles, kg·mm²`, v, e.inertia[k], 0.003));
  }
  const own = (name: string, p: ArrayLike<number>, counts: number[]) => {
    const e = exact(p, 1.24), b = finish(blocks(Float32Array.from(p), counts, FULL, 1.24)), h = heft(b.bodies, b.size); let low = [Infinity, Infinity, Infinity], top = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { low[i % 3] = Math.min(low[i % 3], p[i]); top[i % 3] = Math.max(top[i % 3], p[i]); }
    void h; const at = heft(b.bodies.map((x) => ({ at: Float32Array.from({ length: 3 * x.cells.length }, (_, i) => x.at[x.nodes[8 * Math.floor(i / 3)] * 3 + i % 3] + b.size / 2), mass: x.mass })), b.size);
    check(`${name}: weight by its cubes, g`, e.mass * 1000, at.mass * 1000, 0.02); check(`${name}: middle by its cubes, off as a share of its size`, 0, Math.hypot(...e.middle.map((v, k) => v - at.middle[k])) / Math.hypot(...low.map((v, k) => top[k] - v)), 0.02); for (let k = 0; k < 3; k++) check(`${name}: inertia around ${"XYZ"[k]} by its cubes, kg·mm²`, e.inertia[k], at.inertia[k * 4], 0.02);
  };
  for (const [name, p] of cases) own(name, p, [p.length / 9]);
  const lib = library("phone-stand"); assert.equal(lib.counts.length, 1); own("Phone stand", lib.points, lib.counts);
});

const size = (p: Float32Array) => Math.max(...[0, 1, 2].map((k) => { let a = Infinity, b = -Infinity; for (let i = k; i < p.length; i += 3) { a = Math.min(a, p[i]); b = Math.max(b, p[i]); } return b - a; }));
const energy = (r: Rigid) => { const I = r.easy(true), w = r.spin; return r.heft.mass * (r.speed.reduce((a, v) => a + v * v, 0) / 2 + GRAVITY * 1000 * r.middle[2]) + [0, 1, 2].reduce((a, i) => a + w[i] * (I[3 * i] * w[0] + I[3 * i + 1] * w[1] + I[3 * i + 2] * w[2]), 0) / 2; };
const rigid = (p: number[], turn: ReturnType<typeof around>, high: number) => { const e = exact(p, 1.24), c = outline(p), low = Math.min(...c.map((q) => [0, 1, 2].reduce((a, k) => a + turn[6 + k] * (q[k] - e.middle[k]), 0))); return new Rigid({ mass: e.mass, middle: e.middle as V3, inertia: [e.inertia[0], 0, 0, 0, e.inertia[1], 0, 0, 0, e.inertia[2]] }, c, turn, [0, 0, high - low], Float32Array.from(p)); };
test("2. fall and impact", () => {
  const one = [1, 0, 0, 0, 1, 0, 0, 0, 1] as ReturnType<typeof around>;
  for (const h of [100, 1000, 5000]) { const r = rigid(box([0, 0, 0], [40, 30, 20]), one, h); let t = 0; while (!r.struck) { r.step(STEP); t += STEP; } check(`Time to fall ${h / 1000} m, s`, Math.sqrt(2 * h / 1000 / GRAVITY), t, STEP / Math.sqrt(2 * h / 1000 / GRAVITY)); check(`Speed after ${h / 1000} m, m/s`, Math.sqrt(2 * GRAVITY * h / 1000), r.struck!.speed / 1000, 0.003); }
  // Flat on its foot it can only lose what the bounce takes: e² of the height is left.
  const flat = rigid(box([0, 0, 0], [40, 30, 20]), one, 1000); let top = 0; while (!flat.struck) flat.step(STEP); while (flat.speed[2] > 0) { flat.step(STEP); top = Math.max(top, flat.lowest()); } check("Height of the first bounce, mm", 1000 * flat.bounce ** 2, top, 0.02);
  for (const [name, p, turn] of [["box on a corner", box([0, 0, 0], [40, 30, 20]), around([0.6, 0.8, 0], 0.7)], ["long bar", box([0, 0, 0], [120, 12, 8]), around([0.2, 0.9, 0.1], 1)], ["ball", ball(12, 48), one]] as const) {
    const r = rigid([...p], turn as typeof one, 1000), floor = r.heft.mass * GRAVITY * 1000; let had = energy(r), start = had, grown = 0, sunk = 0; for (let i = 0; i < 8 / STEP; i++) { r.step(STEP); const now = energy(r); grown = Math.max(grown, now - had); had = now; sunk = Math.max(sunk, -r.lowest()); }
    below(`Energy that appears from nowhere, ${name}, % of the fall`, 0.1, 100 * grown / start); below(`Deepest in the floor, ${name}, mm`, 0.001, sunk); void floor;
  }
  // A ball that springs back: Hertz, with all of the fall in the dent. d = (15 m v² / 16 E* √R)^0.4, F = 4/3 E* √R d^1.5
  const R = 15, star = 2500 / (1 - BEND ** 2), m = model(ball(R, 192));
  for (const h of [5, 10]) { const mass = exact(m.points, 1.24).mass, E = mass * GRAVITY * h, d = (15 / 8 * E / (star * Math.sqrt(R))) ** 0.4; check(`Force of a ball falling ${h} mm (Hertz), N`, 4 / 3 * star * Math.sqrt(R) * d ** 1.5, (run(m, { test: "drop", stand: 0, lands: "flat", height: h }) as Dropped).force, 0.1); }
});

/** Presses on a solid of cubes: `hold` and `push` are asked for every corner. */
function press(points: number[], cubes: number, hold: (p: ArrayLike<number>, h: number) => number[], push: (p: ArrayLike<number>, h: number) => V3 | undefined) {
  const b = finish(blocks(Float32Array.from(points), [points.length / 9], FULL, 1.24, cubes)), body = b.bodies[0], n = body.at.length / 3, force = new Float64Array(3 * n), held = new Uint8Array(3 * n), h = b.size;
  for (let i = 0; i < n; i++) { const p = body.at.subarray(i * 3, i * 3 + 3); for (const k of hold(p, h)) held[i * 3 + k] = 1; const f = push(p, h); if (f) force.set(f, i * 3); }
  const moved = finish(solve(body, b, EVEN, force, held, undefined, undefined, 1e-5)).moved; return { body, n, h, force, moved, stress: stressOf(body, h, EVEN, moved).stress };
}
const GRIDS = [2000, 7000, 16_000];
test("3. load: bar, plate, hole, twist and column, at three sizes of cube", () => {
  const E = 2500, G = E / 2 / (1 + BEND), near = (a: number, b: number) => Math.abs(a - b) < 1e-4;
  for (const cubes of GRIDS) {
    const size = `, ${cubes} cubes`;
    { const r = press(box([0, 0, 0], [100, 10, 10]), cubes, (p) => near(p[0], 0) ? [0, 1, 2] : [], () => undefined), end: number[] = []; for (let i = 0; i < r.n; i++) if (near(r.body.at[i * 3], 100)) end.push(i); const s = press(box([0, 0, 0], [100, 10, 10]), cubes, (p) => near(p[0], 0) ? [0, 1, 2] : [], (p) => near(p[0], 100) ? [0, 0, -20 / end.length] : undefined), I = 10 ** 4 / 12; check(`Cantilever, sag in mm${size}`, 20 * 100 ** 3 / (3 * E * I) + 1.2 * 20 * 100 / (G * 100), -end.reduce((a, i) => a + s.moved[i * 3 + 2], 0) / end.length, 0.05); let most = 0; for (let i = 0; i < s.n; i++) if (Math.abs(s.body.at[i * 3] - 50) < s.h / 2 + 1e-4) most = Math.max(most, s.stress[i * 6]); check(`Cantilever, stress half way in MPa${size}`, 20 * 50 * 5 / I, most, 0.05); }
    { const lines = (p: ArrayLike<number>, x: number, h: number) => Math.abs(p[0] - x) < h / 2 + 1e-4, bar = box([0, 0, 0], [80, 10, 10]); let on = 0; press(bar, cubes, () => [0, 1, 2], (p, h) => { if (near(p[2], 10) && lines(p, 40, h)) on++; return undefined; }); const s = press(bar, cubes, (p, h) => near(p[2], 0) && lines(p, 8, h) ? [0, 1, 2] : near(p[2], 0) && lines(p, 72, h) ? [1, 2] : [], (p, h) => near(p[2], 10) && lines(p, 40, h) ? [0, 0, -100 / on] : undefined); // The lines lie where the cubes have corners, so the formula gets those places.
      const xs = [...new Set(Array.from({ length: s.n }, (_, i) => +s.body.at[i * 3].toFixed(4)))], line = (x: number) => { const l = xs.filter((v) => Math.abs(v - x) < s.h / 2 + 1e-4); return l.reduce((a, v) => a + v, 0) / l.length; }, [A, B, C] = [line(8), line(72), line(40)], at = xs.reduce((a, v) => Math.abs(v - 24) < Math.abs(a - 24) ? v : a); let most = 0; for (let i = 0; i < s.n; i++) if (near(s.body.at[i * 3 + 2], 0) && Math.abs(s.body.at[i * 3] - at) < 1e-3) most = Math.max(most, s.stress[i * 6]); check(`On two supports 64 mm apart, stress at a quarter in MPa${size}`, 100 * (B - C) / (B - A) * (at - A) * 5 / (10 ** 4 / 12), most, 0.05); }
    { const a = 96, t = 6, q = 0.05, plate = box([0, 0, 0], [a, a, t]), D = E * t ** 3 / 12 / (1 - BEND ** 2), edge = (p: ArrayLike<number>) => near(p[0], 0) || near(p[0], a) || near(p[1], 0) || near(p[1], a), s = press(plate, cubes, (p, h) => edge(p) && Math.abs(p[2] - t / 2) < h / 2 + 1e-4 ? near(p[0], 0) && near(p[1], 0) ? [0, 1, 2] : near(p[0], a) && near(p[1], 0) ? [1, 2] : [2] : [], (p, h) => near(p[2], t) ? [0, 0, -q * h * h * (near(p[0], 0) || near(p[0], a) ? 0.5 : 1) * (near(p[1], 0) || near(p[1], a) ? 0.5 : 1)] : undefined); let sag = 0, far = Infinity; for (let i = 0; i < s.n; i++) { const d = Math.hypot(s.body.at[i * 3] - a / 2, s.body.at[i * 3 + 1] - a / 2, s.body.at[i * 3 + 2] - t / 2); if (d < far) { far = d; sag = -s.moved[i * 3 + 2]; } } check(`Square plate on its edges, sag in mm (Timoshenko, with Mindlin's shear)${size}`, 0.00406 * q * a ** 4 / D * (1 + 5.1 * (t / a) ** 2), sag, 0.05); }
    { const a = 10, long = 80, T = 1000; const probe = press(box([0, 0, 0], [a, a, long]), cubes, () => [0, 1, 2], () => undefined); let J = 0; const arm = (p: ArrayLike<number>) => [p[0] - a / 2, p[1] - a / 2], share = (p: ArrayLike<number>) => (near(p[0], 0) || near(p[0], a) ? 0.5 : 1) * (near(p[1], 0) || near(p[1], a) ? 0.5 : 1); for (let i = 0; i < probe.n; i++) { const p = probe.body.at.subarray(i * 3, i * 3 + 3); if (near(p[2], long)) { const r = arm(p); J += share(p) * (r[0] ** 2 + r[1] ** 2); } } const s = press(box([0, 0, 0], [a, a, long]), cubes, (p) => near(p[2], 0) ? [0, 1, 2] : [], (p) => { if (!near(p[2], long)) return; const r = arm(p); return [-r[1] * T / J * share(p), r[0] * T / J * share(p), 0]; }); const turn = (z: number) => { let c = 0, k = 0; const layer = Math.round(z / s.h) * s.h; for (let i = 0; i < s.n; i++) { const p = s.body.at.subarray(i * 3, i * 3 + 3); if (Math.abs(p[2] - layer) > 1e-3) continue; const r = arm(p); c += r[0] * s.moved[i * 3 + 1] - r[1] * s.moved[i * 3]; k += r[0] ** 2 + r[1] ** 2; } return { angle: c / k, at: layer }; }, A = turn(20), B = turn(60); check(`Square bar twisted, turn over 40 mm in degrees (Saint-Venant)${size}`, T * (B.at - A.at) / (0.1406 * G * a ** 4) * 180 / Math.PI, (B.angle - A.angle) * 180 / Math.PI, 0.05); }
    { const W = 60, r = 8, t = 4, hole = plate(W, 80, t, r), q = 10; const s = press(hole, cubes, (p) => near(p[0], 0) ? near(p[1], 0) && near(p[2], 0) ? [0, 1, 2] : near(p[1], 0) || near(p[2], 0) && near(p[1], W) ? [0, 2] : [0] : [], (p, h) => near(p[0], 80) ? [q * h * h * (near(p[1], 0) || near(p[1], W) ? 0.5 : 1) * (near(p[2], 0) || near(p[2], t) ? 0.5 : 1), 0, 0] : undefined); let most = 0; for (let i = 0; i < s.n; i++) { const p = s.body.at.subarray(i * 3, i * 3 + 3); if (Math.hypot(p[0] - 40, p[1] - W / 2) < r + 1.5 * s.h) most = Math.max(most, s.stress[i * 6]); } const w = 2 * r / W, k = (3 - 3.14 * w + 3.667 * w ** 2 - 1.527 * w ** 3) / (1 - w); check(`Plate with a hole, most stress against the pull (Kirsch 3, Peterson for this width)${size}`, k, most / q, 0.05); }
    { const o = finish(trial({ ...model(box([0, 0, 0], [8, 8, 80])), cubes }, { test: "load", stand: 0, where: "above", kg: 1 }, MATTER)) as Loaded; assert.ok(o.bows); check(`Slender column, bows out at kg (Euler)${size}`, Math.PI ** 2 * E * (8 ** 4 / 12) / (4 * 80 ** 2) / GRAVITY, o.breaks, 0.05); }
  }
});
/** A plate with a round hole through its middle. */
function plate(W: number, long: number, t: number, r: number, n = 96): number[] {
  const o: number[] = [], c = [long / 2, W / 2], on = (i: number) => { const a = 2 * Math.PI * i / n; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; }, rim = (i: number) => { const a = 2 * Math.PI * i / n, x = Math.cos(a), y = Math.sin(a), s = Math.min(Math.abs(x) > 1e-9 ? long / 2 / Math.abs(x) : 1e9, Math.abs(y) > 1e-9 ? W / 2 / Math.abs(y) : 1e9); return [c[0] + s * x, c[1] + s * y]; };
  const four = (a: number[], b: number[], d: number[], e: number[]) => o.push(...a, ...b, ...d, ...a, ...d, ...e);
  for (let i = 0; i < n; i++) { const [a, b, d, e] = [on(i), on(i + 1), rim(i + 1), rim(i)], between = [[0, 0], [long, 0], [long, W], [0, W]].find((q) => Math.abs(d[0] - e[0]) > 1e-6 && Math.abs(d[1] - e[1]) > 1e-6 && (Math.abs(q[0] - d[0]) < 1e-6 && Math.abs(q[1] - e[1]) < 1e-6 || Math.abs(q[0] - e[0]) < 1e-6 && Math.abs(q[1] - d[1]) < 1e-6)); four([...a, t], [...e, t], [...d, t], [...b, t]); four([...a, 0], [...b, 0], [...d, 0], [...e, 0]); four([...a, 0], [...a, t], [...b, t], [...b, 0]);
    if (between) { o.push(...e, t, ...between, t, ...d, t, ...e, 0, ...d, 0, ...between, 0); four([...e, 0], [...between, 0], [...between, t], [...e, t]); four([...between, 0], [...d, 0], [...d, t], [...between, t]); } else four([...e, 0], [...d, 0], [...d, t], [...e, t]); }
  return o;
}

test("4. tip: where it falls, and where it slides first", () => {
  for (const [w, d, h] of [[20, 40, 60], [10, 10, 80], [50, 30, 20]]) check(`Box ${w} × ${d} × ${h}, falls past degrees`, Math.atan(Math.min(w, d) / h) * 180 / Math.PI, (run(model(box([0, 0, 0], [w, d, h])), { test: "tip", stand: 0 }) as Tipped).stance.angle, 0.005);
  check("Round post 20 × 50, falls past degrees", Math.atan(20 / 50) * 180 / Math.PI, (run(model(lathe([[0, 0], [10, 0], [10, 50], [0, 50]])), { test: "tip", stand: 0 }) as Tipped).stance.angle, 0.01);
  // Its middle by the triangles, and the lean by the nearest edge of what touches the floor.
  const p = library("phone-stand"), e = exact(p.points, 1.24), o = finish(trial({ ...p, inner: FULL, matter: EVEN }, { test: "tip", stand: 0 }, MATTER)) as Tipped, s = stance(p.points, e.middle as V3); check("Phone stand, falls past degrees", s.angle, o.stance.angle, 0.02);
  check("Slides at degrees, for a friction of 0.4", Math.atan(0.4) * 180 / Math.PI, o.slides, 1e-6);
});

const boxes = (p: number[]) => { const a = solid(p); assert.equal(a.open, 0); return a.m!; };
test("5a. what measures the overlap measures it right", () => {
  const a = boxes(box([0, 0, 0], [20, 20, 20])), b = boxes(box([19.5, 0, 0], [30, 20, 20])), c = a.intersect(b); check("What the measuring says of two boxes 0.5 mm in each other, mm³", 200, c.volume(), 1e-3); check("and how deep, mm", 0.5, depth(c), 0.02);
});
for (const [name, ask, speed] of [["rod-clamp", { test: "drop", stand: 0, lands: "corner", height: 10_000 }, 1], ["phone-stand", { test: "load", stand: 0, where: "side", kg: 900 }, 2], ["gear-bearing", { test: "drop", stand: 0, lands: "corner", height: 10_000 }, 2]] as [string, Ask, number][])
  test(`5b. collision: ${name}, ${ask.test}, by the volume that is shared`, () => {
    const r = watch(library(name), NORMAL, ask, { speed }); assert.ok(r.pieces > 1); below(`${name}, ${ask.test}: deepest in each other over ${r.frames} pictures, mm`, 0.1, r.deep); below(`${name}, ${ask.test}: deepest in the floor, mm`, 0.1, r.under);
    below(`${name}, ${ask.test}: a picture on the page, average ms`, 16, r.ms); assert.ok(r.rests, "comes to rest");
  });

/** The parts of a model as closed solids, told apart by what `moves` found. */
const partsOf = (p: Float32Array, counts: number[], of: number[], parts: number) => { let z = 0; const all = Array.from({ length: parts }, () => [] as NonNullable<ReturnType<typeof solid>["m"]>[]); counts.forEach((n, i) => { const { m, open } = solid(p.subarray(z, z += n * 9)); assert.equal(open, 0); all[of[i]].push(m!); }); return all; };
type Solids = ReturnType<typeof partsOf>[number];
/** The volume two parts share, in mm³, when each lies in some place. */
const share = (a: Solids, b: Solids, A: Place, B: Place) => { let v = 0; const back = flip(B.turn), t = times(back, A.turn), s = mul(back, A.shift.map((x, k) => x - B.shift[k])); for (const x of a) { const p = x.transform([t[0], t[3], t[6], 0, t[1], t[4], t[7], 0, t[2], t[5], t[8], 0, ...s, 1] as never), P = p.boundingBox(); for (const y of b) { const Q = y.boundingBox(); if ([0, 1, 2].every((k) => P.min[k] <= Q.max[k] && Q.min[k] <= P.max[k])) { const c = p.intersect(y); v += c.volume(); c.delete(); } } p.delete(); } return v; };
const HOME: Place = { turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], shift: [0, 0, 0] }, turned = (at: ArrayLike<number>, axis: V3, angle: number): Place => { const t = around(axis, angle), c = mul(t, at); return { turn: t, shift: [at[0] - c[0], at[1] - c[1], at[2] - c[2]] }; }, DEG = 180 / Math.PI;
test("6a. moves: a hinge turns as far as its drawing says", () => {
  // A pin of radius 5 in a ring of radius 5.4 with a window, and an arm 4 mm wide through it. The arm meets the edge of the window at the window less asin(2 / 5.4).
  const flat = (p: number[][], z = 6) => { const c = [0, 1].map((k) => p.reduce((a, q) => a + q[k], 0) / p.length), o: number[] = []; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; o.push(...c, z, ...a, z, ...b, z, ...c, 0, ...b, 0, ...a, 0, ...a, 0, ...b, 0, ...b, z, ...a, 0, ...b, z, ...a, z); }); return o; }, on = (r: number, a: number) => [r * Math.cos(a / DEG), r * Math.sin(a / DEG)];
  const pin = flat(Array.from({ length: 60 }, (_, i) => on(5, i * 6))), arm = flat([[3, -2], [18, -2], [18, 2], [3, 2]]), ring = (from: number, to: number) => { const n = Math.ceil((to - from) / 6); return Array.from({ length: n }, (_, i) => { const a = from + (to - from) * i / n - (i ? 3 : 0), b = from + (to - from) * (i + 1) / n; return flat([on(5.4, a), on(11, a), on(11, b), on(5.4, b)]); }); };
  for (const window of [40, 50, 60]) { const all = [pin, arm, ...ring(window, 360 - window)], o = finish(moves(Float32Array.from(all.flat()), all.map((p) => p.length / 9))), want = window - Math.asin(2 / 5.4) * DEG; assert.equal(o.swings.length, 1); check(`Hinge with a window of ${window}°, turns to one side, degrees`, want, o.swings[0].to * DEG, 0.02); check(`Hinge with a window of ${window}°, and to the other`, want, -o.swings[0].from * DEG, 0.02); }
  const free = [pin, ...ring(0, 360)], o = finish(moves(Float32Array.from(free.flat()), free.map((p) => p.length / 9))); check("Pin in a closed ring, turns in all, degrees", 360, (o.swings[0].to - o.swings[0].from) * DEG, 1e-6);
});
// How far the joints of each were drawn to swing: `swing` in scripts/models, with 16, 18 and 20 for the gecko and 17 for the koi.
for (const [name, joints, least] of [["flexi-gecko", 13, 16], ["flexi-koi", 7, 17]] as const) test(`6b. moves: every joint of ${name}, through all of its range`, () => {
  const { points, counts } = library(name), o = finish(moves(points, counts)), all = partsOf(points, counts, o.of, o.parts); assert.equal(o.swings.length, joints); let off = 0, most = 0, short = Infinity;
  for (const s of o.swings) {
    // The end of the range by another method: a fifth of a degree before it the two solids share nothing, and a fifth after it they do.
    for (const [way, end] of [[1, s.to], [-1, -s.from]]) { const at = (more: number) => share(all[s.part], all[s.on], turned(s.at, s.axis, way * (end + more / DEG)), HOME); if (at(-0.2) > 1e-6 || at(0.2) <= 1e-6) off++; short = Math.min(short, end * DEG); }
    for (let q = 0; q <= 6; q++) most = Math.max(most, share(all[s.part], all[s.on], turned(s.at, s.axis, s.from + (s.to - s.from) * q / 6), HOME));
  }
  table.push(`${name}: ends of ${2 * joints} ranges that are more than 0.2° from where the solids meet | 0 | ${off} | `); assert.equal(off, 0); check(`${name}: smallest range to one side against how it was drawn, degrees`, least, short, 0.02); below(`${name}: most that a joint shares over its whole range, mm³`, 0.01, most);
  // And all of them at once, the way they move in the picture.
  let worst = 0; for (let t = 0; t < 9; t += 0.45) { const at = swung(o.swings, t, 1), P = (p: number) => at.get(p) ?? HOME; for (let a = 0; a < o.parts; a++) for (let b = a + 1; b < o.parts; b++) worst = Math.max(worst, share(all[a], all[b], P(a), P(b))); }
  below(`${name}: most that any two parts share while all move, mm³`, 0.01, worst);
});
test("6c. moves: the gear bearing, through a whole turn", () => {
  const { points, counts } = library("gear-bearing"), o = finish(moves(points, counts)), g = o.gears!, all = partsOf(points, counts, o.of, o.parts), sun = g.teeth.indexOf(17), first = g.teeth.indexOf(10); assert.equal(g.teeth.filter((t) => t === 10).length, 6); assert.equal(g.teeth[g.ring!], 37);
  // With the planets' middles at rest every pair of gears turns by its teeth, so the middle one turns 37 / 17 times for each turn of the ring, the other way.
  check("Turns of the middle gear for one of the ring", -37 / 17, g.rates[sun] / g.rates[g.ring!], 1e-6); check("Turns of a planet for one of the ring", 37 / 10, g.rates[first] / g.rates[g.ring!], 1e-6);
  let most = 0; const place = (p: number, turn: number) => turned(g.at[p], [0, 0, 1], g.rates[p] / g.rates[sun] * turn), pairs = all.flatMap((_, a) => all.flatMap((_, b) => b > a && [a, b].some((x) => x === sun || x === g.ring) !== (Math.min(a, b) === Math.min(sun, g.ring!) && Math.max(a, b) === Math.max(sun, g.ring!)) ? [[a, b]] : []));
  // All relations between the teeth come back after a seventeenth of a turn, so that is looked at closely, and the rest of the turn in larger steps.
  for (const turn of [...Array.from({ length: 12 }, (_, i) => i / 12 / 17), ...Array.from({ length: 6 }, (_, i) => (i + 0.37) / 6)]) for (const [a, b] of pairs) most = Math.max(most, share(all[a], all[b], place(a, turn * 2 * Math.PI), place(b, turn * 2 * Math.PI)));
  below("Gear bearing: most that two gears share over a whole turn, mm³", 0.01, most);
});

test("7. breaks: nothing is lost and every break is closed", () => {
  const post = { points: Float32Array.from(box([0, 0, 0], [30, 30, 5]).concat(box([10, 10, 4], [20, 20, 60]))), counts: [12, 12] };
  for (const [name, m, inner] of [["Post", post, NORMAL], ["Rod clamp", library("rod-clamp"), NORMAL], ["Phone stand", library("phone-stand"), FULL]] as const) {
    // Taken as they come apart, before the floor or gravity has pushed on any of them.
    const flow = (all: Rigid[]) => [0, 1, 2].map((k) => all.reduce((a, r) => a + r.heft.mass * r.speed[k], 0));
    const r = watch(m, inner, { test: "drop", stand: 0, lands: "corner", height: 10_000 }, { matter: MATTER.PLA }), o = r.o as Dropped; assert.ok(o.shards, `${name} breaks`);
    const whole = falling(o, outer(m.points), size(m.points)), { before } = finish(landed(whole)), pieces = finish(parted(o.shards, whole, before, size(m.points))).map((x) => x.r), had = flow([whole]);
    below(`${name}: push that is lost or gained as it breaks, %`, 1, 100 * Math.hypot(...flow(pieces).map((v, k) => v - had[k])) / Math.hypot(...had));
    const sum = o.shards.reduce((a, s) => a + s.heft.mass, 0); check(`${name}: the pieces together, g`, o.mass * 1000, sum * 1000, 0.01);
    const mid = [0, 1, 2].map((k) => o.shards!.reduce((a, s) => a + s.heft.mass * s.heft.middle[k], 0) / sum); below(`${name}: middle of the pieces from the middle of the whole, mm`, 0.01, Math.hypot(...mid.map((v, k) => v - o.heft.middle[k])));
    table.push(`${name}: open edges on all pieces | 0 | ${r.open} | `); assert.equal(r.open, 0);
    if (inner === FULL) o.shards!.forEach((s, i) => check(`${name}: piece ${i + 1} by its triangles, g`, s.hard.reduce((a, p) => a + exact(p, MATTER.PLA.density).mass, 0) * 1000, s.heft.mass * 1000, 0.05));
    assert.ok(o.shards!.every((s) => s.heat.length === s.points.length / 3));
  }
});

test("8. your own test bar: right in every case", () => {
  const PLA = MATTER.PLA, should = expected(PLA); check("Bar of PLA, breaks at kg, by hand", 76 * (10 * 4 * 4 / 6) / 80 / 9.81, should, 1e-6);
  // The same bar in the sums of the load test, held at one end. Away from the clamp, where the stress of a perfect clamp has no limit.
  const r = press(box([0, 0, 0], [100, 10, 4]), 7000, (p, h) => p[0] < 20 + h / 2 ? [0, 1, 2] : [], (p) => p[0] > 100 - 1e-3 ? [0, 0, -1] : undefined), at = (i: number, k: number) => r.body.at[i * 3 + k]; let F = 0, top = 0; for (let i = 0; i < r.n; i++) { F -= r.force[i * 3 + 2]; if (Math.abs(at(i, 0) - 60) < r.h / 2 + 1e-4 && at(i, 2) > 4 - 1e-3) top = Math.max(top, r.stress[i * 6] * 80 / (100 - at(i, 0))); } check("Bar of PLA, breaks at kg, by the cubes", should, 76 / top * F / GRAVITY, 0.05);
  for (const [kg, why] of [[0, /more than 0/], [-1, /more than 0/], [NaN, /in kg/], [Infinity, /in kg/], [should * 1000, /too far above/], [should * 2.2, /too far above/], [should / 1000, /too far below/]] as const) assert.match(String(broken(kg, should)), why);
  const b = broken(should * 0.7, should) as Broken; check("Strength from a bar at 0.7 of the weight", 0.7, b.by, 1e-9); assert.equal(asBroken(PLA), PLA); assert.deepEqual([asBroken(PLA, b).stiff, asBroken(PLA, b).density], [PLA.stiff, PLA.density]);
  const post = box([0, 0, 0], [20, 20, 40]), ask = { test: "load", stand: 0, where: "side", kg: 1 } as Ask, usual = run(model(post, NORMAL, PLA), ask) as Loaded, weaker = run(model(post, NORMAL, asBroken(PLA, b)), ask) as Loaded; check("What a post carries with that bar, for what it carries without", 0.7, weaker.breaks / usual.breaks, 1e-3); check("and how far it bends under the same weight", 1, weaker.sag / usual.sag, 1e-3);
  // Kept with the person's own data, by filament.
  const home = mkdtempSync(join(tmpdir(), "bars-")), was = process.env.SLICEBRIDGE_HOME; process.env.SLICEBRIDGE_HOME = home;
  try {
    assert.deepEqual(bars(), {}); keepBar({ filament: "Bambu PLA Basic @BBL P1S", type: "PLA", resin: false, kg: 2 }); assert.deepEqual(bars(), { "Bambu PLA Basic": 2 }); assert.equal(bars()["Bambu PETG HF"], undefined);
    keepBar({ filament: "Bambu PLA Basic @BBL A1", type: "PLA", resin: false, kg: 1.9 }); assert.deepEqual(bars(), { "Bambu PLA Basic": 1.9 });
    for (const kg of [0, -2, 900]) assert.throws(() => keepBar({ filament: "Bambu PLA Basic", type: "PLA", resin: false, kg })); assert.throws(() => keepBar({ filament: "Generic TPU", type: "TPU", resin: false, kg: 1 }), /stretches/); assert.deepEqual(bars(), { "Bambu PLA Basic": 1.9 });
    keepBar({ filament: "Bambu PLA Basic", type: "PLA", resin: false, kg: null }); assert.deepEqual(bars(), {}); writeFileSync(join(home, "bars.json"), "{ damaged"); assert.deepEqual(bars(), {});
  } finally { if (was === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = was; rmSync(home, { recursive: true }); }
});
