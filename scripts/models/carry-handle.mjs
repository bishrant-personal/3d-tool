// Carry Handle: a round grip with a hook at each end for the handles of shopping bags. Drawn flat [x, z] and printed flat, so the load pulls along the layers.
import { pathToFileURL } from "node:url";
import { pen, prism, smooth } from "./soft.mjs";
import { curve } from "./house.mjs";
import { build, done, G, holds, PETG, within } from "./set.mjs";

export const D = { thick: 25, grip: 96, bar: 10.5, hook: 5.4 };
const d = D;
export function handle() {
  const half = [[0, 6.5, d.bar + 0.8], [20, 5, d.bar + 0.4], [39, 0.5, 9.6], [52, -8, 7.8], [57.5, -21, 6.3], [57.5, -34, 5.6], [65, -44.5, 5.4], [76, -43, 5], [82, -33.5, 4.5], [83, -25, 4.3]];
  const all = smooth(pen(curve([...half.slice(1).reverse().map(([x, z, r]) => [-x, z, r]), ...half], 30), 128), 5, 2);
  return prism(all, [[0, 3], [0.5, 2.2], [1.6, 0.9], [3.2, 0], [d.thick - 3.2, 0], [d.thick - 1.6, 0.9], [d.thick - 0.5, 2.2], [d.thick, 3]]);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const h = handle(); build("carry-handle", [{ file: "carry-handle", at: h }], { whole: false });
  // 12 kg, half on each side, held for a long walk; and a jerk of twice that.
  const F = 12 * G / 2, W = (t) => d.thick * t * t / 6; within("room for four fingers", 96, 85, 110);
  holds("grip, bent between hand and hook", F * 34 / W(20), PETG.steady[0]); holds("root of the hook, 12 kg all day", F * 15 / W(11), PETG.steady[0]); holds("root of the hook, jerked at three times", 3 * F * 15 / W(11), PETG.pull[0]); done();
}
