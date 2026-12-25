// Pebble Soap Dish: a round-edged tray with a sloping floor and a spout, and a ribbed rest that lifts out to be rinsed.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, disc, smooth } from "./soft.mjs";

const A = 65, B = 46, H = 22, WALL = 2.4, FLOOR = 2.4, TILT = 3, SIT = 11, PLAY = 0.5, BEAK = 13;
const squircle = (a, b, n = 2.7, k = 320) => new CrossSection([Array.from({ length: k }, (_, i) => { const t = i / k * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); return [a * Math.sign(c) * Math.abs(c) ** (2 / n), b * Math.sign(s) * Math.abs(s) ** (2 / n)]; })]).simplify(0.004);
const slope = (z) => 6.5 * Math.max(0, 1 - z / 13) ** 2, up = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
const plan = squircle(A, B);
export function tray() {
  const R = 1.2, rim = up(0, Math.PI / 2, 8).map((a) => [H - R + R * Math.sin(a), R * (1 - Math.cos(a))]);
  let m = prism(plan, [[0, slope(0) + 0.5], [0.5, slope(0.5)], ...up(1.5, 13, 14).map((z) => [z, slope(z)]), ...rim]);
  // The spout is a soft tongue that carries the water past the edge of the basin.
  const pad = (r, x, h) => prism(disc(r, 0, 0, 128), [[0, 0.6], [0.6, 0], [h - 1.4, 0], ...up(0, Math.PI / 2, 6).slice(1).map((q) => [h - 1.4 + 1.4 * Math.sin(q), 1.4 * (1 - Math.cos(q))])]).translate([x, 0, 0]);
  m = m.add(Manifold.hull([pad(20, A - 26, 13), pad(10.5, A + BEAK - 10.5, 4.6)]));
  const inner = prism(plan, [...up(0, H - R, 24).map((z) => [z, slope(z) + WALL]), ...rim.slice(1).map(([z, d]) => [z, WALL - d]), [H + 1, WALL - R]]);
  const floor = Manifold.cube([400, 400, 100], true).translate([0, 0, 50]).rotate([0, TILT, 0]).translate([A - 6, 0, FLOOR]); // lowest at the spout
  m = m.subtract(inner.intersect(floor));
  // A round gutter from the lowest point of the floor to the tip.
  const drop = (x) => FLOOR - 0.2 - (x - A + 6) * Math.tan(1.2 * Math.PI / 180), ball = (x) => Manifold.sphere(6.2, 128).translate([x, 0, drop(x) + 6.2]);
  m = m.subtract(Manifold.hull([ball(A - 14), ball(A + BEAK + 6)]));
  // Two low walls carry the rest. They run with the water, not across it.
  for (const y of [-20, 20]) { const w = CrossSection.hull([disc(1.3, -44, y, 48), disc(1.3, 40, y, 48)]); m = m.add(prism(w, [[1.5, 0], [SIT - 0.4, 0], [SIT, 0.4]])); }
  return m;
}
/** Height of the ribs: a shallow hollow, so the soap stays in the middle. */
const top = (x, y) => 5 + 4 * Math.min(1, (x / 58) ** 2 + (y / 40) ** 2);
export function rest() {
  const out = plan.offset(-WALL - PLAY, "Round", 2, 192).simplify(0.004), inner = out.offset(-3, "Round", 2, 192), ring = out.subtract(inner).simplify(0.004), r = 1.6, h = 9;
  const all = [prism(ring, [[0, 0.5], [0.5, 0], [h - 1.3, 0], ...up(0, Math.PI / 2, 6).slice(1).map((a) => [h - 1.3 + 1.3 * Math.sin(a), 1.3 * (1 - Math.cos(a))])])];
  const ball = Manifold.sphere(r, 32), foot = Manifold.cube([2 * r, 0.02, 0.3], true), ribs = [];
  for (let i = -6; i <= 6; i++) { const x = i * 8.8, n = 14; for (let j = 0; j < n; j++) { const e = (k) => { const y = -44 + 88 * k / n; return [ball.translate([x, y, top(x, y) - r]), foot.translate([x, y, 0.15])]; }; ribs.push(Manifold.hull([...e(j), ...e(j + 1)])); } }
  all.push(Manifold.union(ribs).intersect(inner.offset(1, "Round", 2, 96).extrude(20)));
  for (const y of [-20, 20]) all.push(Manifold.cube([118, 3.4, 2.4], true).translate([0, y, 1.2]).intersect(inner.offset(1, "Round", 2, 96).extrude(20)));
  return Manifold.union(all);
}
const soap = () => Manifold.hull([-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [0, 1].map((k) => Manifold.sphere(9, 48).translate([i * 41, j * 23.5, SIT + 8.2 + 9 + k * 7])))));
export const assembled = () => [["#e9e4d8", tray()], ["#b5583c", rest().translate([0, 0, SIT + 0.01])]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const t = tray(), r = rest(), p = r.translate([0, 0, SIT + 0.01]); save("pebble-soap-dish-tray", t.simplify(0.01)); save("pebble-soap-dish-rest", r.simplify(0.01)); save("../whole/pebble-soap-dish", Manifold.union([t, r.translate([0, 0, SIT - 0.02])]).simplify(0.02));
  console.log({ hits: t.intersect(p).volume(), soapHits: soap().intersect(p).volume(), floorDrop_mm: 2 * (A - 9) * Math.tan(TILT * Math.PI / 180), thinnest: [-50, -30, 0, 30, 50, 60, 70, 76].map((x) => t.intersect(Manifold.cube([0.5, 0.5, 60], true).translate([x, 1, 0])).boundingBox().max[2].toFixed(2)) });
}
