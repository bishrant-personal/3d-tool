// Halo Drone: a guarded 3 inch quadcopter that carries a thumb size action camera. Hobby and camera use only.
// node scripts/models/halo-drone.mjs                 writes the printed parts to models/ready
// node scripts/models/halo-drone.mjs check <folder>  also proves the fit against dummies of the bought parts, prints weight, flight, strength, heat and camera view, and writes assembled STLs to <folder>. PACK=49 for the small battery.
//
// BOUGHT PARTS (mm, g)                                                    where the number comes from
// motor   1404 KV2900: 17.9 wide, 16.6 tall, 9.34 g with wires,           ligpower.com/product/f1404-fpv-motor.html
//         thrust table with a 3028 propeller at 16.8 V. Holes are not on the page, so the seat has slots for M2 on 9 to 12.7 mm circles
//         Body without shaft 11, taken as total less a 5 to 6 mm shaft
// prop    3028, 3 blades: 76.2 wide, hub 5.5, 1.49 g                      getfpv.com (Gemfan WinDancer 3028)
// board   all-in-one, 33 x 33, holes 25.5 x 25.5, 6.1 g                   pyrodrone.com (TuneRC Poly F405), size and 8 mm height from oscarliang.com/speedybee-f405-aio-fc
// video   28 x 28, M3 holes 20 x 20, 5.6 g                                oscarliang.com/speedybee-tx800
// camera  micro, 19 wide, M2 side holes, 4.6 g                            getfpv.com (RunCam Sparrow, 19 x 19 x 17)
// action  RunCam Thumb Pro: 55 x 26 x 21, 16.5 g, needs 5 V               oscarliang.com/runcam-thumb-pro-camera
// battery 4S 650: 61 x 31 x 25, 82 g, or 4S 450 long: 62.3 x 26.7 x 17, 49 g   racedayquads.com, genstattu.com (Tattu)
// CHOSEN HERE, not from a sheet: every size of the frame, motors 92 x 104 mm apart, 1.5 mm between propeller and guard, 20 degree shelf.
import { CrossSection, Manifold, loft, save } from "./kit.mjs";
import { arm as beam, balance, box, cyl, D, disc, each, fits, fromTable, G, middle, PETG, rect, soft, upright, write } from "./drone-kit.mjs";
import { resolve } from "node:path";
const { union, hull } = Manifold;

const MX = 46, MY = 52, R = Math.hypot(MX, MY), TURN = Math.atan2(MY, MX) / D, PROP = { d: 76.2, hub: 5.5, g: 1.49 }, MOTOR = { d: 17.9, body: 11, tall: 16.6, g: 9.34 };
const four = [TURN, 180 - TURN, 180 + TURN, 360 - TURN], turn = (s, a) => s.rotate([0, 0, a]), spots = [[MX, MY], [-MX, MY], [-MX, -MY], [MX, -MY]];
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const HIGH = 12, PAD = { r: 9.5, h: 4 }, WIDE = 11, FLOOR = 3, HUB = 1.2, SEAT = PAD.h + HUB, ROTOR = SEAT + MOTOR.body, PILOT = 0.85, M2 = 1.15;
const RING = { r: 39.6, wall: 0.84, top: 20.5, lip: 3.6 }, UNDER = 31.6, TOP = 34, HALF = 19.6, WALL = 1.6, CAM = { y: 52, z: 38 };
/** The maker's test of this motor with a 3028 propeller at 16.8 V: g, A, rpm, W. From 50 to 100 percent throttle. */
const TABLE = [[101.1, 1.49, 18626, 25], [133.9, 2.16, 21386, 36.2], [170.6, 3, 24257, 50.3], [209.3, 3.93, 26608, 65.9], [253.1, 5.1, 29113, 85.4], [295, 6.38, 31327, 106.7]];

