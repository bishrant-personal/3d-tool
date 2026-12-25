// Flexi gecko: ten body links and four legs, printed flat as one, each joined to the next by a captive cone pin in a cone socket.
import { pathToFileURL } from "node:url";
import { Manifold, CrossSection, loft, save } from "./kit.mjs";

const RAD = Math.PI / 180, L = 196, GAP = 0.42, ROOF = 0.5, FOOT = 0.4, A1 = 74, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
/** Smooth curve through [s, value] points (monotone cubic, so no overshoot). */
function curve(p) {
  const n = p.length, d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), m = p.map((_, i) => !i ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  return (s) => { let i = 0; while (i < n - 2 && s > p[i + 1][0]) i++; const h = p[i + 1][0] - p[i][0], t = clamp((s - p[i][0]) / h), u = 1 - t; return p[i][1] * (1 + 2 * t) * u * u + m[i] * h * t * u * u + p[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u; };
}
// ---- the spine: a soft S on the plate, s runs from nose to tail tip
const heading = (s) => 26 * RAD * Math.sin((s - 58) / 150 * 2 * Math.PI) * clamp((s + 40) / 90), spine = [[0, 0]];
for (let i = 0; i < L * 10; i++) { const h = heading((i + 0.5) / 10), [x, y] = spine[i]; spine.push([x + Math.cos(h) / 10, y + Math.sin(h) / 10]); }
const at = (s) => { const f = clamp(s, 0, L) * 10, i = Math.min(spine.length - 2, Math.floor(f)); return [0, 1].map((k) => mix(spine[i][k], spine[i + 1][k], f - i)); };
const width = curve([[0, 0], [1, 4.2], [4, 7.6], [9, 10.2], [16, 12.6], [22, 13.2], [28, 11.8], [36, 10.2], [46, 11.4], [66, 14], [82, 14], [100, 12], [114, 10.6], [126, 9.6], [142, 10.6], [155, 10], [170, 7.6], [184, 4], [193, 2], [196, 1]]);
const height = curve([[0, 2.6], [2, 5], [8, 8.4], [18, 11.4], [26, 11.6], [36, 10.6], [50, 11.4], [74, 12.4], [100, 11.4], [126, 10], [142, 10], [156, 9], [170, 7.6], [184, 5], [196, 2.4]]);
// ---- joints: big in the body, small in the tail and the legs
const BIG = { R: 4.6, lead: 1.8, mid: 1, tip: 1.4, wall: 2, neck: 1.7, swing: 16 }, SMALL = { R: 3.9, lead: 1.5, mid: 0.9, tip: 1.2, wall: 1.75, neck: 1.45, swing: 18 };
const spineJoints = [[36.5, BIG], [60, BIG], [75, BIG], [90, BIG], [105, BIG], [127.5, BIG], [142, SMALL], [155, SMALL], [168.5, SMALL]].map(([s, k]) => ({ ...k, p: at(s), back: heading(s) }));
const pocket = (j) => j.R + GAP + j.wall, turnTo = (m, j) => m.rotate([0, 0, j.back / RAD]).translate([...j.p, 0]), turn2 = (c, j) => c.rotate(j.back / RAD).translate(j.p);
const poly = (pts) => new CrossSection([pts], "NonZero"), dir = (a, r) => [r * Math.cos(a * RAD), r * Math.sin(a * RAD)];
/** Local frame of a joint: pin centre at 0, the link behind it lies along +x. */
function cut(j) {
  const rs = pocket(j), b1 = 180 - A1, b2 = b1 - j.swing, far = 400, sector = (a, b) => poly([[0, 0], ...Array.from({ length: 13 }, (_, i) => dir(mix(a, b, i / 12), far))]);
  const disc = (r) => CrossSection.circle(r, 128), soft = (c, r) => c.offset(-r, "Round", 2, 48).offset(r, "Round", 2, 48);
  const front = soft(sector(b1, 360 - b1).add(disc(rs)), 0.7), rear = soft(sector(-b2, b2).subtract(disc(rs + GAP)), 0.7);
  const zt = j.lead + j.mid, top = zt + j.R - j.tip, pin = [[0, 0], [j.R - j.lead, 0], [j.R, j.lead], [j.R, zt], [j.tip, top], [0, top]];
  const grown = poly([[-9, -9], [j.R - j.lead, -9], ...pin.slice(1, 5), [-9, top]]).offset(GAP, "Miter", 4).intersect(CrossSection.square([30, 30]).translate([0, -9]));
  const lift = Math.min(zt + 1.5, top), slot = CrossSection.union(Array.from({ length: 13 }, (_, i) => CrossSection.square([rs + 3, 2 * (j.neck + GAP)]).translate([0, -j.neck - GAP]).rotate(mix(-j.swing, j.swing, i / 12))));
  return { front: turn2(front, j), rear: turn2(rear, j), hollow: turnTo(Manifold.revolve(grown, 96).add(slot.extrude(lift + ROOF + 1).translate([0, 0, -1])), j),
    pin: turnTo(Manifold.revolve(poly(pin), 96).add(CrossSection.square([rs + GAP + 3, 2 * j.neck]).translate([0, -j.neck]).extrude(lift)), j) };
}
/** How deep a point lies inside the plates next to a joint, for the soft pillow edge of each plate. */
function inside(j, x, y) {
  const dx = x - j.p[0], dy = y - j.p[1], c = Math.cos(j.back), s = Math.sin(j.back), u = dx * c + dy * s, v = Math.abs(dy * c - dx * s), r = Math.hypot(u, v), a = Math.atan2(v, u) / RAD, rs = pocket(j), b1 = 180 - A1, b2 = b1 - j.swing;
  if (a > b1) { const line = a - b1 < 90 ? r * Math.sin((a - b1) * RAD) : r; if (r >= rs) return line; const [cx, cy] = dir(b1, rs); return Math.hypot(u - cx, v - cy); }
  if (r < rs) return rs - r;
  return a < b2 ? Math.min(r - rs - GAP, b2 - a < 90 ? r * Math.sin((b2 - a) * RAD) : r) : 0;
}
const pillow = (js, x, y, w = 3.2) => js.reduce((k, j) => Math.max(k, (1 - clamp(inside(j, x, y) / w)) ** 2), 0);
/** Pulls the first 0.4 mm in at 45 degrees so a squashed first layer can't close a gap, and drops crumbs left by the cuts. */
function foot(m) {
  const move = new Map(), key = (x, y) => `${Math.round(x * 2e3)},${Math.round(y * 2e3)}`, plan = m.slice(FOOT).simplify(0.01);
  for (const ring of plan.toPolygons()) ring.forEach((p, i) => {
    const a = ring.at(i - 1), b = ring[(i + 1) % ring.length], n = [[a, p], [p, b]].map(([q, r]) => { const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [-(r[1] - q[1]) / l, (r[0] - q[0]) / l]; });
    const x = n[0][0] + n[1][0], y = n[0][1] + n[1][1], f = FOOT * 2 / Math.max(1.2, x * x + y * y); move.set(key(...p), [x * f, y * f]); // inwards, the same distance from both edges
  });
  const low = plan.extrude(FOOT).warp((v) => { const d = v[2] < FOOT / 2 && move.get(key(v[0], v[1])); if (d) { v[0] += d[0]; v[1] += d[1]; } });
  return Manifold.union([low, m.trimByPlane([0, 0, 1], FOOT - 1e-3)]).decompose().sort((a, b) => b.volume() - a.volume())[0].simplify(0.012);
}

/** The whole skin in one piece: a dome over a flat belly, with a crisp ridge down the back and a pillow edge at every joint. */
function skin() {
  const S = [0.02, 0.15, 0.4, 0.8, 1.3, 2]; while (S.at(-1) < L - 1) S.push(S.at(-1) + 0.75); S.push(L - 0.02);
  const n = 72, rows = S.map((s) => { const c = at(s), h = heading(s), w = Math.max(0.3, width(s)), H = height(s), z0 = Math.min(1, H * 0.3, w * 0.4), ring = [];
    const put = (u, z) => { const x = c[0] - Math.sin(h) * u, y = c[1] + Math.cos(h) * u; ring.push([x, y, z]); };
    for (let i = 0; i <= n; i++) { const t = Math.PI * i / n, q = Math.cos(t), u = w * Math.sign(q) * Math.abs(q) ** 0.86, f = Math.abs(u / w); let z = z0 + (H - z0) * Math.sin(t) ** 0.8;
      const body = clamp((s - 24) / 14) * clamp((L - s) / 40); z += body * 0.7 * clamp((0.3 - f) / 0.09);
      const x = c[0] - Math.sin(h) * u, y = c[1] + Math.cos(h) * u; put(u, z - 1.5 * pillow(spineJoints, x, y) * clamp((z - 1.5) / 4)); }
    for (let i = 0; i <= 8; i++) put(mix(-1, 1, i / 8) * (w - z0), 0);
    return ring; });
  const m = loft(rows); return m.volume() < 0 ? loft(rows.reverse()) : m;
}
/** A flat-bottomed pebble, the building block of legs and toes. */
const pebble = (x, y, r, h) => { const z0 = Math.min(0.8, h * 0.3), p = [[0, 0], [r - z0 * 0.8, 0], [r, z0]]; for (let i = 1; i <= 10; i++) { const t = Math.PI / 2 * i / 10; p.push([r * Math.cos(t) ** 0.8, z0 + (h - z0) * Math.sin(t) ** 0.85]); } p[p.length - 1][0] = 0; return Manifold.revolve(poly(p), 64).translate([x, y, 0]); };
const chain = (list) => Manifold.union(list.slice(1).map((q, i) => Manifold.hull([pebble(...list[i]), pebble(...q)])));

/** The plan of a plate with its thin and sharp corners rounded off. */
const plate = (c, r) => c.offset(-r, "Round", 2, 64).offset(r, "Round", 2, 64);

/** One leg: the upper arm stays on the body, the forearm with its round toe pads swings on a small joint. side +1 or -1, way = which way the foot points (-1 to the head). */
function leg(s, side, way) {
  const c = at(s), h = heading(s), w = width(s), W = (u, v) => [c[0] + Math.cos(h) * u - Math.sin(h) * v * side, c[1] + Math.sin(h) * u + Math.cos(h) * v * side];
  const elbow = W(way < 0 ? 0.4 : -2.8, w + 9), wrist = W(way * 9, w + 20.5), j = { ...SMALL, swing: 20, p: elbow, back: Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]) }, k = cut(j), rs = pocket(j);
  const arm = chain([[...W(0, w - 6), 6.4, 9.4], [...elbow, rs + 0.5, 7.7]]), out = Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]);
  const fore = chain([[...elbow, rs + 0.2, 7.6], [elbow[0] + Math.cos(out) * 10, elbow[1] + Math.sin(out) * 10, 4.6, 6.6], [...wrist, 4.4, 5]]);
  const toes = [-76, -38, 0, 38, 76].map((a) => { const b = out + a * RAD, r = a ? (Math.abs(a) > 50 ? 9.4 : 10.4) : 10.8, x = wrist[0] + Math.cos(b) * r, y = wrist[1] + Math.sin(b) * r; return chain([[...wrist, 2.2, 4], [x, y, 1.5, 2.8]]).add(pebble(x, y, 2.9, 3.2)); });
  return { stub: arm.intersect(k.front.extrude(30)), hollow: k.hollow, link: fore.intersect(plate(fore.slice(0.8).intersect(k.rear), 1).extrude(30)).add(Manifold.union(toes)).add(k.pin), joint: j };
}
export function links() {
  const body = skin(), cuts = spineJoints.map(cut), legs = [leg(45, 1, -1), leg(45, -1, -1), leg(116, 1, 1), leg(116, -1, 1)];
  const plan = body.slice(1), list = Array.from({ length: cuts.length + 1 }, (_, i) => { let r = CrossSection.square([900, 900], true); if (i) r = r.intersect(cuts[i - 1].rear); if (i < cuts.length) r = r.intersect(cuts[i].front); return body.intersect(plate(plan.intersect(r), i && i < cuts.length ? 1.6 : 1).extrude(40)); });
  const eye = (side) => { const c = at(17), h = heading(17), u = side * 9.2, x = c[0] - Math.sin(h) * u, y = c[1] + Math.cos(h) * u, ball = Manifold.sphere(4.3, 96), lid = Manifold.sphere(5, 96);
    const pupil = Manifold.cylinder(6, 1, 1, 48).scale([2.9, 0.85, 1]).rotate([side * -50, 0, 0]).translate([0, side * 2.6, 2.4]); return { add: ball.translate([0, 0, 0]).subtract(pupil).rotate([0, 0, h / RAD]).translate([x, y, 8.8]), lid }; };
  for (const sd of [1, -1]) list[0] = list[0].add(eye(sd).add);
  for (const sd of [1, -1]) { const c = at(2.6), h = heading(2.6); list[0] = list[0].subtract(Manifold.sphere(0.75, 32).translate([c[0] - Math.sin(h) * 2.6 * sd, c[1] + Math.cos(h) * 2.6 * sd, height(2.6) - 0.3])); }
  const lip = list[0].slice(3.9), mouth = lip.subtract(lip.offset(-0.55, "Round", 2, 48)).intersect(CrossSection.circle(24, 96)).extrude(0.8).translate([0, 0, 3.5]); list[0] = list[0].subtract(mouth);
  legs.forEach((l, i) => { const k = i < 2 ? 1 : 5, room = cuts[k - 1].rear.intersect(cuts[k].front).add(CrossSection.square([900, 900], true).subtract(plan.offset(2.5, "Round", 2, 48))).extrude(30); list[k] = list[k].add(l.stub.intersect(room)).subtract(l.hollow); });
  cuts.forEach((c, i) => { list[i] = list[i].subtract(c.hollow); list[i + 1] = list[i + 1].add(c.pin); });
  const all = [...list, ...legs.map((l) => l.link)].map(foot);
  return { all, joints: [...spineJoints.map((j, i) => ({ ...j, front: i, rear: i + 1 })), ...legs.map((l, i) => ({ ...l.joint, front: i < 2 ? 1 : 5, rear: 10 + i }))] };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) save("flexi-gecko", Manifold.union(links().all));
