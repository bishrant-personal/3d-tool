// Honey Puzzle: ten pieces of comb that fill a six-sided tray. All 7 shapes of four cells and all 3 shapes of three. The script finds the shapes and the ways to fill the tray itself.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { RAD } from "./house.mjs";
import { prism, smooth } from "./soft.mjs";
import { build, clear, done, within } from "./set.mjs";

export const D = { p: 17, h: 8, play: 0.2, floor: 2.4, rim: 5, deep: 6 };
const d = D, key = (c) => c.map((q) => q.join()).sort().join(";"), sort = (c) => c.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
const DIR = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]], turn = ([q, r]) => [-r, q + r], flip = ([q, r]) => [q + r, -r];
const home = (c) => { c = sort(c.map((x) => [...x])); const [q, r] = c[0]; return c.map((x) => [x[0] - q, x[1] - r]); };
const ways = (c) => { const out = new Map(); for (const f of [0, 1]) { let x = f ? c.map(flip) : c; for (let i = 0; i < 6; i++) { x = x.map(turn); const h = home(x); out.set(key(h), h); } } return [...out.values()]; };
/** Every shape of n cells, turned and flipped ones counted once. */
function shapes(n) { let all = [[[0, 0]]]; for (let i = 1; i < n; i++) { const next = new Map(); for (const s of all) for (const [q, r] of s) for (const [a, b] of DIR) { const c = [q + a, r + b]; if (s.some((x) => x[0] === c[0] && x[1] === c[1])) continue; const w = ways([...s, c]).map(key).sort()[0]; if (!next.has(w)) next.set(w, home([...s, c])); } all = [...next.values()]; } return all; }
const TRAY = []; for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) if (Math.abs(q + r) <= 3) TRAY.push([q, r]);
export const PIECES = [...shapes(4), ...shapes(3)];
/** Fills the tray cell by cell. stop: how many ways to look for. */
export function solve(stop = 1) {
  const no = new Map(TRAY.map((c, i) => [c.join(), i])), places = PIECES.map((p) => ways(p)), at = Array(37).fill(-1), used = Array(10).fill(false), found = [];
  const go = () => { const i = at.indexOf(-1); if (i < 0) { found.push([...at]); return; } const [q, r] = TRAY[i];
    for (let p = 0; p < 10 && found.length < stop; p++) if (!used[p]) for (const w of places[p]) { const cells = w.map((c) => no.get([c[0] + q, c[1] + r].join())); if (cells.some((c) => c === undefined || at[c] >= 0)) continue; cells.forEach((c) => (at[c] = p)); used[p] = true; go(); used[p] = false; cells.forEach((c) => (at[c] = -1)); if (found.length >= stop) return; } };
  go(); return found;
}
const xy = ([q, r]) => [d.p * (q + r / 2), d.p * r * Math.sqrt(3) / 2], hex = (flat) => new CrossSection([[0, 1, 2, 3, 4, 5].map((i) => [flat / Math.sqrt(3) * Math.cos((i * 60 + 30) * RAD), flat / Math.sqrt(3) * Math.sin((i * 60 + 30) * RAD)])]);
const comb = (cells, more = 0) => smooth(CrossSection.union(cells.map((c) => hex(d.p + 0.02).translate(xy(c)))).offset(more, "Miter", 4), 0.4, 1.4);
/** A piece where it lies in the tray: soft edges and a dish in every cell. */
const piece = (cells) => prism(comb(cells, -d.play), [[0, 0.5], [0.5, 0], [d.h - 1.2, 0], [d.h - 0.35, 0.35], [d.h, 1.2]]).subtract(Manifold.union(cells.map((c) => prism(smooth(hex(d.p - 5.4), 0, 2), [[0, 2], [2.1, 0], [3, 0]]).translate([...xy(c), d.h - 2])))).translate([0, 0, d.floor]);
export function tray() { const all = comb(TRAY, d.play), out = smooth(all.offset(d.rim, "Round", 2, 64), 8, 4), holes = CrossSection.union(TRAY.map((c) => smooth(hex(d.p - 6), 0, 2).translate(xy(c)))); return prism(out, [[0, 0.8], [0.8, 0], [d.floor + d.deep - 1.4, 0], [d.floor + d.deep - 0.4, 0.5], [d.floor + d.deep, 1.5]]).subtract(all.extrude(30).translate([0, 0, d.floor])).subtract(holes.extrude(10).translate([0, 0, -1])); }
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [one] = solve(1), parts = PIECES.map((_, p) => ({ file: `honey-puzzle-${p + 1}`, at: piece(TRAY.filter((_, i) => one[i] === p)), way: [[0, 0, 40]] })), t = tray();
  build("honey-puzzle", [{ file: "honey-puzzle-tray", at: t }, ...parts]);
  within("shapes of four cells", shapes(4).length, 7, 7, ""); within("shapes of three cells", shapes(3).length, 3, 3, ""); const many = solve(2000).length; within(`ways to fill the tray found${many === 2000 ? ", then it stopped counting" : ""}`, many, 1, 1e9, "");
  clear("pieces in the tray", t, Manifold.union(parts.map((p) => p.at))); within("gap between pieces", 2 * d.play, 0.3, 0.6); within("pieces stand above the rim to be gripped", d.h - d.deep, 1.5, 4); done();
}
