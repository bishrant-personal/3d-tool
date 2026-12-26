// Objects of several parts, all drawn where they sit in the finished object. Lays each part the way it prints, writes its file and the finished picture, and checks that the parts fit, go in and hold.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Manifold, Mesh, save } from "./kit.mjs";

/** Printed PETG and TPU, from src/matter.ts: MPa along the layers and between them. A load that stays on may use a quarter of that, because plastic slowly gives. crush: a quarter of the bending strength, for screws pressing on it. */
export const PETG = { crush: 16, E: [1810, 1540], pull: [34, 23], steady: [8.5, 5.75], bend: 0.02, across: 0.015 }, TPU = { E: [9.8, 7.4] }, G = 9.81;
const failed = [];
/** Prints a sum and stops the script at the end if it doesn't hold. `most` is the limit; the result has to stay under it by the safety factor. */
export function holds(what, is, most, unit = "MPa", safety = 2) {
  const s = most / Math.max(is, 1e-9), ok = s >= safety; console.log(`  ${ok ? "holds" : "FAILS"}: ${what} ${+is.toPrecision(3)} ${unit} of ${+most.toPrecision(3)}, ${s > 99 ? "over 99" : s.toFixed(1)} times (asked ${safety})`); if (!ok) failed.push(what); return s;
}
/** A size that must lie between two others. */
export function within(what, is, low, high, unit = "mm") { const ok = is >= low - 1e-6 && is <= high + 1e-6; console.log(`  ${ok ? "fits" : "FAILS"}: ${what} ${+is.toFixed(3)} ${unit} (${low} to ${high})`); if (!ok) failed.push(what); }
export const clear = (what, a, b, most = 0.02) => { const v = a.intersect(b).volume(); console.log(`  ${v <= most ? "clear" : "FAILS"}: ${what} ${v.toFixed(3)} mm3`); if (v > most) failed.push(what); };
/** Moving `a` by some mm has to run into `b`, or it isn't held. */
export const stops = (what, a, b, by, least = 0.5) => { const v = a.translate(by).intersect(b).volume(); console.log(`  ${v >= least ? "stops" : "FAILS"}: ${what} ${v.toFixed(1)} mm3 in the way`); if (v < least) failed.push(what); };
export const done = () => { if (failed.length) { console.log("NOT RIGHT:", failed.join("; ")); process.exit(1); } console.log("  all checks hold"); };

const turned = (r) => { const m = Manifold.cube([1, 1, 1]); const [a, b, c] = r.map((x) => x * Math.PI / 180), X = [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]], Y = [[Math.cos(b), 0, Math.sin(b)], [0, 1, 0], [-Math.sin(b), 0, Math.cos(b)]], Z = [[Math.cos(c), -Math.sin(c), 0], [Math.sin(c), Math.cos(c), 0], [0, 0, 1]], mul = (p, q) => p.map((row) => [0, 1, 2].map((j) => row.reduce((s, v, k) => s + v * q[k][j], 0))); m.delete(); return mul(Z, mul(Y, X)); };
const box = (list) => list.map((m) => m.boundingBox()).reduce((a, b) => ({ min: a.min.map((v, k) => Math.min(v, b.min[k])), max: a.max.map((v, k) => Math.max(v, b.max[k])) }));
/** One mesh of loose parts, one after another. */
const gather = (list) => { const v = [], t = []; for (const s of list) { const m = s.getMesh(), at = v.length / 3; for (let i = 0; i < m.vertProperties.length; i += m.numProp) v.push(m.vertProperties[i], m.vertProperties[i + 1], m.vertProperties[i + 2]); for (const i of m.triVerts) t.push(i + at); } const m = new Mesh({ numProp: 3, vertProperties: Float32Array.from(v), triVerts: Uint32Array.from(t) }); return new Manifold(m); };
/**
 * Each part is { file, at: solid in its place, lay: degrees about x, y and z to turn it to the way it prints, way, turn, pivot, screw }, in the order they go together. A file may come again for its second copy; then only its place counts.
 * snap: mm3 that may touch on the way in, for a click or a press fit; show: false keeps a part out of the picture. `order: false` leaves out the way it goes together.
 */
