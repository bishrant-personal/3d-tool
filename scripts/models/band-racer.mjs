// Band Racer: a small car with a rubber band for a motor. Wind the back wheels backwards, set it down and let go. x points forwards, z = 0 is the ground.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { curve, cyl, PLA, poly, RAD, tip } from "./house.mjs";
import { disc, pen, prism, smooth } from "./soft.mjs";
import { build, clear, done, G, holds, stops, within } from "./set.mjs";

export const D = { rear: 24, front: 18, base: 102, axle: 3.6, play: 0.25, in: 12.5, out: 16.5, low: 9, tyre: 2.8, wide: 10, slim: 8, sq: 2.55, snap: 0.2, hub: 17.1 };
const d = D, X = [0, d.base], Z = [d.rear, d.front], END = d.hub + d.wide;
const lie = (m) => m.rotate([90, 0, 0]); // z becomes -y
/** The body: one smooth shell with a roof inside that rises like a tent, so it prints standing with nothing below it. */
export function car() {
  const line = curve([[-15, 9, 30], [-8, 14.5, 38], [6, d.out, 40.5], [24, d.out, 39.5], [46, d.out, 38], [70, d.out, 37.5], [92, 16.2, 36.5], [106, 15, 34], [118, 11.5, 27], [126, 6, 18]], 6);
  const arch = ([x, w, h]) => { const out = [[x, w - 0.7, d.low], [x, -w + 0.7, d.low], [x, w, d.low + 0.7], [x, -w, d.low + 0.7]]; for (let i = 0; i <= 28; i++) { const t = Math.PI * i / 28; out.push([x, w * Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.62, 18 + (h - 18) * Math.sin(t) ** 0.8]); } return out; };
  const skin = Manifold.union(line.slice(1).map((b, i) => Manifold.hull([...arch(line[i]), ...arch(b)])));
  const tent = new CrossSection([[[-d.in, 0], [d.in, 0], [d.in, 20], [1, 31.5], [-1, 31.5], [-d.in, 20]]]).extrude(200).rotate([90, 0, 90]).translate([-60, 0, 0]);
  // It ends in a slope before the nose and the tail.
  const ends = Manifold.hull([[-10.6, 0], [111, 0], [111, 12], [92, 31.6], [-2, 31.6], [-10.6, 23]].flatMap(([x, z]) => [[x, 30, z], [x, -30, z]]));
  let m = skin.subtract(tent.intersect(ends));
  for (const i of [0, 1]) { const a = X[i], z = Z[i], r = d.axle + d.play, w = d.axle - d.snap, leg = 4.4;
    const slot = CrossSection.union([disc(r, a, z, 96), poly([[a - w, 0], [a + w, 0], [a + w, z], [a - w, z]]), poly([[a - w - 3.4, d.low - 0.01], [a + w + 3.4, d.low - 0.01], [a + w, d.low + 3.6], [a - w, d.low + 3.6]])]);
    // A slit on each side leaves two legs that spring apart when the axle goes in.
    const slits = CrossSection.union([1, -1].map((s) => pen([[a + s * (r + leg + 0.7), 0, 0.7], [a + s * (r + leg + 0.7), z + 5, 0.7]], 24)));
    m = m.subtract(lie(slot.add(slits).extrude(80, 0, 0, [1, 1], true))); }
  // The bar for the band, with a pointed underside.
  m = m.add(lie(poly([[74, 17], [77, 14], [80, 17], [80, 21], [79, 22], [75, 22], [74, 21]]).extrude(2 * d.in + 2, 0, 0, [1, 1], true)));
  // Seat, a small screen in front of it, and lines on the bonnet.
  const seat = Manifold.hull([Manifold.sphere(8.2, 96).scale([1.15, 0.9, 1]).translate([44, 0, 43.6]), Manifold.sphere(6, 96).translate([33, 0, 45])]);
  const vents = CrossSection.union([0, 1, 2].flatMap((k) => [1, -1].map((s) => pen(curve([[68 + k * 6, s * 3.5, 0.7], [71 + k * 6, s * 7, 0.7], [70 + k * 6, s * 10, 0.5]], 8), 20)))).extrude(60).translate([0, 0, 20]);
  const cut = m.intersect(vents), skinCut = cut.subtract(cut.translate([0, 0, -0.9])); return m.subtract(seat).subtract(skinCut.intersect(Manifold.cube([200, 60, 40]).translate([0, -30, 28])));
}
/** An axle, lying along y at height 0, with a flat underside to print on. The rear one has a horn that takes the band. */
export function axle(i) {
  const end = d.hub + (i ? d.slim : d.wide) - 0.5, s = d.sq, sq = CrossSection.square([2 * s - 1, 2 * s - 1], true).offset(0.5, "Round", 2, 24), cutAt = -d.sq;
  let m = lie(cyl(d.axle, 2 * (d.hub - 0.3)).translate([0, 0, 0.3 - d.hub])).add(lie(sq.extrude(2 * end, 0, 0, [1, 1], true)));
  if (!i) m = m.add(prism(disc(2.2, 0, 0, 48), [[0, 0], [5.4, 0], [6, 0.6]]).subtract(lie(cyl(1.5, 40, 48).translate([0, 0, -20])).translate([-2.6, 0, 4.4])));
  return m.intersect(Manifold.cube([200, 200, 100], true).translate([0, 0, 50 + cutAt]));
}
const bore = () => CrossSection.square([2 * d.sq - 0.9, 2 * d.sq - 0.9], true).offset(0.5, "Round", 2, 24);
/** Six low ribs in the groove turn the tyre with the wheel. */
const keys = (g, h) => Manifold.union([0, 1, 2, 3, 4, 5].map((k) => Manifold.cube([3 + 2 * g, 3 + 2 * g, h]).translate([d.rear - d.tyre - 2.1 - g, -1.5 - g, 0]).rotate([0, 0, k * 60])));
/** A wheel flat on the plate, its outside up. The rear rim has a groove for the tyre. */
export function wheel(i) {
  const r = i ? d.front : d.rear - d.tyre, w = i ? d.slim : d.wide, prof = i ? [[0, 0], [r - 0.8, 0], [r, 0.8], [r, w - 0.8], [r - 0.8, w], [0, w]] : [[0, 0], [r + 0.6, 0], [r + 1, 0.4], [r + 1, 0.9], [r, 1.9], [r, w - 1.9], [r + 1, w - 0.9], [r + 1, w - 0.4], [r + 0.6, w], [0, w]];
  const dish = Manifold.revolve(poly([[5.6, w + 1], [5.6, w - 0.4], [7, w - 3], [r - 4.4, w - 3], [r - 2.4, w + 0.01], [r - 2.4, w + 1]]), 128), n = i ? 5 : 6;
  const hole = smooth(disc(r - 4.6, 0, 0, 128).subtract(disc(6.8, 0, 0, 96)).subtract(CrossSection.union(Array.from({ length: n }, (_, k) => pen(curve([[4, 0, 1.7], [(r + 4) / 2, 1.6, 1.5], [r, 0, 2.2]].map(([x, y, q]) => [x, y, q]), 10), 32).rotate(k * 360 / n)))), 0, 1);
  const drive = i ? undefined : keys(0, w - 1).translate([0, 0, 0.5]), rim = Manifold.revolve(poly(prof), 192);
  return (drive ? rim.add(drive) : rim).subtract(dish).subtract(hole.extrude(40).translate([0, 0, -5])).subtract(bore().extrude(40).translate([0, 0, -5]));
}
/** The tyre, TPU, a tight fit in its groove, with six notches for the ribs. */
export function tyre() { const r = d.rear - d.tyre, w = d.wide - 3.9; const m = Manifold.revolve(poly([[r + 0.02, 0], [d.rear - 0.7, 0], [d.rear, 0.7], [d.rear, w - 0.7], [d.rear - 0.7, w], [r + 0.02, w]]), 192).subtract(keys(0.15, 40).translate([0, 0, -5])); return m.subtract(Manifold.union(Array.from({ length: 36 }, (_, k) => Manifold.cube([3, 1.1, 40], true).translate([d.rear + 0.7, 0, 0]).rotate([0, 0, k * 10])))); }
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const c = car(), on = (m, i, s, w) => m.rotate([s > 0 ? -90 : 90, 0, 0]).translate([X[i], s * d.hub, Z[i]]), parts = [{ file: "band-racer-body", at: c }];
  for (const i of [0, 1]) { parts.push({ file: i ? "band-racer-front-axle" : "band-racer-rear-axle", at: axle(i).translate([X[i], 0, Z[i]]), way: [[0, 0, -30]], snap: 90 }); for (const s of [1, -1]) { parts.push({ file: i ? "band-racer-front-wheel" : "band-racer-rear-wheel", at: on(wheel(i), i, s), lay: [s > 0 ? 90 : -90, 0, 0], way: [[0, s * 30, 0]], press: 0.05 }); if (!i) parts.push({ file: "band-racer-tyre", at: on(tyre().translate([0, 0, 1.95]), i, s), lay: [s > 0 ? 90 : -90, 0, 0], way: [[0, s * 30, 0]], snap: 1500 }); } }
  build("band-racer", parts.map((p) => ({ ...p, snap: p.snap ?? (p.press ? 25 : undefined) })));
  let hit = 0; for (const i of [0, 1]) { const spin = [axle(i), ...[1, -1].flatMap((s) => [wheel(i), ...(i ? [] : [tyre().translate([0, 0, 1.95])])].map((m) => m.rotate([s > 0 ? -90 : 90, 0, 0]).translate([0, s * d.hub, 0])))]; for (let a = 0; a < 360; a += 15) for (const m of spin) hit = Math.max(hit, c.intersect(m.rotate([0, a, 0]).translate([X[i], 0, Z[i]])).volume()); } within("wheels and axles turn free of the body, 24 positions", hit, 0, 0.01, "mm3");
  stops("the legs hold an axle", axle(1).translate([X[1], 0, Z[1]]), c, [0, 0, -4], 1); for (const i of [0, 1]) within(`strain of a leg when the ${i ? "front" : "rear"} axle clicks in`, 1.5 * 4.4 * d.snap / (Z[i] + 5 - d.low) ** 2 * 100, 0, 1.5, "%");
  // The band: 1.5 N at the axle, a thin one, wound on a circle of 4.6 mm, pushes the car at the edge of the tyre.
  const kg = parts.reduce((a, p) => a + p.at.volume(), 0) * 1.24e-6 * 0.6, push = 1.5 * 4.6 / d.rear, load = kg * G * 0.6; console.log(`  weighs about ${(kg * 1000).toFixed(0)} g, the band pushes it with ${push.toFixed(2)} N, ${(push / kg).toFixed(1)} m/s2, one turn is ${(2 * Math.PI * d.rear).toFixed(0)} mm`);
  within("grip the tyres need, TPU on wood gives 0.6 or more", push / load, 0, 0.8, ""); holds("the horn on the axle, 6 N", 6 * 3 / (Math.PI / 4 * 2.2 ** 3), PLA.pull[1]); within("tips over at", tip(Manifold.union(parts.map((p) => p.at)), { density: 0.8 }).degrees, 20, 80, "degrees"); done();
}
