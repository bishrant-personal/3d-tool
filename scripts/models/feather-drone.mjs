// Feather Drone: a 75 mm class ducted camera quadcopter (tiny whoop) for bought hobby electronics. Hobby and camera use only.
// node scripts/models/feather-drone.mjs                 writes the printed parts to models/ready
// node scripts/models/feather-drone.mjs check <folder>  also proves the fit against dummies of the bought parts and writes assembled STLs to <folder>
//
// BOUGHT PARTS (mm, g)                                              where the number comes from
// motor   1102 22000KV: 13.6 tall with shaft, shaft 1.5 x 5,        hobbydrone.cz/en/1102-22000kv-brushless-motors--4pcs-/
//         2.79 g, 3 x M1.4 on a 6.6 circle, JST1.25 3 pin plug
//         bell 13.8 wide (13.5 to 13.8 on sister 1102 motors)       geprc.com/product/gr1102-motors/ , racedayquads.com (EX1102)
//         46.3 g thrust, 1.90 g/W at full throttle, 40 mm test prop  pyrodrone.com/products/betafpv-1102-22000kv-brushless-motors-blue-for-meteor75-pro-4-pieces
// prop    45 mm, 3 blades, 1.5 bore, hub 5.0 thick, 0.43 g           kiwiquads.co.nz/product/gemfan-45mm-pc-3-blade-1-5mm-3-colours/
// board   1S all-in-one, holes 26 x 26, 3.92 g, 1.0 thick            flyfive33.com/products/matrix-1s-brushless-flight-controller-5in1
//         outline 29 x 29 (sister board of the same maker)           betafpv.com/products/f4-1s-5a-aio-brushless-flight-controller
// ball    M2 rubber grommet 5.6 tall                                 hd-zero.com/product-page/hdzero-gamma-45a-hd-ready-aio
// plug    1.25 pitch 3 pin housing 5.5 x 3.2 x 3.95                  uk.rs-online.com/web/p/wire-housings-plugs/3191036
// battery 1S 550 mAh: 68 x 15.5 x 6.7, 14 g, 2.09 Wh, BT2.0          progressiverc.com/products/betafpv-lava-1s-550mah-75c-4-pack
// camera  11 x 14.1 x 13.5, 1.45 g, M7 lens                          racedayquads.com/products/betafpv-beta-c03-micro-camera
//         board pocket 11.8 x 14, lens block 8.2 x 8.4               github.com/vsergeev/3d-parametric-whoop (camera harness, proven to fit)
// screws  M1.4 tapping, head 2.9 x 1.12                              mcmaster.com/products/screws/thread-size~m1-4
// layout  80.8 wheelbase, 45 mm props, 51 g ready to fly             brushlesswhoop.com/betafpv-meteor75-pro-hd-fpv-kit-review/
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { Manifold, CrossSection, loft, save } from "./kit.mjs";

const WHEELBASE = 80.8, C = WHEELBASE / 2 / Math.SQRT2;
const MOTOR = { d: 13.8, base: 9.6, tall: 13.6, shaft: 1.5, shaftOut: 5, circle: 6.6, hole: 1.65, g: 2.79, thrust: 46.3, gPerW: 1.9 };
const PROP = { d: 45, hub: 5, g: 0.43 }, FC = { side: 29, pitch: 26, t: 1, g: 3.92 }, BALL = { h: 5.6, d: 6 };
const BAT = { l: 68, w: 15.5, h: 6.7, g: 14, wh: 2.09 }, CAM = { w: 11.8, h: 14, board: 3.5, back: 3.3, lens: 6.95, lw: 8.2, lh: 8.4, g: 1.45 };
const PLUG = { w: 5.5, h: 3.2 }, HEAD = 2.9, PILOT = 1.2;
// The frame. Walls are 2, 3 or 4 lines of 0.4.
const GAP = 1.25, WALL = 0.8, RI = PROP.d / 2 + GAP, LIP = { r: 6, z: 11.4 }, TOP = LIP.z + LIP.r * Math.SQRT1_2, BASE = 1.6;
const BOARD = 19.2, POST = BOARD - (BALL.h - FC.t) / 2, PR = FC.pitch / Math.SQRT2, BOSS = 24.8; // board underside, post top, post and canopy screw distance from the middle
const N = 160, D = Math.PI / 180;
const cyl = (r, z0, z1, n = 48, r2 = r) => Manifold.cylinder(z1 - z0, r, r2, n).translate([0, 0, z0]);
const box = (x0, x1, y0, y1, z0, z1) => Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
const upright = (pts, t, round = 0) => { let c = new CrossSection([pts]); if (c.area() < 1e-6) c = new CrossSection([[...pts].reverse()]); if (round) c = c.offset(-round, "Round", 2, 32).offset(round, "Round", 2, 32); return c.extrude(t).translate([0, 0, -t / 2]).rotate([90, 0, 0]); }; // drawn in x, z; t thick around y = 0
const rect = (x0, x1, y0, y1) => CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]);
const { union, difference } = Manifold;

