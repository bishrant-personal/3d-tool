// Land blocks: the locks go together with the room they should have, and squares meet at their edges. The heights come from a made-up map, so no internet is needed.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import type { Manifold } from "manifold-3d/manifold.js";
process.env.SLICEBRIDGE_HOME = mkdtempSync(join(tmpdir(), "land-"));
const { circuit, CIRCUITS, FITS, heights, KEY, kit, LAND, makeLand, perDegree, readPng, SEAT, STUD } = await import("../src/land.ts"), { geometry } = await import("../src/solid.ts"), { landSummary, orderLand } = await import("../src/lands.ts");
const g = await geometry(), k = kit(g), touch = (a: Manifold, b: Manifold) => a.intersect(b).volume(), up = (m: Manifold, z: number) => m.translate([0, 0, z]);

/** A PNG that uses every kind of line filter. */
function png(at: (x: number, y: number) => number[], w = 256, h = 256) {
  const px = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => at(x, y)).flat()), raw: number[] = [];
  px.forEach((l, y) => { const how = y % 5; raw.push(how); l.forEach((v, i) => { const a = i > 2 ? l[i - 3] : 0, u = y ? px[y - 1][i] : 0, c = i > 2 && y ? px[y - 1][i - 3] : 0, q = a + u - c, d = [a, u, c].map((t) => Math.abs(q - t)); raw.push(v - [0, a, u, a + u >> 1, d[0] <= d[1] && d[0] <= d[2] ? a : d[1] <= d[2] ? u : c][how] & 255); }); });
  const part = (name: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(name, 4, "latin1"); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(Buffer.from(raw))), part("IEND", Buffer.alloc(0))]);
}
const real = globalThis.fetch; let asked = 0, broken = false;
/** Hills that go on from one tile into the next. */
const hill = (x: number, y: number) => 900 + 400 * Math.sin(x / 70) * Math.cos(y / 90);
before(() => { globalThis.fetch = (async (url: string) => { asked++; if (broken) return new Response("", { status: 503 }); const [, x, y] = /(\d+)\/(\d+)\.png$/.exec(url)!.map(Number); return new Response(new Uint8Array(png((u, v) => { const h = Math.round((hill(x * 256 + u, y * 256 + v) + 32768) * 256); return [h >> 16, h >> 8 & 255, h & 255]; }))); }) as typeof fetch; });
after(() => { globalThis.fetch = real; });

