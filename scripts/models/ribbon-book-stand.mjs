// Ribbon Book Stand: one ribbon folded four times. The tower gets narrower and the slots lower on the way up, so everything stays above the foot.
// Drawn as a side view (x across, y up) and pushed out along z: it prints lying on its side, so every layer is the whole ribbon.
import { CrossSection, Manifold, save } from "./kit.mjs";

export const DEPTH = 140;                                // front to back
export const T = [9, 10, 8.5, 7.5, 7];                   // ribbon of each shelf, from the foot up: the lower ones carry more
export const BEND = [13.5, 12.5, 11, 9.5];               // ribbon at the middle of each bend
export const SLOTS = [50.5, 43, 40, 36.5];              // clear height, from the bottom up
export const ENDS = [[0, 188], [0, 186], [7, 186], [7, 179], [40, 179]]; // furthest left and right of each shelf, bends included
const CHAMFER = 1, SEG = 128, HOLLOW = 0.6;

/** Shelf i: y of its underside. Bend i joins shelf i and i + 1, on the left when i is even. */
export const under = (i) => SLOTS.slice(0, i).reduce((a, h, k) => a + h + T[k], 0);
export const bends = SLOTS.map((h, i) => { const left = i % 2 === 0, r = h / 2; return { left, r, x: left ? ENDS[i][0] + r + BEND[i] : ENDS[i][1] - r - BEND[i], y: under(i) + T[i] + r }; });
/** Shelf i between the two points where it runs flat (or its free end). */
export const flat = (i) => { const at = [bends[i - 1], bends[i]], l = at.find((b) => b?.left), r = at.find((b) => b && !b.left); return [l ? l.x : ENDS[i][0], r ? r.x : ENDS[i][1]]; };

const box = (x0, y0, x1, y1) => CrossSection.square([x1 - x0, y1 - y0]).translate([x0, y0]);
export function profile() {
  const parts = SLOTS.concat(0).map((_, i) => {
    const [a, b] = flat(i), y = under(i), l = i === SLOTS.length, r = i === 0, k = T[i] / 2; // the two free ends are fully round
    let s = box(l ? a + k : a, y, r ? b - k : b, y + T[i]);
    if (l) s = s.add(CrossSection.circle(k, SEG).translate([a + k, y + k]));
    if (r) s = s.add(CrossSection.circle(k, SEG).translate([b - k, y + k]));
    return s;
  });
  // Round inside, a slightly wider oval outside: the ribbon swells where it bends most and flows back into the shelves.
  for (const [i, { left, r, x, y }] of bends.entries()) for (const [t, y0, y1] of [[T[i], -100, 0], [T[i + 1], 0, 100]]) {
    const oval = CrossSection.circle(1, SEG * 2).scale([r + BEND[i], r + t]).subtract(CrossSection.circle(r, SEG * 2));
    parts.push(oval.intersect(left ? box(-100, y0, 0, y1) : box(0, y0, 100, y1)).translate([x, y]));
  }
  let s = CrossSection.union(parts);
  // The middle of the foot is lifted a little, so it stands on two pads and can't rock.
  const [a, b] = flat(0), p0 = a + 22, p1 = b - 26;
  return s.subtract(CrossSection.hull([box(p0, -1, p1, 0), box(p0 + 25, -1, p1 - 25, HOLLOW)])).simplify(0.002);
}
/** Pushes a side view out to height h with a 45 degree chamfer on both faces. */
function chamfered(section, h, c) {
  const to = new Map(), key = (x, y) => `${Math.round(x * 1e3)},${Math.round(y * 1e3)}`;
  for (const ring of section.toPolygons()) ring.forEach((p, i) => {
    const q = ring[(i + ring.length - 1) % ring.length], n = ring[(i + 1) % ring.length], u = [p[0] - q[0], p[1] - q[1]], w = [n[0] - p[0], n[1] - p[1]], lu = Math.hypot(...u), lw = Math.hypot(...w);
    const a = [-u[1] / lu, u[0] / lu], b = [-w[1] / lw, w[0] / lw], d = c / (1 + a[0] * b[0] + a[1] * b[1]); // inward, both neighbours moved by c
    to.set(key(...p), [p[0] + (a[0] + b[0]) * d, p[1] + (a[1] + b[1]) * d]);
  });
  return Manifold.extrude(section, h, 2).warp((v) => {
    const l = Math.round(v[2] / h * 3);
    if (l === 0 || l === 3) { const p = to.get(key(v[0], v[1])); if (!p) throw new Error(`no corner at ${v}`); v[0] = p[0]; v[1] = p[1]; }
    v[2] = [0, c, h - c, h][l];
  });
}
export const stand = () => chamfered(profile(), DEPTH, CHAMFER);
save("ribbon-book-stand", stand());
