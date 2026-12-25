import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadMesh, measure, parseStl, placement, transform, viewOf } from "../src/mesh.ts";
import { bestSide } from "../src/orient.ts";
import { checkLoaded, matchFilaments } from "../src/printers.ts";
import { flatten, fromSolid, geometry, toStl } from "../src/solid.ts";
import { BITE, Face, clips, bowties, keys, pins, screws, strain, type Placed, type Site } from "../src/connect.ts";
import { checkPlate, isRound } from "../src/plate.ts";
import { freePlate, platefuls } from "../src/cuts.ts";
import { assembly, cutUp, JOINTS, planGrid, suggest, type Cut } from "../src/split.ts";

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
  const c = await cut(await box(400, 80, 60), { connector: "dowels" });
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
  const c = await cut(await box(300, 60, 60), { numbers: false, connector: "dowels" }), g = await geometry();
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
  assert.ok(c.joints.every((j) => j.pieces.length === 2 && j.count >= 2 && j.hold !== "weak"), JSON.stringify(c.joints));
  // What is missing is the holes for the pins, to within the numbers and countersinks.
  const lost = m.volume * 512 - c.pieces.reduce((v, p) => v + p.volume, 0), drilled = c.joints.reduce((v, j) => v + j.count * Math.PI * (j.diameter / 2 + 0.15) ** 2 * 2 * j.depth, 0);
  assert.ok(c.joints.every((j) => j.dowels === j.count)); assert.ok(lost > drilled * 0.985 && lost < drilled * 1.01 + 200 * c.joints.length, `lost ${lost}, holes ${drilled}`);
  const guide = readFileSync(c.guide, "utf8");
  for (const p of c.pieces) assert.match(guide, new RegExp(`(piece|with) ${p.id}\\b`));
});

