// node scripts/models/land-check.mjs: measures the finished land files, not the drawing: plates, locks, seams, heights and temple sizes, against what they should be. Ends with an error if one is off.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { READY } from "./kit.mjs";
import { FITS, KEY, kit, LAND, SEAT, STUD } from "../../src/land.ts";
import { geometry, toSolid, weld } from "../../src/solid.ts";

const g = await geometry(), k = kit(g), n2 = (x) => +x.toFixed(2), n3 = (x) => +x.toFixed(3); let bad = 0;
const must = (what, value, from, to) => { const ok = value >= from - 0.001 && value <= to + 0.001; if (!ok) bad++; console.log(`${ok ? "ok " : "OFF"} ${what}: ${n3(value)} (${from === to ? from : `${from} to ${to}`})`); };
const points = (file) => { const b = readFileSync(join(READY, `${file}.stl`)), p = new Float32Array(b.readUInt32LE(80) * 9); for (let i = 0; i < p.length; i++) p[i] = b.readFloatLE(96 + Math.floor(i / 9) * 50 + i % 9 * 4); return p; };
const solid = async (file) => { const m = await toSolid([weld(points(file))]); must(`${file} is one closed solid`, m.status() === "NoError" ? m.decompose().length : 0, 1, 1); return m; };
const box = (polygon) => { const x = polygon.map((p) => p[0]), y = polygon.map((p) => p[1]); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; }, spread = (m) => { const b = m.boundingBox(); return b.max.map((v, i) => v - b.min[i]); }, overlap = (a, b) => a.intersect(b).volume();

console.log("\nPlates");
const plates = {};
for (const S of [100, 150, 200, 250]) {
  const m = plates[S] = await solid(`land-plates-plate${S === LAND.square ? "" : `-${S}`}`), size = spread(m), bars = m.slice(LAND.plate + 1).toPolygons().map(box), N = S / LAND.grid;
  must(`${S} mm: width`, size[0], S - 2 * LAND.seam, S - 2 * LAND.seam); must(`${S} mm: depth`, size[1], S - 2 * LAND.seam, S - 2 * LAND.seam); must(`${S} mm: height with bars`, size[2], LAND.plate + SEAT.bars, LAND.plate + SEAT.bars); must(`${S} mm: bars`, bars.length, 2 * N * N, 2 * N * N);
  must(`${S} mm: furthest bar from the 50 mm grid`, Math.max(...bars.map(([a, b]) => Math.abs(((a + b) / 2 / LAND.grid + N / 2 - 0.5) % 1)).map((v) => LAND.grid * Math.min(v, 1 - v))), 0, 0.002);
  const top = m.trimByPlane([0, 0, -1], -LAND.plate + 0.001).slice(LAND.plate - 0.002).area(), just = m.slice(LAND.plate - 0.1).area(); must(`${S} mm: the top is level right across, share of the area 0.1 mm lower`, top / just, 0.95, 1);
}
console.log("\nKey, stud and block in the plate, as drawn");
const P = plates[150], key = await solid("land-plates-key"), stud = await solid("land-plates-stud"), plain = await solid("land-plates-plain"), up = (m, z) => m.translate([0, 0, z]), next = P.rotate([0, 0, 90]).translate([150, 0, 0]), set = up(key, 2).translate([75, 0, 0]), stands = stud.translate([0, 0, -STUD.thick / 2]).rotate([90, 0, 0]).translate([0, 0, 0.1]), block = up(plain, LAND.plate), tidy = new Map();
must("neighbours overlap, mm3", overlap(P, next), 0, 0); must("key below the top", LAND.plate - 2 - key.boundingBox().max[2], 0.2, 0.5); must("key squeezed by its ribs only, mm3", overlap(P.add(next), set), 0.05, 2);
must("stud squeezed at the ends of its foot only, mm3", overlap(P, stands), 0.02, 0.6); for (const a of [0, 90, 180, 270]) must(`block turned ${a} touches the plate, mm3`, overlap(P, block.rotate([0, 0, a])), 0, 0.001);
must("the hook leans on the block, mm3", overlap(block, stands), 0.05, 0.6);
const until = (move, hit) => { for (let d = 0; d <= 3; d += 0.01) if (hit(move(d)) > 0.002) return n2(d); return 3; };
for (const [way, x, y] of [["sideways", 1, 0], ["along", 0, 1]]) must(`block free ${way}, each way, mm`, until((d) => block.translate([d * x, d * y, 0]), (m) => overlap(m, P)), 0.03, 0.07);

