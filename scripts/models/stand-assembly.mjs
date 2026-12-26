// node scripts/models/stand-assembly.mjs out.json: how the stands and organisers of several parts go together, measured on the finished files.
// For each part: its turn from the way it prints to the way it stands. Where it goes is found from the finished object, and every way in is checked.
import { readFileSync, writeFileSync } from "node:fs";
import { Manifold, Mesh } from "./kit.mjs";
import { cog } from "./soft.mjs";
import { facing, frame } from "./stand-kit.mjs";
import * as heron from "./heron-easel.mjs"; import * as tower from "./call-tower.mjs"; import * as click from "./click-angle-stand.mjs"; import * as moon from "./tablet-crescent.mjs"; import * as easel from "./window-easel.mjs"; import * as halo from "./halo-charger.mjs";
import * as rake from "./lid-rake.mjs"; import * as rain from "./rain-cloud.mjs"; import * as comb from "./plier-comb.mjs"; import * as tin from "./coin-cell-tin.mjs"; import * as stretch from "./stretch-divider.mjs";

const stl = (file) => { const b = readFileSync(new URL(`../../models/ready/${file}.stl`, import.meta.url)), n = b.readUInt32LE(80), at = new Map(), pts = [], tri = []; for (let i = 0; i < n; i++) { const t = [0, 1, 2].map((c) => { const q = [0, 1, 2].map((k) => b.readFloatLE(84 + i * 50 + 12 + c * 12 + k * 4)), key = q.map((x) => Math.round(x * 1e4)).join(); if (!at.has(key)) { at.set(key, pts.length / 3); pts.push(...q); } return at.get(key); }); if (new Set(t).size === 3) tri.push(...t); } return new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(pts), triVerts: Uint32Array.from(tri) })); };
const turn = (deg) => (m) => m.rotate(deg), R3 = (deg, i) => { const d = Math.PI / 180 * deg, c = Math.cos(d), s = Math.sin(d); return [[1, 0, 0, 0, c, s, 0, -s, c], [c, 0, -s, 0, 1, 0, s, 0, c], [c, s, 0, -s, c, 0, 0, 0, 1]][i]; };
const mul = (a, b) => Array.from({ length: 9 }, (_, i) => { const c = Math.floor(i / 3), r = i % 3; return a[r] * b[c * 3] + a[r + 3] * b[c * 3 + 1] + a[r + 6] * b[c * 3 + 2]; }); // a after b, by columns
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], X = (d) => R3(d, 0), Y = (d) => R3(d, 1), Z = (d) => R3(d, 2), then = (...r) => r.reduce((a, b) => mul(b, a)); // in the order they are done
const tilt = (deg) => { const f = frame([0, 0], deg); return [f.c, 0, f.s, 0, 1, 0, -f.s, 0, f.c]; }, wall = (deg) => { const f = frame([0, 0], deg); return [0, -1, 0, f.c, 0, f.s, -f.s, 0, f.c]; };
const down = (r, l) => [0, 1, 2].map((k) => -r[3 + k] * l), B = 27 * Math.PI / 180, behind = [0, 1, 0, -Math.sin(B), 0, Math.cos(B), Math.cos(B), 0, Math.sin(B)];
const legs = heron.pieces(), L = then(Z(9.5), wall(68)), Rr = then(Z(-9.5), wall(68)), e66 = frame([0, 0], 66), h68 = frame([0, 0], 68), T = tower.pieces(), K = click.assembled().map((x) => x[1]), M = moon.pieces(), W = easel.pieces(), H = halo.assembled().map((x) => x[1]), F = rake.pieces(), C = rain.pieces(), S = stretch.pieces();
const LIST = {
  "heron-easel": [["head", legs.head, then(X(180), tilt(68))], ["leg-left", legs.legs[0], L, [down(L, 34)]], ["leg-right", legs.legs[1], Rr, [down(Rr, 34)]], ["leg-back", legs.legs[2], behind, [down(behind, -0).map((_, k) => -behind[3 + k] * 34)]]],
  "call-tower": [["foot", T[0], I], ["section", T[1], I, [[0, 0, 15]]], ["section", T[2], I, [[0, 0, 15]]], ["head", T[3], X(90), [[0, 0, 15]]]],
  "click-angle-stand": [["base", K[0], I], ["cradle", K[1], X(-90), [[0, -1.3, 0], [0, -1.3, 90]]], ["knob", K[2], X(-90), [[0, 25, 0]]], ["knob", K[3], X(90), [[0, -25, 0]]]],
  "tablet-crescent": [["foot-right", M[1], X(90)], ["bar-tablet", M[2], then(Z(90), Y(90)), [[0, -16, 0]]], ["foot-left", M[0], then(Y(180), X(90)), [[0, -30, 0]]]],
  "window-easel": [["window", W[0], wall(66)], ["bracket", W[1], X(90), [[e66.s * 12, 0, -e66.c * 12]]], ["bracket-mirrored", W[2], then(X(-180), X(90)), [[e66.s * 12, 0, -e66.c * 12]]]],
  "halo-charger": [["board-56", H[0], I], ["lip", H[1], then(X(180), tilt(68)), [[-h68.s * 14, 0, h68.c * 14]]]],
  "lid-rake": [["rail", F[0], I], ["rail", F[1], I, [[0, -30, 0]]], ...F.slice(2).map((m) => ["fin", m, then(X(90), Z(90)), [[0, 0, 20]]])],
  "rain-cloud": [["pond", C[0], I], ...C.slice(1, 7).map((m) => ["rod", m, I, [[0, 0, 12]]]), ["cloud", C[7], I, [[0, 0, 12]]]],
  "plier-comb": [["wide", comb.pieces()[0], I], ["narrow", comb.pieces()[1], I, [[0, 0, 8]]]],
  "coin-cell-tin": [["tin", tin.tin(), I], ["lid", tin.lid(), X(180), [[0, 0, 14]]]],
  "stretch-divider": [["sleeve", S[0], I], ["blade", S[1], then(X(90), Z(180)), [[135, 0, 0]]], ["foot", S[2], Z(180), [[20, 0, 0]]], ["peg", S[3], X(90), [[0, 20, 0]]]],
};
const out = {}, r3 = (x) => +x.toFixed(3), r6 = (x) => +x.toFixed(6); let bad = 0;
const ORGANISERS = ["lid-rake", "rain-cloud", "plier-comb", "coin-cell-tin", "stretch-divider"];
for (const [id, own] of Object.entries(LIST)) {
  const parts = ORGANISERS.includes(id) ? own : own.map(([part, there, r, way]) => [part, facing(there), then(r, Z(90)), way?.map(([x, y, z]) => [-y, x, z])]); // as in the picture
  const all = Manifold.union(parts.map((p) => p[1])).boundingBox(), mid = [-(all.min[0] + all.max[0]) / 2, -(all.min[1] + all.max[1]) / 2, -all.min[2]], set = []; out[id] = [];
  for (const [part, there, r, way] of parts) {
    const file = `${id}-${part}`, own = stl(file), spun = own.transform([r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1]), goal = there.translate(mid), a = cog(spun).at, b = cog(goal).at, t = b.map((x, k) => x - a[k]), m = spun.translate(t);
    const same = 1 - m.intersect(goal).volume() / goal.volume(); if (Math.abs(same) > 0.004) { bad++; console.log(file, "is not where it should be, off by", (same * 100).toFixed(2), "%"); }
    let from = [0, 0, 0], worst = 0; for (const to of way ?? []) { for (let i = 0; i <= 12; i++) { const at = from.map((x, k) => x + (to[k] - x) * i / 12), moved = m.translate(at); for (const s of set) worst = Math.max(worst, moved.intersect(s).volume()); } from = to; }
    const clear = !way || set.every((s) => m.translate(from).minGap(s, 1) > 0.01); if (worst > 1 || !clear) { bad++; console.log(file, "way in hits", worst.toFixed(2), "mm3", clear ? "" : "and does not end clear"); }
    set.push(m); out[id].push({ file, m: [...r.map(r6), ...t.map(r3)], ...(way ? { way: way.map((w) => w.map(r3)) } : {}) });
  }
  console.log(id, parts.length, "parts checked");
}
writeFileSync(process.argv[2], `{\n${Object.entries(out).map(([k, v]) => ` ${JSON.stringify(k)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`); console.log(bad ? `${bad} problems` : "all parts in place, every way in is free");
