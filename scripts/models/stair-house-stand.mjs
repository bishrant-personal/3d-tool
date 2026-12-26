// Stair House: a small building with arches. The phone stands on the terrace and leans on the edge of the wall; the cable goes through the gate below.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { across, checkStand, facing, frame, GAP, poly, slot } from "./stand-kit.mjs";

const DEG = 67, SEAT = [-20, 37], GRAMS = 93, f = frame(SEAT, DEG), TOP = f.at(87, 0), LOW = f.at(56, 0), W = 76;
const block = (x0, x1, y0, y1, z0, z1, c = 0.8) => Manifold.hull([Manifold.cube([x1 - x0, y1 - y0 - 2 * c, z1 - z0 - c]).translate([x0, y0 + c, z0]), Manifold.cube([x1 - x0 - 2 * c, y1 - y0, z1 - z0 - c]).translate([x0 + c, y0, z0]), Manifold.cube([x1 - x0 - 2 * c, y1 - y0 - 2 * c, z1 - z0]).translate([x0 + c, y0 + c, z0])]);
/** A round-topped opening through the wall in x, or in y. */
const arch = (w, h, n = 96) => CrossSection.square([w, h - w / 2]).translate([-w / 2, 0]).add(CrossSection.circle(w / 2, n).translate([0, h - w / 2]));
const through = (cs, y, z, x0, x1) => cs.extrude(x1 - x0).rotate([90, 0, 90]).translate([x0, y, z]), sideways = (cs, x, z) => cs.extrude(200).rotate([90, 0, 0]).translate([x, 100, z]);
export function stand() {
  const B = TOP[0] + 15, parts = [], cuts = [];
  // Wall with a lower wing on each side.
  parts.push(block(TOP[0], B, -25, 25, 0, TOP[1]), block(LOW[0], B, -W / 2, W / 2, 0, LOW[1]));
  // Terrace with a parapet.
  const front = f.at(9, GAP + 5)[0]; parts.push(block(front, TOP[0] + 5, -W / 2, W / 2, 0, SEAT[1] + 5), block(front, front + 9, -W / 2, W / 2, 0, SEAT[1] + 17, 1));
  // Stairs: up to the terrace on the left, and a long flight behind that holds the wall.
  const N = 9; for (let i = 0; i < N; i++) parts.push(block(front - 5.2 * (N - i) + 0.01, front + 6, 15, W / 2, 0, (SEAT[1] + 5) * (i + 1) / (N + 1), 0.4));
  const M = 13, rise = 92 / M; for (let i = 0; i < M; i++) parts.push(block(B - 4, B + 3 + 4.6 * (M - i), -15, 15, 0, rise * (i + 1), 0.4));
  let m = Manifold.union(parts);
  cuts.push(through(arch(24, 33), 0, 0, front - 5, TOP[0] + 1)); // the gate
  for (const y of [-14.5, 14.5]) cuts.push(through(arch(11, 34), y, 78, TOP[0] - 5, B + 5)); cuts.push(through(arch(11, 26), 0, 96, TOP[0] - 5, B + 5).translate([0, 0, -10]));
  for (const y of [-32, 32]) cuts.push(through(arch(6.5, 22), y, 56, LOW[0] - 5, B + 5));
  cuts.push(sideways(arch(17, 36), B + 17, 0), sideways(arch(11, 22), B + 37, 0));
  m = m.subtract(Manifold.union(cuts));
  // Room for the phone: its seat leans back, so it slides against the wall by itself. The plug needs the middle.
  return m.subtract(Manifold.cube([24, 24, 30]).translate([front + 9, -12, 16])).subtract(across(slot(f).extrude(200), 200)).subtract(Manifold.cube([40, 15, 11]).translate([-37, -7.5, 1.5]).add(Manifold.cube([8, 40, 11.6]).translate([-5, -20, 1.5])).transform(f.m)).subtract(Manifold.cube([24, 40, 30]).translate([front - 1, -20, SEAT[1] + 5]));
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#c4623f", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("stair-house-stand", facing(stand())); checkStand("stair-house-stand", STAND()); }
