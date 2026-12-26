// The Play tab's sums against formulas from any mechanics book. docs/PLAY.md lists the errors these print.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { GRAVITY, MATTER, Rigid, STEP, around, evenness, finer, finish, heft, outline, solve, stance, stressOf, blocks, used, volumesOf, type Body, type Inside, type M3, type V3 } from "../src/play.ts";
import { Pile, shape } from "../src/pile.ts";
import type { Matter } from "../src/matter.ts";
import { moves, swung } from "../src/moves.ts";
import { measure, parseStl, viewOf } from "../src/mesh.ts";
import { trial, type Dropped, type Loaded, type Tipped } from "../src/trials.ts";

const FULL = { wall: 0, skin: 0, fill: 1 }, STEEL: Matter = { name: "Even", density: 1.2, stiff: [2000, 2000], pull: [50, 50], bend: [80, 80] };
/** Twelve triangles. */
function box([x0, y0, z0]: V3, [x1, y1, z1]: V3): number[] {
  const p = (i: number) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0], faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  return faces.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(p));
}
const off = (is: number, should: number) => `${(100 * (is / should - 1)).toFixed(1)}%`;
const near = (what: string, is: number, should: number, by: number) => { console.log(`${what}: ${is.toPrecision(4)}, formula ${should.toPrecision(4)}, off by ${off(is, should)}`); assert.ok(Math.abs(is / should - 1) < by, `${what} is off by ${off(is, should)}`); };
const L = 100, W = 10, H = 5, F = 10, I = W * H ** 3 / 12;
/** Bends a bar that lies along x. `hold` and `push` say which corners, by x, y and z. */
function bend(hold: (x: number, y: number, z: number) => number[], push: (x: number, z: number) => boolean) {
  const b = finish(blocks(Float32Array.from(box([0, 0, 0], [L, W, H])), [12], FULL, STEEL.density)), body = b.bodies[0], n = body.at.length / 3, force = new Float64Array(3 * n), held = new Uint8Array(3 * n), on: number[] = [];
  for (let i = 0; i < n; i++) { const [x, y, z] = body.at.subarray(i * 3, i * 3 + 3); for (const k of hold(x, y, z)) held[i * 3 + k] = 1; if (push(x, z)) on.push(i); }
  for (const i of on) force[i * 3 + 2] = -F / on.length;
  const s = finish(solve(body, b, STEEL, force, held)), stress = stressOf(body, b.size, STEEL, s.moved).stress;
  return { body, stress, size: b.size, sag: -on.reduce((a, i) => a + s.moved[i * 3 + 2], 0) / on.length, at: (x: number) => { let most = 0; for (let i = 0; i < n; i++) if (Math.abs(body.at[i * 3] - x) < b.size / 2 + 1e-6) most = Math.max(most, stress[i * 6]); return most; }, mid: (x: number) => { let c = 0, k = 0; for (let i = 0; i < n; i++) if (Math.abs(body.at[i * 3] - x) < b.size / 2 + 1e-6 && Math.abs(body.at[i * 3 + 2] - H) < 1e-6) { c += stress[i * 6]; k++; } return c / k; } };
}

