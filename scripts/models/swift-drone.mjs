// Swift Drone: an open 5 inch freestyle quadcopter with four separate solid arms. Hobby and camera use only.
// node scripts/models/swift-drone.mjs                 writes the printed parts to models/ready
// node scripts/models/swift-drone.mjs check <folder>  also proves the fit against dummies of the bought parts, prints weight, flight, strength and heat, and writes assembled STLs to <folder>
//
// BOUGHT PARTS (mm, g)                                                    where the number comes from
// motor   2203.5 KV2850: 26.8 wide, 26.45 tall, 19.7 g with wires,        ligpower.com/product/f2203_5-fpv-motor.html
//         thrust table with a 5125 propeller on 4 cells
//         four M2 holes on a 12 x 12 pattern                              rotorvillage.ca/t-motor-f2203-5-3550kv-motor
// prop    5125, 3 blades: 129.5 wide, 5.5 hub, 2.8 to 3.0                 getfpv.com (Gemfan Hurricane SL 5125), newbeedrone.com. Drawn 130 wide and 7 high, counted as 3.2
// boards  30.5 x 30.5 stack: 41.6 x 39.4 x 7.8, 10.5 and 45.6 x 44 x 8, 23.5   oscarliang.com/speedybee-f405-v4
// video   28 x 28, M3 holes 20 x 20, 5.6 g                                oscarliang.com/speedybee-tx800
// camera  micro, 19 wide, M2 side holes, 4.6 g                            getfpv.com (RunCam Sparrow, 19 x 19 x 17)
// battery 4S 1500 mAh: 76 x 36 x 33, 164 g, 22.2 Wh                       chinahobbyline.com (CNHL Black)
// CHOSEN HERE, not from a sheet: every size of the frame, the 216 mm motor to motor size, arm 18 x 21 at the root and 5 thick at the motor, gap of 0.25 around the arms.
import { CrossSection, Manifold, loft, save } from "./kit.mjs";
import { arm as beam, balance, box, cyl, D, disc, each, fits, fromTable, G, middle, PETG, rect, soft, upright, write } from "./drone-kit.mjs";
import { resolve } from "node:path";
const { union, hull } = Manifold;

const R = 108.5, M = R / Math.SQRT2, PROP = { d: 129.5, big: 130, hub: 7, g: 3.2 }, MOTOR = { d: 26.8, body: 14, tall: 26.45, g: 19.7 };
const FLOOR = 4.5, ROOT = 21, DECK = 4.5, ARM = { w: 18, r0: 12, r1: 40, gap: 0.25 }, BOLT = [15.5, 35], Z1 = FLOOR + ROOT, Z2 = Z1 + DECK;
const WALL = 1.8, HIGH = 29.4, ROOF = 2.4, Z3 = Z2 + HIGH, HOLE = 1.7, STACK = 15.25;
/** The maker's test of this motor with a 5125 propeller on 4 cells: g, A, rpm, W. From 50 to 100 percent throttle. */
const TABLE = [[339.3, 5.43, 19265, 86.3], [454.9, 8.46, 22795, 134], [567.6, 11.81, 25204, 186], [682.2, 15.18, 27653, 238.3], [784.2, 19.84, 29538, 309.2], [980.3, 27.47, 33726, 423.2]];
const four = [45, 135, 225, 315], turn = (s, a) => s.rotate([0, 0, a]);

