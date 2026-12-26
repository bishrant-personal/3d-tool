// Rain Cloud: toothbrushes and a tube stand in a cloud. The drops run down into a pond that lifts out to be rinsed.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, edge, rect, smooth, pen } from "./soft.mjs";
import { blend, clamp, ellipsoid, field, curve } from "./stand-kit.mjs";

export const P = { up: 92, rod: 3.6, sink: 8, play: 0.12, holes: [[-52, 0], [-26, 0], [0, 0]], tube: [40, 0] };
/** Where the rain falls: six rods. */
const RAIN = [[-66, 12], [-39, -17], [-13, 18], [13, -18], [40, 21], [67, -10]];
const PUFF = [[-52, 0, 8, 25, 27, 20], [-24, 2, 13, 27, 29, 25], [10, -1, 15, 30, 29, 27], [42, 1, 11, 28, 28, 23], [64, -2, 6, 19, 22, 16], [0, 0, 2, 62, 27, 11]];
export function cloud() {
  let m = field((p) => PUFF.map(([x, y, z, a, b, c]) => ellipsoid(p, [x, y, z], [a, b, c])).reduce((a, b) => blend(a, b, 4)), [-90, -40, -2], [90, 40, 48], 1.1, 0.03);
  const cuts = P.holes.map(([x, y]) => Manifold.cylinder(80, 10.5, 10.5, 96).translate([x, y, -10]).add(Manifold.cylinder(1.5, 12, 10.5, 96).translate([x, y, -0.01])));
  cuts.push(rect(44, 30, 14).extrude(80).translate([P.tube[0], P.tube[1], -10]));
  for (const [x, y] of RAIN) cuts.push(Manifold.cylinder(P.sink + 0.4, P.rod + P.play, P.rod + P.play, 64).translate([x, y, -0.01]).add(Manifold.cylinder(P.rod, P.rod + P.play, 0.6, 64).translate([x, y, P.sink + 0.38])));
  return m.subtract(Manifold.union(cuts));
}
/** The pond: a low oval dish. Ripples keep the ends of the handles above the water. */
export function pond() {
  const plan = smooth(rect(172, 74, 36), 0, 10); let m = prism(plan, edge(15, 1, 1.4, 6)), n = 14;
  m = m.subtract(prism(plan.offset(-3, "Round", 2, 96), [[3, 6], [3.5, 4], [5, 1.8], [7, 0.4], [9, 0], [16, 0]]));
  const ring = (d, h) => prism(plan.offset(-d, "Round", 2, 96).subtract(plan.offset(-d - 2.4, "Round", 2, 96)), [[2.5, 0], [h - 0.9, 0], [h, 0.8]]);
  for (const d of [11, 18, 25, 32]) m = m.add(ring(d, 5.4));
  for (const [x, y] of RAIN) m = m.add(Manifold.cylinder(11, P.rod + 4.4, P.rod + 2.2, 64).translate([x, y, 2]));
  return m.subtract(Manifold.union(RAIN.map(([x, y]) => Manifold.cylinder(20, P.rod + P.play, P.rod + P.play, 64).translate([x, y, 13 - P.sink]))));
}
/** A rod of rain, with a drop in the middle. */
export function rod() { const L = P.up + 2 * P.sink - 13, r = P.rod; const cs = [[0, 0], [r - 0.5, 0], [r, 0.6], ...Array.from({ length: 25 }, (_, i) => { const t = i / 24, z = L * 0.38 + 26 * t; return [r + 2.4 * Math.sin(Math.PI * t ** 1.5) ** 2, z]; }), [r, L - 0.6], [r - 0.5, L], [0, L]]; return Manifold.revolve(poly2(cs), 64); }
const poly2 = (p) => new CrossSection([p]);
export const pieces = () => [pond(), ...RAIN.map(([x, y]) => rod().translate([x, y, 13 - P.sink + 0.05])), cloud().translate([0, 0, P.up])];
const brush = (x, c) => [c, Manifold.hull([Manifold.sphere(5, 48).scale([1, 0.8, 1]).translate([x + 5, 0, 11]), Manifold.sphere(4.4, 48).translate([x - 3, 0, 160])]).add(Manifold.cube([11, 8, 26], true).translate([x - 4, 0, 176]))];
export const assembled = () => [...pieces().map((m, i) => [i === 0 ? "#2f6fc4" : i < 7 ? "#7fb2e0" : "#f7f7f4", m.rotate([0, 0, 90])]), brush(-26, "#9ccb3b"), brush(0, "#e58aae")].map(([c, m], i) => [c, i > 7 ? m.rotate([0, 0, 90]) : m]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const p = pieces(); let hit = 0; p.forEach((a, i) => p.slice(i + 1).forEach((b) => { hit += a.intersect(b).volume(); })); console.log("overlap", hit.toFixed(3)); save("rain-cloud-cloud", cloud()); save("rain-cloud-pond", pond()); save("rain-cloud-rod", rod()); save("../whole/rain-cloud", Manifold.union(p)); }
