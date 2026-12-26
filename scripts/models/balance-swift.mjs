// Balance Swift: a swift that rests on its chin and swings back when you touch it. The wing tips reach forward past the beak and carry the weight. x points along the bird, the point it rests on is at 0.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { curve, cyl, inertia, mix, poly, RAD, tip, turned } from "./house.mjs";
import { pen, prism, smooth } from "./soft.mjs";
import { build, clear, done, within } from "./set.mjs";

export const D = { pit: 7.4, stand: 96, ball: 0.95, foot: 34 };
const d = D;
/** The bird, flat underneath. weight: how much thicker the wing tips are. */
function shape(weight) {
  const half = (s) => { // one wing, a sickle, and its feathers
    const lead = curve([[15, s * 5, 7], [12, s * 26, 9.5], [2, s * 47, 9.5], [-14, s * 64, 8.6], [-33, s * 75, 7], [-51, s * 80, 3]], 16), w = smooth(pen(lead, 96), 2, 0);
    const cut = [0, 1, 2, 3].map((i) => pen(curve([[20.5 - i * 0.6, s * (15 + i * 7), 0.35], [14.5 - i * 3.2, s * (28 + i * 8.5), 0.5], [4 - i * 6, s * (41 + i * 8), 0.35]], 14), 24));
    const pad = pen(curve([[-16, s * 65.5, 6.6], [-33, s * 75, 5.4], [-50, s * 79.8, 2.4]], 14), 96);
    return prism(w, [[0, 0.5], [0.5, 0], [2.6, 0], [3.6, 1.1]]).subtract(CrossSection.union(cut).extrude(4).translate([0, 0, 3])).add(prism(pad, [[0, 0.5], [0.5, 0], [3 + weight, 0], [4.4 + weight, 1.5]])); };
  const spine = curve([[-11, 0.9, 2.6], [-6.5, 2.8, 6], [0, 5.6, 9.6], [7, 6.7, 10], [18, 6.8, 8.8], [30, 5.6, 6.8], [42, 3.8, 4.6], [52, 2.6, 3.2]], 10); // x, half width, height
  const body = Manifold.union(spine.slice(1).map((b, i) => { const a = spine[i], egg = ([x, w, h]) => Array.from({ length: 25 }, (_, k) => { const t = k / 24 * Math.PI; return [x, w * Math.cos(t), Math.max(0, h * Math.sin(t) ** 0.8)]; }).concat([[x, w * 0.86, 0], [x, -w * 0.86, 0]].map(([p, q]) => [p, q, 0])); return Manifold.hull([...egg(a), ...egg(b)]); }));
  const tail = (s) => smooth(pen(curve([[46, s * 0.8, 2.8], [58, s * 3.4, 2.6], [69, s * 8, 1.9], [79, s * 14, 1]], 14), 64), 1, 0), fork = prism(smooth(tail(1).add(tail(-1)), 2.5, 0), [[0, 0.4], [0.4, 0], [1.6, 0], [2.4, 0.8]]);
  const eye = (s) => Manifold.sphere(1, 32).translate([-2.6, s * 4.4, 6]);
  // The pit in the chin: a cone, so it prints with nothing hanging in it.
  return Manifold.union([half(1), half(-1), body, fork]).subtract(eye(1)).subtract(eye(-1)).subtract(Manifold.revolve(poly([[0, -1], [3.9, -1], [3.5, 0], [0.5, d.pit - 0.5], [0, d.pit]]), 64));
}
/** The thickness of the wing tips that puts the centre of gravity right under the chin. */
export const bird = (() => { let lo = 0, hi = 9, m; for (let i = 0; i < 14; i++) { const w = (lo + hi) / 2; m = shape(w); if (inertia(m).at[0] > 0) lo = w; else hi = w; } bird.weight = lo; return m; });
/** A reed on a round stone. The top is a small ball, not a point. */
export function stand() {
  const line = [[d.foot - 1, 0], [d.foot, 1]]; for (let i = 1; i <= 24; i++) { const t = i / 24; line.push([mix(d.foot, 3.4, 1 - (1 - t) ** 2.2), 1 + 15 * t ** 0.62]); } for (let i = 1; i <= 20; i++) { const t = i / 20; line.push([mix(3.4, d.ball, t ** 0.8), 16 + (d.stand - 16 - d.ball) * t]); } for (let i = 1; i <= 6; i++) { const a = i / 6 * 85 * RAD; line.push([d.ball * Math.cos(a), d.stand - d.ball + d.ball * Math.sin(a)]); }
  return turned(line, (a, r, z) => z < 16 && z > 0.5 ? r - 0.5 * (1 - Math.cos((a + r * 0.05) * 24)) * Math.min(1, r / 20) : r, 240);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const b = bird(), s = stand(), up = d.stand - d.pit; const on = b.translate([0, 0, up + d.ball * (1 / Math.sin(Math.atan(3 / (d.pit - 0.5))) - 1) + 0.02]);
  build("balance-swift", [{ file: "balance-swift-stand", at: s }, { file: "balance-swift-bird", at: on, way: [[0, 0, 30]] }]);
  const c = inertia(b).at, low = d.pit - c[2]; within("centre of gravity from the chin, along the bird", Math.abs(c[0]), 0, 0.05); within("centre of gravity from the chin, sideways", Math.abs(c[1]), 0, 0.05); within("it lies below the point it rests on by", low, 1.5, 8); console.log(`  wing tips ${(4.4 + bird.weight).toFixed(1)} mm thick, bird ${(b.volume() * 1.24e-3).toFixed(1)} g solid`);
  within("it hangs crooked by, when the print is 0.2 mm off", Math.atan(0.2 / low) / RAD, 0, 8, "degrees");
  let free = 0; while (free < 40 && s.intersect(on.translate([0, 0, -d.stand]).rotate([0, free + 1, 0]).translate([0, 0, d.stand])).volume() < 0.01 && s.intersect(on.translate([0, 0, -d.stand]).rotate([0, -free - 1, 0]).translate([0, 0, d.stand])).volume() < 0.01) free++; within("nods freely up and down by", free, 12, 40, "degrees");
  within("stand and bird tip over at", tip(s.add(on), { density: 1.1 }).degrees, 10, 60, "degrees"); clear("at rest", s, on); done();
}
