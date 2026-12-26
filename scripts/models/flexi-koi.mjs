// Flexi Koi: a koi seen from above, printed flat as one and already jointed. Eight links, each turning on a captive pin in the link before it. x runs from the nose to the tail.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, loft } from "./kit.mjs";
import { clamp, curve, cyl, mix, poly, RAD, smooth01 } from "./house.mjs";
import { disc, pen, prism, smooth } from "./soft.mjs";
import { build, done, stops, within } from "./set.mjs";

export const GAP = 0.42, SWING = 17, L = 128;
const at = (pts) => { const c = curve(pts, 20); return (x) => { let i = 0; while (i < c.length - 2 && c[i + 1][0] < x) i++; const [a, b] = [c[i], c[i + 1]]; return mix(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1))); }; };
const wide = at([[0, 0.6], [2, 6.4], [7, 11], [16, 15.2], [28, 18], [44, 19], [62, 17.6], [80, 14.8], [98, 11.8], [114, 9.8], [128, 9.2]]), high = at([[0, 3.6], [3, 7], [10, 11.4], [24, 15.6], [44, 17], [62, 16], [80, 14], [98, 12], [114, 10.4], [128, 9.4]]);
/** Joints: where, and the size of the pin. The pin is a barrel: thin at both ends, so it can't lift out, and with sides that slope 45 degrees, so it prints without support. */
const pin = (R) => ({ R, foot: 1.7, top: 2.2, straight: 1.5, wall: 1.9, neck: 1.75 }), J = [[36, 4.7], [52, 4.7], [67, 4.6], [81, 4.4], [94, 4.1], [106.5, 3.9], [119, 3.9]].map(([x, R]) => ({ x, ...pin(R) }));
const pocket = (j) => j.R + GAP + j.wall, tall = (j) => j.foot + j.straight + j.top;
/** Overlapping scales: each a round shield, highest at its rear edge. */
const scale = (x, y) => { let h = 0; const p = 6.2, q = 6.6, i0 = Math.round(x / p); for (let i = i0 - 1; i <= i0 + 1; i++) { const off = (i & 1) * q / 2, k = Math.round((y - off) / q); for (let j = k - 1; j <= k + 1; j++) { const dx = x - i * p, r = Math.hypot(dx, y - off - j * q); if (r < 4.5) h = Math.max(h, 0.2 + 0.8 * (dx + 4.5) / 9); } } return h; };
function skin() {
  const n = 88, rows = [], X = [0.05, 0.3, 0.8, 1.5]; while (X.at(-1) < L - 0.5) X.push(X.at(-1) + 0.55); X.push(L);
  for (const x of X) { const w = wide(x), H = high(x), ring = [], z0 = Math.min(1, H * 0.2);
    for (let i = 0; i <= n; i++) { const t = Math.PI * i / n, u = Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.85, y = w * u, dome = Math.sin(t) ** 0.72; let z = z0 + (H - z0) * dome;
      const body = smooth01((x - 30) / 5) * smooth01((dome - 0.25) / 0.2); z -= 0.75 * body * (1 - scale(x, y * (1 + 0.25 * Math.abs(u) ** 3)));
      ring.push([x, y, z]); }
    for (let i = 1; i < 8; i++) ring.push([x, mix(-1, 1, i / 8) * Math.max(0.2, w - z0 * 0.8), 0]);
    rows.push(ring); }
  const m = loft(rows); return m.volume() < 0 ? loft(rows.reverse()) : m;
}
/** What a joint takes from the link in front and gives to the link behind. */
function joint(j) {
  const rs = pocket(j), H = tall(j), line = [[0, 0], [j.R - j.foot, 0], [j.R, j.foot], [j.R, j.foot + j.straight], [j.R - j.top, H], [0, H]];
  const room = poly([[-9, -9], [j.R - j.foot, -9], ...line.slice(1, 5), [-9, H]]).offset(GAP, "Miter", 4).intersect(CrossSection.square([30, 40]).translate([0, -9]));
  const lift = j.foot + j.straight + 0.6, fan = CrossSection.union(Array.from({ length: 15 }, (_, i) => CrossSection.square([40, 2 * (j.neck + GAP)]).translate([0, -j.neck - GAP]).rotate(mix(-SWING - 1, SWING + 1, i / 14))));
  // Seen from above: the front link ends in a round, and the next one is hollowed round it, opened by the angle it swings.
  const round = disc(rs, 0, 0, 160), a = (90 - SWING / 2 - 14) * RAD, far = 60, wedge = poly([[0, 0], [far * Math.cos(Math.PI - a), far * Math.sin(Math.PI - a)], [-far, far], [-far, -far], [far * Math.cos(Math.PI - a), -far * Math.sin(Math.PI - a)]]), b = Math.PI - a - (SWING + 1.5) * RAD;
  const front = smooth(wedge.add(round), 1.2, 0), rear = poly([[0, 0], ...Array.from({ length: 25 }, (_, i) => { const t = mix(-b, b, i / 24); return [far * 2 * Math.cos(t), far * 2 * Math.sin(t)]; })]).subtract(disc(rs + GAP, 0, 0, 160));
  const bar = CrossSection.square([rs + GAP + 1.2, 2 * j.neck]).translate([0, -j.neck]).extrude(lift);
  return { front: front.translate([j.x, 0]), rear: rear.translate([j.x, 0]), room: Manifold.revolve(room, 96).add(fan.extrude(lift + GAP + 1).translate([0, 0, -1])).translate([j.x, 0, 0]), pin: Manifold.revolve(poly(line), 96).add(bar).translate([j.x, 0, 0]) };
}
/** A flat fin from a drawing, with rays cut into its top. */
const fin = (cs, h, rays) => prism(cs, [[0, 0.4], [0.4, 0], [h - 0.8, 0], [h, 0.7]]).subtract(Manifold.union(rays.map((r) => pen(r.map(([x, y]) => [x, y, 0.45]), 16).extrude(4).translate([0, 0, h - 0.7]))));
export function links() {
  const body = skin(), js = J.map(joint), big = CrossSection.square([600, 600], true), out = [];
  for (let i = 0; i <= J.length; i++) { let r = big; if (i) r = r.intersect(js[i - 1].rear); if (i < J.length) r = r.intersect(js[i].front); out.push(body.intersect(smooth(body.slice(0.9).intersect(r), 0, 1.1).extrude(40))); }
  // Side fins on the second and the fifth link, swept back like wings.
  for (const s of [1, -1]) {
    const f = smooth(pen(curve([[41, s * 13, 4.4], [42.5, s * 25, 5.2], [50, s * 36, 5.2], [61, s * 43, 3], [66, s * 44.5, 1.6]], 16), 64), 2, 0), rays = [0, 1, 2, 3].map((k) => curve([[39.6 + k * 1.3, s * (21 + k * 0.5)], [43.5 + k * 2.6, s * (30.5 - k)], [54.5 + k * 2.4, s * (40 - k * 1.4)]], 8));
    out[1] = out[1].add(fin(f, 3.4, rays));
    const g = smooth(pen(curve([[86, s * 9, 2.6], [86.6, s * 17, 3], [93, s * 24, 2.6], [99, s * 27, 1.5]], 14), 64), 1.5, 0); out[4] = out[4].add(fin(g, 3, [0, 1].map((k) => curve([[85.4 + k * 1.7, s * (15 - k * 0.4)], [88.6 + k * 1.8, s * (21 - k)], [94.5 + k, s * (25 - k * 1.2)]], 8))));
  }
  // The tail: two long lobes that open like cloth.
  const lobe = (s) => pen(curve([[126.5, 0, 5.6], [132, s * 4.6, 6], [142, s * 13, 7.4], [156, s * 21, 6.4], [168, s * 27, 3.6], [175, s * 31, 1.8]], 16), 64), tail = smooth(lobe(1).add(lobe(-1)).add(disc(8, 135, 0, 96)), 3, 0);
  const rays = [1, -1].flatMap((s) => [0, 1, 2, 3].map((k) => curve([[130 + k * 1.4, s * (6.6 - k * 1.9)], [143 + k * 1.2, s * (16 - k * 3)], [157 + k, s * (24.4 - k * 3)], [165 - k * 2, s * (27.6 - k * 3.6)]], 8)));
  const last = J.length, flap = fin(tail, 3.6, rays).add(Manifold.hull([cyl(5.4, 8.6, 64, 3.4).translate([127, 0, 0]), cyl(5, 3.6, 64, 4.4).translate([138, 0, 0])]));
  out[last] = out[last].add(flap.intersect(smooth(js[last - 1].rear.intersect(CrossSection.square([140, 120], true).translate([160, 0])), 0, 1.4).extrude(40)));
  // The back fin stands on three links, cut where they part. Eyes and whiskers on the head.
  const sail = Manifold.hull([[34, 0.9, 14], [48, 1, 19.6], [64, 0.9, 17], [76, 0.7, 12]].flatMap(([x, r, z]) => [cyl(r, 0.1, 24).translate([x, 0, z]), cyl(r + 1.8, 0.1, 24).translate([x, 0, 8])]));
  for (let i = 1; i <= 3; i++) { let r = i ? js[i - 1].rear : big; r = r.intersect(js[i].front); out[i] = out[i].add(sail.intersect(smooth(r.intersect(CrossSection.square([200, 9], true).translate([60, 0])), 0, 0.5).extrude(40))); }
  for (const s of [1, -1]) {
    out[0] = out[0].add(Manifold.sphere(2.5, 64).translate([10.5, s * 9.2, 8.4])).subtract(Manifold.sphere(1.05, 32).translate([9.2, s * 11, 9.7]));
    const gill = pen(curve([[24, s * 15.6], [27.5, s * 11.5], [28.5, s * 6.5]].map(([x, y]) => [x, y, 0.55]), 12), 24).extrude(30), deep = out[0].intersect(gill), shell = deep.subtract(deep.translate([0, 0, -0.9])); out[0] = out[0].subtract(shell);
  }
  js.forEach((j, i) => { out[i] = out[i].subtract(j.room); });
  js.forEach((j, i) => { out[i + 1] = out[i + 1].add(j.pin); });
  return out.map((m) => m.decompose().sort((a, b) => b.volume() - a.volume())[0].simplify(0.012));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const l = links(); build("flexi-koi", [{ file: "flexi-koi", at: Manifold.union(l), solids: 8 }], { whole: false });
  l.forEach((m, i) => { if (!i) return; const j = J[i - 1], turn = (a) => m.translate([-j.x, 0, 0]).rotate([0, 0, a]).translate([j.x, 0, 0]); let free = 0; while (free < 40 && l[i - 1].intersect(turn(free + 1)).volume() < 0.02 && l[i - 1].intersect(turn(-free - 1)).volume() < 0.02) free++; within(`joint ${i} turns to each side`, free, 14, 40, "degrees"); within("  narrowest gap", l[i - 1].minGap(m, 3), 0.36, 0.5); stops("  can't lift out", m, l[i - 1], [0, 0, 1.5], 0.5); stops("  can't pull off", m, l[i - 1], [2, 0, 0], 2); });
  // Everything curled up as far as it goes: no two links touch, near or far.
  for (const a of [14, -14]) { let place = (m) => m; const bent = l.map((m, i) => { if (i) { const j = J[i - 1], before = place; place = (q) => before(q.translate([-j.x, 0, 0]).rotate([0, 0, a]).translate([j.x, 0, 0])); } return place(m); }); let most = 0; for (let i = 0; i < 8; i++) for (let k = i + 1; k < 8; k++) most = Math.max(most, bent[i].intersect(bent[k]).volume()); within(`curled ${a * 7} degrees, overlap`, most, 0, 0.05, "mm3"); }
  done();
}
