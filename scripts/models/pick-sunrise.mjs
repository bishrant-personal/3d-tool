// Pick sunrise: a half disc with rays. Each ray is a slot for guitar picks. Printed on its back, so the slots are plain grooves without overhangs. x along the desk, y up, z to the front.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, save } from "./kit.mjs";
import { box, centre, disc, slab, soft } from "./music.mjs";

export const R = 48, DEEP = 36, BACK = 3, SLOT = 2.6, INNER = 29, SUN = 22, RAYS = [15, 40, 65, 90, 115, 140, 165], LIFT = 0;
export function stand() {
  const half = soft(disc(R, 0, 0, 256).intersect(box(-R, 0, R, R)), 0, 3.2);
  let s = slab(half, DEEP, { low: 0.8, high: 3 });
  // The slot is a little wider at its mouth, so a pick finds its way in.
  const ray = (a) => new CrossSection([[[INNER, -SLOT / 2], [R - 2.5, -SLOT / 2], [R + 1, -SLOT / 2 - 1.4], [R + 1, SLOT / 2 + 1.4], [R - 2.5, SLOT / 2], [INNER, SLOT / 2]]]).add(disc(SLOT / 2, INNER, 0, 48)).rotate(a).translate([0, LIFT]);
  s = s.subtract(Manifold.extrude(CrossSection.union(RAYS.map(ray)), DEEP).translate([0, 0, BACK]));
  return s.subtract(Manifold.extrude(sun(0.12).add(box(-SUN - 0.12, -5, SUN + 0.12, 2)), 30).translate([0, 0, DEEP - 8])).simplify(0.01);
}
const sun = (d) => soft(disc(SUN, 0, LIFT, 192).intersect(box(-SUN, 0, SUN, 60)), 0, 2).offset(d, "Round", 2, 64);
/** The sun stands 3 mm proud of the front. Printed face down would lose its round edge, so it lies on its back. */
export const inlay = () => slab(sun(0), 10.8, { low: 0.6, high: 1.9 });
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const s = stand(), i = inlay().translate([0, 0, DEEP - 7.8]);
  save("pick-sunrise-stand", s); save("pick-sunrise-sun", inlay()); save("../whole/pick-sunrise", s.add(i).rotate([90, 0, 0]));
  // A 351 pick, 30 x 26 x 1.5 mm at most, point first in every slot.
  const pick = (t) => Manifold.extrude(CrossSection.hull([disc(2, 2, 0), disc(8, 20, 5), disc(8, 20, -5), disc(4, 26, 9), disc(4, 26, -9)]), t).translate([0, 0, -t / 2]).rotate([90, 0, 0]).translate([INNER - 1, 0, BACK + 15]);
  const all = Manifold.union(RAYS.map((a) => pick(1.5).rotate([0, 0, a]).translate([0, LIFT, 0])));
  const c = centre(s), sag = Math.min(...RAYS.map((a) => (R * Math.sin(a * Math.PI / 180) + LIFT)));
  console.log({ sunHits: s.intersect(i).volume(), picksHit: +all.intersect(s).volume().toFixed(2), picksLowest: +all.boundingBox().min[1].toFixed(1), centre: c.map((x) => +x.toFixed(1)), wallBetweenSlotsAtRoot: +(2 * (INNER - SLOT / 2) * Math.sin(12.5 * Math.PI / 180) - SLOT).toFixed(2), wallToSun: INNER - SLOT / 2 - SUN, tipForwardDeg: +(Math.atan((DEEP - c[2]) / c[1]) * 57.3).toFixed(0), sag });
}
