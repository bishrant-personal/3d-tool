// Honeycomb grid for a speedlight: keeps the light in a spot. Two flat wings lie along the sides of the flash head and one hook-and-loop strap goes round both. Prints with its front on the plate.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, box, box2, soft } from "./camera.mjs";
import { load, rays } from "./measure-optics.mjs";
import { build, done, holds, PETG, within } from "./set.mjs";

/** The widest head that goes between the wings. Measured on your own flash; 6 mm narrower still holds. */
export const SIZES = [68, 74, 80];
const HIGH = 52, CELL = 5, WEB = 0.86, DEEP = 15, OFF = 3, WING = 30, T = 1.8, RIM = 2.2, STRAP = 21; // ours; light leaves at up to atan(CELL / DEEP) to each side
export function grid(w) {
  const W = w + 1, OX = W + 2 * T, OY = HIGH + 2 * RIM, inner = box2(W - 2 * 2.4, HIGH, 3), p = CELL + WEB, cells = [];
  const six = CrossSection.circle(CELL / Math.sqrt(3), 6).rotate(30);
  for (let j = -9; j <= 9; j++) for (let i = -12; i <= 12; i++) cells.push(six.translate([(i + (j & 1) / 2) * p, j * p * Math.sqrt(3) / 2]));
  const open = CrossSection.union(cells).intersect(inner).offset(-0.7, "Round", 2, 8).offset(0.7, "Miter", 4);
  let s = soft(box2(OX, OY, 4.5), DEEP, { top: 0, bottom: 1 }).subtract(open.extrude(DEEP + 2).translate([0, 0, -1]));
  // The head rests on this rim, so nothing touches its window. Gaps in the rim let warm air out.
  const rim = soft(box2(OX, OY, 4.5).subtract(inner), OFF, { top: 0.5, bottom: 0 }).translate([0, 0, DEEP - 0.01]).subtract(Manifold.union([-1, 1].flatMap((k) => [-18, 0, 18].map((x) => box(x - 5, x + 5, -4, 4, DEEP, DEEP + 9).translate([0, k * HIGH / 2, 0])))));
  // Four fingers on the rim: a head 6 mm narrower than the wings still rests on them, even when it sits to one side.
  const fingers = Manifold.union([-1, 1].flatMap((k) => [-1, 1].map((q) => box(W / 2 - 8.5, W / 2, -3, 3, DEEP - 0.01, DEEP + OFF).translate([0, q * 14, 0]).scale([k, 1, 1]))));
  s = s.add(rim).add(fingers);
  const wide = 34, side = soft(box2(WING + DEEP + OFF - 2, wide, 6).translate([(WING + DEEP + OFF - 2) / 2, 0]), T, { top: 0.6, bottom: 0.3, round: false }); // drawn flat: x runs up the wing
  const wing = side.transform([0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1]).translate([W / 2 + T, 0, 2]);
  // A foot along the root spreads the bend, two low ribs outside keep the strap in its lane.
  const at = DEEP + OFF, foot = Manifold.hull([[W / 2 + 0.2, at - 0.5], [W / 2 + T, at - 0.5], [W / 2 + T, at + 5], [W / 2 + 0.9, at + 5]].flatMap(([x, z]) => [-15, 15].map((y) => [x, y, z])));
  const ribs = [at + 4.2, at + 4.2 + STRAP + 1.4].map((z) => Manifold.hull([[W / 2 + T - 0.2, z - 1.2], [W / 2 + T + 1, z], [W / 2 + T - 0.2, z + 1.2]].flatMap(([x, q]) => [-13, 13].map((y) => [x, y, q]))));
  const one = Manifold.union([wing, foot, ...ribs]); return s.add(one).add(one.mirror([1, 0, 0]));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const w of SIZES) {
    build(`flash-grid~${w}`, [{ file: `flash-grid-${w}`, at: grid(w) }], { whole: false });
    const m = load(`flash-grid-${w}`), side = rays(m, DEEP + OFF - 0.6, 0, 0, 14)[0], room = rays(m, 30, 0, 0, 0)[0]; within(`${w}: finger under a head ${w - 6} mm wide pushed to one side`, w - 6 - room - side, 0.5, 4); within(`${w}: play of a head ${w} mm wide`, 2 * room - w, 0.8, 1.2);
    const L = WING - 5, d = 3; holds(`${w}: wings bent in ${d} mm by the strap, at their root`, 100 * 1.5 * T * d / L ** 2, 100 * PETG.across * 2, "%", 2);
  }
  within("light leaves at most this far to a side", Math.atan(CELL / DEEP) * 180 / Math.PI, 17, 20, "degrees"); within("open part of the front", 100 * (CELL / (CELL + WEB)) ** 2, 70, 85, "%");
  build("flash-grid", [{ file: "flash-grid-74", at: grid(74).rotate([90, 0, 0]).rotate([0, 0, 180]), lay: [0, 0, 0] }], { only: true }); done();
}
