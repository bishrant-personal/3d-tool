// Echo Stand: the speaker at the bottom of the phone plays into a throat that opens like a shell and turns the sound to the front.
// Side view [x to the back, z up], printed lying on its side. The cable takes the same way out.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, pen, smooth } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, poly, slot, whole } from "./stand-kit.mjs";

const W = 84, WALL = 3, DEG = 66, SEAT = [-18, 68], GRAMS = 191, f = frame(SEAT, DEG);
// The throat between its two walls: from the seat down and round to the front, 12 mm high at the seat and 46 mm at the mouth.
const LOW = curve([f.at(1, 1.6), f.at(-10, 1), [-20, 42], [-26, 20], [-44, 8], [-72, 4]], 16), HIGH = curve([f.at(1, GAP - 1.6), f.at(-7, GAP - 1), [-41, 57], [-48, 55], [-58, 53.5], [-76, 55]], 16);
export function parts2d() {
  const n = LOW.length - 1, duct = poly([...LOW, [-90, 3.5], [-90, 56], ...[...HIGH].reverse()]);
  const mid = (k, from) => pen(LOW.map((p, i) => [p[0] + (HIGH[i][0] - p[0]) * k, p[1] + (HIGH[i][1] - p[1]) * k, 0.9 + 0.7 * Math.sin(Math.PI * Math.min(1, Math.max(0, (i / n - from) / (1 - from))))]).slice(Math.round(n * from), n - 1), 32);
  const vanes = mid(1 / 3, 0.62).add(mid(2 / 3, 0.62));
  // The shell round it: a big round back that runs up into the rest for the phone.
  const lip = pen(curve([[...f.at(11, GAP + 3), 2.2], [...f.at(3, GAP + 3.2), 3], [...f.at(-6, GAP + 2.6), 3.2], [-42, 59.5, 3], [-56, 56.8, 2.8], [-74, 58, 2.4]], 12), 48);
  const back = poly(curve([f.at(90, 0), [...f.at(92, -4)], [32, 146], [46, 118], [64, 82], [80, 44], [90, 14], [93, 0]], 14).concat([[-70, 0], [-70, 5], [-44, 9], [-26, 22], [-20, 44], f.at(-8, 0)]));
  const ground = pen([[-72, 2, 2], [90, 0, 4]], 48);
  const body = smooth(back.add(ground).add(lip), 2.5, 0.8, 96).intersect(poly([[-200, 0], [200, 0], [200, 200], [-200, 200]])).subtract(slot(f));
  // Chambers in the back, as in a cut shell: they save material and show how it grew.
  const hollow = poly(curve([[-8, 12], [-14, 40], [-4, 78], [8, 112], [22, 136], [36, 118], [54, 80], [70, 42], [78, 12], [36, 9]], 10));
  const ribs = [[[-30, 60], [70, 34]], [[-16, 92], [66, 70]], [[0, 122], [60, 104]]].map(([a, b]) => pen(curve([[...a, 1.7], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 9, 1.7], [...b, 1.7]], 10), 32));
  const rooms = smooth(hollow.offset(-1.5, "Round", 2, 48).subtract(ribs.reduce((s, r) => s.add(r))), 0, 5, 64);
  return { solid: body.subtract(duct).add(vanes.subtract(slot(f))), closed: smooth(body.add(duct.intersect(poly([[-72, 0], [200, 0], [200, 200], [-72, 200]]))), 2, 0).subtract(slot(f)), rooms };
}
export function stand() {
  const p = parts2d(), side = (cs, w, c = 0.9) => across(prism(cs.simplify(0.01), edge(w, c, c, 1)), w);
  let m = side(p.solid, W, 0.6), wall = side(p.closed, WALL, 0.8);
  m = m.add(wall.translate([0, W / 2 - WALL / 2, 0])).add(wall.translate([0, -W / 2 + WALL / 2, 0]));
  // Two shelves under the corners of the phone; 56 mm between them stay open for port and speakers.
  const shelf = Manifold.cube([5, 14.5, GAP + 3]).translate([-5, 0, -1.5]).transform(f.m); m = m.add(shelf.translate([0, 27, 0])).add(shelf.translate([0, -41.5, 0]));
  return whole(m.subtract(across(p.rooms.extrude(W + 4), W + 4)).subtract(across(slot(f).extrude(200), 200)));
}
export const STAND = () => ({ solid: stand(), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => [["#e58a6e", stand()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) { save("conch-stand", stand().rotate([-90, 0, 0])); save("../whole/conch-stand", facing(stand())); checkStand("conch-stand", STAND()); }
