// Six Burr: six notched sticks that lock into a star. The script picks the notches itself: every stick prints without support, there is one way to put them together, and it proves the way out, stick by stick.
import { pathToFileURL } from "node:url";
import { Manifold } from "./kit.mjs";
import { build, done, within } from "./set.mjs";

export const D = { u: 11, play: 0.16, edge: 1, end: 3 };
const d = D;
// A stick in its own frame: cells x 0..5, y 0..1, z 0..1. z = 1 faces the middle. These twelve can be missing.
const CAN = []; for (const y of [0, 1]) for (const x of [1, 2, 3, 4]) CAN.push([x, y, 1]); for (const y of [0, 1]) for (const x of [2, 3]) CAN.push([x, y, 0]);
const cells = (code) => { const out = []; for (let x = 0; x < 6; x++) for (const y of [0, 1]) for (const z of [0, 1]) { const i = CAN.findIndex((c) => c[0] === x && c[1] === y && c[2] === z); if (i < 0 || !(code >> i & 1)) out.push([x, y, z]); } return out; };
/** Prints without support, and is one piece that isn't too thin: a cell is only missing below when the one above it is missing too, and never two side by side below. */
const good = (code) => { const gone = (x, y, z) => { const i = CAN.findIndex((c) => c[0] === x && c[1] === y && c[2] === z); return i >= 0 && code >> i & 1; }; for (const x of [2, 3]) { for (const y of [0, 1]) if (gone(x, y, 0) && !gone(x, y, 1)) return false; if (gone(x, 0, 0) && gone(x, 1, 0)) return false; } if ((gone(2, 0, 0) && gone(3, 1, 0)) || (gone(2, 1, 0) && gone(3, 0, 0))) return false; return true; };
// The six places, each as a turn (columns: where the stick's own x, y, z go) and a corner, in cells from -3 to 3.
const PLACE = [[[1, 0, 0], [0, 0, 1], [0, 1, 0], -1], [[1, 0, 0], [0, 0, 1], [0, 1, 0], 1], [[0, 1, 0], [1, 0, 0], [0, 0, 1], -1], [[0, 1, 0], [1, 0, 0], [0, 0, 1], 1], [[0, 0, 1], [0, 1, 0], [1, 0, 0], -1], [[0, 0, 1], [0, 1, 0], [1, 0, 0], 1]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], neg = (a) => a.map((v) => -v);
/** A stick of place p, put in one of its two ways: own z towards the middle. */
const frame = (p, w) => { const [X, , N, s] = PLACE[p], z = N.map((v) => -v * s), x = w ? neg(X) : X; return { x, y: cross(z, x), z, at: N.map((v) => v * s) }; };
const put = (c, f) => c.map(([x, y, z]) => { const u = x - 2.5, v = y - 0.5, w = z - 0.5; return [0, 1, 2].map((i) => Math.round((f.x[i] * u + f.y[i] * v + f.z[i] * w + f.at[i]) * 2)); });
const id = (c) => (c[0] + 40) + (c[1] + 40) * 81 + (c[2] + 40) * 6561;
/** All ways to put six sticks together, the first one always in the first place. The first has no notches and looks the same from both ends, so every way is found twice. */
function fit(codes, stop) {
  const at = codes.map((c) => PLACE.map((_, p) => [0, 1].map((w) => put(cells(c), frame(p, w)).map(id)))), out = [], used = [], full = new Set();
  const go = (i) => { if (i === 6) { out.push(used.map((u) => [...u])); return; } for (let p = 0; p < 6; p++) { if (i === 0 && p) break; if (used.some((u) => u[0] === p)) continue; for (const w of i ? [0, 1] : [0]) { const c = at[i][p][w]; if (c.some((q) => full.has(q))) continue; c.forEach((q) => full.add(q)); used.push([p, w]); go(i + 1); used.pop(); c.forEach((q) => full.delete(q)); if (out.length >= stop) return; } } };
  go(0); return out;
}
/** Takes it apart one stick at a time, each by any path of whole cells. Gives the order and the legs of every path, or nothing. */
function apart(codes, sol) {
  const base = codes.map((c, i) => put(cells(c), frame(...sol[i]))), STEP = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], out = [];
  const path = (i, rest) => { const wall = new Set(rest.flatMap((k) => base[k].map(id))), seen = new Map([["0,0,0", null]]), todo = [[0, 0, 0]];
    while (todo.length) { const a = todo.shift(); if (Math.max(...a.map(Math.abs)) >= 7) { const legs = [a]; let k = a.join(); while (seen.get(k)) { const b = seen.get(k); legs.push(b); k = b.join(); } return legs.reverse(); }
      for (const v of STEP) { const b = a.map((q, j) => q + v[j]), k = b.join(); if (seen.has(k) || base[i].some((c) => wall.has(id(c.map((q, j) => q + 2 * b[j]))))) continue; seen.set(k, a); todo.push(b); } } };
  let left = codes.map((_, i) => i); while (left.length > 1) { const hit = left.map((i) => [i, path(i, left.filter((k) => k !== i))]).find((x) => x[1]); if (!hit) return; out.push({ i: hit[0], path: hit[1] }); left = left.filter((k) => k !== hit[0]); }
  return out;
}
/** Looks for a set with one solution. Every cell two or three sticks want is given to one of them, at random but the same every time, and the set is kept when it passes. The first stick is the key: it has no notches. */
export function choose() {
  let s = 7; const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647, own = PLACE.map((_, p) => put(cells(0), frame(p, 0)).map(id)), can = PLACE.map((_, p) => put(CAN, frame(p, 0)).map(id)), wants = new Map();
  own.forEach((c, p) => c.forEach((q) => wants.set(q, [...(wants.get(q) ?? []), p]))); const shared = [...wants].filter(([, w]) => w.length > 1), bits = (c) => c.toString(2).replace(/0/g, "").length; let best;
  for (let t = 0; t < 1.5e5; t++) {
    const codes = Array(6).fill(0); for (const [q, w] of shared) { const mine = w.includes(0) ? 0 : w[Math.floor(rnd() * w.length)]; for (const p of w) if (p !== mine) codes[p] |= 1 << can[p].indexOf(q); }
    if (!codes.every(good) || new Set(codes).size < 6 || Math.max(...codes.map(bits)) > 9) continue;
    const f = fit(codes, 3); if (f.length !== 2) continue; const m = apart(codes, f[0]); if (!m) continue;
    // The hardest set wins: the one whose sticks change direction most often on their way out.
    const n = m.reduce((a, x) => a + corners(x.path).length, 0); if (!best || n > best.n) best = { codes, sol: f[0], moves: m, tries: t, n };
  } return best;
}
/** The places where a path changes direction, and its end. */
export const corners = (p) => p.filter((a, i) => i && (i === p.length - 1 || a.some((q, j) => 2 * q !== p[i - 1][j] + p[i + 1][j])));
/** The stick as it prints, notches up. */
export function stick(code) {
  const L = 6 * d.u, a = d.u - d.play, c = d.edge, e = d.end, ring = (g) => [[-a + c + g, -a + g], [a - c - g, -a + g], [a - g, -a + c + g], [a - g, a - c - g], [a - c - g, a - g], [-a + c + g, a - g], [-a + g, a - c - g], [-a + g, -a + c + g]].map(([y, z]) => [y, z]);
  const bar = Manifold.hull([[-L / 2, e], [-L / 2 + e, 0], [L / 2 - e, 0], [L / 2, e]].flatMap(([x, g]) => ring(g).map(([y, z]) => [x, y, z])));
  const gone = CAN.filter((_, i) => code >> i & 1); if (!gone.length) return bar;
  return bar.subtract(Manifold.union(gone.map(([x, y, z]) => { const g = d.play; return Manifold.cube([d.u + 2 * g, d.u + 9 + g, d.u + 9 + g]).translate([(x - 3) * d.u - g, y ? -g : -d.u - 9, z ? -g : -d.u - 9]); })));
}
export const placed = (code, [p, w]) => { const f = frame(p, w), t = f.at.map((v) => v * d.u); return stick(code).transform([...f.x, 0, ...f.y, 0, ...f.z, 0, ...t, 1]); };
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const s = choose(), m = s.codes.map((c, i) => placed(c, s.sol[i])), out = s.moves, order = [...m.keys()].filter((i) => !out.some((o) => o.i === i)).concat(out.map((o) => o.i).reverse());
  console.log(`  set ${s.codes.join(", ")}. Way out: ${out.map((o) => `${o.i + 1}: ${corners(o.path).map((c) => c.join()).join(" > ")}`).join(" | ")}`);
  build("six-burr", order.map((i) => { const [p, w] = s.sol[i], o = out.find((q) => q.i === i); return { file: `six-burr-${i + 1}`, at: m[i], lay: angles(frame(p, w)), way: o ? corners(o.path).map((c) => c.map((q) => q * d.u)) : undefined }; }));
  within("ways to put it together", fit(s.codes, 99).length / 2, 1, 1, ""); let most = 0; for (let i = 0; i < 6; i++) for (let k = i + 1; k < 6; k++) most = Math.max(most, m[i].intersect(m[k]).volume()); within("overlap of any two sticks", most, 0, 0.01, "mm3");
  // The whole way out with the real sticks, four positions for every cell.
  let left = [...m.keys()], worst = 0; for (const { i, path } of out) { left = left.filter((k) => k !== i); const rest = Manifold.union(left.map((k) => m[k])); for (let a = 1; a < path.length; a++) for (const t of [0.25, 0.5, 0.75, 1]) worst = Math.max(worst, m[i].translate(path[a].map((q, j) => (path[a - 1][j] + (q - path[a - 1][j]) * t) * d.u)).intersect(rest).volume()); } within("touching on the way apart", worst, 0, 0.01, "mm3");
  within("gap between two sticks", 2 * d.play, 0.2, 0.5); done();
}
/** Turns that lay a stick back down, notches up: x, then y, then z, in degrees. */
function angles(f) { const r = [f.x, f.y, f.z], D2 = 180 / Math.PI; /* rows of the inverse */ const sy = -r[2][0]; const y = Math.asin(Math.max(-1, Math.min(1, sy))); let x, z; if (Math.abs(sy) < 0.9) { x = Math.atan2(r[2][1], r[2][2]); z = Math.atan2(r[1][0], r[0][0]); } else { x = Math.atan2(-r[1][2], r[1][1]); z = 0; } return [x * D2, y * D2, z * D2].map((v) => Math.round(v)); }
