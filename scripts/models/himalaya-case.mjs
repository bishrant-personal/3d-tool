// "Himalaya": an earbud case cover drawn as a mountain range. One jagged ridge line runs round the case and is also the lid split: folded snow peaks and a far range above it, line after line of hills below it. For resin.
// node scripts/models/himalaya-case.mjs [model ...]   writes models/ready/himalaya-case-<model>-body.stl and -lid.stl
import { pathToFileURL } from "node:url";
import { Manifold, Mesh } from "./kit.mjs";
import { clamp, step, mix, add, sub, dot, len, unit, skin, smax, girdle, biggest, carve, slim, deliver } from "./relief.mjs";

const WALL = 1.5, ROOM = .2, SPLIT = .3, LINE = 2.6; // wall under the lowest relief, clearance, width of the lid split, distance between the lines, mm
/** The skyline: distance from the middle of the front, plus to the right, and height, both in mm. The valley in the middle holds the status light. */
const RANGE = [[-60, 1], [-54, 2.6], [-50, 1.6], [-44, 4], [-40, 2.4], [-35, 5.6], [-32, 4.3], [-26, 8], [-23.4, 6.4], [-15.5, 13.4], [-12.4, 10], [-10.2, 10.6], [-4, 3.4], [-1.2, 2.2], [2.5, 4.6], [4.6, 3.9], [11.5, 10], [14, 8], [16, 8.5], [22.5, 2.8], [26, 6], [28.6, 4.6], [33, 7.4], [39, 2.2], [43, 4], [49, 1.2], [54, 2.8], [60, 1]], MID = 5;
const skyline = (s) => { if (s <= -60 || s >= 60) return 1; let i = 1; while (s > RANGE[i][0]) i++; const [a, b] = RANGE[i - 1], [c, d] = RANGE[i]; return mix(b, d, (s - a) / (c - a)); }, rolling = (s) => Array.from({ length: 13 }, (_, k) => skyline(s + k - 6)).reduce((a, b) => a + b) / 13;