/** Duct ring with motor seat, drawn round 0, 0 with the middle of the drone in the direction +x. */
function duct() {
  const arc = (r) => Array.from({ length: 13 }, (_, i) => { const a = i / 12 * 45 * D; return [RI + LIP.r - r * Math.cos(a), LIP.z + r * Math.sin(a)]; });
  const ring = new CrossSection([[[RI, 0], [RI + WALL, 0], ...arc(LIP.r - WALL), ...arc(LIP.r).reverse()]]).revolve(N);
  // Windows below the blades: less weight, air leaves freely, plugs pass. 45 degree tops, so nothing to support.
  const arch = (deg, w, z0 = 1.4, z1 = 8.4) => { const f = Math.min(4, w * 0.45), s = z1 - (w - f) / 2; return upright([[-w / 2, z0], [w / 2, z0], [w / 2, s], [f / 2, z1], [-f / 2, z1], [-w / 2, s]], 8, 1.3).rotate([0, 0, 90]).translate([RI, 0, 0]).rotate([0, 0, deg]); };
  const windows = [arch(0, 8.4), arch(29.5, 8.4), arch(-29.5, 8.4), ...[67.5, 112.5, 157.5, 202.5, 247.5, 292.5].map((a) => arch(a, 14.4))];
  const arm = (w, len = RI + 0.4) => upright([[4, 0], [len, 0], [len, 5], [len - 4, 3.7], [10, 3.2], [8.2, BASE], [4, BASE]], w);
  // Two plain arms outward, one forked arm to the middle with the three motor wires lying in the fork.
  const fork = [1, -1].map((s) => arm(1.2, RI + 0.6).warp((p) => { p[1] += s * (2.0 + Math.max(0, p[0] - 5) / (RI - 5) * 4.0); }));
  const straps = [11.5, 18].map((r) => { const h = 2 + (r - 5) / (RI - 5) * 4; return box(r - 0.8, r + 0.8, -h, h, 0, 0.8); });
  const seat = cyl(5.8, 0, BASE, 96), holes = [60, 180, 300].map((a) => cyl(MOTOR.hole / 2, -1, 9, 24).translate([MOTOR.circle / 2, 0, 0]).rotate([0, 0, a]));
  return union([ring.subtract(union(windows)), seat, ...fork, ...straps, ...[135, -135].map((a) => arm(1.6).rotate([0, 0, a]))]).subtract(union([...holes, cyl(2.2, -1, 9, 48)]));
}
/** The link between two ducts: carries a post for the board and a boss for the canopy. Drawn towards +y. */
function link() {
  const plan = CrossSection.union([rect(-5, 5, C - 0.8, C + 0.8), rect(-0.8, 0.8, PR, C), CrossSection.circle(2.1, 48).translate([0, PR]), CrossSection.circle(2.2, 48).translate([0, BOSS])]).offset(1.6, "Round", 2, 48).offset(-1.6, "Round", 2, 48);
  const slot = upright([[PR + 2.1, 1.6], [C - 1.4, 1.6], [C - 1.4, 7.6], [BOSS - 0.4, 10.2], [BOSS - 1.4, 10.2], [PR + 2.1, 7.5]], 9, 0.8).rotate([0, 0, 90]);
  // The top of the tie is scooped between the ducts, so it stays under the lips.
  const over = upright([[-6, 11], [6, 11], [6, 30], [-6, 30]], 6).translate([0, C + 1.4, 0]);
  return plan.extrude(POST).subtract(union([over, slot, ...[PR, BOSS].map((y) => cyl(PILOT / 2, POST - 6.5, POST + 1, 24).translate([0, y, 0])), cyl(PILOT / 2, -1, 5, 24).translate([0, PR, 0])]));
}
const spots = [45, 135, 225, 315].map((a) => [a, WHEELBASE / 2 * Math.cos(a * D), WHEELBASE / 2 * Math.sin(a * D)]);
const bores = union(spots.map(([, x, y]) => cyl(RI + 0.1, -1, 30, N).translate([x, y, 0])));
export const frame = union([union([0, 90, 180, 270].map((a) => link().rotate([0, 0, a]))).subtract(bores), ...spots.map(([a, x, y]) => duct().rotate([0, 0, a + 180]).translate([x, y, 0]))]);

