import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadMesh, measure, parseStl, placement, transform, viewOf } from "../src/mesh.ts";
import { bestSide } from "../src/orient.ts";
import { checkLoaded, matchFilaments } from "../src/printers.ts";
import { flatten, fromSolid, geometry, toStl } from "../src/solid.ts";
import { cutUp, planGrid } from "../src/split.ts";

const fixture = (f: string) => join(import.meta.dirname, "fixtures", f), ROOM = [246, 228, 248];
const near = (a: number, b: number, e: number) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const cut = (bodies: Parameters<typeof cutUp>[0]["bodies"], options = {}, room = ROOM) => cutUp({ dir: mkdtempSync(join(tmpdir(), "cut-")), name: "part", bodies, room, options });
const box = async (x: number, y: number, z: number) => { const g = await geometry(); return [fromSolid(g.Manifold.cube([x, y, z]))]; };

test("the grid has the fewest pieces that fit, turned if need be", () => {
  assert.deepEqual(planGrid([400, 100, 50], ROOM), [2, 1, 1]);
  assert.deepEqual(planGrid([500, 500, 100], ROOM), [3, 3, 1], "a 250 mm side is just too long");
  assert.deepEqual(planGrid([240, 240, 220], ROOM), [1, 1, 1]);
});

test("pieces add up, fit, and carry matching dowel holes", async () => {
  const c = await cut(await box(400, 80, 60));
  assert.equal(c.pieces.length, 2);
  assert.equal(c.joints.length, 1);
  const [j] = c.joints, [d] = c.dowels;
  assert.ok(j.dowels >= 2 && j.numbered);
  assert.deepEqual(j.pieces, [1, 2]);
  assert.equal(d.count, j.dowels);
  const each = c.pieces.map((p) => measure(parseStl(readFileSync(p.file))));
  for (const [i, m] of each.entries()) { assert.ok(m.watertight, `piece ${i + 1} is closed`); near(m.volume, c.pieces[i].volume, m.volume * 1e-3); assert.ok(m.size.every((s, k) => s <= [...ROOM][k] + 0.01)); near(m.min[2], 0, 1e-3); }
  // What went missing is the holes: 2 ends x length x area, plus chamfers and the shallow numbers.
  const holes = j.dowels * Math.PI * (j.diameter / 2 + 0.15) ** 2 * (d.length + 1), lost = 400 * 80 * 60 - each.reduce((v, m) => v + m.volume, 0);
  assert.ok(lost > holes * 0.98 && lost < holes * 1.05 + 150, `lost ${lost}, holes ${holes}`);
  const pin = measure(parseStl(readFileSync(d.file)));
  assert.ok(pin.watertight); near(pin.size[1], d.diameter, 0.05); assert.ok(pin.size[2] < d.diameter, "it lies on a flat");
  assert.ok(pin.size[0] < d.length + 1, "shorter than its two holes");
});

test("holes on both sides of a joint line up", async () => {
  const c = await cut(await box(300, 60, 60), { numbers: false }), g = await geometry();
  const [a, b] = await Promise.all(c.pieces.map(async (p) => { const m = await loadMesh(p.placed); return new g.Manifold(new g.Mesh({ numProp: 3, vertProperties: m.bodies[0].points, triVerts: m.bodies[0].triangles })); }));
  const face = (m: typeof a, x: number) => m.rotate(0, -90, 0).slice(x);
  const at = c.positions.x[0], left = face(a, at - 3), right = face(b, at + 3);
  near(left.area(), right.area(), 0.5); near(left.subtract(right).area() + right.subtract(left).area(), 0, 0.5);
  assert.ok(left.area() < 3600 - 50, "there are holes in the face");
});

