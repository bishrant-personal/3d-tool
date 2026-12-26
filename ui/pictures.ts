// Small pictures for settings that are easier to choose by eye, in a box of 48 by 34.
type Point = [number, number];
const W = 48, H = 34;
const line = (...p: Point[]) => `<path d="M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}"/>`;
/** Lines right across at an angle, some way apart. */
const rows = (angle: number, gap: number, shift = 0) => {
  const a = angle * Math.PI / 180, [c, s] = [Math.cos(a), Math.sin(a)], out: string[] = [];
  for (let k = -8; k <= 8; k++) { const o = k * gap + shift, x = W / 2 - s * o, y = H / 2 + c * o; out.push(line([x - 40 * c, y - 40 * s], [x + 40 * c, y + 40 * s])); }
  return out.join("");
};
const along = (n: number, at: (t: number) => Point) => line(...Array.from({ length: n + 1 }, (_, i) => at(i / n)));
/** A Hilbert curve through 2^k by 2^k places, from 0 to 1. */
export function hilbert(k: number): Point[] {
  const n = 2 ** k, out: Point[] = [];
  for (let i = 0; i < n * n; i++) {
    let x = 0, y = 0, t = i;
    for (let s = 1; s < n; s *= 2) { const rx = 1 & (t / 2), ry = 1 & (t ^ rx); if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; } x += s * rx; y += s * ry; t = Math.floor(t / 4); }
    out.push([(x + 0.5) / n, (y + 0.5) / n]);
  }
  return out;
}
const hexes = (r: number) => { const out: string[] = []; for (let i = -1; i < 6; i++) for (let j = -1; j < 5; j++) { const x = i * r * 1.5 * 1.155, y = j * 2 * r + (i & 1) * r; out.push(line(...Array.from({ length: 7 }, (_, k): Point => [x + r * 1.155 * Math.cos(k * Math.PI / 3), y + r * 1.155 * Math.sin(k * Math.PI / 3)]))); } return out.join(""); };
const waves = (gap: number, high: number, long: number) => [-1, 0, 1, 2, 3, 4].map((k) => along(40, (t) => [t * W, k * gap + 3 + (k & 1 ? 1 : -1) * high * Math.sin(t * W / long * 2 * Math.PI)])).join("");
const star = (r: number) => line(...Array.from({ length: 17 }, (_, i): Point => { const q = i % 2 ? r * 0.72 : r, a = i * Math.PI / 8; return [W / 2 + q * Math.cos(a), H / 2 + q * Math.sin(a)]; }));
const rect = (x: number, y: number, w: number, h: number, r = 2, more = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"${more}/>`;
const wire = (x: number, y: number, w: number, h: number, r = 2) => `<path d="M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1-${r} ${r}h-${w - 2 * r}a${r} ${r} 0 0 1-${r}-${r}v-${h - 2 * r}a${r} ${r} 0 0 1 ${r}-${r}z"/>`;
const faint = (s: string) => `<g opacity=".4">${s}</g>`;

/** The way the lines of a layer run, for the inside of a print and for its top and bottom. */
const FILL: Record<string, string> = {
  grid: rows(45, 9) + rows(-45, 9), gyroid: waves(7.5, 2.8, 19), cubic: rows(0, 11) + rows(60, 11) + rows(-60, 11, 3.5), adaptivecubic: rows(60, 18) + rows(-60, 18) + faint(rows(60, 9) + rows(-60, 9)), honeycomb: hexes(6),
  "3dhoneycomb": waves(8.5, 3.6, 17), triangles: rows(0, 10) + rows(60, 10) + rows(-60, 10), "tri-hexagon": rows(0, 13) + rows(60, 13) + rows(-60, 13, 6.5), rectilinear: rows(45, 6), line: rows(-45, 6) + faint(rows(45, 6)), crosshatch: rows(0, 7) + faint(rows(90, 7)),
  lightning: line([24, 34], [24, 22], [14, 12], [6, 9]) + line([14, 12], [15, 3]) + line([24, 22], [34, 14], [43, 12]) + line([34, 14], [33, 4]) + line([24, 27], [35, 25]), concentric: [2, 7, 12].map((k) => wire(k, k, W - 2 * k, H - 2 * k, 3)).join(""), quartercubic: rows(0, 13, 3) + rows(60, 13) + rows(-60, 13), supportcubic: faint(rows(60, 11) + rows(-60, 11)) + line([0, 3], [48, 3]) + line([0, 8], [48, 8]),
  alignedrectilinear: rows(90, 6), zigzag: line(...Array.from({ length: 10 }, (_, i): Point => [i * 5.5 - 1, i % 2 ? 31 : 3])), tpmsd: waves(9, 4.2, 14), hilbertcurve: line(...hilbert(3).map(([x, y]): Point => [7 + x * 34, y * 34])),
  archimedeanchords: along(140, (t) => { const a = t * 8 * Math.PI, r = t * 23; return [W / 2 + r * Math.cos(a), H / 2 + r * Math.sin(a)]; }), octagramspiral: [6, 13, 20, 27].map(star).join(""),
  monotonic: rows(-45, 6) + line([33, 4], [41, 4], [41, 12]), monotonicline: rows(-45, 6),
};
/** Three walls next to each other, numbered in the order they are laid. */
const order = (...n: number[]) => [4, 18, 32].map((x, i) => rect(x, 8, 12, 24, 2, i ? ' opacity=".55"' : "") + `<text x="${x + 6}" y="25">${n[i]}</text>`).join("");
const part = rect(15, 8, 18, 22);
/** By setting, then by choice. */
export const PICTURES: Record<string, Record<string, string>> = {
  sparse_infill_pattern: FILL, top_surface_pattern: FILL, bottom_surface_pattern: FILL,
  seam_position: { nearest: part + '<circle class="pin" cx="33" cy="13" r="2.6"/><circle class="pin" cx="33" cy="22" r="2.6"/><circle class="pin" cx="15" cy="27" r="2.6"/>', aligned: part + [11, 16, 21, 26].map((y) => `<circle class="pin" cx="33" cy="${y}" r="2.2"/>`).join(""), aligned_back: part + [11, 16, 21, 26].map((y) => `<circle class="pin" cx="24" cy="${y}" r="2.2"/>`).join(""), back: part + '<path d="M24 11v16" stroke-width="3"/>', random: part + [[18, 12], [29, 15], [22, 20], [31, 25], [17, 26]].map(([x, y]) => `<circle class="pin" cx="${x}" cy="${y}" r="2.2"/>`).join("") },
  wall_sequence: { "inner wall/outer wall": order(3, 2, 1), "outer wall/inner wall": order(1, 2, 3), "inner-outer-inner wall": order(2, 1, 3) },
  wall_generator: { classic: `${wire(3, 4, 42, 26, 1)}${wire(9, 10, 30, 14, 1)}`, arachne: '<path d="M4 26C14 24 20 8 44 7" stroke-width="1.5"/><path d="M4 28C18 27 24 14 44 13" stroke-width="4"/><path d="M4 31C22 31 28 22 44 21" stroke-width="2"/>' },
  ironing_type: { "no ironing": rect(8, 20, 32, 10) + "<path d=\"M8 17q2-4 4 0t4 0 4 0 4 0 4 0 4 0 4 0 4 0\"/>", top: rect(8, 22, 32, 8) + rect(8, 14, 16, 8) + '<path d="M8 11h16M26 19h14" stroke-width="2.6"/>', topmost: rect(8, 22, 32, 8) + rect(8, 14, 16, 8) + '<path d="M8 11h16" stroke-width="2.6"/>', solid: rect(8, 10, 32, 20) + '<path d="M8 16h32M8 23h32M8 7h32" stroke-width="2.2"/>' },
  brim_type: { auto_brim: rect(17, 7, 14, 20) + '<path d="M9 28h30" stroke-dasharray="4 4" stroke-width="2.6"/>', outer_only: rect(17, 7, 14, 20) + '<path d="M6 28h10M32 28h10" stroke-width="3"/>', inner_only: rect(8, 7, 7, 20) + rect(33, 7, 7, 20) + '<path d="M17 28h14" stroke-width="3"/>', outer_and_inner: rect(11, 7, 7, 20) + rect(30, 7, 7, 20) + '<path d="M3 28h7M20 28h8M38 28h7" stroke-width="3"/>', brim_ears: wire(12, 7, 24, 20, 1) + [[12, 7], [36, 7], [12, 27], [36, 27]].map(([x, y]) => `<circle class="pin" cx="${x}" cy="${y}" r="4"/>`).join(""), no_brim: rect(17, 7, 14, 20) + faint('<path d="M6 28h36"/>') },
  support_strength: Object.fromEntries(([["light", 1.4, 2.4], ["medium", 2.2, 3.8], ["heavy", 3.2, 5.6]] as const).map(([k, tip, post]) => [k, '<path class="shape" d="M4 4h40v7H4z"/>' + [12, 24, 36].map((x) => `<path class="pin" d="M${x - tip / 2} 11h${tip}L${x + post / 2} 17V31H${x - post / 2}V17z"/>`).join("")])),
  support_tree_type: { default: '<path class="shape" d="M4 4h40v7H4z"/><path d="M10 11V31M24 11V31M38 11V31M10 28L24 18M24 28L38 18" stroke-width="2"/>', branching: '<path class="shape" d="M4 4h40v7H4z"/><path d="M24 31V23L10 11M24 23V11M24 23L38 11" stroke-width="2.4"/>' },
  support_pillar_connection_mode: { zigzag: '<path d="M14 3V31M34 3V31M14 29L34 20L14 11L34 4" stroke-width="2"/>', cross: '<path d="M14 3V31M34 3V31M14 29L34 18M34 29L14 18M14 16L34 5M34 16L14 5" stroke-width="2"/>', dynamic: '<path d="M14 3V31M34 3V31M14 29L34 18M34 29L14 18M14 14L34 5" stroke-width="2"/>' },
  support_type: { "normal(auto)": '<path class="shape" d="M4 4h40v7H16v19H4z"/><path d="M22 13v17M28 13v17M34 13v17M40 13v17"/>', "tree(auto)": '<path class="shape" d="M4 4h40v7H16v19H4z"/><path d="M32 30V22L24 13M32 22l9-9M32 24V13" stroke-width="2.4"/>', "normal(manual)": '<path class="shape" d="M4 4h40v7H16v19H4z"/><path d="M34 13v17M40 13v17"/>', "tree(manual)": '<path class="shape" d="M4 4h40v7H16v19H4z"/><path d="M36 30V22l5-9M36 22l-5-9" stroke-width="2.4"/>' },
};
/** What the usual patterns are good for. */
export const GOOD_FOR: Record<string, string> = { grid: "Quick, all-round", gyroid: "Strong every way", cubic: "Strong, sturdy", honeycomb: "Stiff, slower", triangles: "Stiff flat parts", crosshatch: "Quiet and quick", rectilinear: "Fastest", lightning: "Least plastic" };