// The canopy: a diamond over the board that flows into a camera nose. Lower edge at POST.
const H = FC.side / 2 + 1.3 + WALL, WAIST = 25.6, ROOF = 42.4, PIVOT = { y: 12, z: 33 }, CHEEK = 7.2;
function shell(inset) {
  const n = 192, rows = [], roof = ROOF - inset, RND = 2.6 - inset;
  const ring = (z) => {
    const s = Math.max(0, Math.min(1, (z - WAIST) / (ROOF - WAIST))), e = 0.62 * s + 0.38 * s * s, cap = z > roof - RND ? RND - Math.sqrt(Math.max(0, RND ** 2 - (z - roof + RND) ** 2)) : 0;
    return Array.from({ length: n }, (_, i) => {
      const a = i / n * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a), u = Math.abs(c + q) / Math.SQRT2, v = Math.abs(c - q) / Math.SQRT2;
      const dia = (H - inset) / (u ** 7 + v ** 7) ** (1 / 7), oval = 1 / ((Math.abs(c) / (10 - inset)) ** 3 + (Math.abs(q) / (11.6 - inset)) ** 3) ** (1 / 3);
      const r = dia * (1 - e) + oval * e - cap; return [r * c, r * q + 5.6 * e, z];
    });
  };
  const zs = [inset ? POST - 1 : POST, WAIST]; for (let i = 1; i <= 24; i++) zs.push(WAIST + (roof - RND - WAIST) * i / 24); for (let i = 1; i <= 8; i++) zs.push(roof - RND + RND * Math.sin(i / 8 * Math.PI / 2));
  for (const z of zs) rows.push(ring(z)); return loft(rows);
}
const outer = shell(0), inner = shell(WALL);
const tabs = [0, 90, 180, 270].map((a) => CrossSection.hull([CrossSection.circle(2.6, 48).translate([0, BOSS]), rect(-4.4, 4.4, 18.6, 19.4)]).extrude(1.2).translate([0, 0, POST]).subtract(union([cyl(0.85, 0, 60, 24).translate([0, BOSS, 0])])).rotate([0, 0, a]));
const cheekPlan = upright([[24, WAIST - 1], [24, 40.4], [4, 40.4], [4, 36.6], [15.4, WAIST - 1]], 1.6).rotate([0, 0, 90]);
const cheeks = [1, -1].map((s) => cheekPlan.translate([s * (CHEEK + 0.8), 0, 0]).intersect(outer));
// Side windows reach every plug and the USB port. Their tops rise at 45 degrees, so they print clean. In front a solid strip carries the camera cheeks.
const side = (a, x0, x1, flat, top = 23.6 + (x1 - x0 - flat) / 2, m = (x0 + x1) / 2) => upright([[x0, 0], [x1, 0], [x1, 23.6], [m + flat / 2, top], [m - flat / 2, top], [x0, 23.6]], 12, 0.8).translate([0, H, 0]).rotate([0, 0, a]);
const sideWindows = [side(45, -9.6, 3.6, 3), side(315, -3.6, 9.6, 3), side(135, -9.6, 9.6, 4), side(225, -9.6, 9.6, 4)];
const nose = upright([[-CHEEK, 25.4], [CHEEK, 25.4], [CHEEK, 36.4], [3, 40.6], [-3, 40.6], [-CHEEK, 36.4]], 24).translate([0, 20, 0]);
// Round corner legs give the rubber balls of the board room.
const legs = (r) => union([0, 90, 180, 270].map((a) => cyl(r, POST - (r < 4 ? 1 : 0), 23.4, 64).add(cyl(r, 23.4, 23.4 + r, 64, 0.02)).translate([0, PR, 0]).rotate([0, 0, a])));
const bodyShell = outer.add(legs(4.2)).subtract(inner.add(legs(3.4))).subtract(union([nose, ...sideWindows, cyl(1.3, 26, 60, 32).translate([0, -10.5, 0])]));
export const canopy = union([bodyShell, ...cheeks, ...tabs.map((t) => t.subtract(inner.add(legs(3.4))))]).subtract(union([cyl(1.1, -30, 30, 32), cyl(2.3, CHEEK + 1.6, 30, 48), cyl(2.3, -30, -CHEEK - 1.6, 48)]).rotate([0, 90, 0]).translate([0, PIVOT.y, PIVOT.z])); // M2 x 4 heads pass the shell and sit on the cheeks

