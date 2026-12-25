// The Play tab's sums against formulas from any mechanics book. docs/PLAY.md lists the errors these print.
import assert from "node:assert/strict";
import { test } from "node:test";
import { GRAVITY, MATTER, Rigid, STEP, finish, heft, outline, solve, stance, stressOf, blocks, used, type Body, type V3 } from "../src/play.ts";
import type { Matter } from "../src/matter.ts";
import { moves } from "../src/moves.ts";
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
  near("Weight that breaks a bracket, kg", o.breaks, 50 * (10 * 36 / 6) / 60 / GRAVITY, 0.2);
  assert.ok(o.weak.at[0] > 14 && o.weak.at[0] < 30, `the weakest place is at the root, not at ${o.weak.at}`);
  assert.ok((o.shards?.length ?? 0) >= 2, "the arm comes off");
  const total = o.shards!.reduce((a, s) => a + s.heft.mass, 0); near("Mass of the pieces, kg", total, o.mass, 0.001);
});
test("a higher drop breaks what a lower one doesn't", () => {
  const p = Float32Array.from(box([0, 0, 0], [120, 12, 4])), m = { points: p, counts: [12], inner: FULL, matter: MATTER.PLA }, at = (height: number) => finish(trial(m, { test: "drop", stand: 0, lands: "edge", height }, MATTER)) as Dropped, a = at(200), b = at(2000);
  assert.ok(Math.abs(a.breaks / b.breaks - 1) < 0.1, "the limit doesn't depend on the height tried"); assert.ok(b.force > a.force * 2.8 && b.force < a.force * 3.5);
});
test("moves: a hinge, a lid and one solid", () => {
  const one = finish(moves(Float32Array.from(box([0, 0, 0], [20, 20, 20])), [12])); assert.equal(one.parts, 1);
  // A ring of boxes around a pin turns, but can't slide.
  const pin = box([-3, -3, 0], [3, 3, 20]), cup = [...box([-10, -10, -3], [10, 10, -0.5]), ...box([-10, -10, -3], [-7, 10, 15]), ...box([7, -10, -3], [10, 10, 15]), ...box([-10, -10, -3], [10, -7, 15]), ...box([-10, 7, -3], [10, 10, 15])];
  const lid = finish(moves(Float32Array.from([...cup, ...pin]), [12, 12, 12, 12, 12, 12])); assert.equal(lid.parts, 2); assert.equal(lid.leaves.length, 1); assert.ok(lid.leaves[0].way[2] === 1);
});
