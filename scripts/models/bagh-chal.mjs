// Bagh Chal: the old board game from Nepal, tigers against goats, as a flat box. The board is the lid and all 24 pieces wait inside in the same grid.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { curve, poly } from "./house.mjs";
import { disc, pen, prism, rect, smooth } from "./soft.mjs";
import { build, clear, done, stops, within } from "./set.mjs";

export const D = { p: 28, side: 146, wall: 2.6, floor: 2, deep: 11.4, lid: 3.4, plug: 4.4, play: 0.2, t: 6 };
const d = D, N = [-2, -1, 0, 1, 2], spots = N.flatMap((x) => N.map((y) => [x * d.p, y * d.p])), plan = (g = 0) => rect(d.side - 2 * g, d.side - 2 * g, 13 - Math.min(g, 9));
const H = d.floor + d.deep, inside = d.wall + d.play;
/** The board: lines cut in, a shallow dish on every point, and a foot below that goes into the box. */
export function board() {
  // It leans out at 45 degrees below, so it prints with its lines up.
  const z = d.lid, top = prism(plan(), [[0, 0], [z - 1.2, 0], [z - 0.35, 0.35], [z, 1.2]]), plug = prism(plan(), [[-d.plug, inside + 0.7], [-d.plug + 0.7, inside], [-d.wall, inside], [0.01, d.play]]);
  const line = (a, b) => pen([[...a, 0.8], [...b, 0.8]], 24), E = 2 * d.p, L = [...N.flatMap((i) => [line([i * d.p, -E], [i * d.p, E]), line([-E, i * d.p], [E, i * d.p])]), line([-E, -E], [E, E]), line([-E, E], [E, -E]), line([-E, 0], [0, E]), line([0, E], [E, 0]), line([E, 0], [0, -E]), line([0, -E], [-E, 0])];
  const dish = Manifold.revolve(poly([[0, z - 1.4], [10.6, z - 1.4], [11.4, z - 0.6], [12, z + 0.01], [12, z + 1], [0, z + 1]]), 96);
  // The first and third step of a frame round the field.
  const frame = rect(d.side - 9, d.side - 9, 9).subtract(rect(d.side - 11, d.side - 11, 8)); let m = top.add(plug).subtract(CrossSection.union(L).extrude(3).translate([0, 0, z - 0.8])).subtract(frame.extrude(3).translate([0, 0, z - 0.5])).subtract(Manifold.union(spots.map(([x, y]) => dish.translate([x, y, 0]))));
  for (let k = 0; k < 4; k++) m = m.add(rib(0.22).rotate([0, 0, k * 90])); return m.translate([0, 0, H]);
}
/** A soft ridge on the foot, and the groove for it in the box. */
const rib = (more) => { const y = d.side / 2 - inside; return Manifold.hull([[-17, 0.02], [-13, 0.42 + more], [13, 0.42 + more], [17, 0.05]].flatMap(([x, r]) => [[x, y - 0.4, -3.35 - r * 1.2 - 0.3], [x, y + r, -3.35], [x, y - 0.4, -3.35 + r * 1.2 + 0.3]])); };
export function box() {
  let m = prism(plan(), [[0, 1.2], [0.35, 0.35], [1.2, 0], [H, 0]]).subtract(prism(plan(), [[0, d.wall + 1.5], [1.5, d.wall], [d.deep - d.wall, d.wall], [d.deep, 0.02], [d.deep + 1, 0.02]]).translate([0, 0, d.floor]));
  // Rings stand on the floor and keep the pieces apart. The one in the middle stays empty.
  const wells = spots.map(([x, y], i) => { const r = x || y ? 11.9 : 5; return Manifold.revolve(poly([[r, 0], [r + 1.3, 0], [r + 1.3, 2.6], [r + 0.9, 3], [r + 0.4, 3], [r, 2.6]]), 96).translate([x, y, d.floor - 0.01]); });
  m = m.add(Manifold.union(wells)); for (let k = 0; k < 4; k++) m = m.subtract(rib(0.62).translate([0, 0, H]).rotate([0, 0, k * 90]));
  // A thumb notch at the front to lift the board.
  return m.subtract(Manifold.sphere(13, 96).translate([0, -d.side / 2 - 11.4, H + 1]));
}
/** The pieces are heads seen from the front, with soft edges and the face cut in. */
const head = (cs, face) => prism(cs, [[0, 0.5], [0.5, 0], [d.t - 1.3, 0], [d.t - 0.4, 0.4], [d.t, 1.2]]).subtract(face.extrude(3).translate([0, 0, d.t - 0.9])), two = (f) => f(1).add(f(-1));
export function goat() {
  const horn = two((s) => pen(curve([[s * 1.9, 3, 1.9], [s * 3.4, 6, 1.7], [s * 5.9, 7.2, 1.1]], 14), 48)), ear = two((s) => pen(curve([[s * 3, 2, 1.5], [s * 5.4, 0.9, 1.6], [s * 7, -0.9, 0.9]], 12), 48)), nose = CrossSection.hull([disc(4.1, 0, 2, 96), disc(2.5, 0, -5, 96)]);
  const k = 0.93; return head(smooth(nose.add(horn).add(ear), 0.7, 0.4).scale(k), two((s) => disc(0.62, s * 2, 1.6, 32)).add(two((s) => pen(curve([[0, -5.6, 0.32], [s * 0.7, -5, 0.32], [s * 1.2, -4.2, 0.32]], 8), 16))).scale(k));
}
export function tiger() {
  const ear = two((s) => disc(3.1, s * 6, 6.1, 96)), face = CrossSection.hull([disc(6.6, -2.2, 0.8, 128), disc(6.6, 2.2, 0.8, 128), disc(5.2, 0, -3.6, 128)]), bar = (a, b, r = 0.45) => pen(curve([[...a, r * 0.6], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.25, r * 1.3], [...b, r * 0.6]], 8), 20);
  const cut = CrossSection.union([bar([0, 6.8], [0, 3.6], 0.5), two((s) => bar([s * 2.2, 6.6], [s * 1.8, 4.2])), two((s) => bar([s * 8.6, 1], [s * 5.8, 0.4])), two((s) => bar([s * 8.2, -1.6], [s * 5.6, -1.5])), two((s) => disc(0.85, s * 3, 1.5, 40)), CrossSection.hull([disc(0.5, -1.2, -2, 24), disc(0.5, 1.2, -2, 24), disc(0.45, 0, -3.1, 24)]), two((s) => pen(curve([[0, -3.4, 0.36], [s * 0.6, -5, 0.36], [s * 2.2, -5.2, 0.36]], 10), 20)), two((s) => disc(1.3, s * 6.2, 6.5, 40))]);
  return head(smooth(ear.add(face), 0.8, 0).scale(0.88), cut.scale(0.88));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const b = box(), t = board(), g = goat(), T = tiger(), corner = ([x, y]) => Math.abs(x) + Math.abs(y) === 4 * d.p, at = spots.filter(([x, y]) => x || y), big = at.filter(corner), small = at.filter((s) => !corner(s)), z = d.floor + 0.02;
  build("bagh-chal", [{ file: "bagh-chal-box", at: b }, ...big.map((s) => ({ file: "bagh-chal-tiger", at: T.translate([...s, z]) })), ...small.map((s) => ({ file: "bagh-chal-goat", at: g.translate([...s, z]) })), { file: "bagh-chal-board", at: t, snap: 60, way: [[0, 0, 40]] }]);
  within("tigers and goats", big.length * 100 + small.length, 420, 420, ""); within("room above the tallest piece", H - d.plug - z - T.boundingBox().max[2], 0.2, 4); const reach = (m) => { const p = m.getMesh().vertProperties; let r = 0; for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i], p[i + 1])); return r; }; within("room round a tiger in its ring", 11.9 - reach(T), 0.5, 3);
  within("a piece in its dish, room", 10.6 - reach(T), 0.2, 4); clear("board and box, closed", b, t); stops("the ridges hold the board", b, t, [0, 0, 1.2], 1); within("room round a goat in its dish", 10.6 - reach(g), 0.5, 4); done();
}
