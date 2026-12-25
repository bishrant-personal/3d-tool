// Phone stand: one folded ribbon, drawn from the side and printed on its side, so every bend runs along the layers. x goes to the back, y up.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";

export const W = 68, T = 5.4, ANGLE = 68, SLOT = 14.6;
const A = ANGLE * Math.PI / 180, up = [Math.cos(A), Math.sin(A)], out = [-Math.sin(A), Math.cos(A)]; // along the screen, and towards the viewer
const at = (o, u, n) => [o[0] + up[0] * u + out[0] * n, o[1] + up[1] * u + out[1] * n];
/** Where the phone's lower back edge sits. */
export const SEAT = [22, 44];
const back = at(SEAT, 0, -T / 2), cradle = (u, n) => at(back, u, n), AMP = 1.2, PITCH = 9.6;
const fold = (a) => Math.asin(0.94 * Math.sin(a)) / Math.asin(0.94);
// Corners of the ribbon's middle line and the radius of each bend.
const top = cradle(120, 0), REAR = [122, T / 2], PATH = [
  [cradle(5.5, SLOT + T), 0], [cradle(-T / 2, SLOT + T), 4.3], [cradle(-T / 2, 0), 4.3], [top, 7.5], [REAR, 9], [[8, T / 2], 0],
];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], unit = (v) => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l]; };
const LEG = unit(sub(REAR, top)), EXIT = [REAR[0] - LEG[0] * 36, REAR[1] - LEG[1] * 36]; // the way out for the cable
/** The middle line as points with their direction: straight runs in short steps, bends as arcs. */
function line() {
  const pts = []; let from = PATH[0][0];
  const run = (a, b, leg) => { const l = Math.hypot(...sub(b, a)), d = unit(sub(b, a)), n = Math.max(1, Math.round(l / (leg === 3 ? 0.5 : 4))); for (let i = 0; i <= n; i++) pts.push({ p: [a[0] + d[0] * l * i / n, a[1] + d[1] * l * i / n], d, leg, u: l * i / n, l }); };
  for (let i = 1; i < PATH.length; i++) {
    const [c, r] = PATH[i]; if (i === PATH.length - 1) { run(from, c, i - 1); break; }
    const d0 = unit(sub(c, PATH[i - 1][0])), d1 = unit(sub(PATH[i + 1][0], c)), turn = Math.atan2(d0[0] * d1[1] - d0[1] * d1[0], d0[0] * d1[0] + d0[1] * d1[1]), cut = r * Math.tan(Math.abs(turn) / 2), a = [c[0] - d0[0] * cut, c[1] - d0[1] * cut];
    run(from, a, i - 1); const s = Math.sign(turn), o = [a[0] - d0[1] * r * s, a[1] + d0[0] * r * s], n = Math.ceil(Math.abs(turn) / 0.06);
    for (let k = 1; k < n; k++) { const t = turn * k / n, q = sub(a, o), x = Math.cos(t), y = Math.sin(t); pts.push({ p: [o[0] + q[0] * x - q[1] * y, o[1] + q[0] * y + q[1] * x], d: [d0[0] * x - d0[1] * y, d0[0] * y + d0[1] * x], leg: -1 }); }
    from = [c[0] + d1[0] * cut, c[1] + d1[1] * cut];
  }
  return pts;
}
export function stand() {
  const mid = line(), edge = []; // each outline point: the middle line under it, which way is out, and where it is on the pleated leg
  const side = (m, s) => ({ c: m.p, n: [-m.d[1] * s, m.d[0] * s], m });
  const cap = (m, s) => { const e = Math.atan2(m.d[1] * s, m.d[0] * s); for (let k = 1; k < 24; k++) { const a = e - Math.PI / 2 + Math.PI * k / 24; edge.push({ c: m.p, n: [Math.cos(a), Math.sin(a)], m }); } };
  for (const m of mid) edge.push(side(m, -1)); cap(mid.at(-1), 1); for (const m of [...mid].reverse()) edge.push(side(m, 1)); cap(mid[0], -1);
  const flat = edge.map(({ c, n }) => [c[0] + n[0] * T / 2, c[1] + n[1] * T / 2]), known = new Map();
  const area = flat.reduce((s, p, i) => { const q = flat[(i + 1) % flat.length]; return s + p[0] * q[1] - p[1] * q[0]; }, 0);
  const find = (x, y) => { const key = `${x},${y}`; let i = known.get(key); if (i === undefined) { let best = 1e9; flat.forEach((p, k) => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < best) { best = d; i = k; } }); known.set(key, i); } return edge[i]; };
  // The screen must rest on flat ribbon above the middle of a tall phone, or it would rock over the top bend.
  const rest = Math.max(...mid.filter((m) => m.leg === 2).map((m) => m.u)) + 4.3 - T / 2; console.log("flat rest up to, mm:", rest.toFixed(1), "flat foot up to x:", Math.min(...mid.filter((m) => m.leg === 4).map((m) => (m.u === 0 ? m.p[0] : 999))).toFixed(1));
  const outward = (e) => e.m.leg === 3 && e.n[0] > 0.2; // the outside of the rear leg
  const levels = 90, EDGE = 0.8;
  const body = Manifold.extrude([area > 0 ? flat : [...flat].reverse()], W, levels).warp((v) => {
    const e = find(v[0], v[1]); let r = T / 2;
    // The first and last level become the chamfer, the rest is spread between them.
    const k = Math.round(v[2] / W * (levels + 1)); v[2] = k === 0 ? 0 : k === levels + 1 ? W : EDGE + (W - 2 * EDGE) * (k - 1) / (levels - 1);
    if (outward(e)) { const { u, l } = e.m, ease = Math.min(1, u / 9, (l - u) / 9), q = Math.max(0, Math.min(ease, (Math.hypot(e.m.p[0] - EXIT[0], e.m.p[1] - EXIT[1], v[2] - W / 2) - 12) / 5)), w = q * q * (3 - 2 * q), s = Math.sqrt((v[2] - W / 2) ** 2 + 4) * 0.42; r += w * AMP * (1 + fold(2 * Math.PI * (u + s) / PITCH)); }
    if (k === 0 || k === levels + 1) r -= EDGE;
    v[0] = e.c[0] + e.n[0] * r; v[1] = e.c[1] + e.n[1] * r;
  });
  // A rounded opening through the ribbon: o is its middle, d the direction along the ribbon. The bridge over it stays under 10 mm.
  const hole = (o, d, long, high, r, deep) => { const x = long / 2 - r, y = high / 2 - r, c = (a, b) => Manifold.cylinder(deep, r, r, 96, true).translate([a, b, 0]), m = Manifold.hull([c(x, y), c(-x, y), c(x, -y), c(-x, -y)]); const n = [d[1], -d[0]]; return m.transform([d[0], d[1], 0, 0, 0, 0, 1, 0, n[0], n[1], 0, 0, o[0], o[1], W / 2, 1]); };
  const cuts = [hole(cradle(-T / 2, T / 2 + SLOT / 2), out, 14, 18, 4, 20), hole(EXIT, LEG, 20, 20, 9.99, 24)];
  // Round pockets for stick-on rubber feet, 8 mm wide.
  const pocket = (o, n, z) => { const q = Manifold.cylinder(2, 4.25, 4.25, 64, true).rotate([0, 90, 0]).rotate([0, 0, Math.atan2(n[1], n[0]) * 180 / Math.PI]); return q.translate([o[0], o[1], z]); };
  for (const z of [11, W - 11]) { cuts.push(pocket([14, 0], [0, 1], z), pocket([104, 0], [0, 1], z), pocket(cradle(94, T / 2), out, z)); }
  return body.subtract(Manifold.union(cuts));
}
/** A phone or tablet in the cradle: length up the screen, width, thickness. Its edges are rounded off 1.5 mm. */
export const device = (len, wide, thick) => Manifold.hull([Manifold.cube([len - 3, thick, wide]).translate([1.5, 0, 0]), Manifold.cube([len, thick - 3, wide]).translate([0, 1.5, 0])]).translate([0, 0, -wide / 2]).transform([up[0], up[1], 0, 0, out[0], out[1], 0, 0, 0, 0, 1, 0, SEAT[0], SEAT[1], W / 2, 1]);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = stand(); save("phone-stand", s);
  const b = s.boundingBox(), g = 9.81, cog = (m) => { // centre of a closed mesh
    const q = m.getMesh(), v = (i) => [0, 1, 2].map((k) => q.vertProperties[q.triVerts[i] * q.numProp + k]); let V = 0; const c = [0, 0, 0];
    for (let i = 0; i < q.triVerts.length; i += 3) { const [x, y, z] = [v(i), v(i + 1), v(i + 2)], d = (x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])) / 6; V += d; for (let k = 0; k < 3; k++) c[k] += d * (x[k] + y[k] + z[k]) / 4; } return c.map((x) => x / V); };
  const own = cog(s), kg = 0.133, front = 14, rear = 104; // tips over the middle of the rubber feet; the weight is what the slicer says
  console.log({ box: b, solid_cm3: s.volume() / 1000, standCentre: own.map((x) => +x.toFixed(1)) });
  for (const [name, m, l, w, t] of [["phone upright", .25, 165, 78, 13], ["phone sideways", .25, 78, 165, 13], ["small tablet upright", .3, 195.4, 134.8, 6.3], ["small tablet sideways", .3, 134.8, 195.4, 6.3]]) {
    const d = device(l, w, t), c = cog(d), x = (own[0] * kg + c[0] * m) / (kg + m), tip = at(SEAT, l, t);
    console.log(name, { hits_mm3: +d.intersect(s).volume().toFixed(2), deviceCentreX: +c[0].toFixed(1), togetherX: +x.toFixed(1), toFrontEdge: +(x - front).toFixed(1), toRearEdge: +(rear - x).toFixed(1), pressAtTopEdgeToTip_N: +((kg + m) * g * (rear - x) / (-out[0] * tip[1] - out[1] * (rear - tip[0]))).toFixed(2) });
  }
}
