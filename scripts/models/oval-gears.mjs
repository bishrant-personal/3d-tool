// Oval Gears: two leaves that turn each other. Both are the same ellipse, each turning about one of its two focal points, so one speeds up while the other slows down. The teeth are cut by rolling a rack along the ellipse.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { cyl, mix, poly, RAD } from "./house.mjs";
import { disc, pen, prism, smooth } from "./soft.mjs";
import { build, clear, done, stops, within } from "./set.mjs";

export const D = { a: 27, e: 0.42, teeth: 19, press: 22, back: 0.16, t: 7, post: 6.5, play: 0.25, plate: 4 };
const d = D, M = 2880, p = d.a * (1 - d.e ** 2), R = (t) => p / (1 - d.e * Math.cos(t)); // t = 0: the far end
const pts = Array.from({ length: M + 1 }, (_, i) => { const t = i / M * 2 * Math.PI, r = R(t); return [r * Math.cos(t), r * Math.sin(t)]; }), S = [0]; for (let i = 1; i <= M; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
export const module = S[M] / d.teeth / Math.PI, pitch = S[M] / d.teeth;
/** One gear about its axis, a tooth in the middle of the far end. */
export const flat = (() => {
  const m = module, tan = Math.tan(d.press * RAD), blank = new CrossSection([pts.slice(0, M)]).offset(m * 0.92, "Round", 2, 200), cut = [];
  // The rack: its teeth are the gaps. It stands on the line that touches the ellipse and is pushed along by the arc already rolled.
  const tooth = (x) => { const w = pitch / 4 + d.back / 2, up = 1.16 * m, down = 1.3 * m; return [[x - w + up * tan, -up], [x + w - up * tan, -up], [x + w + down * tan, down], [x - w - down * tan, down]]; };
  for (let i = 0; i < M; i += 6) { const a = pts[i], b = pts[i + 1], c = pts[(i + M - 1) % M], dx = b[0] - c[0], dy = b[1] - c[1], l = Math.hypot(dx, dy), T = [dx / l, dy / l], N = [T[1], -T[0]], k = S[i] / pitch;
    for (const j of [Math.floor(k - 0.5) - 1, Math.floor(k - 0.5), Math.floor(k - 0.5) + 1, Math.floor(k - 0.5) + 2]) { const x = (j + 0.5) * pitch - S[i]; if (Math.abs(x) > 1.6 * pitch) continue; cut.push(tooth(x).map(([u, v]) => [a[0] + T[0] * u + N[0] * v, a[1] + T[1] * u + N[1] * v])); } }
  return blank.subtract(CrossSection.union(cut.map((q) => new CrossSection([q.reverse()])))).simplify(0.004);
})();
/** How far the second gear has turned when the first has turned by a, from the start where its far end meets the near end of the other. */
export const second = (() => { const n = 7200, tab = [0]; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * 2 * Math.PI, r = R(-t); tab.push(tab[i] + r / (2 * d.a - r) * 360 / n); } return (a) => { const u = ((a % 360) + 360) % 360 / 360 * n, i = Math.min(n - 1, Math.floor(u)); return mix(tab[i], tab[i + 1], u - i) + Math.floor(a / 360) * tab[n]; }; })();
/** The two gears in place: the first at the middle of the base, the second to its right. */
export const pose = (g, a) => [g.rotate(a), g.rotate(-second(a)).translate([2 * d.a, 0])];
const c = 2 * d.a * d.e; // the middle of the ellipse, seen from the axis: c / 2
export function gear() {
  const bore = d.post + d.play, body = prism(flat, [[0, 0.45], [0.45, 0], [d.t - 0.6, 0], [d.t, 0.6]]), mid = c / 2;
  // A leaf cut into it: windows between a middle vein and side veins.
  const inner = new CrossSection([pts.slice(0, M)]).offset(-module * 1.35 - 2.4, "Round", 2, 128), veins = [pen([[-40, 0, 1.5], [90, 0, 1.2]], 24)]; for (const x of [16, 24, 32, 40]) for (const s of [1, -1]) veins.push(pen([[x - 9, 0, 1.1], [x + 5, s * 26, 0.9]], 24));
  const windows = smooth(inner.subtract(disc(bore + 4, 0, 0, 96)).subtract(disc(7.4, mid * 2, 0, 96)).subtract(CrossSection.union(veins)), 0, 0.9); 
  return body.subtract(windows.extrude(20).translate([0, 0, -5])).subtract(Manifold.revolve(poly([[0, -1], [bore + 0.6, -1], [bore + 0.6, 0.02], [bore, 0.6], [bore, d.t - 0.6], [bore + 0.6, d.t - 0.02], [bore + 0.6, d.t + 1], [0, d.t + 1]]), 128)).add(cyl(6.2, 6, 96, 5.6).translate([mid * 2, 0, d.t - 0.05])).subtract(Manifold.sphere(14, 128).translate([mid * 2, 0, d.t + 18.4]));
}
/** The base, a flat stadium with two posts. Each post is split and carries a bead that holds the gear. */
export function base() {
  const w = 17, plan = smooth(disc(w, 0, 0, 160).add(disc(w, 2 * d.a, 0, 160)).add(CrossSection.square([2 * d.a, 21]).translate([0, -10.5])), 14, 0), top = d.t + 0.5, r = d.post;
  const post = Manifold.revolve(poly([[0, -1], [r + 3.4, -1], [r + 3.4, 0.4], [r, 0.4], [r, top], [r + 0.5, top + 0.5], [r + 0.5, top + 1], [r - 1.3, top + 3.6], [0, top + 3.6]]), 128).subtract(Manifold.revolve(poly([[0, 0.6], [r - 1.9, 0.6], [r - 1.9, 30], [0, 30]]), 96)).subtract(Manifold.cube([40, 2.2, 40], true).translate([0, 0, 20.6])).subtract(Manifold.cube([2.2, 40, 40], true).translate([0, 0, 20.6]));
  return prism(plan, [[-d.plate, 0.8], [-d.plate + 0.8, 0], [-0.8, 0], [0, 0.8]]).add(post).add(post.translate([2 * d.a, 0, 0]));
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const g = gear(), b = base(), z = 0.45, [A, B] = [g.translate([0, 0, z]), g.rotate([0, 0, 0]).translate([2 * d.a, 0, z])];
  build("oval-gears", [{ file: "oval-gears-base", at: b }, { file: "oval-gears-gear", at: A, way: [[0, 0, 40]], snap: 60 }, { file: "oval-gears-gear", at: B, way: [[0, 0, 40]], snap: 60 }]);
  let most = 0, near = 9, far = 0; for (let a = 0; a < 360; a += 1.5) { const [q, w] = pose(flat, a); most = Math.max(most, q.intersect(w).area()); if (a % 6 === 0) { const gap = q.extrude(1).minGap(w.extrude(1), 2); near = Math.min(near, gap); far = Math.max(far, gap); } }
  within("overlap of the teeth, 240 positions", most, 0, 0.01, "mm2"); within("closest gap", near, 0, 0.3); within("widest gap at the closest place, so they always drive", far, 0, 0.35);
  within("one whole turn of the first turns the second by", second(360), 359.9, 360.1, "degrees"); const f = (1 + d.e) / (1 - d.e); within("fastest over slowest", f * f, 3, 9, "times"); within("module", module, 2, 4);
  let touch = 0; for (let a = 0; a < 360; a += 10) { const u = g.rotate([0, 0, a]), v = g.rotate([0, 0, -second(a)]).translate([2 * d.a, 0, 0]); touch = Math.max(touch, u.intersect(v).volume(), u.translate([0, 0, z]).intersect(b).volume()); } within("whole gears with their knobs, 36 positions", touch, 0, 0.02, "mm3");
  stops("the bead holds the gear", A, b, [0, 0, 1.2], 2); const bend = 1.5 * (0.5 - d.play) * 1.9 / (d.t + 0.5) ** 2 * 100; within("strain of a post leg when a gear goes over it", bend, 0, 2.5, "%"); done();
}