test("a bar held at one end bends as the formula says", () => {
  const r = bend((x) => x < 1e-6 ? [0, 1, 2] : [], (x) => x > L - 1e-6), G = 2000 / 2 / 1.35;
  near("Cantilever deflection, mm", r.sag, F * L ** 3 / (3 * 2000 * I) + 1.2 * F * L / (G * W * H), 0.03);
  near("Cantilever stress half way, MPa", r.mid(L / 2), F * (L / 2) * (H / 2) / I, 0.05);
});
test("a bar on two supports bends as the formula says", () => {
  const r = bend((x, y, z) => z < 1e-6 && (x < 1e-6 || x > L - 1e-6) ? x < 1e-6 ? [0, 1, 2] : [2] : [], (x, z) => z > H - 1e-6 && Math.abs(x - L / 2) < 1.3);
  near("Simple beam deflection, mm", r.sag, F * L ** 3 / (48 * 2000 * I), 0.05);
  let most = 0; for (let i = 0; i < r.body.at.length / 3; i++) if (r.body.at[i * 3 + 2] < 1e-6 && Math.abs(r.body.at[i * 3] - L / 4) < r.size / 2 + 1e-6) most = Math.max(most, r.stress[i * 6]);
  near("Simple beam stress at a quarter, MPa", most, F / 2 * (L / 4) * (H / 2) / I, 0.08);
});
test("weight and middle of a hollow box", () => {
  const b = finish(blocks(Float32Array.from(box([0, 0, 0], [40, 40, 40])), [12], { wall: 1.2, skin: 1, fill: 0.15 }, 1.24)), shell = 40 ** 3 - 37.6 * 37.6 * 38, mass = (shell + 0.15 * 37.6 * 37.6 * 38) * 1.24e-6;
  near("Mass of a printed cube, kg", b.bodies[0].mass.reduce((a, v) => a + v, 0), mass, 0.05);
});
test("a printed bar breaks between its layers before it breaks along them", () => {
  const s = [0, 0, 20, 0, 0, 0], along = [20, 0, 0, 0, 0, 0];
  assert.ok(used(s, 0, MATTER.PETG).between && used(s, 0, MATTER.PETG).most > used(along, 0, MATTER.PETG).most);
  assert.ok(Math.abs(used(along, 0, MATTER.PETG).most - 20 / 34) < 1e-6);
});
test("a fall takes as long as it should, and lands as fast", () => {
  const p = box([-10, -10, -10], [10, 10, 10]), r = new Rigid(heft([{ at: [-6, -6, -6, 6, 6, -6, 6, -6, 6, -6, 6, 6], mass: [1, 1, 1, 1].map((v) => v * 0.0025) }]), outline(Float32Array.from(p)), [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 1000]);
  const drop = r.lowest(); let t = 0; while (!r.struck && t < 5) { r.step(STEP); t += STEP; }
  near("Time to fall, s", t, Math.sqrt(2 * drop / 1000 / GRAVITY), 0.01);
  near("Speed at the floor, mm/s", r.struck!.speed, Math.sqrt(2 * GRAVITY * drop / 1000) * 1000, 0.01);
  for (let i = 0; i < 6 / STEP; i++) r.step(STEP);
  assert.ok(r.still > 0.3 && Math.abs(r.lowest()) < 1, "it comes to rest on the floor");
});
test("a box tips where its middle passes its edge", () => {
  const p = Float32Array.from(box([0, 0, 0], [20, 40, 60])), s = stance(p, [10, 20, 30]);
  near("Tipping angle, degrees", s.angle, Math.atan2(10, 30) * 180 / Math.PI, 0.01); assert.ok(s.stands);
  // And the falling itself agrees: just under that angle it comes back, just over it goes.
  const m = { points: p, counts: [12], inner: FULL, matter: STEEL }, o = finish(trial(m, { test: "tip", stand: 0 }, MATTER)) as Tipped;
  for (const [by, falls] of [[-1.5, false], [1.5, true]] as const) {
    const a = (s.angle + by) * Math.PI / 180, turn = [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)] as [number, number, number, number, number, number, number, number, number], c = o.heft.middle, r = new Rigid(o.heft, o.corners, turn, [0, 0, 0]);
    r.middle[2] -= r.lowest(); assert.ok(c); for (let i = 0; i < 5 / STEP; i++) r.step(STEP);
    assert.equal(r.turn[8] < 0.5, falls, `${by} degrees from the limit`);
  }
});
test("a bracket breaks at its root, at the weight the formula gives", () => {
  // A post with an arm that sticks out 60 mm, 10 wide and 6 thick.
  const p = Float32Array.from([...box([0, 0, 0], [20, 10, 40]), ...box([19, 0, 34], [80, 10, 40])]), m = { points: p, counts: [12, 12], inner: FULL, matter: STEEL }, o = finish(trial(m, { test: "load", stand: 0, where: "end", kg: 50 }, MATTER)) as Loaded;
  // It is bent, so the bending strength of 80 counts and not the 50 it takes when pulled evenly.
  near("Weight that breaks a bracket, kg", o.breaks, 80 * (10 * 36 / 6) / 60 / GRAVITY, 0.2);
  assert.ok(o.weak.at[0] > 14 && o.weak.at[0] < 30, `the weakest place is at the root, not at ${o.weak.at}`);
  assert.ok((o.shards?.length ?? 0) >= 2, "the arm comes off");
  const total = o.shards!.reduce((a, s) => a + s.heft.mass, 0); near("Mass of the pieces, kg", total, o.mass, 0.001);
});
test("a higher drop breaks what a lower one doesn't", () => {
  const p = Float32Array.from(box([0, 0, 0], [120, 12, 4])), m = { points: p, counts: [12], inner: FULL, matter: MATTER.PLA }, at = (height: number) => finish(trial(m, { test: "drop", stand: 0, lands: "edge", height }, MATTER)) as Dropped, a = at(200), b = at(2000);
  assert.ok(Math.abs(a.breaks / b.breaks - 1) < 0.1, "the limit doesn't depend on the height tried"); assert.ok(b.force > a.force * 2);
});
test("moves: a hinge, a lid and one solid", () => {
  const one = finish(moves(Float32Array.from(box([0, 0, 0], [20, 20, 20])), [12])); assert.equal(one.parts, 1);
  // A ring of boxes around a pin turns, but can't slide.
  const pin = box([-3, -3, 0], [3, 3, 20]), cup = [...box([-10, -10, -3], [10, 10, -0.5]), ...box([-10, -10, -3], [-7, 10, 15]), ...box([7, -10, -3], [10, 10, 15]), ...box([-10, -10, -3], [10, -7, 15]), ...box([-10, 7, -3], [10, 10, 15])];
  const lid = finish(moves(Float32Array.from([...cup, ...pin]), [12, 12, 12, 12, 12, 12])); assert.equal(lid.parts, 2); assert.equal(lid.leaves.length, 1); assert.ok(lid.leaves[0].way[2] === 1);
});
const HOLLOW = { wall: 0.87, skin: 0.6, top: 1, fill: 0.15 }, made = (boxes: number[][], inner: Inside = HOLLOW, matter = MATTER.PLA, cubes?: number) => ({ points: Float32Array.from(boxes.flat()), counts: boxes.map((b) => b.length / 9), inner, matter, cubes });
const fall = (m: ReturnType<typeof made>, height = 1000, lands: "flat" | "edge" | "corner" = "corner") => finish(trial(m, { test: "drop", stand: 0, lands, height }, MATTER)) as Dropped, POST = [box([0, 0, 0], [30, 30, 5]), box([10, 10, 4], [20, 20, 60])];
test("a data sheet's own bar breaks at the force the sheet's bending strength gives", () => {
  // ISO 178: 80 × 10 × 4 mm on supports 64 mm apart, pushed in the middle.
  for (const name of ["PLA", "PETG", "ABS", "PC", "PPA-CF"]) {
    const m = MATTER[name], b = finish(blocks(Float32Array.from(box([0, 0, 0], [80, 10, 4])), [12], FULL, m.density)), body = b.bodies[0], n = body.at.length / 3, force = new Float64Array(3 * n), held = new Uint8Array(3 * n), on: number[] = [], by = (x: number, t: number) => Math.abs(x - t) < b.size / 2 + 1e-6;
    for (let i = 0; i < n; i++) { const [x, , z] = body.at.subarray(i * 3, i * 3 + 3); if (z < 1e-6 && by(x, 8)) held.fill(1, i * 3, i * 3 + 3); if (z < 1e-6 && by(x, 72)) held[i * 3 + 1] = held[i * 3 + 2] = 1; if (z > 4 - 1e-6 && by(x, 40)) on.push(i); }
    for (const i of on) force[i * 3 + 2] = -1 / on.length;
    const s = stressOf(body, b.size, m, finish(solve(body, b, m, force, held)).moved), e = evenness(body, b, s); let most = 0;
    for (let i = 0; i < n; i++) if (body.at[i * 3 + 2] < 1e-6 && Math.abs(body.at[i * 3] - 40) < 8) most = Math.max(most, used(s.stress, i * 6, m, 2, e.along[i], e.across[i]).most);
    near(`Force that breaks a bar of ${name}, N`, 1 / most, 2 * m.bend[0] * 10 * 16 / (3 * 64), 0.05);
  }
});
test("something slender bows out at Euler's load", () => {
  const o = finish(trial(made([box([0, 0, 0], [10, 10, 80])], FULL), { test: "load", stand: 0, where: "above", kg: 1 }, MATTER)) as Loaded;
  near("Weight that bows a column, kg", o.breaks, Math.PI ** 2 * 2060 * (10 ** 4 / 12) / (4 * 80 ** 2) / GRAVITY, 0.05); assert.ok(o.bows);
  const short = finish(trial(made([box([0, 0, 0], [30, 30, 20])], FULL), { test: "load", stand: 0, where: "above", kg: 1 }, MATTER)) as Loaded; assert.ok(!short.bows);
});
test("the height a drop breaks from doesn't hang on the size of the cubes", () => {
  for (const [name, boxes] of [["cube", [box([0, 0, 0], [40, 40, 40])]], ["post", POST]] as const) {
    const o = fall(made([...boxes])), fine = fall(made([...boxes], HOLLOW, MATTER.PLA, 20_000)); console.log(`${name}: ${o.breaks.toFixed(0)} to ${o.surely.toFixed(0)} mm, with more cubes ${fine.surely.toFixed(0)}`);
    assert.ok(fine.surely > o.breaks && fine.surely < o.surely * 1.1, name);
  }
});
test("higher is never safer, and it never hits harder than what breaks it", () => {
  const m = made(POST), all = [200, 1000, 3000, 6000, 10_000].map((h) => fall(m, h)), broke = all.map((o) => o.height >= o.breaks);
  assert.deepEqual(broke, [...broke].sort()); all.slice(1).forEach((o, i) => assert.ok(o.force >= all[i].force)); assert.equal(all[3].force, all[4].force);
  assert.ok(broke.at(-1) && all.at(-1)!.shards);
});
test("what it says another filament would take is what a test in it gives", () => {
  const o = fall(made(POST)); assert.equal(o.better?.how, "filament");
  near(`Height in ${o.better!.filament}, mm`, o.better!.to, fall(made(POST, HOLLOW, MATTER[o.better!.filament!])).surely, 0.15);
  const l = finish(trial(made(POST), { test: "load", stand: 0, where: "side", kg: 1 }, MATTER)) as Loaded; assert.equal(l.better?.how, "walls");
  near("Weight with more walls, kg", l.better!.to, (finish(trial(made(POST, { wall: 1.77, skin: 1, top: 1.4, fill: 0.4 }), { test: "load", stand: 0, where: "side", kg: 1 }, MATTER)) as Loaded).breaks, 0.05);
});
test("large faces get corners inside them, and stay the same surface", () => {
  const p = Float32Array.from(POST.flat()), f = finer(p, [12, 12], 4), was = volumesOf(p, [12, 12]), is = volumesOf(f.points, f.counts);
  assert.ok(f.counts[0] > 100); assert.ok(Math.abs(is.area / was.area - 1) < 1e-4); is.volumes.forEach((v, i) => assert.ok(Math.abs(v / was.volumes[i] - 1) < 1e-4));
});

