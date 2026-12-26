// Hand grip for a small wireless microphone: a handle and a low cup with a tongue behind it. The transmitter stands in the cup and its own clip grips the tongue, so its buttons, lights and microphone stay free. z up. Both print standing; the cup sits in the handle with a cone and widens at 45 degrees, so nothing hangs.
import { Manifold, box, box2, cyl, poly, smooth, soft } from "./camera.mjs";
import { along, cut, mesh } from "./measure.mjs";
import { build, clear, done, holds, PETG, within } from "./set.mjs";

/**
 * size: maker's width, depth with the clip, height (dji.com). The rest is scaled off the side views in DJI's user manuals, good to about 0.5 mm:
 * body: depth without the clip. tooth: height at which the clip bites. buttons: [behind the front of the clip side, height, half width, half height], from the back of the body and its bottom.
 * tongue, sides, front: heights of the walls of the cup over its floor. notch: how far the tongue may come forward at the sides.
 */
export const MICS = {
  mic2: { size: [30.96, 21.83, 46.06], body: 15.8, tooth: 13.1, buttons: [[7.9, 16, 3.1, 3.1], [7.9, 22.5, 3.1, 3.1]], tongue: 20, sides: 11, front: 11, notch: 3.5 },
  mini: { size: [26.55, 15.96, 26.06], body: 11.5, tooth: 5.5, buttons: [[4.3, 8, 1.7, 2.5], [4.3, 16.6, 1.7, 3.5]], tongue: 10, sides: 4.2, front: 6.5, notch: 1.8 },
};
const PLAY = 0.5, DEPTH = 0.9, TONGUE = [2.4, 1.4], WALL = 2.4, PLUG = 15.6, IN = 18, LONG = 112, FLOOR = 2.4, CONE = 3.2; // ours
/** A square plug on its corner radius, with thin ribs that are pressed flat. */
const plug = (g) => box2(PLUG + 2 * g, PLUG + 2 * g, 2.5 + g);
export function handle() {
  // A slim waist, a rounded foot, a wider top.
  const side = [[0, 0], [13.4, 0], [15.2, 0.9], [16, 2.6], [16, 5]]; for (let i = 0; i <= 24; i++) { const t = i / 24; side.push([15.6 - 2.1 * Math.sin(Math.PI * t) ** 1.5 + 0.4 * (1 - t) + 0.9 * t, 6 + t * (LONG - 14)]); }
  side.push([16.5, LONG - 5], [16.2, LONG - 2], [15, LONG - 0.4], [14, LONG], [0, LONG]);
  let s = Manifold.revolve(poly(side), 192); const flutes = [];
  for (let i = 0; i < 12; i++) flutes.push(Manifold.hull([0, 1].map((k) => Manifold.sphere(1.7, 32).translate([15.2 + 0.2, 0, k ? LONG - 24 : 18]))).rotate([0, 0, i * 30 + 15]));
  s = s.subtract(Manifold.union(flutes)).subtract(plug(0.15).extrude(IN + 1).translate([0, 0, LONG - IN - 0.6])).subtract(Manifold.hull([plug(0.15).extrude(0.01).translate([0, 0, LONG - CONE]), plug(0.15 + CONE + 0.05).extrude(0.01).translate([0, 0, LONG + 0.05])]));
  const ribs = [0, 90, 180, 270].map((a) => Manifold.hull([[0.3, 0], [-0.2, 0], [-0.2, IN - 6], [0.3, IN - 2]].flatMap(([o, z]) => [-1, 1].map((k) => [PLUG / 2 + 0.15 + o, k * (o > 0 ? 0.8 : 0.2), LONG - IN - 0.6 + z]))).rotate([0, 0, a])); return s.add(Manifold.union(ribs));
}
export function cup(id) {
  const { size: [w], body, tongue, sides, front, notch } = MICS[id], iw = w + PLAY, deep = body + DEPTH, ow = iw + 2 * WALL, od = WALL + deep + TONGUE[0], z0 = Math.max(ow, od) / 2 - PLUG / 2 - CONE, out = box2(ow, od, 4.4), z = z0 + FLOOR, back = od / 2 - TONGUE[0], y0 = back - deep / 2;
  let s = Manifold.hull([plug(0).extrude(0.01).translate([0, 0, -CONE]), plug(CONE).extrude(0.01)]).add(Manifold.hull([plug(CONE).extrude(0.01), out.extrude(0.01).translate([0, 0, z0])])).add(soft(out, FLOOR + tongue, { top: 0.6, bottom: 0 }).translate([0, 0, z0 - 0.001])).add(soft(plug(0), IN, { top: 0, bottom: 0.8 }).translate([0, 0, -IN + 0.01]));
  s = s.subtract(box2(iw, deep, 2).extrude(99).translate([0, y0, z]));
  // Seen from the side: the tongue stays high, the rest is low.
  const gone = smooth(poly([[-60, front], [back - deep + 0.01, front], [back - deep + 0.01, sides], [back - notch, sides], [back - notch, tongue], [back - 0.2, tongue + 0.1], [back - 0.2, 90], [-60, 90]]), 0, 1); // y, height over the floor
  s = s.subtract(gone.extrude(120).translate([0, 0, -60]).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, z, 1]));
  // The back of the tongue gets thinner towards its top, for the clip to slide on.
  s = s.subtract(Manifold.hull([[od / 2, 0], [od / 2 + 9, 0], [od / 2 + 9, tongue + 1], [od / 2 - TONGUE[0] + TONGUE[1], tongue + 0.1]].flatMap(([y, q]) => [-60, 60].map((x) => [x, y, z + q]))));
  // Round the mouth a little, so the transmitter finds its way in.
  return s.subtract(Manifold.hull([box2(iw, deep, 2).extrude(0.01).translate([0, y0, z + sides - 0.8]), box2(iw + 1.6, deep - 0.01, 2.4).extrude(0.01).translate([0, y0, z + sides + 0.05])]));
}
if (process.argv[1].endsWith("mic-grip.mjs")) {
  const h = handle();
  for (const [id, m] of Object.entries(MICS)) {
    const [w, d, tall] = m.size, c = cup(id).translate([0, 0, LONG]), top = c.boundingBox().max[2], z = top - m.tongue, od = WALL + m.body + DEPTH + TONGUE[0], back = od / 2 - TONGUE[0];
    build(`mic-grip~${id}`, [{ file: "mic-grip-handle", at: h }, { file: `mic-grip-${id}`, at: c, way: [[0, 0, 26]], rest: 6, snap: 8 }], { whole: false });
    // The finished file from here on. The body stands against the tongue, where its clip pulls it.
    const file = mesh(`mic-grip-${id}`), q = file.boundingBox(), f = file.translate([0, (c.boundingBox().min[1] + c.boundingBox().max[1]) / 2, top - q.max[2]]);
    clear(`${id}: body in the cup, at the tongue`, f, box2(w, m.body, 2).extrude(tall).translate([0, back - m.body / 2 - 0.02, z + 0.02]));
    for (const [y, up, a, b] of m.buttons) { const finger = Manifold.hull([[-a, -b], [a, -b], [a, b], [-a, b]].flatMap(([i, k]) => [-40, 40].map((x) => [x, back - y + i, z + up + k]))); clear(`${id}: button ${up} mm up, both sides`, f, finger); }
    for (const cs of [cut(f, z + m.sides / 2)]) { const [l] = along(cs, 0, back - m.body / 2, 180, 60), [g] = along(cs, 0, back - m.body / 2, 0, 60); within(`${id}: play sideways in the file`, l[0] + g[0] - w, 0.4, 0.7); const [y1] = along(cs, 0, back - m.body / 2, -90, 60), [y2] = along(cs, 0, back - m.body / 2, 90, 60); within(`${id}: play front to back in the file; the clip takes it up`, y1[0] + y2[0] - m.body, 0.7, 1.1); }
    const [t] = along(cut(f, z + m.tooth), 0, back - 1, 90, 30); within(`${id}: tongue where the clip bites`, t[1] - t[0], 1.6, 2.2); within(`${id}: tongue goes on past the bite`, m.tongue - m.tooth, 4, 8); within(`${id}: free height above the tongue`, tall - m.tongue, 12, 40);
    holds(`${id}: tongue, transmitter pushed back with 5 N at its top`, 5 * tall / ((w + PLAY) * TONGUE[0] ** 2 / 6), PETG.pull[1], "MPa", 2.5); holds(`${id}: neck, dropped load of 30 N at the top, between the layers`, 30 * (tall + 6) / (PLUG ** 3 / 6), PETG.pull[1], "MPa", 5);
  }
  build("mic-grip", [{ file: "x", at: h }, { file: "x", at: cup("mic2").translate([0, 0, LONG]) }], { only: true, order: false }); done();
}