/** A ring round the case from rows of points, first the outside going up, then the inside coming down. */
function band(rows) {
  const n = rows[0].length, r = rows.length, t = [], v = rows.flat(), long = (a, b) => len(sub(v[a], v[b])); for (let i = 0; i < r; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) % r * n + j, d = (i + 1) % r * n + (j + 1) % n; if (long(a, d) < long(b, c)) t.push(a, b, d, a, d, c); else t.push(a, b, c, b, d, c); }
  const s = new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(v.flat()), triVerts: Uint32Array.from(t) })); if (s.volume() <= 0) throw new Error("ring is inside out"); return s;
}
/** c is earbud(key) from earbuds.mjs. Gives { body, lid } in place, shut. */
export function build(c, cell = .5) {
  const flat = !!c.flat, S = skin(c.away, c.w, c.h, c.d), rise = ROOM + WALL, ring = girdle(S, [0, 0, c.seam], [0, 0, 1], rise), L = ring.length, charge = c.charge === "back", tall = flat ? 1.1 : 1, light = c.holes.find((q) => q.what.startsWith("status light") && q.face === "front"), sun = light ? light.size[0] / 2 + 2 : 0;
  // ---- Paths straight up and down the skin, one for every column of points. Peaks and dips get a column of their own.
  const places = [...Array.from({ length: 220 }, (_, i) => (i / 220 - .5) * L), ...RANGE.map((q) => q[0]), ...RANGE.map((q) => (6 - q[0]) / 1.15)].filter((s) => Math.abs(s) < L / 2).sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > .12);
  const columns = places.map((s) => {
    const walk = (dir) => { let p = ring.at(s); const q = [[p, S.out(...p)]]; for (let i = 0; i < 90; i++) { const o = q.at(-1)[1], up = add([0, 0, dir], o, -dir * o[2]); if (len(up) < .1) break; p = S.onto(add(p, unit(up), .4), rise); q.push([p, S.out(...p)]); } return q; }, over = walk(1), under = walk(-1), y = ring.at(s)[1];
    const at = (up, h) => { const q = up < 0 ? under : over, i = Math.min(Math.abs(up) / .4, q.length - 1.001), k = Math.floor(i), p = add(q[k][0], sub(q[k + 1][0], q[k][0]), i - k), o = unit(add(q[k][1], sub(q[k + 1][1], q[k][1]), i - k)); return { p, o, z: p[2], put: (h) => add(p, o, h) }; };
    return { s, at, m: skyline(s), soft: rolling(s), calm: 1 - step(-c.d * .15, c.d * .2, y), deep: under.length * .4, high: over.length * .4 };
  });
  /** A point of column q, `up` mm above the case's split and h mm outside the wall: flatter where the case charges, near the ground and round the places that stay free. */
  const point = (q, up, h) => { const a = q.at(up), [x, y, z] = a.p; if (h > .1) { if (charge) h = mix(h, Math.min(.72, .05 + .42 * h), step(c.d * .2, c.d * .42, y)); h = mix(.1, h, (charge ? step(-1, 5, z) : step(1, 8, z)) * (light && y < 0 && Math.hypot(x, z - light.at[1]) < sun + 3 ? 1 : step(0, 1.1, c.keep(...a.p)))); } return a.put(h); };
  const under = Math.min(...columns.map((q) => q.deep)), lines = Math.floor((under - 1.5) / LINE);
  const climb = (q, k) => { const t = clamp(k * LINE / under, 0, 1); return -k * LINE + (mix(q.m, q.soft, step(.05, .5, t)) - MID) * mix(.78, .1, t ** .9) * mix(q.calm, 1, step(3, 9, k * LINE)); };
  const row = (up, h) => columns.map((q) => point(q, up(q), h(q))), inside = (list) => list.map((up) => columns.map((q) => q.at(up(q)).put(-.9)));
  // ---- Hills: every line stands in front of the one above it.
  const hills = []; for (let k = lines; k >= 0; k--) { const top = (q) => climb(q, k), proud = (q) => 1.4 + .07 * q.m * (1 - step(3, 8, k)); hills.push(row((q) => top(q) - LINE * (k === lines ? .5 : .97), () => .25), row((q) => top(q) - LINE * .45, (q) => mix(.25, proud(q), .56)), row((q) => top(q) - .5, proud), row((q) => top(q) - .17, (q) => proud(q) - .1), row((q) => top(q) - .02, (q) => proud(q) - .4)); }
  hills.push(...inside(Array.from({ length: lines + 1 }, (_, k) => (q) => climb(q, k) - .1)));
  // ---- Snow: planes that lean out towards the skyline, thicker where the peaks are high. The far range is a low step behind them.
  const crest = (q) => climb(q, 0) + (3.1 + .3 * Math.max(0, q.m - 5)) * tall, proud = (q) => Math.min(2.8, 1.1 + .15 * q.m), low = (q) => climb(q, 0) + .02;
  const snow = [...[0, .25, .5, .75].map((t) => row((q) => mix(low(q), crest(q) - .5, t), (q) => proud(q) - .5 * (1 - t))), row((q) => crest(q) - .5, proud), row((q) => crest(q) - .17, (q) => proud(q) - .1), row((q) => crest(q) - .02, (q) => proud(q) - .4), ...inside([(q) => crest(q) - .1, (q) => mix(low(q), crest(q), .5), low])];
  // Where a far range is lower than a near peak it goes on behind it.
  const ranges = Array.from({ length: flat ? 3 : 1 }, (_, i) => { // on a case that lies flat more of them follow, over the top
    const last = (q) => Math.min(q.high - .6, Math.max(crest(q) - .2, (7.6 + 5.2 * i + [.4, .36, .3, .22][i] * skyline((i % 2 ? -1 : 1) * (6 + 9 * i - q.s * (1.15 + .1 * i)))) * tall)), first = (q) => crest(q) - .7, h = (flat ? 1.3 : .9) - .35 * i;
    return band([...Array.from({ length: 6 + 3 * i }, (_, k) => k / (6 + 3 * i)).map((t) => row((q) => mix(first(q), last(q) - .2, t), () => h - .1 * (1 - t))), row((q) => last(q) - .2, () => h), row((q) => last(q) - .02, () => h - .15), ...inside([(q) => last(q) - .1, ...[.75, .5, .25].map((t) => (q) => mix(first(q), last(q), t)), first])]);
  });
  // ---- Everything together, less the case, the free places and the split along the ridge line.
  const min = [-c.w / 2 - 6, -c.d / 2 - 6, -5], max = [c.w / 2 + 6, c.d / 2 + 6, c.h + 6], plain = carve((x, y, z) => S.far(x, y, z) - rise - .1, min, max, cell).simplify(.01), holes = carve((x, y, z) => { const d = S.far(x, y, z) - rise; return d < -3.5 ? 9 : c.keep(x, y, z) - .12 * Math.max(0, d + .7); }, min, max, .35).simplify(.01);
  const gap = band([[-SPLIT / 2, -2.6], [-SPLIT / 2, 6], [SPLIT / 2, 6], [SPLIT / 2, -2.6]].map(([v, h]) => columns.map((q) => { const a = q.at(climb(q, 0) + v); return a.put(h); })));
  // The status light sits in a small round sun, low in the valley.
  const disc = light ? carve((x, y, z) => { const d = S.far(x, y, z) - rise, a = c.keep(x, y, z) - 1.8; return y > 0 || d < -1.2 ? 9 : smax(a, d - 1.95, .35); }, [-12, min[1], light.at[1] - 12], [12, 0, light.at[1] + 12], .25) : null;
  const outside = plain.add(band(hills)).add(band(snow)).add(Manifold.union(disc ? [...ranges, disc] : ranges)).subtract(holes), room = c.cavity.body.add(c.cavity.lid), pieces = outside.subtract(room).subtract(gap).decompose().sort((a, b) => b.volume() - a.volume()).slice(0, 2).sort((a, b) => a.boundingBox().min[2] - b.boundingBox().min[2]);
  const mouth = c.cavity.body.slice(c.seam).extrude(11).translate([0, 0, c.seam]); // the case's own lid is widest at its edge and has to come up past the peaks
  // What reaches below the hinge swings forwards on its way up: the body gives way to it.
  const swing = pieces[1].trimByPlane([0, 0, -1], -c.hinge.z - 6).simplify(.04).translate([0, 0, -.12]), way = []; for (let a = .4; a < 90; a += a < 5 ? .6 : a < 16 ? 1 : 3) way.push(c.open(swing, a));
  return { lid: slim(pieces[1]), body: slim(biggest(pieces[0].subtract(mouth).subtract(Manifold.union(way)))) };
}
export const TEXT = {
  title: "Himalaya case", about: "An earbud case cover drawn as a mountain range, with a jagged ridge line as the lid split.", names: ["Hills", "Snow peaks"],
  finish: "Paint the peaks white, or rub a little light paint over the lines so that every ridge stands out.", detail: "The lines are 2.6 mm apart and up to about 2 mm deep.",
};
if (import.meta.url === pathToFileURL(process.argv[1]).href) await deliver("himalaya", build, import.meta.url, TEXT);
