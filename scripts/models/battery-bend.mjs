// Battery Bend: AA and AAA batteries roll down two lanes that share one bend. Take one from the bottom and the rest move up.
// Drawn from the front, [x, z], bottom of the drawing at 0. Printed on its back. It leans back 8 degrees, so batteries stay in.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, save } from "./kit.mjs";
import { prism, edge, disc, smooth, cog, arc } from "./soft.mjs";

export const AA = { d: 14.5, l: 50.5, g: 23.5, lane: 15.6 }, AAA = { d: 10.5, l: 44.5, g: 11.5, lane: 11.5 }; // largest sizes from the data sheets
const SLOPE = 10, LEAN = 8, WALL = 2.6, BACK = 2.4, DEEP = 40, R1 = 43.5, R2 = R1 - AA.lane / 2 - WALL - AAA.lane / 2, RUN = 86;
const rad = Math.PI / 180, sl = [Math.cos(SLOPE * rad), Math.sin(SLOPE * rad)];
const FLOORZ = -(R1 * sl[0] + RUN * sl[1] + AA.lane / 2 + 9), Z0 = -FLOORZ;
/** The middle line of a lane as points from the top end, round the bend, to the pick-up end. */
const line = (R, run = RUN) => { const a = 90 - SLOPE, t = [R * Math.cos(a * rad), R * Math.sin(a * rad)], b = [t[0], -t[1]]; return [[t[0] - run * sl[0], t[1] + run * sl[1]], t, ...arc(0, 0, R, a, -a, 0, 72).map((p) => [p[0], p[1]]), b, [b[0] - run * sl[0], b[1] - run * sl[1]]]; };
const thick = (pts, r) => CrossSection.union(pts.slice(1).map((p, i) => CrossSection.hull([disc(r, ...pts[i], 128), disc(r, ...p, 128)])));
const up = (cs) => cs.translate([0, Z0]).simplify(0.004);
export const LANES = [[AA, line(R1)], [AAA, line(R2, RUN)]];
export function body() {
  const lane = LANES.map(([b, l]) => thick(l, b.lane / 2));
  const out = thick(line(R1), AA.lane / 2 + WALL + 0.8).add(thick(line(R2), AAA.lane / 2 + WALL)), foot = FLOORZ;
  // The bottom is filled down to a flat foot that runs under the bend.
  const grow = AA.lane / 2 + WALL + 0.8, right = R1 + grow, end = line(R1).at(-1), xl = end[0] - grow;
  const base = smooth(new CrossSection([[[xl, foot], [right, foot], [right, 0], [0, 0], line(R2).at(-1), [xl, end[1]]]], "NonZero"), 0, 9).add(CrossSection.square([right, 30]).translate([0, -30])).subtract(new CrossSection([[...line(R2)].reverse()], "NonZero"));
  const plan = up(smooth(out.add(base), 4, 3));
  // The back wall is 2.4 mm. The lanes are open at the front with a soft edge.
  let m = prism(plan, edge(DEEP, 0.8, 1.6, 8));
  for (const l of lane) m = m.subtract(prism(up(l), [[BACK, 0], [DEEP - 1, 0], [DEEP + 0.01, -1], [DEEP + 1, -1]]));
  // Leaning back: the foot is cut at 8 degrees. Drawing y is up, drawing z is towards you.
  const cut = Manifold.cube([400, 60, 200], true).translate([0, -30, 0]).rotate([LEAN, 0, 0]).translate([0, DEEP * Math.tan(LEAN * rad), 0]);
  return m.subtract(cut);
}
const stand = (m) => m.rotate([90, 0, 0]).rotate([-LEAN, 0, 0]); // front to -y, standing on its foot
/** Batteries lying one against the next, from the pick-up end back up the lane. */
export function row([b, l]) {
  const pts = [...l].reverse(), out = []; let at = 0, len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const pos = (s) => { let i = 1; while (i < pts.length - 1 && len[i] < s) i++; const t = (s - len[i - 1]) / (len[i] - len[i - 1] || 1); return pts[i - 1].map((v, k) => v + (pts[i][k] - v) * t); };
  for (let p = pos(0); at <= len.at(-1);) { out.push(p); let s = at; while (s <= len.at(-1) && Math.hypot(pos(s)[0] - p[0], pos(s)[1] - p[1]) < b.d + 0.02) s += 0.05; at = s; p = pos(Math.min(s, len.at(-1))); }
  return out;
}
const cell = (b, [x, z]) => Manifold.cylinder(b.l - 1.2, b.d / 2, b.d / 2, 96).add(Manifold.cylinder(b.l, b.d * 0.19, b.d * 0.19, 48)).translate([x, z + Z0, BACK + 0.1]);
export const assembled = () => [["#e8e2d4", stand(body())], ...LANES.flatMap((l, i) => row(l).map((p) => [i ? "#c4472f" : "#2f5d73", stand(cell(l[0], p))]))];
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const m = body(); save("battery-bend", m.simplify(0.01)); save("../whole/battery-bend", stand(m).simplify(0.02));
  const rows = LANES.map(row), st = stand(m), b = st.boundingBox(), own = cog(st), kg = +(process.argv[2] ?? 150);
  console.log({ counts: rows.map((r) => r.length), standingBox: b, own });
  const flat = st.trimByPlane([0, 0, -1], -(b.min[2] + 0.3)), f = flat.boundingBox(); console.log("foot on the table, y:", f.min[1].toFixed(1), f.max[1].toFixed(1), "x:", f.min[0].toFixed(1), f.max[0].toFixed(1));
  for (const [t, n] of [["empty", [0, 0]], ["full", rows.map((r) => r.length)], ["only AAA", [0, 99]], ["only AA", [99, 0]]]) { let M = kg, c = own.at.map((x) => x * kg); LANES.forEach(([q], i) => rows[i].slice(0, n[i]).forEach((p) => { const g = cog(stand(cell(q, p))).at; M += q.g; c = c.map((x, k) => x + g[k] * q.g); })); console.log(t, Math.round(M), "g, centre", c.map((x) => (x / M).toFixed(1)).join(" ")); }
  console.log({ hits: LANES.map((l, i) => rows[i].reduce((s, p) => s + m.intersect(cell(l[0], p)).volume(), 0)) });
}
