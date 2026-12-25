// Drumstick quiver: four wells in an arc round the tube of a drum stand, with a slanted top like a pan flute. z is up, the stand tube is at 0, 0, the sticks are in front of it at -y.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, save } from "./kit.mjs";
import { box, disc, slab, soft } from "./music.mjs";

export const WELL = 19.5, WALL = 3.4, FLOOR = 3, RING = 53, MID = 22, STEP = 25, APEX = -11, SLOT = 23;
const RAD = Math.PI / 180, spots = [-1.5, -0.5, 0.5, 1.5].map((k) => [RING * Math.sin(k * STEP * RAD), MID - RING * Math.cos(k * STEP * RAD)]);
export const top = (x) => 92 + 20 * x / 48;
export function quiver() {
  const outer = CrossSection.union([...spots.map(([x, y]) => disc(WELL / 2 + WALL, x, y)), box(-21, -24, 21, 5), CrossSection.hull([disc(8, spots[0][0], spots[0][1]), disc(8, 0, -14), disc(8, spots[3][0], spots[3][1])])]);
  // The V holds any round tube in line; its two horns end in round tips.
  const vee = new CrossSection([[0, APEX], [30, APEX + 30], [-30, APEX + 30]]);
  const plan = soft(outer.subtract(vee), 3, 2.6), wells = CrossSection.union(spots.map(([x, y]) => disc(WELL / 2, x, y)));
  let s = slab(plan.subtract(wells), 92, { low: 0.8, high: 1.6, top });
  s = s.add(Manifold.extrude(CrossSection.union(spots.map(([x, y]) => disc(WELL / 2 + 1, x, y))), FLOOR));
  // Curved ways for two straps, 20 mm wide, that go round the tube.
  const way = Manifold.extrude(disc(27.6, 0, 10, 192).subtract(disc(24, 0, 10, 192)).subtract(box(-60, 10, 60, 60)), SLOT);
  for (const z of [11, 47]) s = s.subtract(way.translate([0, 0, z]));
  return s.simplify(0.015);
}
export const stick = (i, d = 16) => Manifold.cylinder(406, d / 2, d / 2, 64).translate([...spots[i], FLOOR + 0.05]);
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const s = quiver(); save("drumstick-quiver", s);
  const flat = s.slice(30);
  console.log({ sticksHit: [0, 1, 2, 3].map((i) => +s.intersect(stick(i)).volume().toFixed(2)), tubes: [19.1, 22.2, 25.4, 28.6, 32].map((d) => { const y = APEX + d / 2 * Math.SQRT2; return [d, +flat.intersect(disc(d / 2 - 0.05, 0, y)).area().toFixed(2)]; }), wallsAroundStrap: { toWell: +(Math.hypot(spots[1][0], spots[1][1] - 10) - WELL / 2 - 27.6).toFixed(1), toGroove: +(APEX - (10 - 24)).toFixed(1) }, wellDepth: spots.map(([x]) => +(top(x) - FLOOR).toFixed(0)), lean_deg: +(Math.atan((WELL - 14.4) / 85) * 57.3).toFixed(1) });
}
