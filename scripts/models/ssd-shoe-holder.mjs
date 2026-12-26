// Holder for a Samsung T7 drive on a camera's accessory shoe. x across, y up, z from the back plate to the front; it prints on its back, so the shoe foot is made of whole layers.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { X, Y, across, crossings, gap, part } from "./gauge.mjs";
import { clear, done, holds, PETG, within } from "./set.mjs";
import { CrossSection, FOOT, box, box2, cyl, disc, poly, shoe, shoeFoot, soft } from "./camera.mjs";

export const SSD = { w: 57, h: 85, t: 8 }, BACK = 2.4, WALL = 2.6, GAP = 0.3, LIP = 2.2, NECK = 4; // NECK: from the lips of the shoe up to the case. ISO 518 lets a camera rise 2 mm above its shoe out to 25 mm each side; add lips of 1.5 mm and 0.35 mm of play
const iw = SSD.w + 2 * GAP, W = iw + 2 * WALL, IN = SSD.t + 0.35, DEEP = BACK + IN + 2.4, TALL = 62, FLOOR = 3;
const span = (w, y0, y1, r) => box2(w, y1 - y0, r).translate([0, (y0 + y1) / 2]);
export function holder() {
  // Back plate with a round window; its top carries the latch.
  const Y0 = -FLOOR, plan = CrossSection.hull([span(W, Y0, 30, 7), span(W, 30, TALL, 2.6)]);
  let s = soft(plan, DEEP, { top: 1.2, bottom: 0.7 });
  // The room for the drive: straight in from the top, with 45 degree edges that hold its front.
  const room = poly([[-iw / 2, 0], [iw / 2, 0], [iw / 2, IN], [iw / 2 - LIP, IN + LIP], [iw / 2 - LIP, 9 + IN], [-iw / 2 + LIP, 9 + IN], [-iw / 2 + LIP, IN + LIP], [-iw / 2, IN]]).translate([0, BACK]);
  const drive = room.extrude(200).rotate([90, 0, 0]).translate([0, 200, 0]);
  s = s.subtract(drive);
  // Open front with a wide round cut, so the drive stays cool and its light can be seen.
  s = s.subtract(soft(span(iw - 2 * LIP - 5, 7, 200, 14), 20, { top: 0, bottom: 0 }).translate([0, 0, BACK + 1]));
  // From the side the walls run down to the back plate in one long curve.
  const swoop = CrossSection.hull([box2(BACK + 0.01, TALL + 20).translate([BACK / 2, TALL / 2]), box2(DEEP + 2, 20).translate([DEEP / 2, 0]), disc(11, 256).translate([DEEP - 11, TALL - 24]), box2(2, 2).translate([BACK + 1, TALL - 5])]); // [z, y]
  s = s.intersect(swoop.extrude(200).transform([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, -100, 0, 0, 1]));
  // Latch: a tongue of the back plate, cut free on both sides, with a small hook over the top edge of the drive.
  const LX = 19, lw = 13, top = SSD.h + 0.5, tongue = soft(span(lw, TALL - 34, top + 4.6, 3).translate([LX, 0]), BACK - 0.3, { top: 0.4, bottom: 0.5 });
  const hook = poly([[top, 0], [top + 4.2, 0], [top + 4.2, BACK - 0.4], [top + 1.4, BACK + 1.9], [top, BACK + 1.9]]).extrude(lw - 2).rotate([90, 0, 90]).translate([LX - lw / 2 + 1, 0, 0]);
  const free = [-1, 1].map((k) => box2(1.6, 60, 0.79).translate([LX + k * (lw / 2 + 0.8), TALL - 30 + 30]));
  const slots = CrossSection.union(free).extrude(BACK + 0.2).translate([0, 0, -0.1]);
  const vent = cyl(15, 20, 160).translate([-9, 36, -5]);
  s = s.subtract(slots).subtract(vent).add(tongue.intersect(box(-99, 99, TALL - 34, 99, -1, 9))).add(hook);
  // The shoe foot all our parts share, as deep as the case, with ridges that hold it in a loose shoe.
  return s.add(shoeFoot(DEEP, { gap: NECK }).translate([0, Y0, 0]));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const h = holder(); save("ssd-shoe-holder", h.simplify(0.01));
  const ssd = soft(span(SSD.w, 0.1, SSD.h + 0.1, 5), SSD.t, { top: 1, bottom: 1 }).translate([0, 0, BACK + 0.1]);
  save("../whole/ssd-shoe-holder", h.rotate([90, 0, 0]).simplify(0.01));
  const g = 9.81, m = 0.072 * g * 5 * (FLOOR + NECK + 1.8 + SSD.h / 2), rail = shoe().translate([0, -FLOOR - NECK + 1.65, 0]); // the drive shaken sideways at five times its weight
  clear("drive", h, ssd); within("foot in the narrowest shoe, only the ridges touch", h.intersect(rail).volume(), 0.01, 3, "mm3"); within("foot, how deep", DEEP, 10, 19); within("room for the plug beside the latch", 19 - 6.5, 12, 20);
  { const f = "ssd-shoe-holder", y0 = part(f).solid.boundingBox().min[1], in0 = y0 + FOOT.t + NECK + FLOOR, foot = crossings(f, [8, -99, 8], Y).map((v) => v - 99 - y0);
    within("file: foot, how thick (slot 2.0 to 2.15)", foot[1] - foot[0], 1.75, 1.85); within("file: foot, how wide without the ridges (slot 18.6 to 18.8)", across(f, [-99, y0 + 0.4, 8], X), 18.1, 18.3); within("file: neck (opening 12.5 to 12.9)", across(f, [-99, y0 + 3, 8], X), 11.9, 12.1);
    within("file: under the case above the shoe, foot at its lowest", foot[2] - foot[1] - 1.5 - 0.35, 2, 3); within("file: pocket, how wide for 57 mm", gap(f, [0, in0 + 5, 6], X), 57.5, 57.8); }
  holds("latch lifted over the edge", 100 * 1.5 * (BACK - 0.3) * 1.9 / 45 ** 2, 100 * PETG.bend, "%", 2); holds("neck of the foot", m / (DEEP * 12 ** 2 / 6), PETG.pull[0], "MPa", 3); holds("lips of the foot bent", (m / 15) * 3.1 / (DEEP * 0.5 * FOOT.t ** 2 / 6), PETG.pull[0], "MPa", 2); done();
}