// Where the waist, 6.75 mm to each side, runs into the round seat of 15.4 mm on an arc of 14 mm.
const NECK = (() => { const y = 6.75 + 14, d = Math.sqrt((15.4 + 14) ** 2 - y * y); return { from: R - d, to: R - d + 14 * d / (15.4 + 14) }; })();
/** One arm along +x, from the middle of the drone, its flat side on the plate. */
export const arm = (() => {
  const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, rows = [];
  const ring = (x) => {
    // The waist runs into the round motor seat on an arc of 14 mm, so there is no corner for a crack to start.
    const s = ease((x - ARM.r1) / 40), f = Math.max(0, x - NECK.from), w = (ARM.w - 4.5 * s) / 2 + (f ? 14 - Math.sqrt(196 - f * f) : 0), u = Math.max(0, Math.min(1, (x - ARM.r1) / 57)), h = 5 + (ROOT - 5) * (1 - u ** 2.3) ** 1.2, r = Math.min(4.2, h * 0.42) * ease((x - ARM.r1 + 4) / 14) * (1 - 0.7 * ease((x - 84) / 12)) + 0.4, b = 0.5, p = [];
    // Seen from the end: two small corners below, two soft ones above.
    const arc = (cx, cz, q, from, n) => { for (let i = 0; i <= n; i++) { const a = (from + i / n * 90) * D; p.push([cx + q * Math.cos(a), cz + q * Math.sin(a)]); } };
    arc(w - b, b, b, -90, 3); arc(w - r, h - r, r, 0, 12); arc(-w + r, h - r, r, 90, 12); arc(-w + b, b, b, 180, 3); return p.map(([y, z]) => [x, y, z]);
  };
  for (let x = ARM.r0; x < NECK.to; x += x < ARM.r1 - 5 ? 5 : 0.8) rows.push(ring(x));
  const pad = new CrossSection([[[0, 0], [14.9, 0], [15.4, 0.5], [15.4, 3.6], [15.0, 4.6], [14.0, 5], [0, 5]]]).revolve(128).translate([R, 0, 0]);
  // Four slots for M2 screws on a 12 mm circle, and four between them for M3 on 16 to 19 mm.
  const slots = each([[0, 1.15, 5.9, 6.3], [45, 1.65, 8, 9.5]].flatMap(([q, ...l]) => [0, 90, 180, 270].map((a) => [a + q, ...l])), ([a, q, i, o]) => turn(CrossSection.hull([disc(q, i, 0, 32), disc(q, o, 0, 32)]).extrude(20).translate([0, 0, -1]), a)).translate([R, 0, 0]);
  return loft(rows).add(pad).subtract(union([slots, cyl(3.6, -1, 20, 64).translate([R, 0, 0]), ...BOLT.map((x) => cyl(HOLE, -1, 30, 32).translate([x, 0, 0]))]));
})();

// The body seen from above. The hull is shared by the base and the deck.
const lane = (w, r) => CrossSection.union(four.map((a) => rect(0, r, -w / 2, w / 2).rotate(a)));
const plan = soft(lane(ARM.w + 2 * (ARM.gap + 2.4), ARM.r1), 13, 5);
/** The outline of the cover, `up` going from 0 at the deck to 1 at the back, `t` thinner than the outside. Wide over the electronics, slim between the propellers. */
function outline(up, t = 0, n = 240) {
  const k3 = Math.max(0, Math.min(1, (up - 0.205) / 0.18)), tail = 3.8 * k3 * k3 * (3 - 2 * k3), lean = 3.4 * up ** 1.7, // the tail draws in where the propellers pass
     front = 53.5 - 9 * up ** 1.4 - t, rear = 57.5 - 4 * up ** 1.4 - tail - t, bell = (y) => { const q = Math.max(0, Math.min(1, (48 - Math.abs(y)) / 28)); return q * q * (3 - 2 * q); };
  return Array.from({ length: n }, (_, i) => {
    const a = i / n * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a), end = q > 0 ? front : rear, k = 7, r = 1 / (Math.abs(c) ** k + Math.abs(q) ** k) ** (1 / k), y = q * r * end; // a soft square, pulled in to the shape below
    return [c * r * ((q > 0 ? 12.4 : 18.7 - tail) + (q > 0 ? 14.6 : 8.3 + tail) * bell(y) - lean * (0.45 + 0.55 * bell(y)) - t), y];
  });
}
const cab = new CrossSection([outline(0)]);