// Camera cradle, seen from its own pivot: lens looks along +y, 14 mm wide so it is a drop-in for any 14 mm camera slot.
const CT = 1, ch = CAM.h + 0.2 + CT * 2, y0 = -6;
export const cradle = (() => {
  const half = 7, inn = CAM.w / 2, led = 1.2, yb = y0 + CAM.board + 1.0; // yb: front face of the camera board
  const sleeve = box(-half, half, y0, yb + led, -ch / 2, ch / 2).subtract(union([box(-inn, inn, y0 - 1, yb, -ch / 2 + CT, ch / 2 - CT), box(-4.3, 4.3, y0, 20, -4.4, 4.4), box(-3, 3, y0 - 1, yb - 1, -20, 20)]));
  const ears = [1, -1].map((s) => CrossSection.hull([CrossSection.circle(3.4, 64), rect(yb + 0.4, yb + 1.2, -4.6, 4.6)]).extrude(half - 4.3).rotate([90, 0, 90]).translate([s > 0 ? 4.3 : -half, 0, 0]));
  const snaps = [1, -1].flatMap((s) => [1, -1].map((x) => upright([[y0, ch / 2 - CT + 0.1], [y0, ch / 2 - CT - 0.2], [y0 + 0.4, ch / 2 - CT - 0.5], [y0 + 0.9, ch / 2 - CT + 0.1]], 2.4).rotate([0, 0, 90]).translate([x * 4.5, 0, 0]).rotate([0, s > 0 ? 0 : 180, 0])));
  return union([sleeve, ...ears.map((e) => e.subtract(box(-inn, inn, y0 - 1, yb, -9, 9))), ...snaps]).subtract(cyl(0.85, -12, 12, 24).rotate([0, 90, 0]));
})();

