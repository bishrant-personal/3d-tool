// Crescent Feet: two half moons and a bar. The bar is as long as you like within the plate; the feet hold a tablet or a phone.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, pen, smooth, rect, disc } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, poly, slot, TABLETS } from "./stand-kit.mjs";

const T = 16, DEG = 68, PLAY = 0.2, BAR = { l: 150, h: 26, t: 9 }, SEAT = [-34, 29], f = frame(SEAT, DEG), GRAMS = 87;
export const PHONE = 48;
const BX = 28, BZ = 18; // the bar's middle, seen from the side
/** Foot from the side: a crescent that stands on its back, with the notch in its lower horn. */
export function foot2d() {

  // The crescent is what is left of a disc when a smaller one is taken out towards the front and top.
  const moon = disc(66, 12, 66, 256).subtract(disc(51, 0, 82, 256));
  const seat = pen(curve([[...f.at(13, GAP + 3.4), 2.6], [...f.at(3, GAP + 3.6), 3.6], [...f.at(-5, GAP), 5], [...f.at(-6, 4), 6], [...f.at(2, -7), 7]], 14), 64);
  const rest = pen(curve([[...f.at(0, -6), 6], [...f.at(40, -6), 6], [...f.at(80, -4.6), 4.6], [...f.at(108, -4), 4]], 12), 64);
  const base = poly([[-46, 0], [70, 0], [66, 9], [-40, 9]]);
  return { moon, seat, rest, base };
}
export function foot() {
  const { moon, seat, rest, base } = foot2d();
  let s = smooth(moon.intersect(poly([[f.at(-20, -2)[0], f.at(-20, -2)[1]], [300, -100], [300, 300], f.at(300, -2)])).add(seat).add(rest).add(base), 7, 0, 128).intersect(poly([[-200, 0], [200, 0], [200, 200], [-200, 200]]));
  s = smooth(s, 0, 2, 96).subtract(slot(f));
  const m = prism(s, edge(T, 0.8, 1.2, 5));
  // Pocket for the bar's tenon, open to one side only.
  return m.subtract(prism(rect(BAR.t - 2 + 2 * PLAY, BAR.h - 4 + 2 * PLAY, 0.3).translate([BX - 1, BZ]), [[T - 12.4, 0], [T - 0.6, 0], [T + 0.2, -0.8]]));
}
export function bar(L = BAR.l) {
  const body = prism(rect(L, BAR.h, 1.2), edge(BAR.t, 0.6, 0.6, 1)), tenon = Manifold.hull([Manifold.cube([L + 23, BAR.h - 6, BAR.t - 2], true), Manifold.cube([L + 20, BAR.h - 4, BAR.t - 2], true)]).translate([0, 0, BAR.t / 2 - 1]);
  // Three leaf-shaped windows keep it light.
  const leaf = smooth(disc(26, 0, 17, 128).intersect(disc(26, 0, -17, 128)), 0, 1.4);
  let m = body.add(tenon.intersect(Manifold.cube([400, 100, BAR.t - 2]).translate([-200, -50, 0])));
  m = m.trimByPlane([0, 0, 1], 0); for (const x of L > 100 ? [-46, 0, 46] : [0]) m = m.subtract(prism(leaf.translate([x, 0]), [[-1, 0.6], [0, 0.6], [0.6, 0], [BAR.t - 0.6, 0], [BAR.t, 0.6], [BAR.t + 1, 0.6]]));
  return m;
}
/** Everything in place: feet with their pockets inwards, bar between them. */
export function pieces(L = BAR.l) {
  const y = L / 2, a = foot().mirror([0, 0, 1]).rotate([90, 0, 0]).translate([0, -y - T, 0]), right = foot().rotate([90, 0, 0]).translate([0, y + T, 0]);
  return [a, right, bar(L).rotate([0, 0, 90]).rotate([0, 90, 0]).translate([BX - BAR.t / 2, 0, BZ])];
}
export const STAND = (L = BAR.l) => ({ solid: Manifold.union(pieces(L)), seat: SEAT, deg: DEG, grams: GRAMS, list: L > 100 ? TABLETS : undefined, low: 0.25 });
export const assembled = () => pieces().map((m, i) => [["#e9b93a", "#e9b93a", "#3a3f44"][i], m]);
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const p = pieces(); console.log("overlap", p[0].intersect(p[2]).volume(), p[1].intersect(p[2]).volume(), "bar box", JSON.stringify(p[2].boundingBox())); save("tablet-crescent-foot-right", foot()); save("tablet-crescent-foot-left", foot().mirror([1, 0, 0])); save("tablet-crescent-bar-tablet", bar()); save("tablet-crescent-bar-phone", bar(PHONE)); save("../whole/tablet-crescent", facing(Manifold.union(p))); checkStand("tablet-crescent", STAND()); checkStand("tablet-crescent phone bar", STAND(PHONE)); checkStand("tablet-crescent mini on phone bar", { ...STAND(PHONE), list: TABLETS.slice(0, 1) }); }