/** The tray that holds the four arms. */
export const base = (() => {
  const lanes = CrossSection.union(four.map((a) => rect(ARM.r0 - ARM.gap, 60, -ARM.w / 2 - ARM.gap, ARM.w / 2 + ARM.gap).rotate(a)));
  const inside = plan.offset(-2.4, "Round", 2, 64).subtract(lanes.offset(2.4, "Round", 2, 48)), light = soft(inside, 0, 1.2);
  const edge = hullLayers(plan, 0.8, 0.8);
  const nut = (r) => CrossSection.circle(5.75 / Math.sqrt(3), 6).extrude(2.6).translate([r, 0, 0]);
  return plan.extrude(Z1 - 0.8).translate([0, 0, 0.8]).add(edge).subtract(union([lanes.extrude(40).translate([0, 0, FLOOR]), light.extrude(40).translate([0, 0, 2.4]), rect(-6, 6, -6, 6).offset(2, "Round", 2, 48).extrude(40).translate([0, 0, -1]), ...four.flatMap((a) => BOLT.flatMap((r) => [turn(cyl(HOLE, -1, 30, 32).translate([r, 0, 0]), a), turn(nut(r), a)]))]));
})();
/** A bottom edge at 45 degrees below any outline. */
function hullLayers(c, by, h) { const n = 4; return union(Array.from({ length: n }, (_, i) => c.offset(-by * (1 - (i + 1) / n), "Round", 2, 64).extrude(h / n).translate([0, 0, i * h / n]))); }

/** The plate over the arms, with the electronics on it. */
export const deck = (() => {
  const out = soft(plan.add(cab.offset(1.2, "Round", 2, 64)), 12, 3), down = (x, y) => union([cyl(HOLE, -1, 9, 32).translate([x, y, 0]), cyl(3.2, -1, 2, 48).translate([x, y, 0])]);
  const slot = (x, y, l, w, a) => CrossSection.hull([disc(w / 2, 0, l / 2, 32), disc(w / 2, 0, -l / 2, 32)]).rotate(a).translate([x, y]).extrude(20).translate([0, 0, -1]);
  const cuts = [...four.flatMap((a) => BOLT.map((r) => turn(cyl(HOLE, -1, 9, 32).translate([r, 0, 0]), a))), ...[1, -1].flatMap((x) => [1, -1].map((y) => down(x * STACK, y * STACK))), ...[1, -1].flatMap((x) => [-26.1, -46.1].map((y) => down(x * 10, y))), slot(0, 0, 9, 9, 0), slot(0, -36.1, 10, 9, 0), slot(0, 36, 14, 9, 0), ...[1, -1].map((s) => slot(s * 23.5, 0, 14, 5, 0))];
  return out.extrude(DECK - 1.2).add(union([0.4, 0.8, 1.2].map((t) => out.offset(-t * 0.8, "Round", 2, 64).extrude(0.4).translate([0, 0, DECK - 1.6 + t])))).subtract(union(cuts)).translate([0, 0, Z1]);
})();

