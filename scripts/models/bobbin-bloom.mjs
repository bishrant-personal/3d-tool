// Bobbin Bloom: a flower whose petals hold twenty sewing machine bobbins, two on each peg, with a cup for pins and clips in the middle.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, edge, smooth, disc } from "./soft.mjs";

export const F = { n: 10, at: 45, petal: 13.4, peg: 2.7, tall: 23, bobbin: [21, 12] };
export function bloom() {
  const turn = (i) => 360 / F.n * i, plan = smooth(Array.from({ length: F.n }, (_, i) => CrossSection.hull([disc(F.petal, F.at, 0, 128), disc(6, 12, 0)]).rotate(turn(i))).reduce((a, b) => a.add(b)), 1.6, 0);
  let m = prism(plan, edge(5.5, 0.7, 2, 8));
  // Each petal is a shallow dish, so a bobbin can't slide off sideways.
  const dish = Manifold.revolve(new CrossSection([[[0, 4.1], [10.9, 4.1], [11.5, 4.7], [12.6, 6], [0, 6]]]), 128), peg = Manifold.revolve(new CrossSection([[[0, 3], [F.peg, 3], [F.peg, 4.1 + F.tall - 2.4], [F.peg * 0.8, 4.1 + F.tall - 0.7], [F.peg * 0.4, 4.1 + F.tall], [0, 4.1 + F.tall]]]), 64);
  for (let i = 0; i < F.n; i++) m = m.subtract(dish.translate([F.at, 0, 0]).rotate([0, 0, turn(i)]));
  for (let i = 0; i < F.n; i++) m = m.add(peg.translate([F.at, 0, 0]).rotate([0, 0, turn(i)]));
  // The heart: a round cup with a ring of small ribs, as on a daisy.
  const cup = Manifold.revolve(new CrossSection([[[0, 0], [29, 0], [29, 5.4], [30.4, 14], [29.6, 23.2], [28.6, 24], [27.6, 23.2], [27.2, 12], [24.5, 6], [21, 3.6], [0, 3.2]]]), 192);
  const rib = Manifold.hull([Manifold.sphere(1.1, 24).translate([29.4, 0, 8]), Manifold.sphere(1.1, 24).translate([30, 0, 21])]); m = m.subtract(Manifold.cylinder(30, 27, 27, 128).translate([0, 0, 3.2])).add(cup);
  for (let i = 0; i < 40; i++) m = m.add(rib.rotate([0, 0, 9 * i])); return m;
}
const spool = () => Manifold.cylinder(F.bobbin[1], F.bobbin[0] / 2, F.bobbin[0] / 2, 96).subtract(Manifold.cylinder(20, 3, 3, 48).translate([0, 0, -1]));
export const assembled = () => [["#e58aae", bloom()], ...[["#1e8c98", 1, 0], ["#f4c81e", 2, 0], ["#c8312e", 2, 1], ["#6e43a6", 5, 0], ["#2f6fc4", 8, 0], ["#3e9a56", 9, 0]].map(([c, i, k]) => [c, spool().translate([F.at, 0, 4.15 + k * 12.05]).rotate([0, 0, 36 * i])])];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const m = bloom(), s = Array.from({ length: F.n }, (_, i) => spool().translate([F.at, 0, 4.15]).rotate([0, 0, 36 * i])); save("bobbin-bloom", m); console.log("bobbins in flower", s.reduce((a, x) => a + x.intersect(m).volume(), 0).toFixed(3), "gap between bobbins", s[0].minGap(s[1], 20).toFixed(2)); }
