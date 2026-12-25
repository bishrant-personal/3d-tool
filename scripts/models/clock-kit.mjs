// Shared parts for the clocks: a stand-in for a Euroshaft quartz movement, and hands that fit it. Dial in the x-y plane, y up, z to the viewer, z = 0 on the front of the movement.
import { Manifold, CrossSection } from "./kit.mjs";

export const cyl = (r, h, z = 0, x = 0, y = 0, r2 = r, n = 128) => Manifold.cylinder(h, r, r2, n).translate([x, y, z]);
export const disc = (r, x = 0, y = 0, n = 128) => CrossSection.circle(r, n).translate([x, y]);
/** A rounded bar between two points, r and q are its end radii. */
export const bar = (a, b, r, q = r, n = 48) => CrossSection.hull([disc(r, ...a, n), disc(q, ...b, n)]);
export const polar = (r, deg) => [r * Math.sin(deg * Math.PI / 180), r * Math.cos(deg * Math.PI / 180)]; // clock angle: 0 at the top, clockwise
/** Flat shape to a plate with chamfered edges: c1 below, c2 on top. */
export function plate(shape, z, h, c1 = 0, c2 = 0) {
  const step = (c, up) => { const n = Math.max(2, Math.ceil(c / 0.2)), a = []; for (let i = 0; i < n; i++) { const k = c * (i + 1) / n; a.push(shape.offset(-k, "Round", 2, 96).extrude(c / n).translate([0, 0, up ? z + h - c + c * i / n : z + c * (n - 1 - i) / n])); } return a; };
  const all = [shape.extrude(h - c1 - c2).translate([0, 0, z + c1])];
  if (c1) all.push(...step(c1, false)); if (c2) all.push(...step(c2, true));
  return Manifold.union(all);
}
/**
 * The movement for a shaft of length L (13, 16, 19...). Sizes from the Takane and UTS Euroshaft sheets: body 56 x 56 x 16, thread M8 that ends 8 mm below the tip,
 * hour pipe 5.0 mm that ends 3.2 mm below the tip, minute shaft 4 x 3 mm with a nut 6 x 1.5 mm. The hex nut is drawn 13 mm wide and 2.2 mm high, on a 0.5 mm washer.
 */
export function movement(L, dial, washer = 0) {
  const body = Manifold.cube([56, 56, 16]).translate([-28, -28, -16 - washer]), z = (h) => h - washer;
  return Manifold.union([body, cyl(4, L - 8, z(0)), cyl(2.5, L - 3.2, z(0)), cyl(2, L, z(0)).intersect(Manifold.cube([3, 9, 60], true)), cyl(6.5, 2.7, dial)]);
}
const RIBS = [0, 120, 240];
/** Hour hand: blade on the viewer's side, a collar towards the dial. Three small ribs in the hole are crushed by the 5.0 mm pipe. top = height of its front face. */
export function hourHand(shape, top, blade = 1.6, collar = 3.4) {
  const hole = CrossSection.circle(2.68, 64).subtract(CrossSection.union(RIBS.map((a) => disc(0.5, ...polar(2.44 + 0.5, a), 24))));
  const b = plate(shape.add(disc(5.2)), top - blade, blade, 0, 0.4).add(cyl(4.6, collar, top - collar));
  return b.subtract(hole.extrude(collar + 2).translate([0, 0, top - collar - 1])).subtract(cyl(3.1, 0.61, top - collar - 0.01, 0, 0, 2.5, 64));
}
/** Minute hand: 1.2 mm thick, hole 4.1 x 3.1 mm, held by the hand nut. */
export function minuteHand(shape, under, t = 1.2) {
  const hole = disc(2.06, 0, 0, 64).intersect(CrossSection.square([3.12, 9], true));
  return plate(shape.add(disc(5.2)), under, t, 0, 0.3).subtract(hole.extrude(9).translate([0, 0, under - 4]));
}
/** A small cap that hides the hand nut (6 mm wide). */
export function cap(r, under, h = 3.8) {
  const bore = disc(3.2, 0, 0, 64).subtract(CrossSection.union(RIBS.map((a) => disc(0.5, ...polar(2.96 + 0.5, a), 24))));
  return plate(disc(r), under, h, 0, 0.8).subtract(bore.extrude(2.7).translate([0, 0, under - 0.1]));
}
export function cog(m) {
  const q = m.getMesh(), v = (i) => [0, 1, 2].map((k) => q.vertProperties[q.triVerts[i] * q.numProp + k]); let V = 0; const c = [0, 0, 0];
  for (let i = 0; i < q.triVerts.length; i += 3) { const [x, y, z] = [v(i), v(i + 1), v(i + 2)], d = (x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])) / 6; V += d; for (let k = 0; k < 3; k++) c[k] += d * (x[k] + y[k] + z[k]) / 4; }
  return c.map((x) => x / V);
}
/** Weight in solid PLA and pull to one side, against the maker's limits for the minute hand: 160 mm, 8 g, 6 g cm (UTS), 6 g for some others. */
export function handReport(name, m) {
  const g = m.volume() / 1000 * 1.24, c = cog(m), far = Math.max(...m.boundingBox().max.slice(0, 2), ...m.boundingBox().min.slice(0, 2).map(Math.abs));
  console.log(name, { grams: +g.toFixed(2), pull_gcm: +(g * Math.hypot(c[0], c[1]) / 10).toFixed(2), reach_mm: +far.toFixed(1) });
}
/** Turns the hands through 12 hours and gives the largest overlap with the rest, mm3. */
export function sweep(hour, minute, rest) {
  let hr = 0, mr = 0, hm = 0;
  for (let t = 0; t < 720; t += 7) { const h = hour.rotate([0, 0, -t / 2]), m = minute.rotate([0, 0, -t * 6 % 360]); hr = Math.max(hr, h.intersect(rest).volume()); mr = Math.max(mr, m.intersect(rest).volume()); hm = Math.max(hm, h.intersect(m).volume()); }
  console.log("hands, overlap mm3:", { hourWithRest: +hr.toFixed(3), minuteWithRest: +mr.toFixed(3), hourWithMinute: +hm.toFixed(3), gapBetweenHands: +(minute.boundingBox().min[2] - hour.boundingBox().max[2]).toFixed(2) });
}
export const at = (m, h, min) => m.rotate([0, 0, -((h % 12) * 30 + min / 2)]);
export const atMin = (m, min) => m.rotate([0, 0, -6 * min]);
/** Stands a clock up to look at it: dial to the front. */
export const stand = (m) => m.rotate([90, 0, 0]);
export const faceDown = (m) => m.rotate([0, 180, 0]);
export const hits = (o) => { const k = Object.keys(o), r = {}; k.forEach((a, i) => k.slice(i + 1).forEach((b) => { const v = o[a].intersect(o[b]).volume(); if (v > 0.001) r[`${a}/${b}`] = +v.toFixed(2); })); console.log("overlap mm3:", Object.keys(r).length ? r : "none"); };