const CAM = { y: 44.5, z: Z2 + 14.2 };
/** The cover: electronics below it, camera in the nose, battery on its flat back. It prints upside down. */
export const canopy = (() => {
  const shell = (t, z0, z1) => { const rows = [], at = (z, by = 0) => outline(Math.max(0, (z - Z2) / HIGH), t + by).map(([x, y]) => [x, y, z]); for (let i = 0; i < 24; i++) rows.push(at(z0 + (z1 - 4.4 - z0) * i / 24)); for (let i = 0; i <= 14; i++) { const d = 4.4 * (1 - i / 14); rows.push(at(z1 - d, 2.1 * (1 - d / 4.4) ** 2)); } return loft(rows); };
  const outer = shell(0, Z2, Z3), inner = shell(WALL, Z2 - 1, Z3 - ROOF);
  const lug = (a) => turn(hull([cyl(4.7, 0, 5, 64).translate([BOLT[1], 0, 0]), box(24, 28, -4.6, 4.6, 0, 5), box(24, 26.5, -3.4, 3.4, 5, 17)]).translate([0, 0, Z2]), a);
  const bore = (a) => turn(union([cyl(HOLE, -1, 9, 32), cyl(3.4, 5, 40, 48)]).translate([BOLT[1], 0, Z2]), a);
  // Slits lean with the flight, at 45 degrees, so nothing hangs while it prints.
  const slit = (y, len, z = 14.5, w = 4.2) => { const c = CrossSection.hull([disc(w / 2, -len / 2, -len / 2, 32), disc(w / 2, len / 2, len / 2, 32)]).translate([y, Z2 + z]); return c.extrude(80).translate([0, 0, -40]).rotate([90, 0, 0]).rotate([0, 0, 90]); };
  const wires = box(-40, 40, 7, 17, Z2 - 1, Z2 + 5).add(box(-40, 40, -17, -7, Z2 - 1, Z2 + 5)), arch = [1, -1].map((s) => upright([[7, Z2 + 4.9], [17, Z2 + 4.9], [13.5, Z2 + 8.4], [10.5, Z2 + 8.4]], 80).rotate([0, 0, 90]).translate([0, s > 0 ? 0 : -24, 0]));
  const cheeks = [1, -1].map((s) => box(s > 0 ? 9.8 : -12.2, s > 0 ? 12.2 : -9.8, 32, 60, Z2, Z3).intersect(outer));
  const mouth = box(-9.8, 9.8, 34, 70, Z2 - 1, Z3 - 1.8);
  const strap = [1, -1].map((s) => soft(rect(s * 16 - 1.6, s * 16 + 1.6, -11, 11), 0, 1.4).extrude(20).translate([0, 0, Z3 - 10]));
  return outer.subtract(inner).add(union([...cheeks, ...four.map((a) => lug(a).subtract(inner))])).subtract(union([...four.map(bore), wires, ...arch, mouth, ...strap, ...[-14, -7, 0, 7, 14].map((y) => slit(y, 8, 17.4, 3.4)),
    cyl(1.1, -30, 30, 32).rotate([0, 90, 0]).translate([0, CAM.y, CAM.z]), cyl(3.3, 0, 40, 64).rotate([90, 0, 0]).translate([0, -36, Z2 + 17]), upright([[-7.5, Z2 - 1], [7.5, Z2 - 1], [7.5, Z2 + 6.2], [4.5, Z2 + 9.2], [-4.5, Z2 + 9.2], [-7.5, Z2 + 6.2]], 30).translate([0, -56, 0])]));
})();
const arms = each(four, (a) => turn(arm.rotate([180, 0, 0]), a).translate([0, 0, Z1])); // they print on their flat backs
const printed = { arm, base, deck: deck.translate([0, 0, -Z1]), canopy: canopy.rotate([180, 0, 0]) };
if (process.argv[1].endsWith("swift-drone.mjs")) for (const [n, s] of Object.entries(printed)) save(`swift-drone-${n}`, s);

