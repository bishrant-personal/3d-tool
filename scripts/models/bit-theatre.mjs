// Bit Theatre: an old theatre with 44 seats for screwdriver bits. Every row looks over the one in front of it.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { smooth } from "./soft.mjs";

export const B = { af: 6.75, deep: 11, rows: [[27, 13, 6], [41.5, 23, 9], [56, 33, 13], [70.5, 43, 16]], tread: 14.5 };
export function theatre() {
  // Half a turned solid: stage, four rows, outer wall.
  const first = B.rows[0][0] - B.tread / 2, pts = [[0, 0], [B.rows[3][0] + B.tread / 2, 0], [B.rows[3][0] + B.tread / 2, B.rows[3][1]], ...B.rows.slice().reverse().flatMap(([r, h]) => [[r - B.tread / 2, h], [r - B.tread / 2, h - 10]]), [first, 4], [0, 4]];
  const cs = smooth(new CrossSection([pts], "Positive").add(new CrossSection([[[-10, 0], [5, 0], [5, 4], [-10, 4]]], "Positive")), 0.8, 0.9, 48).intersect(CrossSection.square([200, 100]));
  let m = Manifold.revolve(cs, 256).trimByPlane([0, -1, 0], -12).rotate([0, 0, 0]);
  const hole = Manifold.cylinder(B.deep + 1, B.af / Math.sqrt(3), B.af / Math.sqrt(3), 6).add(Manifold.cylinder(1, B.af / Math.sqrt(3), B.af / Math.sqrt(3) + 1, 6).translate([0, 0, B.deep - 0.8]));
  const cuts = []; let n = 0;
  B.rows.forEach(([r, h, k]) => { const a0 = 180, a1 = 360, pad = Math.asin(1 / r) * 180 / Math.PI + (r < 30 ? 6 : 2); for (let i = 0; i < k; i++) { const a = a0 - 0 + pad + (a1 - a0 - 2 * pad) * i / (k - 1); cuts.push(hole.rotate([0, 0, 30]).translate([r, 0, h - B.deep]).rotate([0, 0, a])); n++; } });
  // Blind arches round the outer wall, one storey above the other, and three doors in the front.
  const R = B.rows[3][0] + B.tread / 2, arch = (w, h) => CrossSection.square([w, h - w / 2]).translate([-w / 2, 0]).add(CrossSection.circle(w / 2, 48).translate([0, h - w / 2]));
  const niche = (w, h, z) => arch(w, h).extrude(10).rotate([90, 0, 90]).translate([R - 1.6, 0, z]);
  for (let i = 0; i < 15; i++) { const a = 180 + 12 * (i + 0.5); cuts.push(niche(9, 15, 4).rotate([0, 0, a]), niche(9, 13, 23.5).rotate([0, 0, a])); }
  for (const x of [-62, 62]) cuts.push(arch(11, 22).extrude(4).rotate([90, 0, 0]).translate([x, 14, 4])); 
  m = m.subtract(Manifold.union(cuts)); m.seats = n; return m;
}
const BIT = () => Manifold.cylinder(25, 6.35 / Math.sqrt(3), 6.35 / Math.sqrt(3), 6);
export const assembled = () => [["#dec9a6", theatre()], ...[0, 3, 5].map((i) => ["#9aa0a6", BIT().rotate([0, 0, 30]).translate([B.rows[3][0], 0, B.rows[3][1] - B.deep + 0.05]).rotate([0, 0, 182 + 176 * i / 15])])];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const m = theatre(); console.log("seats", m.seats, "wall between bits", (Math.PI * B.rows[0][0] / 6.4 - B.af * 1.155).toFixed(1)); save("bit-theatre", m); }