// How far a print is from its drawing, each side of a joint, taken together: + is tighter. P1P, PLA, 20 mm cube: 0.02 to 0.05 mm small each side (Terrapin Works, 2023). Holes of 5 mm: 0.09 mm small each side in PLA, 0.11 in PETG (Bambu forum 261780).
console.log("\nRoom on each side, mm, when the print comes out", "looser by 0.04 | as drawn | tighter by 0.05 | by 0.10");
const OFF = [-0.04, 0, 0.05, 0.1], row = (f) => OFF.map((e) => n2(f(e)).toFixed(2).padStart(6)).join(" "), wide = KEY.neck + (KEY.wide - KEY.neck) * KEY.at / KEY.half; must("rib of the key stands inside its wide end", KEY.wide - wide - KEY.rib, 0, 3);
FITS.forEach((f, i) => { console.log(`${i + 1} pit${i ? "s" : " "}  faces of every lock ${row((e) => f - e)}   key squeezed by ribs ${row((e) => KEY.rib - f + e)}   block to ribs of the bars ${row((e) => f - SEAT.rib - e)}   foot of the stud squeezed ${row((e) => STUD.nub - 0.1 - f + e)}`); });
must("usual fit: faces stay clear when 0.10 tighter", LAND.fit - 0.1, 0.02, 0.2); must("usual fit: ribs still hold when 0.04 looser", KEY.rib - LAND.fit - 0.04, 0.01, 0.2);
// The clip as a bent beam. Bambu PETG Basic: bending modulus 1790 MPa, breaks at 11.2 percent (data sheet V2.0). Friction 0.3, hooks at 45 degrees.
const t = STUD.leg, b = STUD.thick, l = LAND.plate + 3.2 + 1 - 2, strain = (d) => 150 * t * d / l ** 2, bend = STUD.peak - SEAT.half, down = (e) => STUD.peak - STUD.out - 0.1 - LAND.fit + e, pull = 2 * 1790 * b * t ** 3 * bend / (4 * l ** 3) * 1.3 / 0.7;
console.log("\nClip"); must("bends at the block, percent", strain(bend), 1, 2); must("bends into the plate, percent, 0.10 tighter", strain(down(0.1)), 1, 2.4); must("holds, N each in PETG", pull, 12, 40);
// Bayer, Snap-Fit Joints for Plastics: about half the breaking elongation once, 60 percent of that for many times.
must("of what PETG takes many times, share", strain(down(0.1)) / (11.2 / 2 * 0.6), 0, 0.7);

console.log("\nMany plates in a row, mm shorter than drawn: PLA shrinks about 0.3 percent, and every seam can close by", 2 * LAND.seam);
for (const n of [5, 10, 20]) console.log(`  ${n} plates of 150 (${n * 150} mm): shrinkage ${n2(n * 150 * 0.003)}, seams 0 to ${n2(n * 2 * LAND.seam)}. Two rows side by side differ by chance ${n2(3 * 0.05 * Math.sqrt(2 * n))} at most, ${(3 * 0.05 * Math.sqrt(2 * n) / n).toFixed(3)} for each seam`);
must("a closed seam still lets a block bridge it: room of the bars less the seam", 2 * LAND.fit - 2 * LAND.seam, 0.05, 1); must("blocks are smaller than plates that touch", 2 * (LAND.gap - LAND.seam), 0.05, 1);

