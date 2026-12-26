// Ring Copter: three blades in a round ring on a stick. Spin the stick between your palms and let go. The ring keeps the blade tips away from fingers.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold, loft } from "./kit.mjs";
import { cog } from "./soft.mjs";
import { cyl, mix, poly, RAD, smooth01 } from "./house.mjs";
import { build, done, G, within } from "./set.mjs";

export const D = { r: 72, ring: 1.3, high: 10, rim: 6, hub: 7.2, blades: 3, t: 1, in: 38, out: 28, stick: 3.6, long: 118, fit: 0.1 };
const d = D;
/** A blade: a thin bowed section that turns from steep at the hub to flat at the ring. The front edge points the way it is spun, anticlockwise from above. */
const pitch = (t) => mix(d.in, d.out, t ** 0.7) * RAD, top = (t) => mix(d.high, d.rim, smooth01((t - 0.72) / 0.28)), chord = (t) => Math.min((top(t) - 0.4) / Math.sin(pitch(t)), 14 + 8 * Math.sin(Math.PI * Math.min(1, t * 1.05)));
function blade() {
  const rows = [], n = 14; for (let i = 0; i <= 40; i++) { const t = i / 40, r = mix(d.hub - 2, d.r - 0.4, t), a = pitch(t), c = chord(t), up = [], down = [];
    for (let k = 0; k <= n; k++) { const s = k / n - 0.5, bow = 0.05 * c * (1 - 4 * s * s), half = d.t / 2 * (k === 0 || k === n ? 0.45 : 1), y = s * c, f = (o) => { const u = y, v = bow + o; return [r, u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a) + c * Math.sin(a) / 2 - 0.25]; }; up.push(f(half)); down.unshift(f(-half)); }
    rows.push([...up, ...down].map(([x, y, z]) => [x, y, Math.min(d.high, Math.max(0, z))])); }
  const m = loft(rows); return m.volume() < 0 ? loft([...rows].reverse()) : m;
}
export function rotor() {
  const b = blade(), ring = Manifold.revolve(poly([[d.r - d.ring, 0], [d.r - 0.3, 0], [d.r, 0.4], [d.r, d.rim - 0.4], [d.r - 0.3, d.rim], [d.r - d.ring, d.rim]]), 288), hub = Manifold.revolve(poly([[0, 0], [d.hub - 0.4, 0], [d.hub, 0.4], [d.hub, d.high], [d.hub - 1.2, 11], [0, 11]]), 96);
  return Manifold.union([ring, hub, ...Array.from({ length: d.blades }, (_, i) => b.rotate([0, 0, i * 360 / d.blades]))]).subtract(socket(0));
}
/** The end of the stick is a square with round edges, so it can't slip. */
const square = (r) => CrossSection.square([2 * r - 1.6, 2 * r - 1.6], true).offset(0.8, "Round", 2, 32), socket = () => square(2.8 + d.fit / 2).extrude(9.6).translate([0, 0, -1]);
/** The stick, drawn lying along x: a round rod with a flat underside, so it prints lying down in long strands. */
export function stick() { const rod = cyl(d.stick, d.long, 96).rotate([0, 90, 0]).intersect(Manifold.cube([400, 40, 40], true).translate([0, 0, 20 - d.stick * 0.8])), end = square(2.8).extrude(8.3).rotate([0, 90, 0]).translate([-8.2, 0, 0]); return rod.add(end.intersect(Manifold.cube([400, 40, 40], true).translate([0, 0, 20 - d.stick * 0.8]))); }
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const r = rotor(), s = stick().rotate([0, 90, 0]).translate([0, 0, 0]); // hangs below
  build("ring-copter", [{ file: "ring-copter-rotor", at: r }, { file: "ring-copter-stick", at: s, lay: [0, -90, 0], way: [[0, 0, -20]] }], { picture: 0.04 });
  const all = r.add(s), c = cog(all), kg = c.cm3 * 1.24e-3; within("weight", kg * 1000, 5, 26, "g"); within("off balance", Math.hypot(c.at[0], c.at[1]), 0, 0.25);
  // Palms at 1.4 m/s turn a stick of 3.6 mm radius. Blade element sum with a lift coefficient of 0.7 and half the downwash angle.
  const w = 1.4 / (d.stick / 1000) * 0.8; let lift = 0; for (let q = d.hub; q < d.r; q++) lift += d.blades * 0.5 * 1.2 * (w * q / 1000) ** 2 * 0.7 * chord(Math.max(0, (q - d.hub) / (d.r - d.hub))) / 1000 * 0.001; within(`lift at ${(w * 60 / 2 / Math.PI).toFixed(0)} turns a minute over its weight`, lift / (kg * G), 1.3, 9, "times");
  within("speed of the ring at the start", w * d.r / 1000, 0, 25, "m/s"); done();
}
