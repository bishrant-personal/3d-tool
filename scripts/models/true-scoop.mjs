// True Scoop: a measuring scoop made of a cylinder, a cone and one flat handle. 30 ml level with the rim, 15 ml at the step inside.
// Drawn the way it prints: upside down, rim and handle flat on the plate, z = 0 is the rim.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, disc, edge, smooth } from "./soft.mjs";

const SEG = 256, R = 20.6, STEP = 0.7, TIP = 6, WALL = 2, r = R - STEP; // the cup is a little wider above the 15 ml step
// A round shape of SEG flat sides holds a touch less than a true circle.
const k = SEG / 2 * Math.sin(2 * Math.PI / SEG), frustum = (a, b, h) => k * h / 3 * (a * a + a * b + b * b);
const cone = r - TIP, low = (15000 - frustum(r, TIP, cone)) / (k * r * r), ramp = STEP, high = (15000 - frustum(R, r, ramp)) / (k * R * R);
export const DEPTH = high + ramp + low + cone;
export const inside = () => Manifold.revolve(new CrossSection([[[0, 0], [R, 0], [R, high], [r, high + ramp], [r, high + ramp + low], [TIP, DEPTH], [0, DEPTH]]]), SEG);
export function scoop() {
  const o = R + WALL, h = DEPTH + WALL + 0.4, f = TIP + 2, round = (a, b, c, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [0, 1].map((j) => (1 - t) ** 2 * a[j] + 2 * t * (1 - t) * b[j] + t * t * c[j]); }); // soft bends in the outline
  const kx = f + (h - (DEPTH - cone + 1.2)), kz = DEPTH - cone + 1.2, q = Math.min(o, kx), kk = h - (q - f);
  const cup = Manifold.revolve(new CrossSection([[[0, 0], [o - 0.5, 0], [o, 0.5], ...round([q, kk - 4], [q, kk], [q - 2.8, kk + 2.8]), ...round([f + 1.4, h - 1.4], [f, h], [f - 2, h]), [0, h]]]), SEG);
  // The handle runs level with the rim, so it also strokes the coffee flat against a jar. It widens into the cup.
  const flat = smooth(CrossSection.hull([disc(7, -30), disc(7.5, -112)]).add(disc(o - 0.6, 0, 0, SEG)), 14, 0).subtract(disc(3.2, -112, 0, 96));
  const grip = prism(flat, edge(5, 0.6, 1.4, 8));
  return cup.add(grip).subtract(inside()).subtract(Manifold.cylinder(1, R + 0.01, R + 0.01, SEG).translate([0, 0, -1]));
}
const upright = (m) => m.rotate([180, 0, 0]).translate([0, 0, DEPTH + WALL + 0.4]);
export const assembled = () => [["#2f5d73", upright(scoop())]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = scoop(); save("true-scoop", s); save("../whole/true-scoop", upright(s).simplify(0.02));
  // What fits inside, measured on the finished solid, and whether the wall is 1.5 mm or more everywhere round it.
  const hole = inside(), free = hole.subtract(s), grown = Manifold.revolve(CrossSection.hull([[0, 0], [R, 0], [R, high], [r, high + ramp + low], [TIP, DEPTH], [0, DEPTH]].map(([x, y]) => disc(1.5, x, y, 64))).intersect(CrossSection.square([60, 80])), SEG);
  console.log({ depth: DEPTH.toFixed(2), full_ml: (free.volume() / 1000).toFixed(3), toStep_ml: (free.trimByPlane([0, 0, 1], high + ramp).volume() / 1000).toFixed(3), wallUnder1_5mm_mm3: grown.subtract(hole).subtract(s).volume(), handleBend_MPa_at_10N: 10 * 90 / (14 * 25 / 6) });
}
