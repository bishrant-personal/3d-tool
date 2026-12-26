// Tippe Top: spin it by the stem and it turns over and spins on its head. The body prints with its opening down, the stem closes it. z = 0 is the middle of the ball, the stem points up.
import { pathToFileURL } from "node:url";
import { Manifold } from "./kit.mjs";
import { cyl, inertia, poly, RAD, reeds, turned } from "./house.mjs";
import { build, done, G, within } from "./set.mjs";

export const D = { R: 18, cut: 8.6, stem: 3.8, tip: 33, plate: 2.2, seat: 13.4, play: 0.12, hollow: 12.4 };
const d = D;
export function body() {
  const ball = Manifold.sphere(d.R, 192).intersect(Manifold.cylinder(60, 60, 60, 8).translate([0, 0, d.cut - 60]));
  // The hollow makes the upper half light. Its roof, seen the way it prints, is a cone of 45 degrees.
  const low = d.cut - d.plate - 3.4, hollow = Manifold.revolve(poly([[0, low - d.hollow], [d.hollow, low], [d.hollow, d.cut - d.plate], [d.seat, d.cut - d.plate], [d.seat, d.cut + 1], [0, d.cut + 1]]), 128);
  return ball.subtract(hollow);
}
export function stem() {
  const r = d.stem, top = d.tip, line = [[d.seat - d.play - 0.4, d.cut - d.plate + 0.05], [d.seat - d.play, d.cut - d.plate + 0.45], [d.seat - d.play, d.cut - 0.02], [r + 3.2, d.cut - 0.01], [r + 1, d.cut + 1.1], [r + 0.2, d.cut + 3.4]];
  for (let i = 0; i <= 8; i++) line.push([r, d.cut + 4.5 + (top - r - d.cut - 4.5) * i / 8]); for (let i = 1; i <= 10; i++) { const a = i / 10 * 85 * RAD; line.push([r * Math.cos(a), top - r + r * Math.sin(a)]); }
  return turned(line, (a, q, z) => z > d.cut + 5 && z < top - r ? q - 0.35 * (1 - Math.abs(Math.cos(a * 5))) : q, 160);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const b = body(), s = stem(); build("tippe-top", [{ file: "tippe-top-body", at: b, lay: [180, 0, 0] }, { file: "tippe-top-stem", at: s, way: [[0, 0, 24]] }]);
  // A top turns over when 1 - a < A/C < 1 + a, with a how far the centre of gravity lies below the middle, in radii, and A and C the moments of inertia across and along the stem. The stem has to catch the ground.
  const all = b.add(s), { at, I, volume } = inertia(all), a = -at[2] / d.R, k = (I[0] + I[1]) / 2 / I[2], kg = volume * 1.24e-6, C = I[2] * 1.24e-6 * 1e-6, R = d.R / 1000;
  within("centre of gravity below the middle, in radii", a, 0.05, 0.4, ""); within("A / C", k, 1 - a ** 2, 1 + a, `(turns over between ${(1 - a).toFixed(3)} and ${(1 + a).toFixed(3)})`);
  const least = Math.sqrt(kg * G * R ** 3 * C * a) * (1 + a) ** 2 / Math.sqrt(1 + a - k) / (C * R * (1 - a)); within("spin it needs", least / 2 / Math.PI, 0, 25, "turns a second"); console.log(`  weighs ${(kg * 1000).toFixed(1)} g, solid`);
  // The angle at which ball and round stem tip both touch the ground: cos = (R - r) / (length to the middle of the tip).
  within("the stem touches the ground when tilted by", 180 - Math.acos((d.R - d.stem) / (d.tip - d.stem)) / RAD, 90, 150, "degrees"); done();
}
