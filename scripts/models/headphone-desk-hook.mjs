// Hook for headphones that clamps on the edge of a desk. Seen from the side: x away from the desk, y up, z along the desk edge. The frame prints on its side, so the layers run along the hook and round the clamp.
import { BOLT, CrossSection, Manifold, STAR, box, box2, cyl, disc, hex, poly, smooth, soft, star, starCap } from "./camera.mjs";
import { build, clear, done, G, holds, PETG, stops, within } from "./set.mjs";

const W = 38, OPEN = 50, TOP = 9, SPINE = 13, ARM = 42, LOW = 13, BX = -23, B = { ...BOLT.m6, t: 4.2 }, NUT6 = { af: 10, t: 5 }; // ours. The desk sits between y = 0 and y = -OPEN, its edge at x = 0
export function frame() {
  const h = (...c) => CrossSection.hull(c), d = (r, x, y) => disc(r, 160).translate([x, y]), yB = -OPEN - LOW;
  const top = h(d(3, -ARM + 3, 3.2), d(TOP / 2, -4, TOP / 2), d(TOP / 2, SPINE - TOP / 2, TOP / 2)), spine = h(d(4, SPINE - 4, TOP - 4), d(4, SPINE - 4, yB + 4), box2(2, 2).translate([1, TOP - 1]), box2(2, 2).translate([1, yB + 1])), low = h(d(5, BX - 6, yB + 6), d(3, BX - 8, -OPEN - 3), box2(2, LOW).translate([SPINE - 6, -OPEN - LOW / 2]));
  let s = soft(smooth(top.add(spine).add(low), 7, 1.8), W, { top: 1.7, bottom: 1 });
  // The hook: out from the foot of the spine, then round and up to a lip. Its top is crowned across, so the headband lies on a round back and not on an edge.
  const line = [[SPINE - 7, yB + 5.5, 0], [44, yB + 5.5, 0], ...Array.from({ length: 13 }, (_, i) => { const a = (i + 1) / 13 * 1.15; return [44 + 17 * Math.sin(a), yB + 5.5 + 17 * (1 - Math.cos(a)), a]; })], R = 38;
  const ring = ([x, y, a], thick, grow = 0) => { const pts = []; for (let i = 0; i <= 16; i++) { const z = 0.6 + (W - 1.2) * i / 16, top = thick - 5.5 - (R - Math.sqrt(R * R - (z - W / 2) ** 2)); pts.push([top, z]); } pts.push([-4.7 + grow, 0], [-4.7 + grow, W], [pts[0][0] - 1, 0], [pts[0][0] - 1, W], [-5.5 + grow, 0.8], [-5.5 + grow, W - 0.8]); return pts.map(([n, z]) => [x - Math.sin(a) * n, y + Math.cos(a) * n, z]); };
  const thick = (i) => 12 - 3 * Math.max(0, i - 1) / 13, hook = line.slice(1).map((p, i) => Manifold.hull([...ring(line[i], thick(i)), ...ring(p, thick(i + 1))])), [ex, ey, ea] = line.at(-1);
  hook.push(Manifold.hull([...ring(line.at(-1), 9), ...ring([ex + 2.4 * Math.cos(ea), ey + 2.4 * Math.sin(ea), ea], 7.4, 1.6), ...ring([ex + 3.4 * Math.cos(ea), ey + 3.4 * Math.sin(ea), ea], 5.6, 3.2).filter(([, , z]) => z > 1.4 && z < W - 1.4)]));
  s = Manifold.union([s, ...hook]);
  // The steel nut drops in from above into the lower arm and carries the push of the bolt.
  const lie = (m) => m.rotate([-90, 0, 0]);
  s = s.subtract(lie(cyl(B.hole / 2, 60)).translate([BX, yB - 10, W / 2])).subtract(lie(hex(NUT6.af + 0.25, NUT6.t + 0.4)).translate([BX, yB + 3.4, W / 2])).subtract(box(BX - (NUT6.af + 0.25) / Math.sqrt(3), BX + (NUT6.af + 0.25) / Math.sqrt(3), yB + 3.4, yB + 3.4 + NUT6.t + 0.4, W / 2, W + 5).intersect(box(-99, 99, -99, 99, 0, W + 5)));
  return s;
}
/** Soft foot for the end of the bolt, in TPU. */
export const foot = () => soft(disc(12, 128), 9, { top: 1.6, bottom: 0.8 }).subtract(cyl(5.8 / 2, 20).translate([0, 0, 3.4]));
if (process.argv[1].endsWith("headphone-desk-hook.mjs")) {
  const f = frame(), yB = -OPEN - LOW, lie = (m) => m.rotate([-90, 0, 0]), LONG = 50, tip = -20, headY = tip - LONG, mid = W / 2;
  // Bolt M6 x 50, turned up to a desk of 17 mm.
  const at = (m) => lie(m).translate([BX, headY - STAR.floor - B.t, mid]), up = (m) => m.rotate([90, 0, 0]);
  const knob = at(star(B).mirror([0, 0, 1]).translate([0, 0, STAR.floor + B.t])), capA = at(starCap(B).mirror([0, 0, 1]).translate([0, 0, STAR.floor + B.t])), pad = lie(foot().rotate([180, 0, 0]).translate([0, 0, 9])).translate([BX, tip - 5.6, mid]);
  build("headphone-desk-hook", [{ file: "headphone-desk-hook-frame", at: up(f), lay: [-90, 0, 0] }, { file: "headphone-desk-hook-knob", at: up(knob.mirror([1, 0, 0]).translate([2 * BX, 0, 0])), lay: [180, 0, 0], way: [[0, 0, -60]], screw: 1 }, { file: "headphone-desk-hook-cap", at: up(capA), lay: [0, 0, 0], way: [[0, 0, -14]] }, { file: "headphone-desk-hook-foot", at: up(pad), lay: [180, 0, 0], way: [[0, 0, 8], [0, -60, 8]] }]);
  const bolt = lie(cyl(3, LONG)).translate([BX, headY, mid]), nut = lie(hex(NUT6.af, NUT6.t)).translate([BX, yB + 3.6, mid]); clear("bolt", f, bolt); clear("nut", f, nut); stops("nut can't turn", nut.translate([-BX, 0, -mid]).rotate([0, 14, 0]).translate([BX, 0, mid]), f, [0, 0, 0], 0.5);
  within("thickest desk", OPEN - 6, 44, 46); within("thinnest desk, bolt M6 x 50 with the knob against the arm", OPEN + LOW - (LONG - STAR.floor) - 3.4, 10, 15); within("width under the headband", W, 35, 45);
  const kg = 0.6, w = kg * G; holds("hook, three times 600 g at its end", 3 * w * 42 / (W * 9 ** 2 / 6), PETG.pull[0], "MPa", 5); holds("hook, 600 g for good", w * 42 / (W * 9 ** 2 / 6), PETG.steady[0], "MPa", 3);
  const F = 200; holds("clamp frame, screwed with 200 N", F * (SPINE / 2 - BX) / (W * SPINE ** 2 / 6) + F / (W * SPINE), PETG.steady[0], "MPa", 1.4); holds("clamp frame, screwed too hard with 500 N", 500 * (SPINE / 2 - BX) / (W * SPINE ** 2 / 6) + 500 / (W * SPINE), PETG.pull[0], "MPa", 2);
  holds("lower arm at the bolt", F * 28 / ((W - B.hole) * LOW ** 2 / 6), PETG.steady[0], "MPa", 1.2); holds("tips off the desk with 600 g", w * 55, 60 * (ARM - 3) * 0.6, "N mm", 3); done();
}
