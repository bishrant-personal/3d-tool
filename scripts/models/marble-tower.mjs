// Marble Tower: a marble run that grows upwards. Every storey is one turn of a channel round a stem, and the stems plug into each other so that the channels meet. For 16 mm glass marbles.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, loft } from "./kit.mjs";
import { curve, cyl, mix, poly, RAD, smooth01, tip, turned } from "./house.mjs";
import { disc, prism } from "./soft.mjs";
import { build, clear, done, stops, within } from "./set.mjs";

export const D = { ball: 16, mid: 29, half: 9.4, stem: 13, rise: 52, wall: 1.8, lip: 11, plug: 9, play: 0.2, base: 74 };
const d = D, inner = d.mid - d.half, outer = d.mid + d.half;
/** The channel cut across, as [r, z] from the lowest point of its floor. The floor is round so the marble stays in the middle. Below it leans out from the stem at 45 degrees, so it prints with nothing hanging in the air. */
const floorAt = (r) => 11 - Math.sqrt(Math.max(0, 121 - (r - d.mid) ** 2));
function across(lip) { const line = []; for (let i = 0; i <= 14; i++) { const r = mix(d.stem - 1, outer, i / 14); line.push([r, r < inner ? floorAt(inner) : floorAt(r)]); } const o = outer + d.wall; return [...line, [outer, lip], [outer + 0.5, lip + 0.5], [o - 0.5, lip + 0.5], [o, lip], [o, floorAt(outer) - 2.2], [d.stem - 1, floorAt(outer) - 2.2 - (o - d.stem + 1)]]; }
/** steps: 0 for a smooth way, or the height of the stairs the marble hops down. */
function ramp(from, to, high, low, steps = 0, lip = () => d.lip) {
  const n = Math.round(Math.abs(to - from) / 3), rows = []; const row = (a, z, l) => rows.push(across(l).map(([r, h], i) => [r * Math.cos(a * RAD), r * Math.sin(a * RAD), i < 15 ? h + z.f : h + z.b]));
  for (let i = 0; i <= n; i++) { const t = i / n, a = mix(from, to, t), z = mix(high, low, t); if (!steps) { row(a, { f: z, b: z }, lip(t)); continue; } const u = t * steps, k = Math.floor(u + 1e-9), w = (u - k) * n / steps; row(a, { f: mix(high, low, Math.min(1, (k + 0.62 + 0.38 * (u - k)) / steps)), b: z }, lip(t)); if (i < n && w > n / steps - 1.01) row(mix(from, to, (i + 0.999) / n), { f: mix(high, low, (k + 1) / steps), b: mix(high, low, (i + 0.999) / n) }, lip(t)); }
  const m = loft(rows); return m.volume() < 0 ? loft(rows.reverse()) : m;
}
/** The stem has a six-lobed plug on top with one lobe wider, so it only goes in one way. */
const key = (g) => { const c = CrossSection.union([disc(6.6 + g, 0, 0, 96), ...[0, 120, 240].map((a, i) => CrossSection.square([9.6 + g, (i ? 4 : 6.4) + 2 * g]).translate([0, -(i ? 2 : 3.2) - g]).rotate(a))]); return c; };
const plug = () => prism(key(0), [[0, 0], [d.plug - 1.6, 0], [d.plug - 0.4, 0.9]]), socket = () => prism(key(d.play), [[-1, -0.6], [0, -0.6], [0.6, 0], [d.plug + 0.6, 0]]).add(prism(disc(6.6, 0, 0, 64), [[d.plug + 0.5, 0], [d.plug + 6.2, 6]]));
export const HOP = 3, END = 344, LOW = 9, HIGH = LOW + d.rise - HOP; // a channel ends at 344 degrees; the next one starts at 0 and lies 3 mm lower
const flatFoot = (m) => m.subtract(Manifold.cube([300, 300, 100], true).translate([0, 0, -50]));
/** One storey. Its channel starts at the top at angle 0 and runs down against the clock. The part that reaches past the top of the stem leaves room for the stem above. */
export function storey(steps = 0) {
  const way = flatFoot(ramp(0, END, HIGH, LOW, steps)).subtract(cyl(d.stem + 0.4, 60, 128).translate([0, 0, d.rise]));
  return way.add(cyl(d.stem, d.rise, 128)).add(plug().translate([0, 0, d.rise - 0.01])).subtract(socket());
}
/** The top: half a turn that starts in a round cup, and a bud on the stem. */
export function start() {
  const top = LOW + (END - 150) / END * (HIGH - LOW), way = flatFoot(ramp(150, END, top, LOW, 0, (t) => d.lip + 3 * (1 - smooth01(t * 3)))), a = 150 * RAD, at = [d.mid * Math.cos(a), d.mid * Math.sin(a)], R = d.half + d.wall;
  // The cup is half a round wall that closes the channel at its start. Below, it leans out from the stem.
  const hollow = poly([[0, top], ...Array.from({ length: 9 }, (_, i) => { const r = d.half * i / 8; return [r, top + 11 - Math.sqrt(121 - r * r)]; }), [d.half, top + 40], [0, top + 40]]), wall = poly([[0, top - 2], [R, top - 2], [R, top + d.lip + 3], [R - 0.5, top + d.lip + 3.5], [0, top + d.lip + 3.5]]);
  const ahead = Manifold.cube([200, 200, 400]).translate([-100, 0.02, -100]).rotate([0, 0, 150]);
  const cup = Manifold.revolve(wall, 96).translate([...at, 0]).add(Manifold.hull([cyl(R, 0.5).translate([...at, top - 2.2]), cyl(d.stem - 1, 30).translate([0, 0, top - 32])])).subtract(Manifold.revolve(hollow, 96).translate([...at, 0])).subtract(ahead).subtract(cyl(d.stem - 0.5, 100, 96));
  const bud = turned([[d.stem, 0], [d.stem, 26], ...curve([[d.stem, 26], [15.4, 34], [13.2, 45], [7, 55], [1.2, 61], [0.3, 61.4]], 6).slice(1)], (q, r, z) => z > 27 ? r - 0.9 * smooth01((z - 27) / 6) * (1 - Math.abs(Math.cos((q + z * 0.012) * 3)) ** 0.6) * Math.min(1, r / 6) : r, 240);
  return way.add(flatFoot(cup)).add(bud).subtract(socket());
}
/** The foot: a dish with a round wall. The floor leans outwards, so the marbles gather in eight hollows along the edge. */
export function foot() {
  const R = d.base, h = 24, line = [[R - 5, 0], [R - 4, 1], [R - 2.2, 8], [R - 0.8, 16], [R - 0.8, h - 1.2], [R - 1.6, h]], out = turned(line, (a, r, z) => r + 1.2 * Math.cos(a * 32) * smooth01((z - 1) / 8) * smooth01((h - z) / 5), 384);
  const low = 3, room = Manifold.revolve(poly([[0, low + 4], [d.stem + 4, low + 3.4], [R - 14, low + 0.8], [R - 9, low + 1.4], [R - 5, low + 6], [R - 4, h - 1], [R - 3.4, h + 1], [0, h + 1]]), 256);
  const nests = Manifold.union(Array.from({ length: 8 }, (_, i) => Manifold.sphere(9.4, 96).translate([(R - 17) * Math.cos(i * 45 * RAD), (R - 17) * Math.sin(i * 45 * RAD), low + 9.4 - 0.9])));
  return out.subtract(room).subtract(nests).add(cyl(d.stem, 11, 128)).add(plug().translate([0, 0, 10.99]));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const F = foot(), S = storey(), Q = storey(16), T = start(), z = [11, 11 + d.rise, 11 + 2 * d.rise, 11 + 3 * d.rise], up = [[0, 0, 40]];
  build("marble-tower", [{ file: "marble-tower-foot", at: F }, { file: "marble-tower-spiral", at: S.translate([0, 0, z[0]]), way: up }, { file: "marble-tower-stairs", at: Q.translate([0, 0, z[1]]), way: up }, { file: "marble-tower-spiral", at: S.translate([0, 0, z[2]]), way: up }, { file: "marble-tower-start", at: T.translate([0, 0, z[3]]), way: up }]);
  // A marble is taken down the whole way, a little above the floor. It may not touch anything.
  const all = Manifold.union([F, S.translate([0, 0, z[0]]), Q.translate([0, 0, z[1]]), S.translate([0, 0, z[2]]), T.translate([0, 0, z[3]])]), fall = (HIGH - LOW) / END, B = Manifold.sphere(d.ball / 2, 48); let most = 0, n = 0;
  const go = (a, h, k) => { n++; most = Math.max(most, all.intersect(B.translate([d.mid * Math.cos(a * RAD), d.mid * Math.sin(a * RAD), h + k])).volume()); };
  for (let a = 150; a <= END; a += 4) go(a, z[3] + LOW + (END - a) * fall, 8.7); for (const [i, k] of [[2, 8.7], [1, 12], [0, 8.7]]) { for (let a = END; a < 360; a += 4) go(a, z[i + 1] + LOW, k); for (let a = 0; a <= END; a += 4) go(a, z[i] + HIGH - a * fall, k); }
  within(`marble on its way down, ${n} positions, touches`, most, 0, 0.01, "mm3"); const slope = Math.atan(fall * 180 / Math.PI / d.mid) / RAD; within("slope of the smooth channel", slope, 8, 20, "degrees");
  const dip = d.ball / 2 - Math.sqrt((d.ball / 2) ** 2 - (d.mid * 8 * RAD) ** 2); within("the marble sinks between two storeys by", dip, 0, HOP); within("wall beside the marble, above its middle", d.lip - d.ball / 2, 2, 8); within("height of a step on the stairs", (HIGH - LOW) / 16, 2, 4);
  stops("a storey can't turn on its plug", S, F.translate([0, 0, -11]).add(plug().rotate([0, 0, 12])), [0, 0, 0], 5); within("tips over at", tip(all, { density: 0.45 }).degrees, 15, 80, "degrees"); clear("storeys that stand on each other", S.translate([0, 0, z[0]]), Q.translate([0, 0, z[1]])); done();
}