if (process.argv[1].endsWith("swift-drone.mjs") && process.argv[2] === "check") {
  const out = resolve(process.argv[3]), P = { arms, base, deck, canopy }, { bad, hit } = fits(), at = (s) => each(four, (a) => turn(s.translate([R, 0, 0]), a)), seat = Z1, rotor = seat + MOTOR.body;
  save("../whole/swift-drone", union(Object.values(P)).rotate([0, 0, 180]).simplify(0.03));
  const tilt = (s, d) => s.rotate([d, 0, 0]).translate([0, CAM.y, CAM.z]), cam = union([box(-9.5, 9.5, -8, 5, -9.5, 9.5), cyl(5, 0, 9, 48).rotate([-90, 0, 0])]);
  const B = {
    motors: at(union([cyl(MOTOR.d / 2, seat, seat + 2, 96), cyl(MOTOR.d / 2, seat, rotor, 96), cyl(2.5, rotor, seat + MOTOR.tall)])),
    props: at(cyl(PROP.big / 2, rotor, rotor + PROP.hub, 180)),
    esc: rect(-22.8, 22.8, -22, 22).offset(-2, "Round", 2, 24).offset(2, "Round", 2, 24).extrude(8).translate([0, 0, Z2 + 4]), fc: rect(-20.8, 20.8, -19.7, 19.7).extrude(7.8).translate([0, 0, Z2 + 14]),
    "stack screws": each([[1, 1], [1, -1], [-1, 1], [-1, -1]], ([x, y]) => union([cyl(2.85, 0, 1.65), cyl(1.5, 1.65, 26.6)]).translate([x * STACK, y * STACK, Z1 + 0.2])),
    vtx: rect(-14, 14, -50.1, -22.1).offset(-2, "Round", 2, 24).offset(2, "Round", 2, 24).extrude(7).translate([0, 0, Z2 + 1]), camera: tilt(cam, 25), battery: box(-18, 18, -38, 38, Z3 + 1, Z3 + 34),
    "arm screws": each(four, (a) => turn(union([cyl(1.5, 0.2, Z2).translate([BOLT[0], 0, 0]), cyl(2.85, Z2, Z2 + 1.65).translate([BOLT[0], 0, 0]), cyl(1.5, -2, Z2 + 5).translate([BOLT[1], 0, 0]), cyl(2.85, Z2 + 5, Z2 + 6.65).translate([BOLT[1], 0, 0])]), a)),
    "motor screws": at(each([0, 90, 180, 270], (a) => turn(union([cyl(1, seat - 5, seat).translate([6, 0, 0]), cyl(1.9, seat - 7, seat - 5.01).translate([6, 0, 0])]), a))), "XT60 lead": box(-6, 6, -70, -53, Z2 + 0.1, Z2 + 6),
  };
  const pk = Object.keys(P), bk = Object.keys(B);
  pk.forEach((a, i) => { pk.slice(i + 1).forEach((b) => hit(`${a} / ${b}`, P[a], P[b])); bk.forEach((b) => hit(`${a} / ${b}`, P[a], B[b])); });
  bk.forEach((a, i) => bk.slice(i + 1).forEach((b) => { if (!/motorsprops|motorsmotor|^escstack|^fcstack/.test(a + b)) hit(`${a} / ${b}`, B[a], B[b]); }));
  for (const d of [0, 10, 40, 50]) hit(`camera at ${d} degrees / canopy, deck, boards`, tilt(cam, d), union([canopy, deck, B.fc, B.esc]));
  hit("driver to the canopy screws / all", each(four, (a) => turn(cyl(2.6, Z2 + 6.7, 120).translate([BOLT[1], 0, 0]), a)), union([...pk.map((k) => P[k]), B.props, B.battery]));
  hit("driver to the motor screws / all", at(each([0, 90, 180, 270], (a) => turn(cyl(2, -80, seat - 5.1).translate([6, 0, 0]), a))), union(pk.map((k) => P[k])));
  hit("driver to the inner arm screws, canopy and boards off / deck", each(four, (a) => turn(cyl(2.6, Z2, 120).translate([BOLT[0], 0, 0]), a)), deck);
  hit("motor wires, 9 x 4 on each arm and through the arches / canopy", each([1, -1], (s) => box(20, 40, s * 12 - 4.5, s * 12 + 4.5, Z2 + 0.1, Z2 + 5).add(box(-40, -20, s * 12 - 4.5, s * 12 + 4.5, Z2 + 0.1, Z2 + 5))), canopy);
  const gap = (a, b, far = 12) => +a.minGap(b, far).toFixed(2), body = union([base, deck, canopy]);
  console.log("gaps, mm:", { "propeller to body": gap(B.props, body), "propeller to battery": gap(B.props, B.battery), "propeller to arm below": gap(B.props, arms, 30), "propeller to propeller": +(M * 2 - PROP.big).toFixed(1), "camera to canopy": gap(B.camera, canopy), "boards to canopy": gap(B.esc.add(B.fc), canopy), "screw tips to roof": +(Z3 - ROOF - (Z1 + 26.8)).toFixed(1), "ground below the motor seats": Z1 - 5 });
  // Weight and balance. The printed grams are the slicer's, in PETG HF.
  const g = { arm: 33.2, base: 37.1, deck: 25, canopy: 23 }, w = (k, s) => g[k] ?? s.volume() * PETG.rho, mid = (s) => middle(s).at;
  const list = [["4 arms", 4 * w("arm", arm), mid(arms)], ["base", w("base", base), mid(base)], ["deck", w("deck", deck), mid(deck)], ["canopy", w("canopy", canopy), mid(canopy)], ["4 motors 2203.5, with wires", 4 * MOTOR.g, [0, 0, seat + 7]], ["4 propellers", 4 * PROP.g, [0, 0, rotor + 3.5]], ["speed controller", 23.5, [0, 0, Z2 + 8]], ["flight controller", 10.5, [0, 0, Z2 + 18]],
    ["camera", 4.6, mid(B.camera)], ["video sender", 5.6, mid(B.vtx)], ["antenna, receiver", 9, [0, -58, Z2 + 18]], ["XT60 lead, capacitor", 22, [0, -30, Z2 + 8]], ["screws and nuts", 36, [0, 0, Z1]], ["battery 4S 1500", 164, mid(B.battery)], ["strap and pad", 9, [0, 0, Z3 + 10]]];
  const { W, at: cg } = balance(list), max = TABLE.at(-1), hover = fromTable(TABLE, W / 4), slide = -cg[1] * W / 173; cg[1] = 0;
  for (const r of list) console.log(`  ${r[0].padEnd(30)}${r[1].toFixed(1)} g`);
  const hoverW = 4 * hover.watts + 5;
  console.log({ allUp_g: +W.toFixed(0), frame_g: +list.slice(0, 4).reduce((s, r) => s + r[1], 0).toFixed(0), slideBatteryForward_mm: +slide.toFixed(1), centreOfGravityAfterThat: cg.map((x) => +x.toFixed(1)), propellerPlane_z: rotor + 3.5, thrustToWeight: +(4 * max[0] / W).toFixed(1), hoverShareOfThrust: +(W / 4 / max[0]).toFixed(3), hoverShareOfRpm: +(hover.rpm / max[2]).toFixed(2), hover_W: +hoverW.toFixed(0), hoverMinutes_80pct: +(22.2 * 0.8 / hoverW * 60).toFixed(1) });
  // The arm, held at its outer screw, which is softer than being held at the edge of the base.
  const tip = MOTOR.g + PROP.g, held = beam(arm, BOLT[1], R, tip), F = max[0] * G, Hz = (r) => Math.round(r / 60);
  console.log({ stiffnessUp_N_per_mm: +held.up.k.toFixed(0), stiffnessSide_N_per_mm: +held.side.k.toFixed(0), bendAtFullThrust_mm: +(F / held.up.k).toFixed(2), stressAtFullThrust_MPa: +(F * held.up.stressPerN).toFixed(2), safety: +(PETG.along / (F * held.up.stressPerN)).toFixed(0), layerShear_MPa: +(F * held.shearPerN).toFixed(2), layerSafety: +(PETG.across / Math.sqrt(3) / (F * held.shearPerN)).toFixed(0) });
  console.log({ resonanceUp_Hz: Math.round(held.up.hz), resonanceSide_Hz: Math.round(held.side.hz), motorAtHover_Hz: Hz(hover.rpm), motorAtHalfThrottle_Hz: Hz(TABLE[0][2]), motorAtFull_Hz: Hz(max[2]) });
  // Crash. One arm end takes everything, or a fall that soft ground stops within 15 mm on two arms.
  const strong = PETG.along / held.up.stressPerN, sideways = PETG.along / held.side.stressPerN, drop = W * G * (1000 / 15) / 2;
  console.log({ breaksAt_N_up: Math.round(strong), breaksAt_N_side: Math.round(sideways), fall1m_onTwoArms_N: Math.round(drop), safetyInThatFall: +(strong / drop).toFixed(1), oneArmHitsWall_breaksAbove_m_per_s: +(Math.sqrt(sideways ** 2 / (held.side.k * 1000) / (W / 1000))).toFixed(1) });
  // Heat: the maker measured 69 C after a minute at full throttle in 8 C air. The rise goes with the lost power, here all of it above the ideal power of the propeller.
  const lost = (g4, W4) => W4 - (g4 * G) ** 1.5 / Math.sqrt(2 * 1.2 * Math.PI * (PROP.d / 2000) ** 2), rise = (69 - 8) / lost(max[0], max[3]), warm = (x) => Math.round(30 + rise * lost(x, fromTable(TABLE, x).watts));
  console.log({ motorSkin_C_in30Cair: { hover: warm(W / 4), "twice hover": warm(W / 2), "half throttle": warm(TABLE[0][0]), "full throttle for a minute": warm(max[0]) }, petgSoftensAt_C: PETG.soft });
  Object.entries({ ...P, ...B }).forEach(([k, s]) => write(out, `s-${k.replace(/ /g, "-")}.stl`, s.rotate([0, 0, 180])));
  console.log(bad.length ? `NOT OK: ${bad.join("; ")}` : "all fits are clear");
}