/** One arm along +x from the middle, flat on the plate. */
const oneArm = (() => {
  const w0 = WIDE / 2, w1 = 4.7, q = 9, d = Math.sqrt((PAD.r + q) ** 2 - (w1 + q) ** 2), from = R - d, to = from + q * d / (PAD.r + q), rows = [];
  for (let x = 0; x < to; x += 0.7) {
    const f = Math.max(0, x - from), w = w0 + (w1 - w0) * ease((x - 26) / 22) + (f ? q - Math.sqrt(q * q - f * f) : 0), h = PAD.h + (HIGH - PAD.h) * (1 - Math.max(0, Math.min(1, (x - 26) / (R - 11.5 - 26))) ** 3.2) ** 1.1, r = Math.min(2.4, (h - 1) * 0.45, w * 0.6), b = 0.5, p = [];
    const arc = (cx, cz, k, a0, n) => { for (let i = 0; i <= n; i++) { const a = (a0 + i / n * 90) * D; p.push([x, cx + k * Math.cos(a), cz + k * Math.sin(a)]); } };
    arc(w - b, b, b, -90, 3); arc(w - r, h - r, r, 0, 10); arc(-w + r, h - r, r, 90, 10); arc(-w + b, b, b, 180, 3); rows.push(p);
  }
  return loft(rows).add(new CrossSection([[[0, 0], [PAD.r - 0.5, 0], [PAD.r, 0.5], [PAD.r, PAD.h - 0.4], [PAD.r - 0.4, PAD.h], [0, PAD.h]]]).revolve(96).translate([R, 0, 0]));
})();
// Slots, so motors with holes on circles from 9 to 12.7 mm fit. The screw heads sit in the pad.
const mount = (a, z0, z1, q) => turn(CrossSection.hull([disc(q, 4.5, 0, 32), disc(q, 6.35, 0, 32)]).extrude(z1 - z0).translate([0, 0, z0]), a);
const LEGS = [1, -1].flatMap((x) => [1, -1].map((y) => [x * 20.2, y * 7.4])), BOARD = [1, -1].flatMap((x) => [1, -1].map((y) => [x * 12.75, y * 12.75]));
/** The cross with the four arms. */
export const frame = (() => {
  const lanes = CrossSection.union(four.map((a) => rect(0, 40, -WIDE / 2, WIDE / 2).rotate(a))), plate = soft(lanes.add(rect(-23.4, 23.4, -10.9, 10.9)), 6, 2).intersect(rect(-24, 24, -27, 27));
  const holes = [0, 90, 180, 270].map((k) => k + 45), light = soft(plate.offset(-2.6, "Round", 2, 32).subtract(CrossSection.union(four.map((a) => rect(0, 60, -WIDE / 2 - 0.2, WIDE / 2 + 0.2).rotate(a)))).subtract(CrossSection.union(LEGS.map(([x, y]) => disc(4.2, x, y)))), 0, 1);
  return union([plate.extrude(FLOOR - 0.5).translate([0, 0, 0.5]), plate.offset(-0.4, "Round", 2, 32).extrude(0.5), ...four.map((a) => turn(oneArm, a)), ...BOARD.map(([x, y]) => cyl(3.6, HIGH - 3, HIGH + 2, 48, 2.7).translate([x, y, 0]))]).subtract(union([
    light.extrude(20).translate([0, 0, -5]), ...LEGS.map(([x, y]) => cyl(M2, -1, 9, 32).translate([x, y, 0])), ...BOARD.map(([x, y]) => cyl(PILOT, 5.5, 20, 24).translate([x, y, 0])),
    ...four.map((a) => turn(union([cyl(3.2, -1, 9, 48), ...holes.flatMap((k) => [mount(k, -1, 9, M2), mount(k, -1, 1.6, 2.15)])]).translate([R, 0, 0]), a))]));
})();

