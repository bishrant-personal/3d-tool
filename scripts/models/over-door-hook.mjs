// Over-Door Hook: a thin strap over the top of a door, wide and stiff where the coat hangs. Side view [y, z]: the door is at y 0 and behind it. Printed on its side, so strap and hooks are whole strands.
import { pathToFileURL } from "node:url";
import { curve } from "./house.mjs";
import { pen, prism, rect, smooth } from "./soft.mjs";
import { build, done, G, holds, PETG, within } from "./set.mjs";

export const D = { wide: 26, strap: 2.4, back: 34, front: 150, sizes: [35, 40, 45], play: 0.6 };
const d = D;
export function hook(door) {
  const t = d.strap, r = t / 2, Y = door + d.play, line = (p) => pen(p, 64);
  // Over the door: back leg, top and front in one line, with a little spring inwards on the back leg so it doesn't rattle.
  const strap = line(curve([[-Y - r + 1.4, -d.back, r], [-Y - r + 0.3, -d.back * 0.6, r], [-Y - r, -6, r]], 16)).add(line([[-Y - r, -6, r], [-Y - r, r, r], [r, r, r], [r, -56, r]]));
  const heel = line(curve([[-Y - r + 1.4, -d.back, r], [-Y - r - 1.2, -d.back - 5, r]], 4));
  // The front grows from the strap into two hooks, like a stem with two leaves.
  const stem = line(curve([[r, -30, r], [r + 0.5, -52, r + 0.5], [2.4, -76, 2.4], [2.9, -100, 2.9], [3.7, -122, 3.7], [8.5, -141, 4.2], [21, -149, 4.1], [34, -141, 3.7], [39.5, -126, 3], [40.5, -118, 3.2]], 24));
  const high = line(curve([[2.4, -78, 2.4], [6, -92, 3], [16, -97, 3], [25, -90, 2.8], [29.5, -76, 2.6], [31, -64, 2.6], [30.6, -58, 3]], 24));
  const all = smooth(strap.add(heel).add(stem).add(high), 2.4, 0).subtract(rect(Y, 200, 0.6).translate([-Y / 2, -100]));
  return prism(all, [[0, 0.7], [0.7, 0], [d.wide - 0.7, 0], [d.wide, 0.7]]);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const s of d.sizes) build(`over-door-hook-${s}`, [{ file: `over-door-hook-${s}`, at: hook(s) }], { whole: false });
  const W = (t) => d.wide * t * t / 6, kg = 2.5, F = kg * G; // on the outer hook, both hooks together
  holds("root of the lower hook", F * 34 / W(7.6), PETG.steady[0]); holds("root of the upper hook, 1.5 kg", 1.5 * G * 26 / W(5), PETG.steady[0]);
  // The load stands 34 mm in front of the door and turns the hook about its foot, 145 mm down. The top is pulled off the door by this much, and the back leg takes it.
  const pull = F * 34 / 140; holds("strap, stretched", F / (d.wide * d.strap), PETG.steady[0]); holds("back leg, bent by the pull at the top", pull * 14 / W(d.strap), PETG.steady[0]);
  within("room it takes over the door", d.strap, 1.5, 2.6); console.log(`  pull on the back leg ${pull.toFixed(1)} N`); done();
}
