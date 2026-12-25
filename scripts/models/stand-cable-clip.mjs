// Stand cable clip: one S-shaped stroke. The big curl grips the tube of a microphone stand, the small curl holds the cable. Printed flat, so both springs bend along the layers.
import { pathToFileURL } from "node:url";
import { CrossSection, save } from "./kit.mjs";
import { disc, slab, soft } from "./music.mjs";

export const TUBES = [16, 20, 25], HIGH = 15, CABLE = 6.4, BACK = 3.3, LIP = 2.2, ARM = 123;
const RAD = Math.PI / 180;
/** A pen stroke: points [x, y, width] joined by round pieces. */
const stroke = (pts) => CrossSection.union(pts.slice(1).map((q, i) => CrossSection.hull([disc(pts[i][2] / 2, pts[i][0], pts[i][1], 40), disc(q[2] / 2, q[0], q[1], 40)])));
export const place = (d) => [-(d / 2 + BACK / 2 + CABLE / 2 + 1.1), 0];
export function clip(d) {
  const r = d / 2 - 0.1, arm = (s) => { // from the back of the ring to the lip, then a short turn outwards
    const pts = []; let x, y, w;
    for (let a = 0; a <= ARM; a += 3) { w = BACK + (LIP - BACK) * a / ARM; const R = r + w / 2; x = -R * Math.cos(a * RAD); y = s * R * Math.sin(a * RAD); pts.push([x, y, w]); }
    for (let k = 1, t = ARM; k <= 14; k++) { t -= 6; x += 0.42 * Math.sin(t * RAD); y += s * 0.42 * Math.cos(t * RAD); pts.push([x, y, w + 0.06 * k]); }
    return pts; };
  const o = place(d), curl = []; for (let a = 0; a <= 212; a += 4) { const w = 2.6 - 0.8 * Math.min(1, a / 200) + (a > 180 ? (a - 180) / 40 : 0), R = CABLE / 2 + w / 2 + (a > 180 ? ((a - 180) / 32) ** 2 * 0.5 : 0); curl.push([o[0] + R * Math.cos(-a * RAD), o[1] + R * Math.sin(-a * RAD), w]); }
  // The two strokes flow into each other on the closed side only.
  const all = stroke(arm(1)).add(stroke(arm(-1))).add(stroke(curl)), below = soft(all, 5, 0).intersect(CrossSection.square([60, 40]).translate([o[0] - 30, -40]));
  const near = below.intersect(CrossSection.square([12, 14]).translate([o[0] - 1, -14]));
  const body = soft(all.add(near), 0.6, 0.6).subtract(disc(r, 0, 0, 192)).subtract(disc(CABLE / 2, ...o, 96));
  return slab(body, HIGH, { low: 0.6, high: 1.0001, step: 0.6 }).simplify(0.01);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  for (const d of TUBES) {
    const s = clip(d); save(`stand-cable-clip-${d}`, s);
    // Strain at the back of the ring when the lips move out until the tube passes; worked out for the full thickness of the back.
    const phi = ARM * RAD, R = d / 2 + 1.4, move = d / 2 * (1 - Math.sin(phi)); let I = 0; for (let k = 0; k < 500; k++) { const a = phi * (k + .5) / 500, t = BACK + (LIP - BACK) * a / phi; I += (Math.cos(a) - Math.cos(phi)) ** 2 * phi / 500 * (BACK / t) ** 3; }
    const flat = s.slice(7), rod = (dia, o) => disc(dia / 2, ...o, 96);
    // The narrowest way in for the cable, measured by pushing a disc out along the opening.
    let way = 0; const o = place(d); for (let deg = 60; deg < 200; deg += 4) for (let w = 7; w > way; w -= 0.1) { let ok = true; for (let u = 0; u < 9 && ok; u += 0.3) ok = flat.intersect(rod(w, [o[0] + u * Math.cos(deg * RAD), u * Math.sin(deg * RAD)])).isEmpty(); if (ok) way = w; }
    console.log(d, { lipMoves: +move.toFixed(2), strain_pct: +(100 * move * (1 - Math.cos(phi)) * BACK / (2 * R * R * I)).toFixed(2), push_N: +(move * 1900 * HIGH * BACK ** 3 / 12 / (R ** 3 * I)).toFixed(0), tubeOverlap_mm2: +flat.intersect(rod(d, [0, 0])).area().toFixed(2), cableMouth_mm: +way.toFixed(1) });
  }
  save("../whole/stand-cable-clip", TUBES.map((d, i) => clip(d).translate([[0, 38, 82][i], 0, 0])).reduce((a, b) => a.add(b)));
}