// Battery tray: a sleeve below the middle, held by two screws from below. Slide the battery to trim the balance.
const BW = BAT.w + 0.5, BH = BAT.h + 0.6, T = 1.2, Y0 = -4, Y1 = 16, floor = -1 - BH;
export const tray = (() => {
  const profile = CrossSection.hull([rect(-BW / 2 - T, BW / 2 + T, -1.2, 0), ...[1, -1].map((s) => CrossSection.circle(1.6, 32).translate([s * (BW / 2 + T - 1.6), floor - T + 1.6]))]).subtract(rect(-BW / 2, BW / 2, floor, -1).offset(-0.6, "Round", 2, 24).offset(0.6, "Round", 2, 24));
  const along = (c, a, b) => c.extrude(b - a).rotate([90, 0, 0]).translate([0, b, 0]); // drawn in x, z
  const wings = CrossSection.union([rect(-PR - 2.4, PR + 2.4, -1.6, 0)]).subtract(rect(-BW / 2, BW / 2, -5, 0.1)), web = [1, -1].map((s) => new CrossSection([s > 0 ? [[9, -5], [13, -1.4], [9, -1.4]] : [[-9, -5], [-9, -1.4], [-13, -1.4]]]));
  const ears = along(CrossSection.union([wings, ...web]).subtract(rect(-BW / 2 - 0.3, BW / 2 + 0.3, -9, -1.2)), Y0, 4);
  const slits = [1, -1].map((s) => box(s * 4.4 - 0.4, s * 4.4 + 0.4, 1, Y1 + 1, floor - T - 1, floor + 0.5));
  const bump = upright([[Y1 - 4.4, floor - 0.1], [Y1 - 2.4, floor + 1.3], [Y1 - 1.6, floor + 1.3], [Y1, floor - 0.1]], 6).rotate([0, 0, 90]);
  const light = (w, l) => new CrossSection([[[0, -l / 2], [w / 2, -l / 2 + w / 2], [w / 2, l / 2 - w / 2], [0, l / 2], [-w / 2, l / 2 - w / 2], [-w / 2, -l / 2 + w / 2]]]).offset(-0.5, "Round", 2, 24).offset(0.5, "Round", 2, 24);
  const holes = [...[-5.4, 0, 5.4].map((x) => light(4, 14).extrude(1.6).translate([x, 6.2, -1.2])), light(4, 9).extrude(40).rotate([0, 90, 0]).translate([-20, 9.6, -1 - BH / 2])];
  return union([along(profile, Y0, Y1), ears, bump]).subtract(union([...slits, ...holes, ...[1, -1].map((s) => cyl(0.85, -9, 1, 24).translate([s * PR, 0, 0]))]));
})();

// Foot: a light cup below each motor, clamped by the same three motor screws. The driver goes up through it.
const FOOT = 10.8;
export const foot = (() => {
  const wall = new CrossSection([[[5, 0], [5.8, 0], [5.8, -4], [6.8, -FOOT + 0.6], [6.6, -FOOT], [5.9, -FOOT], [5.9, -FOOT + 0.8], [5, -4]].reverse()]).revolve(96);
  const gap = [0, 120, 240].map((a) => upright([[-2.6, -1.8], [2.6, -1.8], [3.9, -3.4], [3.9, -5.4], [1, -8.9], [-1, -8.9], [-3.9, -5.4], [-3.9, -3.4]], 10, 0.5).translate([0, 8, 0]).rotate([0, 0, a - 30]));
  return union([wall, cyl(5.4, -0.8, 0, 96)]).subtract(union([...gap, cyl(2.2, -2, 1), ...[60, 180, 300].map((a) => cyl(MOTOR.hole / 2, -2, 1, 24).translate([MOTOR.circle / 2, 0, 0]).rotate([0, 0, a]))]));
})();

// Prop key: a thin fork that goes under the propeller hub and lifts it off the shaft.
export const key = (() => {
  const plan = CrossSection.union([CrossSection.hull([rect(-3.2, 3.2, 0, 1), rect(-4.4, 4.4, 14, 15)]), CrossSection.hull([CrossSection.circle(4.4, 64).translate([0, 15]), CrossSection.circle(6, 96).translate([0, 46])])]).subtract(CrossSection.union([CrossSection.hull([CrossSection.circle(0.95, 32).translate([0, 5.5]), rect(-1.15, 1.15, -1, 0)]), CrossSection.circle(2, 48).translate([0, 46])])).offset(-0.3, "Round", 2, 24).offset(0.3, "Round", 2, 24);
  return plan.extrude(2.4).subtract(upright([[-1, 0.5], [12, 2.4], [12, 9], [-1, 9]], 30).rotate([0, 0, 90]));
})();

const printed = { frame, canopy, "camera-cradle": cradle.rotate([90, 0, 0]), "battery-tray": tray.rotate([90, 0, 0]), foot: foot.rotate([180, 0, 0]), "prop-key": key };
for (const [name, s] of Object.entries(printed)) save(`feather-drone-${name}`, s);

