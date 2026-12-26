// Night Dock: a bedside tray with a place for the phone and a post for a watch charger. Both cables run underneath, out of sight.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, edge, pen, smooth, rect, disc } from "./soft.mjs";
import { across, checkStand, curve, facing, frame, GAP, mouth, poly, slot } from "./stand-kit.mjs";

const DEG = 62, GRAMS = 134, H = 15, SEAT = [9, 33], f = frame(SEAT, DEG), PX = -52; // the phone stands at y = PX, the watch at y = +62
export const PUCK = { d: 28.2, t: 6.4 }; // watch charger: 27.5 to 27.8 mm wide, about 6.2 mm thick
const WY = 62, WX = 22, WZ = 78, LEAN = 72; // middle of the watch charger, and how steep its face is
/** Tray from above: long soft pebble, with a dish in front. */
const plan = smooth(rect(120, 210, 34), 0, 20);
const phoneSide = () => { const s = pen(curve([[...f.at(11, GAP + 3), 2.2], [...f.at(2, GAP + 3), 3.2], [...f.at(-5, GAP - 1), 4], [...f.at(-5, 3), 5], [...f.at(6, -5), 5], [...f.at(34, -4.4), 4.4], [...f.at(58, -3), 3]], 14), 48), leg = pen(curve([[...f.at(30, -5), 4], [41, 30, 5], [48, 8, 8]], 12), 48), front = pen(curve([[...f.at(-5, 6), 5], [5, 20, 6], [7, 8, 9]], 10), 48); return smooth(s.add(leg).add(front), 9, 0.4, 96).subtract(slot(f)).intersect(poly([[-90, H - 2], [90, H - 2], [90, 200], [-90, 200]])); };
/** The post: a leaning stem that grows into a round head round the charger. */
function post() {
  const w = frame([WX, WZ], LEAN), head = Manifold.cylinder(15, 19.5, 19.5, 160).translate([0, 0, -10]), stem = Manifold.hull([rect(26, 30, 12, 64).extrude(0.1).translate([WX + 14, 0, H - 2]), Manifold.cylinder(8, 13, 13, 96).translate([0, 0, -10]).transform(w.m)]);
  const soft = head.intersect(Manifold.hull([Manifold.cylinder(11, 19.5, 19.5, 160).translate([0, 0, -8]), Manifold.cylinder(15, 17, 17, 160).translate([0, 0, -10])]));
  let m = soft.transform(w.m).add(stem);
  // Seat for the charger, a push hole behind it, and a slit for its cable down the back.
  const seat = Manifold.cylinder(20, PUCK.d / 2, PUCK.d / 2, 160).translate([0, 0, 5 - PUCK.t]), push = Manifold.cylinder(30, 7, 7, 64).translate([0, 0, -29]);
  const way = Manifold.hull([Manifold.cube([7, 5, 3.6]).translate([-13, -2.5, 5 - PUCK.t]), Manifold.cube([1, 5, 3.6]).translate([-21, -2.5, 5 - PUCK.t])]);
  m = m.subtract(seat.add(push).add(way).transform(w.m));
  return m.translate([0, WY, 0]);
}
export function stand() {
  let m = prism(plan, edge(H, 1, 4, 10));
  // The dish: for rings, keys and earbuds. The rim stays 5 mm wide.
  const dish = smooth(plan.offset(-6, "Round", 2, 96).intersect(poly([[-70, -200], [-25, -200], [-25, 200], [-70, 200]])), 0, 9);
  m = m.subtract(prism(dish, [...Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI / 2; return [H - 10 + 6 * (1 - Math.cos(a)), 6 * (1 - Math.sin(a))]; }), [H - 1, 0], [H + 0.2, -1.2]]));
  const cradle = across(prism(phoneSide(), edge(66, 0.9, 0.9, 5)), 66).translate([0, PX, 0]);
  m = m.add(cradle).add(post());
  // The plug comes up through the seat; its cable turns into the channel below.
  m = m.subtract(mouth(41, 11, 34).transform(f.m).translate([0, PX, 0]));
  const run = (pts, w) => pen(pts.map(([x, y]) => [x, y, w / 2]), 32), low = f.at(-34, 7)[0];
  const channel = run(curve([[low, PX], [low + 6, PX + 26], [14, 0], [40, 0], [70, 0]], 12), 9).add(run(curve([[38, WY], [40, 30], [44, 10], [70, 0]], 12), 9)).add(disc(9, low, PX, 48)).add(rect(18, 16, 5).translate([36, WY]));
  m = m.subtract(prism(channel, [[-1, -0.6], [0, -0.6], [0.6, 0], [6.4, 0], [9.6, 3.4]]));
  // A slit from the channel up the back of the post, for the watch cable.
  return m.subtract(Manifold.hull([Manifold.cube([7, 5, 1]).translate([33.5, WY - 2.5, 0]), Manifold.cube([7, 5, 1]).translate([33.5, WY - 2.5, 14])]));
}
/** The phone stands off the middle; for the checks the whole dock is moved so the phone is at y = 0. */
export const STAND = () => ({ solid: stand().translate([0, -PX, 0]), seat: SEAT, deg: DEG, grams: GRAMS });
export const assembled = () => { const [top, low] = stand().translate([0, -PX, 0]).splitByPlane([0, 0, 1], H + 0.01); return [["#f1e6cf", top], ["#a9744a", low]]; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const m = stand(); save("night-dock", facing(m)); checkStand("night-dock", STAND()); }
