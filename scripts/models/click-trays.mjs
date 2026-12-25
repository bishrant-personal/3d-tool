// Click Trays: drawer trays on a 75 mm grid. A small clip drops over two rims and clicks into dimples, flush with the rim, so trays still stack.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, rect, edge, smooth } from "./soft.mjs";

export const D = { grid: 75, gap: 0.4, h: 45, wall: 1.8, r: 13, foot: 4, stand: 1.2, floor: 2, round: 5.5, clip: 16, notch: 2.4, leg: 1.6, reach: 15, bump: 0.7 };
const d = D, box = (x, y, z) => Manifold.cube([x, y, z], true);
/** nx by ny units, middle at 0, 0. */
export function tray(nx, ny) {
  const w = nx * d.grid - d.gap, l = ny * d.grid - d.gap, plan = rect(w, l, d.r);
  // The foot steps in, so a tray stacks inside the rim of the one below and seems to float in the drawer.
  const body = prism(plan, [[0, d.foot + 0.4], [0.4, d.foot], [d.stand, d.foot], [d.stand + d.foot, 0], [d.h - 0.5, 0], [d.h, 0.5]]);
  const bowl = [...Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI / 2; return [d.floor + d.round * (1 - Math.cos(a)), d.wall + d.round * (1 - Math.sin(a))]; }), [d.h - 0.4, d.wall], [d.h + 0.1, d.wall - 0.5]];
  let m = body.subtract(prism(plan, bowl));
  const cut = [], seat = (x, y, a) => { // one clip place, drawn at the wall on the +x side
    cut.push(Manifold.hull([box(12, d.clip + 0.5 + 2, 0.02).translate([-1, 0, d.h + 1]), box(12, d.clip + 0.5 - 2 * d.notch, 0.02).translate([-1, 0, d.h - d.notch + 0.01])]).rotate([0, 0, a]).translate([x, y, 0]));
    const dimple = Manifold.hull([box(0.02, d.clip + 0.6, 2.6).translate([-d.wall + 0.9, 0, 0]), box(0.02, d.clip + 2.6, 4.6).translate([-d.wall - 0.1, 0, 0])]);
    cut.push(dimple.translate([0, 0, d.h - d.reach + 1.4]).rotate([0, 0, a]).translate([x, y, 0]));
  };
  for (let i = 0; i < ny; i++) { const y = (i - (ny - 1) / 2) * d.grid; seat(w / 2, y, 0); seat(-w / 2, y, 180); }
  for (let i = 0; i < nx; i++) { const x = (i - (nx - 1) / 2) * d.grid; seat(x, l / 2, 90); seat(x, -l / 2, -90); }
  return m.subtract(Manifold.union(cut));
}
/** Drawn from the side, [x, z], top at 0. Printed on its side, so the legs bend along the layers. */
export function clip() {
  const s = d.wall + d.gap / 2 + 0.1, o = s + d.leg, L = d.reach, b = d.bump, half = [[0, 0], [s + 0.1, 0], ...Array.from({ length: 9 }, (_, i) => [s + 0.1 + (d.leg - 0.1) * Math.sin(i / 8 * Math.PI / 2), -d.leg * 1.25 * (1 - Math.cos(i / 8 * Math.PI / 2))]).slice(1), [o, -L + 0.6], [o - 0.8, -L], [s, -L], [s - b, -L + 0.9], [s - b, -L + 1.9], [s, -L + 2.6], [s, -d.notch], [0, -d.notch]];
  const cs = new CrossSection([[...half.slice(1, -1).map(([x, z]) => [-x, z]), ...half.slice(1, -1).reverse()]], "EvenOdd");
  // The bridge narrows downwards at 45 degrees, like the seat in the rim, so the clip finds its own place.
  const k = d.notch, wedge = Manifold.hull([box(2 * s, k + 0.02, 0.01), box(2 * s, 0.01, k).translate([0, -k / 2, k / 2])]).translate([0, -k / 2, 0]);
  return prism(smooth(cs, 0, 0.3, 48), edge(d.clip, 0.4, 0.4, 1)).subtract(wedge).subtract(wedge.mirror([0, 0, 1]).translate([0, 0, d.clip]));
}
/** The clip in its place over the wall between two trays: x across the wall. */
export const seated = () => clip().rotate([90, 0, 0]).translate([0, d.clip / 2, d.h]);
export const LAYOUT = [[2, 2, -0.5, 0.5], [2, 1, -0.5, -1], [1, 2, 1, 0.5], [1, 1, 1, -1]], CLIPS = [[0.5, 0, 0], [0.5, 1, 0], [0.5, -1, 0], [-1, -0.5, 90], [0, -0.5, 90], [1, -0.5, 90]];
export const assembled = () => [["#e9e4d8", tray(2, 2)], ["#2f5d73", tray(2, 1)], ["#d9a441", tray(1, 2)], ["#e9e4d8", tray(1, 1)]].map(([c, m], i) => [c, m.translate([LAYOUT[i][2] * d.grid, LAYOUT[i][3] * d.grid, 0])]).concat(CLIPS.map(([x, y, a]) => ["#c4472f", seated().rotate([0, 0, a]).translate([x * d.grid, y * d.grid, 0])]));
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  save("click-trays-small", tray(1, 1).simplify(0.01)); save("click-trays-long", tray(2, 1).simplify(0.01)); save("click-trays-square", tray(2, 2).simplify(0.01)); save("click-trays-clip", clip());
  const g = d.grid, trays = LAYOUT.map(([a, b, x, y]) => tray(a, b).translate([x * g, y * g, 0])), clips = CLIPS.map(([x, y, a]) => seated().rotate([0, 0, a]).translate([x * g, y * g, 0]));
  save("../whole/click-trays", Manifold.union([...trays, ...clips]).simplify(0.03));
  const T = Manifold.union(trays), C = Manifold.union(clips), up = tray(2, 2).translate([-0.5 * g, 0.5 * g, 0]); let nest = 0; while (up.translate([0, 0, d.h - nest]).intersect(T.add(C)).volume() < 0.05 && nest < 6) nest += 0.05;
  console.log({ clipHits_mm3: T.intersect(C).volume(), lift1mm_hits: T.intersect(C.translate([0, 0, 1.2])).volume(), stacksIn_mm: nest.toFixed(2), strain: 1.5 * d.leg * (d.bump - 0.1) / (d.reach - 4) ** 2 });
}
