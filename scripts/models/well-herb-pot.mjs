// Well Herb Pot: a reeded pot with a water store under the earth. A foot of earth reaches down into the water and drinks for days. Water goes in through a spout at the side.
import { pathToFileURL } from "node:url";
import { Manifold } from "./kit.mjs";
import { clamp, cyl, RAD, reeds, smooth01, tip, turned } from "./house.mjs";
import { build, clear, done, within } from "./set.mjs";

export const D = { r: 66, foot: 55, h: 124, wall: 2, floor: 2.4, play: 0.5, well: 33, in: 2 };
const d = D, outR = (z) => d.foot + (d.r - d.foot) * Math.sin(clamp(z / d.h) * Math.PI / 2) ** 0.9, inR = (z) => outR(z) - d.wall - 1.4;
/** The spout: a round bay at the front of the outer pot, open at the top. */
const SPOUT = { x: 0, y: -d.r + 7, r: 12 };
export function outer() {
  const line = [[outR(0) - 1, 0], [outR(1), 1]]; for (let i = 1; i <= 30; i++) line.push([outR(1 + (d.h - 4) * i / 30), 1 + (d.h - 4) * i / 30]); for (let i = 1; i <= 8; i++) { const a = i / 8 * 90 * RAD; line.push([d.r - 3 * (1 - Math.cos(a)), d.h - 3 + 3 * Math.sin(a)]); }
  const hollow = [[inR(d.floor) - 1.5, d.floor], [inR(d.floor + 1.5), d.floor + 1.5]]; for (let i = 1; i <= 30; i++) { const z = d.floor + 1.5 + (d.h - d.floor) * i / 30; hollow.push([inR(Math.min(z, d.h)), z]); }
  return turned(line, reeds(48, 1.4), 576).subtract(turned(hollow, undefined, 192));
}
/** The inner pot hangs on its rim. A quarter of its wall steps back at the front, which leaves the way for the water. */
export function inner() {
  const g = d.play, R = (z) => inR(z) - g, bottom = d.well, foot = 17, deep = d.floor + 1.2;
  const shape = (grow) => { // grow 0 outside, negative inside
    const z0 = bottom - grow * 0.9;
    const body = turned([[foot + 3 + grow, z0 - 0.01], [R(bottom + 34) + grow, bottom + 34 - grow * 0.4], ...Array.from({ length: 12 }, (_, i) => { const z = bottom + 34 + (d.h - bottom - 34) * (i + 1) / 12; return [R(z) + grow, z]; }), ...(grow ? [[R(d.h) + grow, d.h + 5]] : [[R(d.h), d.h + 3.2]])], undefined, 192);
    return body.subtract(cyl(SPOUT.r + 1.6 - (grow ? -d.in : 0), 300, 96).translate([SPOUT.x, SPOUT.y, 0])); };
  let m = shape(0).subtract(shape(-d.in));
  // The foot that stands in the water, with slots for it to come in. It runs to a point, so nothing hangs in the air when it prints upside down.
  const tube = turned([[6, deep], [foot - 0.6, deep + 11], [foot, deep + 12.4], [foot + 1.5, bottom - 1], [foot + 2.6, bottom + 0.6]], undefined, 128).subtract(turned([[4, deep + 1.6], [foot - 2.2, deep + 12.4], [foot - 0.5, bottom + 0.9], [foot - 0.4, bottom + 1]], undefined, 128));
  const slots = Manifold.union(Array.from({ length: 10 }, (_, i) => Manifold.hull([[-1.1, 0], [1.1, 0], [-1.1, 12], [1.1, 12], [0, 13.4]].map(([x, z]) => [[foot - 8, x, deep + 6.5 + z], [foot + 5, x, deep + 6.5 + z]]).flat()).rotate([0, 0, i * 36])));
  m = m.add(tube.subtract(slots)); // the earth passes from the pot into the foot
  m = m.subtract(turned([[foot - 1.2, bottom - 3], [foot + 1.4, bottom + 6]], undefined, 128));
  // A rim that lies on the outer pot, with a notch where the spout is.
  const rim = turned([[R(d.h) - 1, d.h - 3], [R(d.h), d.h - 2.9], [R(d.h), d.h + 0.02], [d.r - 2.2, d.h + 0.03], [d.r - 1.4, d.h + 0.8], [d.r - 1.4, d.h + 2.6], [d.r - 2, d.h + 3.2]], undefined, 288).subtract(cyl(R(d.h) - d.in, 60, 192).translate([0, 0, d.h - 20]));
  return m.add(rim.subtract(cyl(SPOUT.r + 1.6, 300, 96).translate([SPOUT.x, SPOUT.y, 0])));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const o = outer(), i = inner(); build("well-herb-pot", [{ file: "well-herb-pot-pot", at: o }, { file: "well-herb-pot-insert", at: i, lay: [180, 0, 0], way: [[0, 0, 150]] }]);
  // Water up to the bottom of the pot, without what the foot of earth fills.
  let water = 0; for (let z = d.floor; z < d.well; z += 0.5) water += Math.PI * (inR(z) ** 2 - 17 ** 2 * (z > d.floor + 1.2 ? 1 : 0)) * 0.5; within("water it stores", water / 1000, 150, 400, "ml");
  let earth = 0; for (let z = d.well; z < d.h - 6; z++) earth += Math.PI * Math.min(inR(z) - 2.5, 17 + (z - d.well) * 1.6) ** 2; within("earth it takes", earth / 1e6, 0.5, 1.2, "l");
  const both = o.add(i); within("tips over when full of dry earth, at", tip(both, { density: 1.1, loads: [[earth / 1e6 * 0.6, 0, 0, 82]] }).degrees, 10, 90, "degrees"); clear("way for the water", both, cyl(5, 80).translate([0, -d.r + 14, d.well + 27]), 0.5); done();
}
