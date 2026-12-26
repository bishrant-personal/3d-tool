// Cap Key: a round grip with a toothed cone inside. Pressed on a screw cap it wedges and the teeth take hold, whatever the size.
import { pathToFileURL } from "node:url";
import { loft } from "./kit.mjs";
import { cyl, RAD, reeds, turned } from "./house.mjs";
import { build, clear, done, holds, PETG, within } from "./set.mjs";

export const D = { wide: 45, narrow: 25, deep: 31, floor: 3, teeth: 30, tooth: 1.1, r: 39, lobes: 12 };
const d = D, H = d.floor + d.deep;
/** Cone with teeth, wide at the top. Each tooth stands steeper on the side that opens a cap, which turns clockwise as you look into the cone. */
const cone = (() => { const n = d.teeth * 8, row = (r, z) => Array.from({ length: n }, (_, j) => { const f = (j % 8) / 8, a = j / n * 2 * Math.PI, k = r + d.tooth * (f < 0.25 ? 0.5 - f / 0.25 : (f - 0.25) / 0.75 - 0.5); return [k * Math.cos(a), k * Math.sin(a), z]; });
  return loft([row(d.narrow / 2, 0), row(d.wide / 2, d.deep), row(d.wide / 2 + 3, d.deep + 3)]); })();
export function key() {
  // Twelve thick reeds for the fingers, a slight twist in the way you turn, and a round edge above.
  const line = [[d.r - 1, 0], [d.r, 1]]; for (let i = 1; i <= 16; i++) line.push([d.r, 1 + (H - 7) * i / 16]);
  for (let i = 0; i <= 12; i++) { const a = i / 12 * 90 * RAD; line.push([d.r - 6 * (1 - Math.cos(a)), H - 6 + 6 * Math.sin(a)]); }
  return turned(line, reeds(d.lobes, 3.6, 0.09), 432).subtract(cone.translate([0, 0, d.floor])).subtract(cyl(4, 20, 64).translate([0, 0, -5]));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const k = key(); build("cap-key", [{ file: "cap-key", at: k }], { whole: false });
  for (const cap of [27, 30.5, 33, 38, 42]) { const z = d.floor + d.deep * (cap - d.narrow) / (d.wide - d.narrow); within(`cap ${cap} mm goes in by`, H - z, 4, 32); }
  const half = Math.atan((d.wide - d.narrow) / 2 / d.deep) / RAD; within("half angle of the cone, it wedges below atan(0.35)", half, 10, 19.3, "degrees");
  // 3 Nm is more than a tight soda cap asks (about 2). The hand turns at 39 mm, the cap at 15.
  const F = 3000 / 15 / d.teeth; holds("a tooth, 3 Nm on a 30 mm cap over 6 mm of its height", F * d.tooth / 2 / (6 * (0.25 * Math.PI * 30 / d.teeth * 3) ** 2 / 6), PETG.pull[0]);
  const press = 60 / Math.tan(half * RAD), wall = d.r - 3.6 - d.wide / 2; holds("the ring round the cone, pushed on with 60 N", press / (2 * Math.PI) / (wall * 9), PETG.pull[1]); console.log(`  leverage over bare fingers on a 30 mm cap: ${(d.r / 15).toFixed(1)} times`); done();
}