/** The upper rim of a side: edges on it whose triangle leads away over the land. */
const rim = (p, axis, sign) => {
  const o = 1 - axis, z = new Float64Array(1501).fill(-1); let v = -Infinity; for (let i = axis; i < p.length; i += 3) v = Math.max(v, sign * p[i]); v *= sign;
  for (let i = 0; i < p.length; i += 9) { const on = [0, 3, 6].filter((q) => Math.abs(p[i + q + axis] - v) < 0.002); if (on.length !== 2) continue; let [a, c] = on.map((q) => [p[i + q + o], p[i + q + 2]]); if (a[1] < 5 || c[1] < 5) continue; if (a[0] > c[0]) [a, c] = [c, a]; for (let j = Math.max(0, Math.ceil((a[0] + 75) * 10)); j <= 1500 && j / 10 - 75 <= c[0]; j++) { const h = c[0] - a[0] < 1e-9 ? Math.max(a[1], c[1]) : a[1] + (c[1] - a[1]) * (j / 10 - 75 - a[0]) / (c[0] - a[0]); if (h > z[j]) z[j] = h; } }
  return z;
};
const step = (a, b) => { let most = 0, seen = 0; for (let i = 5; i < 1496; i++) if (a[i] > 0 && b[i] > 0) { seen++; most = Math.max(most, Math.abs(a[i] - b[i])); } if (seen < 1200) return Infinity; return most; }, level = new Float64Array(1501).fill(LAND.ground);
console.log("\nSeams between blocks, the highest step in mm");
for (const [id, C, R] of [["land-everest", 2, 2], ["land-spa", 2, 3]]) {
  const B = Array.from({ length: C * R }, (_, i) => points(`${id}-${i + 1}`));
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const i = r * C + c; if (c + 1 < C) must(`${id} ${i + 1} and ${i + 2}`, step(rim(B[i], 0, 1), rim(B[i + 1], 0, -1)), 0, 0.06); if (r + 1 < R) must(`${id} ${i + 1} and ${i + 1 + C}`, step(rim(B[i], 1, -1), rim(B[i + C], 1, 1)), 0, 0.06);
    for (const [axis, sign, out] of [[0, -1, !c], [0, 1, c === C - 1], [1, 1, !r], [1, -1, r === R - 1]]) if (out) must(`${id} ${i + 1}, ${["x", "y"][axis]}${sign > 0 ? "+" : "-"}, to any other set`, step(rim(B[i], axis, sign), level), 0, 0.02); }
}
for (const id of ["land-plates-plain"]) for (const [axis, sign] of [[0, 1], [1, 1], [0, -1], [1, -1]]) must(`${id}, to any set`, step(rim(points(id), axis, sign), level), 0, 0.001);
// The paving of the temple has 0.4 mm joints that run out to the edge.
{ const p = points("land-nyatapola-base"); for (const [axis, sign] of [[0, 1], [1, 1], [0, -1], [1, -1]]) must(`land-nyatapola-base ${["x", "y"][axis]}${sign > 0 ? "+" : "-"}, to any set, joints of the paving left in`, step(rim(p, axis, sign), level), 0, 0.401); }

console.log("\nEverest at 1 to 80,000, heights 1.3 times: how far each summit stands below Everest, mm of model");
{ const M = 80, s = 1.3, at = (lat, lon) => [(lon - 86.94) * 98395 / M, (lat - 27.955) * 110810 / M], B = [1, 2, 3, 4].map((i) => points(`land-everest-${i}`));
  const top = (lat, lon) => { const [x, y] = at(lat, lon), i = (y < 0 ? 2 : 0) + (x > 0 ? 1 : 0), p = B[i], cx = x > 0 ? 75 : -75, cy = y > 0 ? 75 : -75; let z = 0; for (let q = 0; q < p.length; q += 3) if (Math.hypot(p[q] + cx - x, p[q + 1] + cy - y) < 3.6 && p[q + 2] > z) z = p[q + 2]; return z; };
  const e = top(27.98833, 86.92528); console.log("  Everest", n2(e)); for (const [name, lat, lon, m] of [["Lhotse", 27.9617, 86.9333, 8516], ["Nuptse", 27.96639, 86.89, 7861], ["Changtse", 28.02528, 86.91417, 7543], ["Baruntse", 27.87167, 86.98, 7162]]) must(`${name} below Everest, mm of model against ${n2((8849 - m) / M * s)}`, e - top(lat, lon) - (8849 - m) / M * s, -0.5, 0.5); }

console.log("\nNyatapola at 1 to 250, mm of model against the scan and the published 33.2 m");
{ const parts = ["hall", "roof-1", "roof-2", "roof-3", "roof-4", "roof-5"], m = Object.fromEntries(await Promise.all(["base", ...parts].map(async (p) => [p, await solid(`land-nyatapola-${p}`)]))), a = JSON.parse(readFileSync(join(READY, "../../src/assembly.json"), "utf8"))["land-nyatapola"], z = Object.fromEntries(a.map((s) => [s.file.slice(15), s.m[11]]));
  must("square to tip", z["roof-5"] + spread(m["roof-5"])[2] - LAND.ground, 33.23 * 4 * 0.99, 33.23 * 4 * 1.01);
  // Eaves in the section, m: width, and height over the floor of the colonnade.
  [[15.3, 5.44], [12.1, 10.15], [9.0, 14.4], [6.72, 17.9], [4.48, 20.95]].forEach(([w, h], i) => { must(`roof ${i + 1}, width`, spread(m[`roof-${i + 1}`])[0], w * 4 * 0.97, w * 4 * 1.03); must(`roof ${i + 1}, eaves over the floor`, z[`roof-${i + 1}`] - z.hall, h * 4 * 0.97, h * 4 * 1.03); });
  const order = ["base", ...parts]; for (let i = 1; i < order.length; i++) must(`${order[i]} sits on ${order[i - 1]} without cutting into it, mm3`, overlap(up(m[order[i]], z[order[i]]), up(m[order[i - 1]], z[order[i - 1]] ?? 0)), 0, 0.01); }
console.log(bad ? `\n${bad} off` : "\nAll as they should be"); process.exit(bad ? 1 : 0);