/** One round guard around its motor, the arm coming in from +x. All four are the same. */
export const guard = (() => {
  const { r, wall, top, lip } = RING, z = PAD.h, out = [[r, z], [r + wall, z]], inn = [];
  for (let i = 0; i <= 14; i++) { const a = i / 14 * 48 * D; out.push([r + wall + (lip - wall) * (1 - Math.cos(a)), top + (lip - wall) * Math.sin(a)]); inn.push([r + lip * (1 - Math.cos(a)), top + lip * Math.sin(a)]); }
  const ring = new CrossSection([[...out, ...inn.reverse()]]).revolve(240);
  // Windows with tops at 45 degrees, so they print without support.
  const window = (a, w, z0, z1) => turn(upright([[-w / 2, z0], [w / 2, z0], [w / 2, z1 - w / 2], [0.6, z1 - 0.6], [-0.6, z1 - 0.6], [-w / 2, z1 - w / 2]], 20, 0.5).rotate([0, 0, 90]).translate([r, 0, 0]), a);
  // The spokes sweep like the propeller, and meet the ring under a solid stretch of wall.
  const spoke = (a) => { const rows = []; for (let i = 0; i <= 26; i++) { const t = i / 26, q = 8.2 + (r + 0.4 - 8.2) * t, b = 26 * D * t ** 1.4, w = 1.5 - 0.35 * t, h = q < 10.4 ? HUB : HUB + 2.9 * ease((q - 10.4) / 4), c = [q * Math.cos(b), q * Math.sin(b)], n = [-Math.sin(b + 0.35 * t), Math.cos(b + 0.35 * t)]; rows.push([[-w, 0], [w, 0], [w, h - 0.5], [w - 0.5, h], [0.5 - w, h], [-w, h - 0.5]].map(([s, u]) => [c[0] + n[0] * s, c[1] + n[1] * s, z + u])); } return turn(loft(rows), a); };
  const hub = disc(PAD.r, 0, 0, 96).subtract(rect(5, 20, -3.6, 3.6)).extrude(HUB).translate([0, 0, z]);
  const gate = upright([[-6.1, 0], [6.1, 0], [6.1, HIGH + 1], [1.4, HIGH + 5.7], [-1.4, HIGH + 5.7], [-6.1, HIGH + 1]], 20).rotate([0, 0, 90]).translate([r, 0, 0]);
  const windows = Array.from({ length: 24 }, (_, i) => i * 15 + 7.5).filter((a) => Math.min(a, 360 - a) > 14 && [70 + 26, 154 + 26, 238 + 26].every((s) => Math.abs(a - s) > 6)).map((a) => window(a, 6.8, z + 3, top - 3));
  return union([ring.subtract(union([gate, ...windows])), hub, ...[70, 154, 238].map(spoke)]).subtract(union([cyl(3.2, 0, 20, 48), ...[45, 135, 225, 315].map((k) => mount(k, 0, 20, M2))]));
})();

/** The spine: battery on top, video sender below it, two legs down to the cross. It prints upside down. */
const shape = soft(rect(-HALF, HALF, -18.9, 18.9).add(rect(-9.5, 9.5, -44, 41)), 3.4, 6);
export const spine = (() => {
  const roof = TOP - UNDER, edge = union([0.35, 0.7, 1.05].map((t) => shape.offset(-t, "Round", 2, 48).extrude(0.36).translate([0, 0, TOP - 1.4 + t]))), body = shape.extrude(TOP - 1.05 - 15).translate([0, 0, 15]).add(edge);
  // The lower edge runs up in a curve from the middle to both ends.
  const low = (y) => 20.5 + 6 * ease((Math.abs(y) - 13) / 12), pts = []; for (let y = -46; y <= 42; y += 1) pts.push([y, low(y)]);
  const below = upright([[-46, 0], ...[[42, 0]], ...pts.reverse()], 60).rotate([0, 0, 90]);
  const hollow = shape.offset(-WALL, "Round", 2, 48).extrude(UNDER).subtract(union([1, -1].map((s) => box(s > 0 ? 5.6 : -10, s > 0 ? 10 : -5.6, 20.5, 40, 0, 40))));
  // Each leg starts as the wall and grows outwards to the two screws.
  const leg = (s) => { const at = (z, x0, x1, w) => soft(rect(Math.min(s * x0, s * x1), Math.max(s * x0, s * x1), -w, w), 0, 0.75).extrude(0.02).translate([0, 0, z]); return union([hull([at(FLOOR, 17.7, 22.9, 10.2), at(FLOOR + 5, 17.7, 22.9, 10.2), at(13.5, 18, 21, 10.6)]), hull([at(13.5, 18, 21, 10.6), at(22, 18, HALF, 11.6)])]).subtract(upright([[-4, FLOOR - 1], [4, FLOOR - 1], [4, FLOOR + 0.1], [3.2, 12.5], [0.7, 15], [-0.7, 15], [-3.2, 12.5], [-4, FLOOR + 0.1]], 60).rotate([0, 0, 90])); };
  const slot = (x, y, l, w) => soft(rect(x - w / 2, x + w / 2, y - l / 2, y + l / 2), 0, w / 2 - 0.05).extrude(20).translate([0, 0, UNDER - 5]);
  const screws = [1, -1].flatMap((x) => [1, -1].map((y) => union([cyl(1.7, UNDER - 3, 50, 32), cyl(3.2, TOP - 1.75, 50, 48)]).translate([x * 10, y * 10, 0])));
  return body.subtract(below).subtract(hollow).add(union([leg(1), leg(-1), ...[10, -10].flatMap((x) => [10, -10].map((y) => cyl(3.8, UNDER - 1, UNDER + 0.5, 48, 5).translate([x, y, 0])))])).subtract(union([...LEGS.map(([x, y]) => cyl(PILOT, 0, FLOOR + 7, 24).translate([x, y, 0])), ...screws, ...[1, -1].map((s) => slot(s * 14.6, -8, 13, 3)), slot(0, -31, 10, 8), slot(0, 0, 9, 9), slot(0, 22, 9, 6),
    ...[26.6, 36.2].map((y) => cyl(PILOT, -20, 20, 24).rotate([0, 90, 0]).translate([0, y, 30.6]))]));
})();