test("a part is laid on its best side", async () => {
  const g = await geometry(), tee = g.Manifold.union(g.Manifold.cube([20, 20, 30], true), g.Manifold.cube([80, 60, 6], true).translate(0, 0, 18));
  assert.equal(bestSide([fromSolid(tee)]).name, "upside down");
  assert.throws(() => bestSide([fromSolid(tee)], () => false), /doesn't fit/);
  const tilted = bestSide([fromSolid(g.Manifold.cube([60, 40, 6]).rotate(30, 20, 0))]);
  near(tilted.contact, 2400, 5); near(tilted.size[2], 6, 0.05);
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

type Solid = Awaited<ReturnType<typeof solidOf>>;
const solidOf = async (path: string) => { const g = await geometry(), { points, triangles } = (await loadMesh(path)).bodies[0]; return new g.Manifold(new g.Mesh({ numProp: 3, vertProperties: points, triVerts: triangles })); };
/** Puts a cut part together the way the guide says, and checks that nothing is in the way of any step. */
async function together(c: Omit<Cut, "id" | "model" | "printer">, whole: number, low: number[]) {
  const g = await geometry(), P = new Map<number, Solid>(await Promise.all(c.pieces.map(async (p) => [p.id, await solidOf(p.placed)] as const)));
  for (const p of c.pieces) assert.ok(measure(parseStl(readFileSync(p.file))).watertight, `piece ${p.id} is closed`);
  const cells = new Map(c.pieces.map((p) => [p.id, (["x", "y", "z"] as const).map((a, k) => c.positions[a].filter((q) => q + low[k] < p.at[k]).length)])), steps = assembly(cells, c.joints), seen = new Set<number>();
  for (const s of steps) {
    const [a, b] = [s.a, s.b].map((ids) => g.Manifold.union(ids.map((i) => P.get(i)!)));
    for (let d = 0; d <= 60; d += d < 8 ? 1 : 4) { const v: [number, number, number] = [0, 0, 0]; v[s.axis] = d; near(a.intersect(b.translate(v)).volume(), 0, 0.01); }
    for (const j of s.joints) seen.add(j);
  }
  assert.equal(seen.size, c.joints.length, "every joint has its step");
  assert.ok(c.joints.every((j) => j.pieces.length === 2), JSON.stringify(c.joints.map((j) => j.pieces)));
  const ids = [...P.keys()];
  for (const i of ids) for (const k of ids) if (i < k) near(P.get(i)!.intersect(P.get(k)!).volume(), 0, 0.01);
  const sum = [...P.values()].reduce((v, m) => v + m.volume(), 0);
  assert.ok(sum < whole + 0.01 && sum > whole * 0.75, `${sum} of ${whole}`);
  return sum;
}

test("every kind goes together on three axes, inside the part, and says how well it holds", async () => {
  const size = [120, 110, 100], options = { grid: [2, 2, 2] };
  for (const { id } of JOINTS) for (const resin of ["auto", "pegs", "snap"].includes(id!) ? [false, true] : [false]) {
    const c = await cutUp({ dir: mkdtempSync(join(tmpdir(), "cut-")), name: "part", bodies: await box(size[0], size[1], size[2]), room: ROOM, resin, options: { ...options, connector: id } });
    const label = `${id}${resin ? " in resin" : ""}`, voids = 120 * 110 * 100 - await together(c, 120 * 110 * 100, [0, 0, 0]);
    assert.equal(c.pieces.length, 8); assert.equal(c.joints.length, 12, label);
    const want = id === "auto" ? resin ? "pegs" : undefined : id === "snap" && resin ? "key" : id;
    if (want && id !== "snap") assert.ok(c.joints.every((j) => j.kind === want), `${label}: ${c.joints.map((j) => j.kind)}`);
    if (id === "snap" && resin) assert.ok(c.joints.every((j) => j.kind !== "snap") && c.warnings.some((w) => /break in resin/.test(w)));
    assert.ok(c.joints.every((j) => j.why.endsWith(".") && (j.kind === "none" ? j.count === 0 && j.hold === "weak" : j.count > 0 && j.depth >= 5)), label);
    assert.ok(id === "none" || voids > 100, label);
    if (id === "deep") assert.ok(c.joints.every((j) => j.depth >= 3 * j.diameter && j.dowels === j.count));
    if (id === "pegs") assert.equal(c.dowels.length + c.extras.length, 0, "nothing extra to print");
    if (id === "bolts") assert.ok(c.extras.length >= 2 && c.extras.every((e) => !e.file && /buy/i.test(e.note!)));
    if (id === "dovetail") assert.ok(c.extras.every((e) => measure(parseStl(readFileSync(e.file!))).watertight));
    if (id !== "none") assert.match(readFileSync(c.guide, "utf8"), /## Joints[\s\S]*## Assemble[\s\S]*1\. Set piece/);
  }
});

test("a resin piece leans when it stands on the model's own surface", async () => {
  const lean = async (resin: boolean) => { const g = await geometry(); return cutUp({ dir: mkdtempSync(join(tmpdir(), "cut-")), name: "part", bodies: [fromSolid(g.Manifold.cube([40, 30, 160]))], room: ROOM, resin, options: { grid: [1, 1, 2], connector: "pegs" } }); };
  const leans = (c: Awaited<ReturnType<typeof lean>>) => c.pieces.some((p) => p.advice.some((a) => /leans/.test(a)));
  const c = await lean(true); assert.ok(leans(c)); assert.ok(!leans(await lean(false)));
  for (const p of c.pieces) assert.ok(p.size.every((s, k) => s <= ROOM[k]));
});
test("a lot of pins take as many plates as they need", () => {
  const mini = platefuls(218, [30, 8], [170, 170]);
  assert.deepEqual(mini, [48, 48, 48, 48, 26]); assert.deepEqual(platefuls(218), [100, 100, 18]); assert.deepEqual(platefuls(3, [300, 8], [170, 170]), [1, 1, 1]);
});
test("everything loose fits its hole, with material around it, and can be pushed in", async () => {
  const g = await geometry(), at = 40, whole = g.Manifold.cube([70, 24, 80]);
  const [hi, lo] = whole.splitByPlane([0, 0, 1], at), site: Site = { g, lo, hi, at, whole, planes: [], most: Infinity, clearance: 0.15, resin: false, side: true, longer: () => true };
  const face = new Face(site, lo.slice(at - 0.02)), flat = (m: Solid) => { const b = m.boundingBox(); return m.translate(b.min.map((n, k) => -(n + b.max[k]) / 2) as [number, number, number]); };
  const makers: [string, Placed | undefined, (m: Solid) => Solid][] = [["pin", pins(face, "deep", 3, 4), (m) => m], ["key", keys(face, false), (m) => m.rotate(-90, 0, 0)], ["clip", clips(face), (m) => m.rotate(90, 0, 0)], ["bow-tie", bowties(face), (m) => m.rotate(90, 0, 0)]];
  for (const [name, placed, stand] of makers) {
    assert.ok(placed, `${name} has room`);
    const cut = g.Manifold.union(placed.sunk), inHole = cut.intersect(whole).decompose(), [loose] = placed.loose;
    assert.equal(inHole.length, placed.count); assert.equal(loose.count, placed.count);
    const part = loose.round ? g.Manifold.cylinder(loose.round.length, loose.round.diameter / 2, loose.round.diameter / 2, 48, true) : flat(stand(loose.make!())), below = lo.subtract(cut);
    for (const hole of inHole) {
      const b = hole.boundingBox(), mid = b.min.map((n, k) => (n + b.max[k]) / 2);
      if (name !== "bow-tie") for (const k of [0, 1, 2]) assert.ok(b.min[k] >= 1.09 && b.max[k] <= [70, 24, 80][k] - 1.09, `${name} keeps its wall: ${b.min} ${b.max}`);
      const spots = [0, 90, 180, 270].map((turn) => part.rotate(0, 0, turn).translate(mid as [number, number, number])), left = spots.map((p) => p.intersect(below).volume());
      const seated = spots[left.indexOf(Math.min(...left))];
      near(seated.intersect(below).volume(), 0, 0.02);
      // Pins, keys and clips go in along the joint, bow-tie keys from outside.
      const way = name === "bow-tie" ? [0, 1].flatMap((k) => b.min[k] < 0.01 ? [[k, -1]] : b.max[k] > [70, 24][k] - 0.01 ? [[k, 1]] : [])[0] : [2, 1];
      for (let d = 1; d < 40; d += 1) {
        const v: [number, number, number] = [0, 0, 0]; v[way[0]] = d * way[1];
        const rub = seated.translate(v).intersect(below).volume();
        if (name === "clip") assert.ok(rub < 4 * BITE * 6 * 8, `${rub}`); else near(rub, 0, 0.02);
      }
    }
  }
  const lock = clips(face)!, half = g.Manifold.union(lock.sunk).boundingBox();
  assert.ok(half.max[2] - at === lock.depth || Math.abs(half.max[2] - at - lock.depth) < 0.1);
  for (const [w, depth] of [[16, 21], [12, 17], [10, 15], [8, 13]]) assert.ok(strain(w, depth) < 0.02, `an arm bends ${strain(w, depth)}`);
  // A screw reaches from its head to past its nut, and both holes open to the outside.
  const s = screws(face)!, tunnels = g.Manifold.union(s.sunk).intersect(whole).decompose();
  assert.equal(tunnels.length, s.count);
  for (const t of tunnels) { const b = t.boundingBox(); assert.ok(b.min[2] < at - 8 && b.max[2] > at + 8); assert.ok(b.min[0] < 0.01 || b.max[0] > 69.99 || b.min[1] < 0.01 || b.max[1] > 23.99); assert.equal(+(b.min[1] < 0.01) + +(b.max[1] > 23.99) + +(b.min[0] < 0.01) + +(b.max[0] > 69.99), 1, "it comes out on one side only"); }
});

test("thin walls get flat keys, and a ribbon goes together in any material", async () => {
  const g = await geometry(), wall = [fromSolid(g.Manifold.cube([300, 7, 100]))];
  const c = await cut(wall, { grid: [2, 1, 1] }), [j] = c.joints;
  assert.equal(j.kind, "key"); assert.equal(j.hold, "strong"); assert.ok(j.depth >= 2.4 * j.diameter && c.extras[0].file && c.dowels.length === 0);
  await together(c, 300 * 7 * 100, [0, 0, 0]);
  assert.match(c.suggestion.why, /thin/);
  assert.equal(suggest([{ area: 500, thick: 7, side: true }], true).connector, "pegs");
  assert.equal(suggest([{ area: 4000, thick: 50, side: true }], false).connector, "deep");
  assert.equal(suggest([{ area: 4000, thick: 50, side: false }], false).connector, "dowels");
  const none = await cut([fromSolid(g.Manifold.cube([300, 1.5, 100]))], { grid: [2, 1, 1] });
  assert.equal(none.joints[0].kind, "none"); assert.match(none.warnings.join(), /clamp/);
  // Asking for what has no room gives the next best, and says so.
  const swapped = await cut(wall, { grid: [2, 1, 1], connector: "bolts" });
  assert.notEqual(swapped.joints[0].kind, "bolts"); assert.match(swapped.warnings.join(), /no room for screws and nuts/);
  // The older name and the new one mean the same.
  for (const o of [{ dowel: 5 }, { size: 5 }]) assert.equal((await cut(await box(300, 60, 60), { ...o, connector: "dowels" })).joints[0].diameter, 5);
});

test("knobs never make a piece too big for the printer", async () => {
  const tight = await cut(await box(200, 50, 50), { grid: [2, 1, 1], connector: "pegs" }, [102, 60, 60]);
  assert.equal(tight.joints[0].kind, "key"); assert.match(tight.warnings.join(), /no room for moulded knobs/);
  const roomy = await cut(await box(200, 50, 50), { grid: [2, 1, 1], connector: "pegs" }, [130, 60, 60]);
  // The piece with the knobs gets support only when they stick out sideways.
  const [lower] = roomy.pieces; assert.equal(lower.supports, !/on its (left|right) side/.test(lower.side), lower.side);
  assert.equal(roomy.joints[0].kind, "pegs"); assert.ok(Math.max(...roomy.pieces.map((p) => Math.max(...p.size))) > 105);
  assert.ok(roomy.pieces.every((p) => p.size.every((s, k) => s <= [130, 60, 60][k] + 0.01)));
});

test("progress only goes up, and ends at the end", async () => {
  const seen: [number, string][] = [];
  await cutUp({ dir: mkdtempSync(join(tmpdir(), "cut-")), name: "part", bodies: await box(300, 100, 60), room: ROOM, options: { grid: [3, 2, 1] } }, (p, s) => seen.push([p, s]));
  assert.ok(seen.length > 15 && seen.every(([p], i) => p >= (seen[i - 1]?.[0] ?? 0)));
  assert.equal(seen.at(-1)![0], 1); assert.ok(new Set(seen.map(([, s]) => s)).size > 10);
});

test("plates with closed corners, strips and borders keep their free part", () => {
  const at = (s: string) => s.split(" ").map((p) => p.split("x").map(Number));
  assert.deepEqual(freePlate(at("0x0 256x0 256x256 0x256"), at("0x0 18x0 18x28 0x28")), [238, 256]);
  assert.deepEqual(freePlate(at("0x0 255x0 255x255 0x255"), at("0x0 255x0 255x255 0x255 0x0 2x2 2x253 253x253 253x2 2x2")), [251, 251], "Kobra 3");
  assert.deepEqual(freePlate(at("0x0 426x0 426x420 0x420"), at("0x0 3x0 3x420 0x420 0x0 423x0 423x0 423x0 423x0 426x0 426x420 423x420 423x0 0x0 0x0 0x0")), [420, 420], "Kobra 3 Max");
  const round = Array.from({ length: 72 }, (_, i) => [100 * Math.cos(i * Math.PI / 36), 100 * Math.sin(i * Math.PI / 36)]);
  near(freePlate(round)[0], 200 / Math.SQRT2, 0.01);
  // In the corner of the square around a round plate there is nothing to stand on.
  const corner = { name: "Part", size: [20, 20], outline: [[-10, -10], [10, -10], [10, 10], [-10, 10]], at: [80, 80] };
  assert.equal(isRound(round), true); assert.equal(isRound([[0, 0], [200, 0], [200, 200], [0, 200]]), false);
  assert.throws(() => checkPlate([corner], 200, 200, true), /hangs over/); assert.equal(checkPlate([corner], 200, 200), 0);
});

test("what the stress test found stays fixed", async () => {
  const g = await geometry();
  // Pieces that only fit turned are written turned.
  const long = await cut(await box(200, 470, 12), {}, [240, 200, 208]);
  assert.ok(long.pieces.every((p) => p.size[0] <= 240 && p.size[1] <= 200), JSON.stringify(long.pieces.map((p) => p.size)));
  // Holes keep their wall from screw holes near the cut.
  const bar = g.Manifold.cube([300, 60, 60]).subtract(g.Manifold.union([8, 19, 30, 41, 52].map((y) => g.Manifold.cylinder(80, 3, 3, 32).translate(139.2, y, -10))));
  const c = await cut([fromSolid(bar)], { cuts: { x: [150] }, numbers: false, connector: "dowels" }), pieces = await Promise.all(c.pieces.map((p) => solidOf(p.placed)));
  const voids = bar.subtract(g.Manifold.union(pieces)).decompose(), [d] = c.dowels, full = Math.PI * (d.diameter / 2 + 0.15) ** 2 * (d.length + 1);
  assert.equal(voids.length, c.joints[0].count);
  for (const v of voids) assert.ok(v.volume() > full * 0.98, `${v.volume()} of ${full}`);
  // Inside out is turned the right way.
  const [m] = await box(400, 40, 20), inside = { points: m.points, triangles: m.triangles.map((_, i) => m.triangles[i - i % 3 + 2 - i % 3]) };
  assert.equal((await cut([inside])).pieces.length, 2);
  // A joint belongs to two pieces, also without pins in it.
  const sheet = await cut(await box(400, 300, 2));
  assert.equal(sheet.pieces.length, 4); assert.ok(sheet.joints.every((j) => j.pieces.length === 2), JSON.stringify(sheet.joints));
  // A plain box needs no support only because of its pin holes.
  for (const connector of ["dowels", "deep"] as const) assert.ok((await cut(await box(300, 50, 40), { connector })).pieces.every((p) => !p.supports));
  // A piece with a real overhang still gets it, from the plate only, which keeps the holes clean.
  const tee = g.Manifold.union(g.Manifold.cube([400, 30, 60]), g.Manifold.cube([400, 90, 14]).translate(0, -30, 30)), held = await cut([fromSolid(tee)], { connector: "dowels" });
  assert.ok(held.pieces.every((p) => !p.supports || p.fromPlate), JSON.stringify(held.pieces.map((p) => [p.supports, p.fromPlate, p.side])));
  await assert.rejects(cut(await box(100, 40, 20), { cuts: { x: [30, 30.1] } }), /less than 2 mm apart/);
});