test("plates, keys, studs and blocks go together whichever way they are turned", () => {
  for (const s of [50, 100, 150, 200]) {
    const plate = k.plate(s), half = s / 2, places = Array.from({ length: s / 50 }, (_, i) => (i - (s / 50 - 1) / 2) * 50), studs = g.Manifold.union(places.flatMap((x) => places.map((y) => k.standing().translate([x, y, 0])))), block = up(k.locked(k.ground(s, () => LAND.ground, 10), s), LAND.plate), key = k.key().translate([half, places[0], 2]);
    for (const m of [plate, block]) { assert.equal(m.status(), "NoError"); assert.equal(m.decompose().length, 1); }
    for (const a of [0, 90, 180, 270]) { const p = plate.rotate([0, 0, a]), b = block.rotate([0, 0, a]); const n = places.length ** 2, squeezed = (what: string, v: number, most: number) => assert.ok(v > 0.01 && v < most, `${s} mm, turned ${a}, ${what}: ${v} mm3`);
      assert.ok(touch(b, plate) < 0.01, `${s} mm block turned ${a}`); squeezed("clip in plate", touch(p, studs.rotate([0, 0, a])) / n, 0.5); squeezed("clip in block", touch(b, studs) / n, 0.5); squeezed("key", touch(plate.add(p.translate([s, 0, 0])), key), 1.2); }
    assert.ok(touch(block, up(k.key().translate([half, places[0], 2]), 0)) < 0.01, "a block lies flat over the keys");
  }
});
test("the locks hold: a small move in any direction meets a stop", () => {
  const plate = k.plate(100), at = [-25, 25], studs = g.Manifold.union(at.flatMap((x) => at.map((y) => k.standing().translate([x, y, 0])))), block = up(k.locked(k.ground(100, () => LAND.ground, 10), 100), LAND.plate), key = k.key().translate([50, 25, 2]), next = plate.translate([100, 0, 0]);
  assert.ok(touch(up(block, 0.4), studs) > 0.2, "up"); assert.ok(touch(up(studs, 0.4), plate) > 5, "the studs stay in the plate");
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const at = (d: number) => touch(block.translate([d * x, d * y, 0]), plate); assert.ok(at(0.04) < 0.001 && at(0.1) > 0.005 && at(0.25) > 0.2, `sideways ${x}, ${y}: ${at(0.04)} ${at(0.1)} ${at(0.25)}`); }
  assert.ok(touch(next.translate([0.2, 0, 0]), key) > touch(next, key) + 0.15 && touch(next.translate([0.6, 0, 0]), key) > 2, "apart: the ribs first, then the whole sides"); assert.ok(touch(next.translate([0, 0.4, 0]), key) > touch(next, key) + 0.3, "past each other");
  const loose = kit(g, 0.3); assert.ok(loose.plate(50).volume() < k.plate(50).volume() && touch(loose.plate(50).translate([0.3, 0, 0]), loose.standing()) < touch(k.plate(50).translate([0.3, 0, 0]), k.standing()) + 0.01);
  for (const s of [0, 75, 450, NaN]) assert.throws(() => k.plate(s), /A square is/);
});
test("the locks have the room that prints need, and one test print tells which", () => {
  for (const s of [100, 150]) { const b = k.plate(s).boundingBox(); assert.ok(Math.abs(b.max[0] - b.min[0] - (s - 2 * LAND.seam)) < 0.001 && Math.abs(b.max[2] - LAND.plate - SEAT.bars) < 0.001, "size of a plate, with its bars at full height"); }
  // Holes come out about 0.1 mm smaller each side, outsides up to 0.05 smaller: whole faces must stay clear and the ribs must still touch.
  assert.ok(LAND.fit - 0.1 >= 0.02 && KEY.rib - LAND.fit - 0.04 >= 0.01 && LAND.fit > LAND.seam && LAND.gap > LAND.seam && SEAT.rib < LAND.fit); assert.ok(FITS.includes(LAND.fit));
  const l = LAND.plate + 2.2, strain = (d: number) => 150 * STUD.leg * d / l ** 2; assert.ok(strain(STUD.peak - SEAT.half) < 2 && strain(STUD.peak - STUD.out - 0.1 - Math.min(...FITS)) < 2.4, "the clip bends within what PETG takes");
  // Keys, studs and blocks are the same for every fit.
  for (const f of FITS) { const o = kit(g, f); assert.equal(o.key().volume(), k.key().volume()); assert.equal(o.stud().volume(), k.stud().volume()); const p = o.plate(100), key = k.key().translate([50, 25, 2]), n = touch(p.add(p.translate([100, 0, 0])), key); assert.ok(f > 0.2 ? n < 0.05 : n > 0.1, `key at ${f}: ${n}`); assert.ok(touch(p, up(k.locked(k.ground(100, () => LAND.ground, 10), 100), LAND.plate)) < 0.001); }
  const { strip, block } = k.trial(); assert.equal(strip.decompose().length, 1);
  const squeeze = [-26, 0, 26].map((x) => touch(strip.add(strip.translate([0, 40, 0])), k.key().rotate([0, 0, 90]).translate([x, 20, 2]))); assert.ok(squeeze[0] > squeeze[1] && squeeze[1] > squeeze[2], `tight, normal, loose: ${squeeze}`);
  for (const x of [-26, 0, 26]) assert.ok(touch(strip, block.translate([x, 0, LAND.plate])) < 0.01 && touch(strip, k.standing().translate([x, 0, 0])) < 0.8);
});
test("an order without a place is plates and locks with that fit", async () => {
  const o = { fit: 0.22, square: 100, squares: [2, 1] as [number, number] }, { done } = await orderLand(o, 60_000); assert.ok(done); assert.equal(done.files.length, 5); assert.deepEqual(done.files.slice(0, 3).map((f) => f.copies), [2, 2, 8]); assert.match(landSummary(o, done), /0\.22 mm of room/); assert.match(landSummary(o, done), /lock test/);
  await assert.rejects(orderLand({ square: 120 }, 60_000), /mm square/);
});
test("distances are those of the earth's real shape", () => {
  // Lengths of a degree of WGS 84, from the tables of the National Geospatial-Intelligence Agency.
  for (const [lat, north, east] of [[0, 110574, 111320], [30, 110852, 96486], [45, 111132, 78847], [60, 111412, 55800]]) { const d = perDegree(lat); assert.ok(Math.abs(d.north - north) < 3 && Math.abs(d.east - east) < 3, `${lat}: ${d.north} ${d.east}`); }
});
test("a picture of heights is read as it was written", () => {
  const p = readPng(png((x, y) => [x, y, x ^ y], 40, 30)); assert.deepEqual([p.width, p.height, p.channels], [40, 30, 3]);
  for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) assert.deepEqual([...p.data.subarray((y * 40 + x) * 3, (y * 40 + x) * 3 + 3)], [x, y, x ^ y]);
  assert.throws(() => readPng(Buffer.from("no")), /not a PNG/);
});
test("circuits are found by name, place, id and without accents, and never guessed", () => {
  for (const [q, id] of [["Spa", "be-1925"], ["monaco", "mc-1929"], ["Suzuka", "jp-1962"], ["Nurburgring", "de-1927"], ["sao paulo", "br-1940"], ["it-1922", "it-1922"]]) assert.equal(circuit(q).id, id, q);
  assert.throws(() => circuit("Autodromo"), /several/); assert.throws(() => circuit("Kathmandu"), /no circuit/); assert.throws(() => circuit(" "), /no circuit/); assert.equal(CIRCUITS.length, 40);
});
/** Heights along one side of a block, by its place. */
const side = (m: Manifold, x: number, y: number) => { const s = m.intersect(g.Manifold.cube([0.3, 0.3, 200], true).translate([x, y, 100])); return s.boundingBox().max[2]; };
test("squares of one landscape meet, and its outer edge is at the common height", async () => {
  const s = await makeLand({ land: { lat: 27.9, lon: 86.9, km: 20 }, square: 100, squares: [2, 2] });
  assert.deepEqual(s.blocks.map((b) => [b.number, b.col, b.row]), [[1, 0, 1], [2, 1, 1], [3, 0, 0], [4, 1, 0]]);
  const [nw, ne, sw] = s.blocks.map((b) => b.land); for (const b of s.blocks) { assert.equal(b.land.status(), "NoError"); assert.equal(b.land.decompose().length, 1); assert.ok(b.land.numTri() < 75_000); const c = b.land.boundingBox(); assert.ok(c.max[0] < 50 && c.max[1] < 50 && c.min[2] === 0); }
  // The very rims are compared: the corners of the mesh that lie in the side.
  const rim = (m: Manifold, axis: number, sign: number) => { const v = m.getMesh().vertProperties, b = m.boundingBox(), at = sign > 0 ? b.max[axis] : b.min[axis], out = new Map<number, number>(); assert.ok(Math.abs(Math.abs(at) - (50 - LAND.gap)) < 0.001, "as wide as it should be"); for (let i = 0; i < v.length; i += 3) if (Math.abs(v[i + axis] - at) < 0.001 && v[i + 2] > 1) out.set(+v[i + 1 - axis].toFixed(2), v[i + 2]); assert.ok(out.size > 60); return out; };
  const meet = (a: Map<number, number>, b: Map<number, number>, what: string) => { assert.equal(a.size, b.size, what); for (const [t, z] of a) assert.ok(Math.abs(z - (b.get(t) ?? NaN)) < 0.005, `${what} at ${t}`); };
  meet(rim(nw, 0, 1), rim(ne, 0, -1), "west to east"); meet(rim(nw, 1, -1), rim(sw, 1, 1), "north to south"); for (const [axis, sign] of [[0, -1], [1, 1]]) for (const z of rim(nw, axis, sign).values()) assert.ok(Math.abs(z - LAND.ground) < 0.005, "outer edge");
  const open = await makeLand({ land: { lat: 27.9, lon: 86.9, km: 10 }, square: 100, squares: [1, 1], meets: false }); assert.ok(Math.max(...[-40, 0, 40].map((t) => side(open.blocks[0].land, 49.6, t))) > LAND.ground + 2, "cut off, it keeps its height");
});
test("a circuit gets a road that lies in its groove, and the heights are kept", async () => {
  const s = await makeLand({ circuit: "monza", square: 100 }), roads = s.blocks.filter((b) => b.road); assert.deepEqual(s.squares, [2, 3]); assert.ok(roads.length >= 5);
  for (const b of roads) { const r = b.road!.boundingBox(); assert.equal(+(r.max[2] - r.min[2]).toFixed(2), 1.6); assert.ok(r.max[0] < 50 && r.min[1] > -50); assert.ok(touch(b.land, b.laid!) < 0.03 * b.laid!.volume(), "the road fits its groove"); }
  const n = asked; await heights({ lat: 45.62, lon: 9.29, wide: 500, deep: 500 }, 20); const m = asked; await heights({ lat: 45.62, lon: 9.29, wide: 500, deep: 500 }, 20); assert.equal(asked, m, "the second time nothing is fetched"); assert.ok(n > 0 && readdirSync(join(process.env.SLICEBRIDGE_HOME!, "terrain")).every((f) => /^\d+-\d+-\d+\.png$/.test(f)));
});
test("orders that can't be made say why", async () => {
  const land = { lat: 10, lon: 10, km: 5 };
  for (const [o, why] of [[{}, /Name a circuit/], [{ circuit: "spa", land }, /Name a circuit/], [{ land, square: 120 }, /mm square/], [{ land, square: 50 }, /mm square/], [{ land, squares: [12, 12] }, /48 at most/], [{ land, squares: [0, 1] }, /1 to 12/], [{ land: { ...land, km: 0 } }, /more than 0/], [{ land: { ...land, lat: 89 } }, /pole/]] as [object, RegExp][]) await assert.rejects(makeLand(o), why);
  broken = true; await assert.rejects(makeLand({ land: { lat: -40, lon: -70, km: 5 } }), /internet connection/); broken = false;
});