/** The nose: small camera between the cheeks, shelf for an action camera above it. It prints standing on its shelf. */
const SHELF = { y: 41, z: 55.2, tilt: 20, half: 18, t: 2.4 };
const onShelf = (s) => s.rotate([SHELF.tilt, 0, 0]).translate([0, SHELF.y, SHELF.z]);
export const pod = (() => {
  const t = SHELF.tilt * D, along = (d, dz = 0) => [SHELF.y + d * Math.cos(t) - dz * Math.sin(t), SHELF.z + d * Math.sin(t) + dz * Math.cos(t)];
  const c = CrossSection.union([CrossSection.hull([disc(4.2, 26.8, 30.6), disc(4.2, 36.4, 30.6), disc(1, ...along(-15, 1)), disc(1, ...along(4, 1))]), CrossSection.hull([disc(4.2, 36.4, 30.6), disc(6, CAM.y, CAM.z), disc(1, ...along(4, 1)), disc(1, ...along(14, 1))])]);
  const cheek = soft(soft(c, 8, 0.6).subtract(soft(CrossSection.hull([disc(3, 31, 40.5), disc(3, 39.5, 41.5), disc(2.4, 34, 47), disc(2.4, 39, 48.5)]), 0, 1)), 0, 0.5);
  const side = (s) => cheek.extrude(2.2).rotate([90, 0, 90]).translate([s > 0 ? 9.75 : -11.95, 0, 0]);
  const plate = rect(-SHELF.half, SHELF.half, -SHELF.half, SHELF.half).offset(-6, "Round", 2, 64).offset(6, "Round", 2, 64), slot = (x, y, a) => CrossSection.hull([disc(1.3, -5.6, 0, 24), disc(1.3, 5.6, 0, 24)]).rotate(a).translate([x, y]).extrude(20).translate([0, 0, -10]);
  const shelf = plate.extrude(SHELF.t).subtract(union([slot(15, 0, 90), slot(-15, 0, 90), slot(0, 15, 0), slot(0, -15, 0), soft(rect(-6, 6, -8, 8), 0, 3).extrude(20).translate([0, 0, -10])]));
  // A small bevel under the shelf makes the joint to the cheeks strong.
  const root = [1, -1].map((s) => hull([box(s > 0 ? 9.75 : -11.95, s > 0 ? 11.95 : -9.75, -14, 14, -2.6, 0.2), box(s > 0 ? 9.75 : -14.2, s > 0 ? 14.2 : -9.75, -14, 14, -0.1, 0.2)]));
  return union([side(1), side(-1), onShelf(shelf), ...root.map(onShelf)]).subtract(union([...[26.6, 36.2].map((y) => cyl(M2, -20, 20, 32).rotate([0, 90, 0]).translate([0, y, 30.6])), cyl(M2, -20, 20, 32).rotate([0, 90, 0]).translate([0, CAM.y, CAM.z]), ...[[15, 0, 90], [-15, 0, 90]].map((q) => onShelf(slot(...q)))]));
})();

