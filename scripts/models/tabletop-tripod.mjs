// Tabletop tripod that packs flat: three curved legs hook into a hub, and one camera bolt through a cap locks everything. Heights are in the standing position.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { Y, Z, crossings, gap, part } from "./gauge.mjs";
import { G, PETG, done, holds, within } from "./set.mjs";
import { CrossSection, Manifold, NUT, STUD, box, box2, centre, cyl, disc, hex, hits, poly, smooth, soft } from "./camera.mjs";

const N = NUT.quarter, BOLT = 38.1, HEAD = 4.2; // 1/4-20 x 1 1/2 in hex bolt: head 11.1 across flats, 4.2 high
export const T = 10, TOP = 86, HUB = 24, CAP = 9.4, PLAY = 0.2, R = 23, FOOT = 104;
const CORE = 9.2, LUG = 5, capTop = TOP - HUB - 0.6, headAt = TOP - 0.2 + STUD - BOLT; // underside of the bolt head
const ball = (r, x, y) => disc(r, 192).translate([x, y]), hull = (...c) => CrossSection.hull(c);

/** One leg seen from the side: x outward, y up. */
export function leg() {
  // A quarter of an oval for the outer curve, a second one for the inner, so the leg gets slimmer towards the foot.
  const P = (a, rx, ry, x0) => [x0 + rx * Math.sin(a), ry * Math.cos(a)], n = 90, out = [], inn = [];
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; out.push(P(a, FOOT - 18, TOP - 9, 18)); inn.push(P(a, FOOT - 27, TOP - HUB + 0.4, 18)); }
  const arc = poly([...out, ...inn.reverse()]).add(ball(4.5, FOOT - 4.5, 4.5));
  const tab = poly([[CORE, TOP - HUB + 0.4], [CORE, TOP - 8.5], [19, TOP - 8.5], [19, TOP - HUB + 0.4], [17.8, TOP - HUB + 0.4], [17.8, TOP - HUB - LUG + 1], [13.2, TOP - HUB - LUG + 1], [13.2, TOP - HUB + 0.4]]);
  const neck = box2(6, 14.6).translate([21, TOP - 16.2]);
  return soft(smooth(arc.add(tab).add(neck).intersect(box2(400, 400).translate([0, 200])), 0.8, 0.5), T, { top: 1.2, bottom: 0.7 });
}
const place = (m, i) => m.translate([0, 0, -T / 2]).rotate([90, 0, 0]).rotate([0, 0, i * 120]);
const three = (m) => Manifold.union([0, 1, 2].map((i) => m.rotate([0, 0, i * 120])));
/** Round body with a domed skirt; prints with the camera side on the plate. */
export function hub() {
  let s = soft(disc(R, 256), HUB, { top: 0.6, round: false, bottom: 1 }).rotate([180, 0, 0]).translate([0, 0, TOP]);
  const slot = box(CORE - PLAY, 40, -T / 2 - PLAY, T / 2 + PLAY, TOP - HUB - 1, TOP - 8.5 + PLAY);
  s = s.subtract(three(slot)).subtract(cyl(N.hole / 2, 60).translate([0, 0, TOP - 50])).subtract(hex(N.af + 0.3, 10).translate([0, 0, TOP - N.t - 0.3]));
  // The first layer spreads, so the mouth of the pocket is a little wider.
  return s.subtract(cyl((N.af + 0.3) / Math.sqrt(3), 0.6, 6, (N.af + 1.3) / Math.sqrt(3)).translate([0, 0, TOP - 0.5]));
}
export function cap() {
  // The legs touch the cap before the hub does, so the bolt takes the play out of them. The groove catches the lug at the bottom of each leg, so a loaded leg cannot swing out.
  const low = headAt - HEAD - 0.5, h = capTop - low, r = R;
  let s = soft(disc(r, 256), h, { top: 5, bottom: 0.6 }).rotate([180, 0, 0]).translate([0, 0, capTop]);
  const slots = three(box(12.8, 18.2, -T / 2 - PLAY, T / 2 + PLAY, TOP - HUB - LUG + 0.85, capTop + 1));
  const way = three(box(18.1, 60, -T / 2 - PLAY, T / 2 + PLAY, capTop - 0.01, capTop + 1));
  return s.subtract(slots).subtract(way).subtract(cyl(N.hole / 2, 60).translate([0, 0, low - 1])).subtract(hex(N.af + 0.3, 20).translate([0, 0, headAt - 20]));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const l = leg(), h = hub(), c = cap(), legs = [0, 1, 2].map((i) => place(l, i)), bolt = cyl(3.175, BOLT).add(hex(N.af, HEAD).translate([0, 0, -HEAD])).translate([0, 0, headAt]), nut = hex(N.af, N.t).subtract(cyl(3.18, 20).translate([0, 0, -1])).translate([0, 0, TOP - N.t - 0.25]);
  save("tabletop-tripod-leg", l.simplify(0.01)); save("tabletop-tripod-hub", h.rotate([180, 0, 0]).simplify(0.01)); save("tabletop-tripod-cap", c.rotate([180, 0, 0]).simplify(0.01));
  save("../whole/tabletop-tripod", Manifold.union([...legs, h, c]).simplify(0.02));
  const all = Manifold.union([h, c, ...legs]), g = 9.81;
  console.log({ legHub: hits(legs[0], h), legCap: hits(legs[0], c), hubCap: hits(h, c), legLeg: hits(legs[0], legs[1]), bolt: hits(all, bolt), nut: hits(all, nut), cap_mm: capTop - headAt, underCap: headAt - HEAD, standsOut: headAt + BOLT - TOP, own: centre(all) });
  // 1 kg shaken three times over, all of it on one leg. The leg is measured square to its outer curve, on the finished file.
  const F = 3 * G, off = part("tabletop-tripod-leg").solid.boundingBox(), x0 = off.max[0] - FOOT, y0 = off.min[1]; let worst = 0, thin = 99;
  for (let a = 25; a <= 80; a += 2.5) { const r = a * Math.PI / 180, rx = FOOT - 18, ry = TOP - 9, x = 18 + rx * Math.sin(r), y = ry * Math.cos(r), n = [-Math.sin(r) / rx, -Math.cos(r) / ry], l = Math.hypot(...n), c = crossings("tabletop-tripod-leg", [x + x0 - n[0] / l * 2, y + y0 - n[1] / l * 2, T / 2], [n[0] / l, n[1] / l, 0]).filter((v) => v > 0), t = c[1] - c[0]; thin = Math.min(thin, t); worst = Math.max(worst, F * (FOOT - 5 - x) / ((T - 1) * t ** 2 / 6)); }
  console.log(`  thinnest place of the leg ${thin.toFixed(1)} mm`);
  holds("leg, along the layers", worst, PETG.pull[0], "MPa", 3); const hook = F * 95 / 16; holds("hook of the leg, bent", hook * LUG / 2 / (T * 4.6 ** 2 / 6), PETG.pull[0], "MPa", 2);
  within("file: nut pocket, 11.13 mm nut at most", gap("tabletop-tripod-hub", [0, 0, 3], Y), 11.35, 11.45); within("file: pocket, how deep for a nut of 5.38 to 5.74 mm", crossings("tabletop-tripod-hub", [4.5, 0, -9], Z)[0] - 9, 5.8, 6.2); within("tip angle, camera 45 mm above the hub", Math.atan((FOOT - 5) / 2 / (TOP + 45)) * 180 / Math.PI, 10, 60, "degrees"); done();
}