export function build(id, parts, { fine = 0.01, picture = 0.02, order = true, whole = true, only = false } = {}) {
  const seen = new Map(), shown = parts.filter((p) => p.show !== false), b = box(shown.map((p) => p.at)), mid = [-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]], steps = [];
  parts.forEach((p, i) => {
    const lay = p.lay ?? [0, 0, 0], print = p.at.rotate(lay), q = print.boundingBox(), t = [-(q.min[0] + q.max[0]) / 2, -(q.min[1] + q.max[1]) / 2, -q.min[2]], R = turned(lay);
    if (only) return; if (!seen.has(p.file)) { save(p.file, print.simplify(p.fine ?? fine)); seen.set(p.file, print.volume()); if (print.decompose().length !== (p.solids ?? 1)) { console.log(`  FAILS: ${p.file} is ${print.decompose().length} loose pieces`); failed.push(p.file); } }
    else if (Math.abs(print.volume() - seen.get(p.file)) > 0.5) { console.log(`  FAILS: the second ${p.file} differs`); failed.push(p.file); }
    if (p.show === false) return;
    // From the file back to its place: turned the other way, then moved.
    const back = [0, 1, 2].map((k) => -(R[0][k] * t[0] + R[1][k] * t[1] + R[2][k] * t[2]) + mid[k]), m = [...R[0], ...R[1], ...R[2], ...back].map((x) => +x.toFixed(6) + 0);
    steps.push({ file: p.file, m, ...(p.way ? { way: p.way } : {}), ...(p.turn ? { turn: p.turn, pivot: p.pivot ? p.pivot.map((v, k) => +(v + mid[k]).toFixed(3)) : undefined } : {}), ...(p.screw ? { screw: p.screw } : {}) });
    const before = shown.slice(0, shown.indexOf(p)).map((x) => x.at); if (!before.length || !order) return;
    const rest = Manifold.union(before), still = p.at.intersect(rest).volume(), hit = (m) => m.intersect(rest).volume(); let most = 0, from = [0, 0, 0];
    if (still > (p.rest ?? 0.02)) { console.log(`  FAILS: ${p.file} overlaps by ${still.toFixed(2)} mm3 at rest`); failed.push(p.file); }
    if (p.turn) for (let k = 1; k <= 8; k++) most = Math.max(most, hit(p.at.translate([-(p.pivot?.[0] ?? 0), -(p.pivot?.[1] ?? 0), 0]).rotate([0, 0, p.turn * k / 8]).translate([p.pivot?.[0] ?? 0, p.pivot?.[1] ?? 0, 0])));
    const start = p.turn ? p.at.translate([-(p.pivot?.[0] ?? 0), -(p.pivot?.[1] ?? 0), 0]).rotate([0, 0, p.turn]).translate([p.pivot?.[0] ?? 0, p.pivot?.[1] ?? 0, 0]) : p.at;
    for (const w of p.way ?? [[0, 0, 12]]) { const n = Math.min(60, Math.ceil(Math.hypot(...w.map((v, k) => v - from[k])) / 0.7)); for (let k = 1; k <= n; k++) most = Math.max(most, hit(start.translate(w.map((v, a) => from[a] + (v - from[a]) * k / n)))); from = w; }
    const ok = most <= (p.snap ?? 0.05) + still; console.log(`  ${ok ? "goes in" : "FAILS"}: ${p.file}, touches ${most.toFixed(2)} mm3 on the way${p.snap ? ` (clicks, ${p.snap} allowed)` : ""}`); if (!ok) failed.push(`${p.file} on its way`);
  });
  if (whole) save(`../whole/${id}`, gather(shown.map((p) => p.at.simplify(picture))));
  const to = process.env.ASSEMBLY; if (to && steps.length > 1 && order) { const all = existsSync(to) ? JSON.parse(readFileSync(to, "utf8")) : {}; all[id] = steps; writeFileSync(to, `{\n${Object.entries(all).sort(([a], [c]) => (a < c ? -1 : 1)).map(([k, v]) => ` ${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`); }
}