export const placed = { four, spots, turnNose: SHELF.tilt };
const guards = each([0, 1, 2, 3], (i) => turn(guard, four[i] + 180).translate([...spots[i], 0]));
const main = process.argv[1].endsWith("halo-drone.mjs"), printed = { frame, guard, spine: spine.rotate([180, 0, 0]), nose: pod.rotate([-SHELF.tilt, 0, 0]).rotate([180, 0, 0]) };
if (main) for (const [n, s] of Object.entries(printed)) save(`halo-drone-${n}`, s);
if (main && process.argv[2] === "check") {
  const out = resolve(process.argv[3]), P = { frame, guards, spine, nose: pod }, { bad, hit } = fits(), at = (s) => each([0, 1, 2, 3], (i) => turn(s, four[i] + 180).translate([...spots[i], 0]));
  save("../whole/halo-drone", union(Object.values(P)).rotate([0, 0, 180]).simplify(0.02));
  const PACK = +(process.env.PACK ?? 82), BAT = PACK > 60 ? { l: 61, w: 31, h: 25, wh: 9.62 } : { l: 62.3, w: 26.7, h: 17, wh: 6.84 }, BACK = +(process.env.BACK ?? (PACK > 60 ? -11 : -11.6));
  const tilt = (s, d) => s.rotate([d, 0, 0]).translate([0, CAM.y, CAM.z]), cam = union([box(-9.5, 9.5, -8, 5, -9.5, 9.5), cyl(5, 0, 9, 48).rotate([-90, 0, 0])]), corners = [45, 135, 225, 315], action = (w, l, on = 0) => onShelf(box(-w / 2, w / 2, on - l / 2, on + l / 2, SHELF.t + 2, SHELF.t + 23));
  const B = {
    motors: at(union([cyl(MOTOR.d / 2, SEAT, ROTOR, 96), cyl(2.5, ROTOR, SEAT + MOTOR.tall)])), props: at(cyl(PROP.d / 2, ROTOR, ROTOR + PROP.hub, 180)),
    "motor screws": at(each(corners, (a) => turn(union([cyl(1, 1.6, SEAT + 2).translate([5.4, 0, 0]), cyl(1.9, 0, 1.59).translate([5.4, 0, 0])]), a))),
    board: union([rect(-16.5, 16.5, -16.5, 16.5).offset(-2, "Round", 2, 24).offset(2, "Round", 2, 24).extrude(1.6).translate([0, 0, HIGH + 4]), box(-16.5, 16.5, -8.5, 8.5, HIGH + 0.8, HIGH + 8.8), box(-8.5, 8.5, -16.5, 16.5, HIGH + 0.8, HIGH + 8.8)]), "board screws": each(BOARD, ([x, y]) => cyl(1.9, HIGH + 7.6, HIGH + 9).translate([x, y, 0])),
    vtx: rect(-14, 14, -14, 14).offset(-2, "Round", 2, 24).offset(2, "Round", 2, 24).extrude(5.5).translate([0, 0, UNDER - 7.5]), "video sender screws": each([1, -1].flatMap((x) => [1, -1].map((y) => [x * 10, y * 10])), ([x, y]) => union([cyl(2.85, TOP - 1.7, TOP, 48), cyl(1.5, TOP - 11.7, TOP - 1.7, 32)]).translate([x, y, 0])),
    "leg screws": each(LEGS, ([x, y]) => union([cyl(1.9, -1.4, -0.01), cyl(0.8, 0, FLOOR + 5)]).translate([x, y, 0])), battery: box(-BAT.w / 2, BAT.w / 2, BACK - BAT.l / 2, BACK + BAT.l / 2, TOP + 0.01, TOP + BAT.h),
    camera: tilt(cam, 20), "action camera, lengthwise": action(26, 55, 9), "usb plug, front": box(-6, 6, 17, 45, HIGH + 2, HIGH + 9),
  };
  const pk = Object.keys(P), bk = Object.keys(B), same = /^(motors(props|motor screws)|board(board|vtx)|vtxvideo)/;
  pk.forEach((a, i) => { pk.slice(i + 1).forEach((b) => hit(`${a} / ${b}`, P[a], P[b])); bk.forEach((b) => hit(`${a} / ${b}`, P[a], B[b])); });
  bk.forEach((a, i) => bk.slice(i + 1).forEach((b) => { if (!same.test(a + b)) hit(`${a} / ${b}`, B[a], B[b]); }));
  hit("action camera crosswise / all", action(55, 26), union([...pk.map((k) => P[k]), B.battery]));
  for (const d of [0, 10, 30, 40]) hit(`camera at ${d} degrees / spine, nose, action camera`, tilt(cam, d), union([spine, pod, guards, B["action camera, lengthwise"]]));
  hit("driver to the motor screws / all", at(each(corners, (a) => turn(cyl(2, -60, 1.6).translate([5.4, 0, 0]), a))), union(pk.map((k) => P[k])));
  hit("driver to the leg screws / all", each(LEGS, ([x, y]) => cyl(2, -60, -0.01).translate([x, y, 0])), union(pk.map((k) => P[k])));
  hit("driver to the nose screws / all", each([26.6, 36.2], (y) => cyl(2, 12, 90).rotate([0, 90, 0]).add(cyl(2, -90, -12).rotate([0, 90, 0])).translate([0, y, 30.6])), union([...pk.map((k) => P[k]), B.props]));
  hit("driver to the board screws, spine off / frame", each(BOARD, ([x, y]) => cyl(2, HIGH + 9, 90).translate([x, y, 0])), frame);
  hit("motor wires, 5.4 x 2 along each arm / guards and spine", at(box(9.6, 45, -2.7, 2.7, SEAT + 0.05, SEAT + 0.06).add(box(38, 43, -2.7, 2.7, HIGH + 0.05, HIGH + 2))), union([guards, spine]));
  const gap = (a, b, far = 12) => +a.minGap(b, far).toFixed(2);
  // What each camera sees: the highest point of a guard inside 60 degrees to each side, as an angle below level.
  const see = (y, z) => { const { vertProperties: v, numProp: n } = guards.getMesh(); let top = -90; for (let i = 0; i < v.length; i += n) { const dx = v[i], dy = v[i + 1] - y; if (dy > 0 && Math.abs(dx) < dy * 1.732) top = Math.max(top, Math.atan2(v[i + 2] - z, Math.hypot(dx, dy)) / D); } return +(-top).toFixed(0); };
  console.log("gaps, mm:", { "propeller to guard": gap(B.props, guards), "propeller to arm below": gap(B.props, frame), "propeller to spine": gap(B.props, spine), "propeller to nose": gap(B.props, pod), "propeller to battery": gap(B.props, B.battery), "guard to spine": gap(guards, spine), "guard to nose": gap(guards, pod), "guard to frame outside the seat": 0.6, "board to spine": gap(B.board, spine), "guards to each other": +(2 * MX - 2 * guard.boundingBox().max[1]).toFixed(1), "guards below small camera, degrees": see(CAM.y + 8, CAM.z), "guards below action camera, degrees": see(SHELF.y + 25, SHELF.z + 21) });
  const g = { frame: 37.2, guard: 6, spine: 12.4, nose: 6.9 }, w = (k, s) => g[k] ?? s.volume() * PETG.rho, mid = (s) => middle(s).at;
  const list = [["cross", w("frame", frame), mid(frame)], ["4 guards", 4 * w("guard", guard), mid(guards)], ["spine", w("spine", spine), mid(spine)], ["nose", w("nose", pod), mid(pod)], ["4 motors 1404, with wires", 4 * MOTOR.g, [0, 0, SEAT + 6]], ["4 propellers", 4 * PROP.g, [0, 0, ROTOR + 2.7]], ["flight controller with speed controllers", 6.1, mid(B.board)],
    ["video sender", 5.6, mid(B.vtx)], ["small camera", 4.6, mid(B.camera)], ["action camera", 16.5, mid(B["action camera, lengthwise"])], ["antenna, receiver", 6, [0, -42, 30]], ["XT30 lead, capacitor", 9, [0, -26, 22]], ["screws, rubbers", 11, [0, 0, 8]], ["strap, foam", 5, [0, 0, TOP]], ["battery", PACK, mid(B.battery)]];
  const { W, at: cg } = balance(list), max = TABLE.at(-1), hover = fromTable(TABLE, W / 4), hoverW = 4 * hover.watts + 6, slide = -cg[1] * W / PACK; for (const r of list) console.log(`  ${r[0].padEnd(42)}${r[1].toFixed(1)} g`);
  console.log({ allUp_g: +W.toFixed(0), printed_g: +list.slice(0, 4).reduce((s, r) => s + r[1], 0).toFixed(0), centreOfGravity: cg.map((x) => +x.toFixed(1)), slideBattery_mm: +slide.toFixed(1), batteryFrontWouldBe: +(BACK + slide + BAT.l / 2).toFixed(1), propellerPlane_z: ROTOR + 2.7, thrustToWeight: +(4 * max[0] / W).toFixed(1), hoverShareOfThrust: +(W / 4 / max[0]).toFixed(3), hover_W: +hoverW.toFixed(0), hoverMinutes_80pct: +(BAT.wh * 0.8 / hoverW * 60).toFixed(1) });
  // The arm is held at the board post, where the cross is widest.
  const tip = MOTOR.g + PROP.g + w("guard", guard), held = beam(oneArm.subtract(union([cyl(3.2, -1, 9, 48), ...corners.flatMap((k) => [mount(k, -1, 9, M2), mount(k, -1, 1.6, 2.15)])]).translate([R, 0, 0])), 21, R - 4, tip), F = max[0] * G, Hz = (r) => Math.round(r / 60);
  console.log({ stiffnessUp_N_per_mm: +held.up.k.toFixed(0), bendAtFullThrust_mm: +(F / held.up.k).toFixed(2), stressAtFullThrust_MPa: +(F * held.up.stressPerN).toFixed(2), worstAt_x: held.up.at, safety: +(PETG.along / (F * held.up.stressPerN)).toFixed(0), layerSafety: +(PETG.across / Math.sqrt(3) / (F * held.shearPerN)).toFixed(0), resonanceUp_Hz: Math.round(held.up.hz), resonanceSide_Hz: Math.round(held.side.hz), motorAtHover_Hz: Hz(hover.rpm), motorAtHalfThrottle_Hz: Hz(TABLE[0][2]), motorAtFull_Hz: Hz(max[2]) });
  // The shelf sways sideways on two cheeks of 28 x 2.2 mm, about 22 mm of them free, with the action camera on top.
  const sway = 2 * 12 * PETG.E * (28 * 2.2 ** 3 / 12) / 22 ** 3; console.log({ noseSidewaysResonance_Hz_withoutFoam: Math.round(Math.sqrt(sway * 1000 / 0.021) / 2 / Math.PI) });
  const strong = PETG.along / held.up.stressPerN, sideways = PETG.along / held.side.stressPerN, drop = W * G * (1000 / 15) / 2;
  console.log({ breaksAt_N_up: Math.round(strong), breaksAt_N_side: Math.round(sideways), fall1m_onTwoArms_N: Math.round(drop), safetyInThatFall: +(strong / drop).toFixed(1) });
  // Heat: 49.5 C measured after a minute at full throttle in 24 C air, scaled with the power lost.
  const lost = (g4, W4) => W4 - (g4 * G) ** 1.5 / Math.sqrt(2 * 1.2 * Math.PI * (PROP.d / 2000) ** 2), rise = 25.5 / lost(max[0], max[3]), warm = (x) => Math.round(30 + rise * lost(x, fromTable(TABLE, x).watts));
  console.log({ motorSkin_C_in30Cair: { hover: warm(W / 4), "twice hover": warm(W / 2), "full throttle for a minute": warm(max[0]) }, petgSoftensAt_C: PETG.soft });
  Object.entries({ ...P, ...B }).forEach(([k, s]) => write(out, `h-${k.replace(/[ ,]+/g, "-")}.stl`, s.rotate([0, 0, 180])));
  console.log(bad.length ? `NOT OK: ${bad.join("; ")}` : "all fits are clear");
}
