// Curtain Buckle: a reeded ring and a leaf-shaped pin. Pull a fold of the curtain through the ring and put the pin through the fold. Nothing on the wall.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { curve, dish, pebble, PLA, RAD, turned } from "./house.mjs";
import { pen, prism, smooth, disc } from "./soft.mjs";
import { build, done, G, holds, within } from "./set.mjs";

export const D = { a: 58, b: 44, band: 12, h: 9, pin: 168 };
const d = D;
/** The ring: a round band with fine reeds that run over it at a slant. */
export function ring() {
  const n = 720, m = 28, rows = [], out = pebble(d.a, d.b, 2.3), mid = (a) => out(a) - d.band / 2;
  const pt = (a, b) => { // b runs round the band: flat below, a low dome above
    const c = Math.cos(b), s = Math.sin(b), flat = s < 0, groove = 0.75 * (1 - Math.abs(Math.cos(a * 40 + b * 1.6))) * Math.max(0, s) ** 0.6, u = (d.band / 2) * Math.sign(c) * Math.abs(c) ** 0.8, z = flat ? 1.4 * (1 + Math.max(-1, s * 1.6)) : 1.4 + (d.h - 1.4 - groove) * s ** 0.75;
    const r = mid(a) + u * (flat ? 1 - 0.12 * Math.min(1, -s * 1.6) : 1); return [r * Math.cos(a), r * Math.sin(a), z]; };
  const v = [], t = []; for (let i = 0; i < n; i++) for (let j = 0; j < m * 2; j++) v.push(...pt(i / n * 2 * Math.PI, j / (m * 2) * 2 * Math.PI));
  for (let i = 0; i < n; i++) for (let j = 0; j < m * 2; j++) { const M = m * 2, a = i * M + j, b = ((i + 1) % n) * M + j, c = i * M + (j + 1) % M, e = ((i + 1) % n) * M + (j + 1) % M; t.push(a, b, e, a, e, c); }
  return { v, t };
}
export function pin() {
  // A slim leaf with a round tip that can't catch threads, and a wide end that can't slip through.
  const L = d.pin / 2, plan = pen(curve([[-L + 4, 0, 4], [-L + 30, 0, 4.8], [0, 0, 5.4], [L - 52, 0, 5.2], [L - 34, 0, 8.4], [L - 20, 0, 10.4], [L - 9, 0, 7.6], [L - 3.4, 0, 3.2]], 24), 128);
  const vein = pen([[L - 46, 0, 0.5], [L - 12, 0, 0.5]], 24).add(CrossSection.union([0, 1, 2, 3].flatMap((i) => [-1, 1].map((s) => pen([[L - 40 + i * 7, 0, 0.45], [L - 33 + i * 7, s * (4.4 + (i === 1 || i === 2 ? 1.6 : 0)), 0.45]], 24)))));
  return prism(plan, [[0, 0.9], [0.9, 0], [3.6, 0], [4.9, 0.5], [5.8, 1.5], [6.2, 2.7]]).subtract(vein.extrude(3).translate([0, 0, 5.5]));
}
/** In place: the pin lies across the ring, on top of it. */
export const placed = () => pin().rotate([0, 0, 24]).translate([4, 0, d.h - 0.6 + 0.65]);
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { Mesh } = await import("./kit.mjs"), g = ring(), r = new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(g.v), triVerts: Uint32Array.from(g.t) }));
  build("curtain-buckle", [{ file: "curtain-buckle-ring", at: r }, { file: "curtain-buckle-pin", at: placed(), lay: [0, 0, -24], way: [[0, 0, 26]] }]);
  within("opening for the fold", 2 * (d.b - d.band), 55, 80); within("pin longer than the ring by", d.pin - 2 * d.a, 40, 70);
  holds("pin, 1 kg of curtain pulling between the sides of the ring", 1 * G * 2 * d.b / 4 / (10.8 * 6.2 ** 2 / 6), PLA.steady[0]); done();
}