test("pieces that fall on each other push apart and stay out of each other and the floor", () => {
  // Two plain boxes, so what is inside what can be said without the triangles the sums use.
  const A = [[0, 0, 0], [20, 20, 20]], B = [[20, 0, 0], [40, 20, 20]], corners = ([a, b]: number[][]) => Array.from({ length: 8 }, (_, i): V3 => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]]);
  const make = (sides: number[][], turn: M3, at: V3) => { const c = sides[0].map((v, k) => (v + sides[1][k]) / 2) as V3, mass = 0.01, i = mass * 400 / 6; return { r: new Rigid({ mass, middle: c, inertia: [i, 0, 0, 0, i, 0, 0, 0, i] }, corners(sides), turn, at), loose: true, shapes: [shape(Float32Array.from(box(sides[0] as V3, sides[1] as V3)))] }; };
  const a = make(A, [1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 0, 10]), b = make(B, around([0.6, 0.8, 0], 0.5), [6, 3, 60]), pile = new Pile([a, b]); let deepest = 0, low = 0;
  const into = (p: Rigid, box: V3[], q: Rigid) => { let d = 0; for (const c of box) { const w = [0, 1, 2].map((k) => p.turn[3 * k] * c[0] + p.turn[3 * k + 1] * c[1] + p.turn[3 * k + 2] * c[2] + p.middle[k] - q.middle[k]), l = [0, 1, 2].map((k) => q.turn[k] * w[0] + q.turn[k + 3] * w[1] + q.turn[k + 6] * w[2]); d = Math.max(d, Math.min(...l.map((v) => 10 - Math.abs(v)))); } return d; };
  const own = corners([[-10, -10, -10], [10, 10, 10]]);
  for (let i = 0; i < 3 / STEP; i++) { pile.step(STEP); deepest = Math.max(deepest, into(a.r, own, b.r), into(b.r, own, a.r)); low = Math.min(low, a.r.lowest(), b.r.lowest()); }
  console.log(`Deepest one box was in the other: ${deepest.toFixed(2)} mm of 20, under the floor ${(-low).toFixed(3)} mm`); assert.ok(deepest < 0.1); assert.ok(low > -0.01);
});
test("a long chain of joints doesn't swing into itself", () => {
  const v = viewOf(measure(parseStl(readFileSync(join(import.meta.dirname, "../models/ready/flexi-gecko.stl")))), 1e9), o = finish(moves(v.positions, v.counts));
  assert.equal(o.parts, 14); assert.equal(o.swings.length, 13); assert.ok(o.swings.some((x) => x.share < 1)); assert.ok(o.swings.every((x) => x.share > 0.2));
  // Turning on a joint keeps the place of the joint where it was.
  for (const [part, m] of swung(o.swings, 1.1, 1)) { const x = o.swings.find((q) => q.part === part)!, on = swung(o.swings, 1.1, 1).get(x.on), go = (m: { turn: M3; shift: V3 } | undefined) => m ? [0, 1, 2].map((k) => m.turn[3 * k] * x.at[0] + m.turn[3 * k + 1] * x.at[1] + m.turn[3 * k + 2] * x.at[2] + m.shift[k]) : x.at; assert.ok(Math.hypot(...go(m).map((v, k) => v - go(on)[k])) < 1e-6); }
});

