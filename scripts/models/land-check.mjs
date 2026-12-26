// node scripts/models/land-check.mjs: puts the locks of the land blocks together on the computer and measures what touches, what holds and how far the clip bends.
import { kit, LAND, SEAT, STUD } from "../../src/land.ts";
import { geometry } from "../../src/solid.ts";
const g = await geometry(), k = kit(g), v = (a, b) => +a.intersect(b).volume().toFixed(3), P = k.plate(150), stud = k.standing(), key = k.key();
const up = (m, z) => m.translate([0, 0, z]), at = [-50, 0, 50].flatMap((x) => [-50, 0, 50].map((y) => [x, y, 0])), studs = g.Manifold.union(at.map((p) => stud.translate(p))), block = up(k.locked(k.ground(150, () => LAND.ground, 10)), LAND.plate);
const one = (m) => ({ status: m.status(), solids: m.decompose().length, size: m.boundingBox().max.map((x, i) => +(x - m.boundingBox().min[i]).toFixed(2)), cm3: +(m.volume() / 1000).toFixed(2) });
console.log("plate", one(P)); console.log("key", one(key)); console.log("cap", one(k.cap())); console.log("stud", one(k.stud())); console.log("block", one(block));
const next = P.rotate([0, 0, 90]).translate([150, 0, 0]), joined = key.translate([75, 0, 2]), two = P.add(next);
console.log({
  "stud in plate touches": v(P, stud), "block on plate touches": v(P, block), "studs in block touch": v(block, studs), "same, block turned": v(block.rotate([0, 0, 90]), studs),
  "neighbour turned touches": v(P, next), "key touches": v(two, joined), "key below the top": +(LAND.plate - joined.boundingBox().max[2]).toFixed(2), "cap touches": v(P, k.cap().translate([-75, 0, 2])),
  "block half a step over touches": v(P, block.translate([50, 0, 0]).subtract(g.Manifold.cube([200, 400, 60]).translate([75, -200, -10]))),
});
const until = (move, hit) => { for (let d = 0; d <= 3; d += 0.02) if (hit(move(d)) > 0.01) return +d.toFixed(2); return "never"; };
console.log("free play, mm:", {
  "block up before the hooks hold": until((d) => up(block, d), (m) => m.intersect(studs).volume()), "block sideways": until((d) => block.translate([d, 0, 0]), (m) => m.intersect(P).volume()), "block along": until((d) => block.translate([0, d, 0]), (m) => m.intersect(P).volume()),
  "stud up out of the plate": until((d) => up(stud, d), (m) => m.intersect(P).volume()), "plates apart": 2 * until((d) => next.translate([d, 0, 0]), (m) => m.intersect(joined).volume()), "plates past each other": 2 * until((d) => next.translate([0, d, 0]), (m) => m.intersect(joined).volume()),
});
// The clip as a bent beam, PETG 2000 MPa, PLA 3000 MPa. The leg runs from the foot to the hook.
const t = STUD.leg, b = STUD.thick, l = LAND.plate + 3.2 + 1 - 2, bend = STUD.peak - SEAT.half, down = STUD.peak - STUD.out - 0.25, force = (E) => E * b * t ** 3 * bend / (4 * l ** 3), pull = (E) => 2 * force(E) * 1.3 / 0.7;
console.log({ "leg mm": l, "bend % at the block": +(150 * t * bend / l ** 2).toFixed(2), "bend % going into the plate": +(150 * t * down / l ** 2).toFixed(2), "pull per stud, N, PETG": +pull(2000).toFixed(0), "PLA": +pull(3000).toFixed(0) });