if (process.argv[2] === "check") {
  const out = resolve(process.argv[3]); mkdirSync(out, { recursive: true });
  const tilted = (s, deg) => s.rotate([deg, 0, 0]).translate([0, PIVOT.y, PIVOT.z]), TILT = 20;
  const atMotors = (s) => union(spots.map(([a, x, y]) => s.rotate([0, 0, a + 180]).translate([x, y, 0])));
  const mz = BASE, bell = mz + MOTOR.tall - MOTOR.shaftOut;
  const motors = atMotors(union([cyl(MOTOR.base / 2, mz, mz + 2), cyl(MOTOR.d / 2, mz + 2, bell, 96), cyl(MOTOR.shaft / 2, bell, mz + MOTOR.tall)]));
  const props = atMotors(cyl(PROP.d / 2, bell, bell + PROP.hub, N).subtract(cyl(0.75, 0, 30)));
  const blade = (k) => { const c = CrossSection.hull([CrossSection.circle(1.6, 24).translate([3, 0]), CrossSection.circle(4, 48).translate([12, 1.5]), CrossSection.circle(1.6, 24).translate([20.8, 0.5])]); return c.extrude(0.9).warp((p) => { p[2] += p[1] * 0.3; }).translate([0, 0, bell + 2]).rotate([0, 0, k * 120]); };
  const propShow = union(spots.map(([, x, y]) => union([cyl(2.5, bell, bell + PROP.hub), ...[0, 1, 2].map(blade)]).rotate([0, 0, x * 3 + y]).translate([x, y, 0])));
  const boardPlan = rect(-FC.side / 2, FC.side / 2, -FC.side / 2, FC.side / 2).offset(-2, "Round", 2, 32).offset(2, "Round", 2, 32);
  const board = boardPlan.extrude(FC.t).translate([0, 0, BOARD]).subtract(union([0, 90, 180, 270].map((a) => cyl(1.9, 0, 40).translate([PR, 0, 0]).rotate([0, 0, a + 45])))).rotate([0, 0, 45]);
  const chips = rect(-10.5, 10.5, -10.5, 10.5).extrude(FC.t + 5).translate([0, 0, BOARD - 2.5]).rotate([0, 0, 45]);
  const balls = union([0, 90, 180, 270].map((a) => cyl(BALL.d / 2, POST, BOARD).add(cyl(BALL.d / 2, BOARD + FC.t, POST + BALL.h)).add(cyl(1.9, BOARD, BOARD + FC.t)).translate([PR, 0, 0]).rotate([0, 0, a])));
  const fcHeads = union([0, 90, 180, 270].map((a) => cyl(HEAD / 2, POST + BALL.h, POST + BALL.h + 1.12).translate([PR, 0, 0]).rotate([0, 0, a])));
  // A plug of 7 x 3.3 sliding in from outside, anywhere along the board sides (in front up to the camera strip), above and below the board.
  const plugs = union([45, 135, 225, 315].flatMap((a) => [BOARD - PLUG.h - 0.1, BOARD + FC.t].map((z) => box(9.5, 32, a === 45 ? -8.8 : a === 135 ? -3.4 : -8.8, a === 45 ? 3.4 : 8.8, z, z + PLUG.h + 0.1).rotate([0, 0, a]))));
  const battery = box(-BAT.w / 2, BAT.w / 2, -BAT.l / 2, BAT.l / 2, -1.3 - BAT.h, -1.3);
  const camera = union([box(-2.5, 2.5, -8.3, -5, -3, 3), box(-5.5, 5.5, -5, -1.5, -6.75, 6.75), box(-CAM.lw / 2, CAM.lw / 2, -1.5, 5.45, -CAM.lh / 2, CAM.lh / 2)]);
  const feet = union(spots.map(([a, x, y]) => foot.rotate([0, 0, a + 180]).translate([x, y, 0])));
  const drivers = { "motor screws, from below through the feet": atMotors(union([60, 180, 300].map((a) => cyl(HEAD / 2 + 0.05, -60, -0.85).translate([MOTOR.circle / 2, 0, 0]).rotate([0, 0, a])))), "tray screws, from below": union([1, -1].map((s) => cyl(1.5, -60, -1.65).translate([s * PR, 0, 0]))), "canopy screws, from above": union([0, 90, 180, 270].map((a) => cyl(1.5, POST + 1.25, 80).translate([BOSS, 0, 0]).rotate([0, 0, a]))), "camera screws, from both sides": union([1, -1].map((k) => cyl(2, Math.min(k * (CHEEK + 1.65), k * 50), Math.max(k * (CHEEK + 1.65), k * 50)).rotate([0, 90, 0]).translate([0, PIVOT.y, PIVOT.z]))), "board screws, from above, canopy off": union([0, 90, 180, 270].map((a) => cyl(1.5, POST + BALL.h, 80).translate([PR, 0, 0]).rotate([0, 0, a]))) };
  const camP = tilted(cradle, TILT), camD = tilted(camera, TILT);
  const bad = []; const hit = (n, a, b) => { const v = a.intersect(b).volume(); if (v > 0.01) bad.push(n); console.log(`${v > 0.01 ? "HIT " : "ok  "} ${v.toFixed(3)} mm3  ${n}`); };
  const P = { frame, canopy, cradle: camP, tray, feet }, B = { motors, props, board, chips, balls, fcHeads, battery, camera: camD };
  // The picture of the finished drone shows what is printed, without motors, board or battery.
  save("../whole/feather-drone", union(Object.values(P)).rotate([0, 0, 180]).simplify(0.03));
  const pk = Object.keys(P), bk = Object.keys(B);
  pk.forEach((a, i) => pk.slice(i + 1).forEach((b) => hit(`${a} / ${b}`, P[a], P[b])));
  const spring = box(-4, 4, 1, Y1 + 1, floor - 3, floor + 1.6); // the tongue bends away, so leave it out here
  pk.forEach((a) => bk.forEach((b) => hit(`${a} / ${b}`, a === "tray" && b === "battery" ? tray.subtract(spring) : P[a], B[b])));
  bk.forEach((a, i) => bk.slice(i + 1).forEach((b) => { if (`${a}${b}` !== "motorsprops" && `${a}${b}` !== "boardchips") hit(`${a} / ${b}`, B[a], B[b]); }));
  hit("plug and USB path / frame", plugs, frame); hit("plug and USB path / canopy", plugs, canopy);
  hit("3 pin motor plug through the duct window / frame", atMotors(box(18, 32, -PLUG.w / 2, PLUG.w / 2, 1.6, 1.6 + 3.95)), frame);
  const { "board screws, from above, canopy off": top, ...rest } = drivers; for (const [k, s] of Object.entries(rest)) hit(`driver: ${k} / all`, s, union([frame, canopy, tray, feet, battery])); hit("driver: board screws / frame", top, frame);
  for (const t of [0, 10, 30, 40]) { hit(`camera tilt ${t} / canopy`, tilted(cradle.add(camera), t), canopy); hit(`camera tilt ${t} / board, chips, screws`, tilted(cradle.add(camera), t), union([board, chips, balls, fcHeads])); }
  hit("camera board in its cradle (snap lips only)", camera, cradle);
  console.log("gaps, mm:", Object.fromEntries([["prop tip to duct", props.minGap(frame, 5)], ["bell to frame", motors.subtract(atMotors(cyl(20, 0, mz + 1.9))).minGap(frame, 5)], ["cradle to canopy", camP.minGap(canopy, 5)], ["board to canopy", board.minGap(canopy, 5)], ["board to frame", board.minGap(frame, 9)], ["battery to frame", battery.minGap(frame, 5)], ["ground below tray", (tray.boundingBox().min[2] + FOOT)]].map(([k, v]) => [k, +v.toFixed(2)])));
  // Weight and centre of gravity. PETG 1.27 g/cm3, solid; the sliced grams are in the JSON.
  const mid = (s) => { const { vertProperties: v, triVerts: t, numProp: n } = s.getMesh(); let V = 0; const c = [0, 0, 0]; for (let i = 0; i < t.length; i += 3) { const p = [0, 1, 2].map((k) => [0, 1, 2].map((d) => v[t[i + k] * n + d])), q = (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6; V += q; for (let d = 0; d < 3; d++) c[d] += q * (p[0][d] + p[1][d] + p[2][d]) / 4; } return c.map((x) => x / V); };
  const grams = JSON.parse(process.env.GRAMS ?? "{}"), pet = (k, s) => grams[k] ?? s.volume() * 0.00127;
  const list = [["frame", pet("frame", frame), mid(frame)], ["canopy", pet("canopy", canopy), mid(canopy)], ["camera cradle", pet("cradle", cradle), mid(camP)], ["battery tray", pet("tray", tray), mid(tray)], ["4 feet", pet("feet", feet), mid(feet)], ["4 motors", MOTOR.g * 4, [0, 0, 7]], ["4 props", PROP.g * 4, [0, 0, bell + 2.5]], ["board", FC.g, [0, 0, BOARD]], ["camera", CAM.g, mid(camD)], ["battery", BAT.g, mid(battery)], ["screws, balls, antenna, lead", 1.8, [0, -3, 14]]];
  const W = list.reduce((s, r) => s + r[1], 0), cg = [0, 1, 2].map((k) => list.reduce((s, r) => s + r[1] * r[2][k], 0) / W);
  for (const r of list) console.log(`  ${r[0].padEnd(30)}${r[1].toFixed(2)} g`);
  const n4 = 4, rho = 1.2, A = Math.PI * (PROP.d / 2000) ** 2, ideal = (g) => (g * 0.00981) ** 1.5 / Math.sqrt(2 * rho * A), eff = ideal(MOTOR.thrust) / (MOTOR.thrust / MOTOR.gPerW), hoverW = n4 * ideal(W / 4) / eff + 3;
  console.log({ allUp_g: +W.toFixed(1), cg: cg.map((x) => +x.toFixed(2)), slideBatteryForLevel_mm: +(-cg[1] * W / BAT.g).toFixed(1), propPlane_z: bell + 2.5, thrustToWeight: +(4 * MOTOR.thrust / W).toFixed(2), hoverThrottleShareOfMaxThrust: +(W / 4 / MOTOR.thrust).toFixed(2), hoverRpmShare: +Math.sqrt(W / 4 / MOTOR.thrust).toFixed(2), hoverW: +hoverW.toFixed(1), hoverMinutes_80pct: +(BAT.wh * 0.8 / hoverW * 60).toFixed(1) });
  // Stiffness, rough: arms as beams fixed at both ends; one duct as a 40 mm cantilever made of its two side bands (7 x 0.8 each, lip not counted, doubled for it). PETG E = 2000 N/mm2.
  const E = 2000, I = (b, h) => b * h ** 3 / 12, F = MOTOR.thrust * 0.00981, kArm = 12 * E * (2 * I(1.6, 3.2) + 2 * I(1.2, 3.2)) / 15.5 ** 3;
  console.log({ motorSeatStiffness_N_per_mm: +kArm.toFixed(0), motorSeatResonance_Hz: Math.round(Math.sqrt(kArm * 1000 / ((MOTOR.g + PROP.g) / 1000)) / 2 / Math.PI), ductBendAtFullThrust_mm: +(F * 40 ** 3 / (3 * E * 2 * I(0.8, 7.2))).toFixed(2) });
  const bin = (f, s) => { const m = s.getMesh(), b = Buffer.alloc(84 + m.numTri * 50); b.writeUInt32LE(m.numTri, 80); for (let i = 0; i < m.numTri; i++) for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) b.writeFloatLE(m.vertProperties[m.triVerts[i * 3 + k] * m.numProp + d], 96 + i * 50 + k * 12 + d * 4); writeFileSync(join(out, f), b); };
  Object.entries({ ...P, motors, propShow, board: union([board, chips]), balls, battery, camera: camD, key: key.translate([75, -25, -FOOT]) }).forEach(([k, s]) => bin(`as-${k}.stl`, s.rotate([0, 0, 180])));
  console.log(bad.length ? `NOT OK: ${bad.join("; ")}` : "all fits are clear");
}