// The colours, read from the picture itself. It needs Chromium, and is left out without one.
const browser = await chromium.launch().catch(() => undefined); after(() => browser?.close());
test("a broken part stays coloured from blue to red", { skip: !browser && "no Chromium" }, async () => {
  const code = await build({ stdin: { contents: `import * as THREE from "three"; import { Stage } from "./ui/stage.ts"; Object.assign(window, { THREE, Stage });`, resolveDir: join(import.meta.dirname, "..") }, bundle: true, write: false, format: "iife" }), page = await browser!.newPage();
  const legend = [...readFileSync(join(import.meta.dirname, "../ui/panel.html"), "utf8").match(/\.strain i\{[^}]+\}/)![0].matchAll(/#[0-9a-f]{6}/g)].map((m) => m[0]); assert.equal(legend.length, 4);
  await page.setContent("<body></body>"); await page.addScriptTag({ content: code.outputFiles[0].text });
  const inside = (b: number[]) => b.flatMap((_, i) => i % 9 ? [] : [b.slice(i, i + 3), b.slice(i + 6, i + 9), b.slice(i + 3, i + 6)].flat());
  const flat = (t: { at: Float32Array }) => ({ ...t, at: [...t.at] });
  const cases: [string, ReturnType<typeof made>, Parameters<typeof trial>[1]][] = [
    ["a flat box, dropped", made([box([0, 0, 0], [100, 20, 12])]), { test: "drop", stand: 0, lands: "corner", height: 10_000 }],
    ["two colours, dropped", made(POST), { test: "drop", stand: 0, lands: "edge", height: 10_000 }],
    ["two colours, loaded", made(POST), { test: "load", stand: 0, where: "side", kg: 100 }],
    ["pressed until it bows", made([box([0, 0, 0], [8, 8, 90])], FULL), { test: "load", stand: 0, where: "above", kg: 100 }],
  ];
  for (const still of [false, true]) for (const [name, m, ask] of cases) for (const wrong of [false, true]) {
    if (wrong && (still || name !== cases[0][0])) continue;
    const o = finish(trial(m, ask, MATTER)) as Loaded | Dropped; assert.ok(o.shards, `${name} breaks`);
    if (wrong) for (const s of o.shards) s.points = Float32Array.from(inside([...s.points]));
    const seen = await page.evaluate(({ points, counts, o, still }) => {
      const { THREE, Stage } = window as any, floats = (l: any) => Float32Array.from(l), out = { ...o, points: floats(o.points), bend: floats(o.bend), heat: floats(o.heat), shards: o.shards!.map((s: any) => ({ ...s, points: floats(s.points), bend: floats(s.bend), heat: floats(s.heat) })) }; for (const t of [out.parts, out.fall?.whole, out.fall?.then]) if (t) t.at = floats(t.at);
      const stage = new Stage({ points: floats(points), counts, colors: ["#dddddd", "#8a8a8a"], at: new THREE.Vector3() }, () => "#ff00ff"); stage.play(out, still); let under = 0;
      if (!still) for (let i = 0, over = false; i < 2000 && !over; i++) { over = stage.step(1 / 60); const by = stage.look.bend.value; for (const m of stage.body.children.filter((x: any) => x.visible)) { const p = m.geometry.getAttribute("position").array, b = m.geometry.getAttribute("bend").array, e = m.matrix.elements; for (let q = 0; q < p.length; q += 3) under = Math.max(under, -(e[2] * (p[q] + by * b[q]) + e[6] * (p[q + 1] + by * b[q + 1]) + e[10] * (p[q + 2] + by * b[q + 2]) + e[14])); } }
      const scene = new THREE.Scene(), box = stage.box(), size = box.getSize(new THREE.Vector3()).length(), middle = box.getCenter(new THREE.Vector3()), renderer = new THREE.WebGLRenderer(), count = { blue: 0, green: 0, yellow: 0, red: 0, plain: 0 }; renderer.setSize(400, 400);
      scene.add(stage.group, new THREE.HemisphereLight(0xffffff, 0x7b8a92, 3)); stage.group.children[1].visible = false; // the ring and the weight
      for (const from of [[1, 1, 0.6], [-1, -1, 0.6], [1, -1, 0.6], [-1, 1, 0.6], [0.2, 0.2, -1]]) {
        const camera = new THREE.PerspectiveCamera(50, 1, 1, 10 * size); camera.up.set(0, 0, 1); camera.position.copy(middle).add(new THREE.Vector3(...from).setLength(size * 1.1)); camera.lookAt(middle); renderer.render(scene, camera);
        const gl = renderer.getContext(), d = new Uint8Array(4 * 400 * 400); gl.readPixels(0, 0, 400, 400, gl.RGBA, gl.UNSIGNED_BYTE, d);
        for (let i = 0; i < d.length; i += 4) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]], top = Math.max(r, g, b), low = Math.min(r, g, b); if (top < 30) continue; if ((top - low) / top < 0.35) { count.plain++; continue; } const h = ((top === r ? (g - b) / (top - low) : top === g ? 2 + (b - r) / (top - low) : 4 + (r - g) / (top - low)) * 60 + 360) % 360; if (h < 20 || h > 345) count.red++; else if (h < 75) count.yellow++; else if (h < 175) count.green++; else if (h < 240) count.blue++; }
      }
      renderer.dispose(); return { ...count, under: +under.toFixed(3) };
    }, { points: [...m.points], counts: m.counts, still, o: { ...o, points: [...o.points], bend: [...o.bend], heat: [...o.heat], ...("parts" in o && o.parts ? { parts: flat(o.parts) } : {}), ...("fall" in o ? { fall: { ...o.fall, whole: flat(o.fall.whole), then: flat(o.fall.then) } } : {}), shards: o.shards.map((s) => ({ ...s, points: [...s.points], shell: [...s.shell], bend: [...s.bend], heat: [...s.heat] })) } as any });
    console.log(`${name}${still ? ", without moving" : ""}${wrong ? ", inside out" : ""}: ${JSON.stringify(seen)}`);
    for (const c of ["blue", "green", "yellow", "red"] as const) assert.ok(seen[c] > 15, `${name}: ${c} is seen`); assert.ok(seen.plain < 0.02 * (seen.blue + seen.green), `${name}: nothing is left in its own colour`); assert.ok(seen.under < 0.3, `${name}: nothing goes under the floor`);
  }
  // The picture's shader and the bar in the panel hold the same four colours.
  const shader = readFileSync(join(import.meta.dirname, "../ui/stage.ts"), "utf8"); for (const c of legend) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); assert.ok(shader.includes(`vec3(${r}., ${g}., ${b}.)`), c); }
  await page.close();
});