test("exact cuts, no dowels, small joints and refusals", async () => {
  const c = await cut(await box(100, 40, 20), { cuts: { x: [30, 60] }, connector: "none", numbers: false });
  assert.deepEqual(c.pieces.map((p) => Math.round(p.volume)), [24000, 24000, 32000]);
  assert.equal(c.dowels.length, 0);
  await assert.rejects(cut(await box(100, 40, 20)), /already fits/);
  await assert.rejects(cut(await box(100, 40, 20), { cuts: { x: [140] } }), /outside the part/);
  await assert.rejects(cut(await box(100, 40, 20), { grid: [6, 6, 6] }), /more than 125/);
  const open = measure(parseStl(readFileSync(fixture("nema17_bracket.stl"))));
  open.bodies[0].triangles = open.bodies[0].triangles.slice(3);
  await assert.rejects(cut(open.bodies, { grid: [2, 1, 1] }), /isn't a clean solid/);
});

test("a real bracket, enlarged, in three directions", async () => {
  const m = await loadMesh(fixture("nema17_bracket.stl")), c = await cut(m.bodies.map((b) => transform(b, placement([0, 0, 0], 8))));
  assert.ok(c.pieces.length >= 4 && c.joints.length >= 4);
  assert.ok(c.joints.every((j) => j.pieces.length === 2 && j.dowels >= 2), JSON.stringify(c.joints));
  near(c.pieces.reduce((v, p) => v + p.volume, 0), m.volume * 512, m.volume * 512 * 0.02);
  const guide = readFileSync(c.guide, "utf8");
  for (const p of c.pieces) assert.match(guide, new RegExp(`(piece|with) ${p.id}\\b`));
});

test("a part is laid on its best side", async () => {
  const g = await geometry(), tee = g.Manifold.union(g.Manifold.cube([20, 20, 30], true), g.Manifold.cube([80, 60, 6], true).translate(0, 0, 18));
  assert.equal(bestSide([fromSolid(tee)]).name, "upside down");
  assert.throws(() => bestSide([fromSolid(tee)], () => false), /doesn't fit/);
});

test("bodies are told apart, and dense models are simplified for viewing only", async () => {
  assert.equal((await loadMesh(fixture("two_solids.stl"))).bodies.length, 2);
  const g = await geometry(), m = measure(flatten(fromSolid(g.Manifold.sphere(40, 1200)))), v = viewOf(m, 20_000);
  assert.ok(m.triangles > 300_000 && m.watertight);
  assert.ok(v.simplified && v.positions.length / 9 <= 24_000 && v.positions.length / 9 > 3000, `${v.positions.length / 9}`);
  assert.equal(parseStl(toStl(flatten(m.bodies[0]))).length, m.triangles * 9);
});

test("filaments find their slots by material, then colour", () => {
  const f = (material: string, color: string, grams = 5) => ({ preset: material, color, material, overrides: {}, grams, wasteGrams: 0 });
  const job = (filaments: ReturnType<typeof f>[]) => ({ filaments, nozzle: 0.4, printer: "P 0.4 nozzle" }) as never;
  const loaded = [{ slot: "external" as const, material: "PLA" }, { slot: 1, material: "PLA", color: "#FF0000" }, { slot: 2, material: "PETG", color: "#0000FF" }, { slot: 3, material: "PLA", color: "#0000FF" }];
  assert.deepEqual(matchFilaments(job([f("PLA", "#0000EE"), f("PLA", "#EE0000"), f("PLA", "#FFFFFF", 0)]), loaded).map((m) => m.slot), [3, 1]);
  assert.deepEqual(matchFilaments(job([f("PLA", "#0000EE"), f("ABS", "#EE0000")]), loaded).map((m) => m.slot), [3, null]);
  const p = { id: "p", preset: "P 0.4 nozzle", connection: "bambu-lan" } as never, s = { state: "IDLE", ready: true, nozzleDiameter: 0.4, loaded };
  checkLoaded(job([f("PLA", "#0000EE"), f("PLA", "#EE0000")]), p, s, [3, 1]);
  assert.throws(() => checkLoaded(job([f("PLA", "#0000EE"), f("PLA", "#EE0000")]), p, s), /AMS slot for each/);
  assert.throws(() => checkLoaded(job([f("PLA", "#0000EE")]), p, s, [2]), /PETG/);
  assert.throws(() => checkLoaded(job([f("PLA", "#0000EE")]), p, { ...s, nozzleDiameter: 0.6 }, [3]), /0.6 mm nozzle/);
  assert.throws(() => checkLoaded({ ...(job([f("PLA", "#0000EE")]) as object), printer: "P 0.6 nozzle", nozzle: 0.6 } as never, p, { ...s, nozzleDiameter: undefined }, [3]), /doesn't say what is fitted/);
});
