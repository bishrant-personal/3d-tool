// Shock mount for a small shotgun microphone: an open cradle with a foot for the accessory shoe, and two soft webs of TPU that the microphone hangs in. Seen from behind: x across, y up, z along the microphone. All parts print standing on their round end, the cradle on its back.
import { CrossSection, Manifold, box, box2, cyl, disc, FOOT, poly, shoe, shoeFoot, smooth, soft } from "./camera.mjs";
import { X, Y, across, crossings, gap as open, part } from "./gauge.mjs";
import { build, clear, done, G, holds, PETG, stops, TPU, within } from "./set.mjs";

/** Name of the web, thinnest and thickest microphone. Makers give 21 mm (Rode VideoMicro), 21.6 (VideoMic GO II) and 22 (VideoMicro II). The ring is 0.6 mm smaller than the thinnest one and opens at its slit for the others. */
export const MICS = [[19, 18, 19.4], [21, 19.5, 21.4], [23, 21.5, 23.4]];
const L = 54, R = 25, SEAT = 26.6, WALL = 3, WEB = 8, MIDY = SEAT + WALL + 3, ARM = 2.6, OPEN = 100, NECK = 4, FRONT = 41.5; // ours. z runs from the back to the front here. ISO 518 keeps 25 mm behind a shoe and 12.5 mm in front of it free of anything higher than 2 mm, so the foot ends at FRONT and the neck lifts the cradle over that
export function cradle() {
  const out = SEAT + WALL, a = OPEN / 2 * Math.PI / 180, gap = poly([[0, 0], [60 * Math.sin(-a), 60 * Math.cos(a)], [0, 90], [60 * Math.sin(a), 60 * Math.cos(a)]]).translate([0, MIDY]), ring = disc(out, 256).translate([0, MIDY]);
  const base = CrossSection.hull([box2(26, 1.4, 0.6).translate([0, 0.7]), box2(34, 2).translate([0, 6])]).subtract(disc(out - 1, 256).translate([0, MIDY])), body = smooth(ring.add(base), 5, 0.6).subtract(disc(R, 256).translate([0, MIDY])).subtract(gap);
  let s = soft(smooth(body, 0, 1.2), L, { top: 0.6, bottom: 0.6, round: false });
  // Seats for the webs at both ends, with a small bead that they snap behind. The lower one closes at 45 degrees.
  const seat = Manifold.revolve(poly([[0, -1], [SEAT + 0.5, -1], [SEAT - 0.45, 0.6], [SEAT - 0.45, 1], [SEAT, 1.6], [SEAT, WEB + 1.4], [R, WEB + 1.4 + SEAT - R], [0, WEB + 1.4 + SEAT - R]]), 256).translate([0, MIDY, 0]);
  s = s.subtract(seat).subtract(seat.mirror([0, 0, 1]).translate([0, 0, L]));
  // Windows make it lighter and let a cable tie through.
  for (const k of [-1, 1]) s = s.subtract(soft(box2(L - 2 * WEB - 14, 17, 6), 60, { top: 0, bottom: 0 }).rotate([0, 90, 0]).translate([k > 0 ? 5 : -65, MIDY - 9, L / 2]));
  // The foot grows out of the cradle at 45 degrees, first the neck and then its sides, so it prints without support.
  const z0 = FRONT - 22, reach = NECK + FOOT.t, foot = shoeFoot(22, { gap: NECK }).translate([0, 0, z0]), lean = poly([[2, z0 - 2], [2, 99], [-reach - 1, 99], [-reach - 1, z0 + reach + 1]]).extrude(60).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, -30, 0, 0, 1]);
  const sides = poly([[0, z0 + NECK - 6], [30, z0 + NECK + 24], [30, 99], [-30, 99], [-30, z0 + NECK + 24]]).extrude(60).rotate([90, 0, 0]).translate([0, 30, 0]);
  const neck = foot.intersect(box(-FOOT.neck / 2, FOOT.neck / 2, -99, 9, 0, 99));
  return s.add(foot.intersect(lean).intersect(sides).add(neck.intersect(lean)));
}
export function web(thin) {
  const r = thin / 2 - 0.3, rim = disc(SEAT + 0.1, 256).subtract(disc(SEAT - 2.2, 256)), ring = disc(r + 2, 192).subtract(disc(r, 192)), arms = [];
  // Arms that lean round the microphone, so they bend instead of stretch.
  for (let i = 0; i < 4; i++) { const p = Array.from({ length: 15 }, (_, k) => { const t = k / 14, q = r + 1.6 + (SEAT - 1.6 - r - 1.6) * (t * t * (3 - 2 * t)), w = (i * 90 + 38 + t * 74) * Math.PI / 180; return [q * Math.cos(w), q * Math.sin(w)]; }); for (let k = 0; k < 14; k++) arms.push(CrossSection.hull([disc(ARM / 2, 24).translate(p[k]), disc(ARM / 2, 24).translate(p[k + 1])])); }
  const all = smooth(smooth(CrossSection.union([rim, ring, ...arms]), 0.8, 0).subtract(box2(1.8, 5).translate([0, r + 1])), 0, 0.5);
  return soft(all, WEB, { top: 0.5, bottom: 0.5, round: false });
}
if (process.argv[1].endsWith("mic-shock-mount.mjs")) {
  const c = cradle();
  for (const [d, thin, thick] of MICS) {
    const w = web(thin), a = w.translate([0, MIDY, 1.5]), b = w.translate([0, MIDY, L - WEB - 1.5]); build(`mic-shock-mount~${d}`, [{ file: "mic-shock-mount-cradle", at: c.rotate([90, 0, 0]), lay: [-90, 0, 0] }, { file: `mic-shock-mount-${d}`, at: a.rotate([90, 0, 0]), lay: [-90, 0, 0], way: [[0, 26, 0]], rest: 100, snap: 400 }, { file: `mic-shock-mount-${d}`, at: b.rotate([90, 0, 0]), lay: [-90, 0, 0], way: [[0, -26, 0]], rest: 100, snap: 400 }], { whole: false });
    if (d === 21) build("mic-shock-mount", [{ file: "x", at: c.rotate([90, 0, 0]) }, { file: "x", at: a.rotate([90, 0, 0]) }, { file: "x", at: b.rotate([90, 0, 0]) }], { only: true, order: false });
    // Each arm as a beam, held at both ends; the microphone sinks and swings on eight of them.
    const r = thin / 2 + 1, len = Math.hypot(SEAT - 1.6 - r, (SEAT + r) / 2 * 74 * Math.PI / 180), k = 8 * 0.5 * 12 * TPU.E[0] * WEB * ARM ** 3 / 12 / len ** 3, kg = 0.1, sag = kg * G / k; within(`${d}: arm, how long`, len, 10, 40); within(`${d}: a microphone of 100 g sinks`, sag, 0.3, 5); within(`${d}: swings by itself at`, Math.sqrt(k * 1000 / kg) / 2 / Math.PI, 5, 30, "Hz");
    const bore = open(`mic-shock-mount-${d}`, [0, 0, WEB / 2], X); within(`${d}: file, ring smaller than the thinnest microphone by`, thin - bore, 0.4, 0.8); within(`${d}: ring opens for the thickest by`, thick - bore, 1, 2.7);
    holds(`${d}: ring bent open`, 100 * (1 / (bore / 2 + 1) - 1 / (thick / 2 + 1)), 10, "%", 3);
    stops(`${d}: web can't slip out`, a, c, [0, 0, -1.4], 1);
  }
  const camera = shoe({ long: 19 }).translate([0, -NECK + 1.65, FRONT - 19]); clear("foot in the deepest shoe, its ridges apart", c, camera, 8);
  // What a camera may have round its shoe: 2 mm high, 12.5 mm in front, 25 mm behind and 25 mm to each side.
  const top = -NECK + 1.5 + 0.35; clear("camera round the shoe", c, box(-25, 25, top - 3, top + 2, FRONT - 14 - 25, FRONT + 12.5).subtract(box(-10.5, 10.5, -99, 99, FRONT - 26, FRONT + 0.1)));
  { const f = "mic-shock-mount-cradle", y0 = part(f).solid.boundingBox().min[1], g = crossings(f, [8, -99, 36], Y).map((v) => v - 99 - y0); within("file: foot, how thick (slot 2.0 to 2.15)", g[1] - g[0], 1.75, 1.85); within("file: foot, how wide without the ridges (slot 18.6 to 18.8)", across(f, [-99, y0 + 0.4, 36], X), 18.1, 18.3); within("file: whole foot, how long", FRONT - 26, 14, 19); within("file: under the cradle above the shoe, foot at its lowest", g[2] - g[1] - 1.85, 2, 3); } holds("neck of the foot, 250 g in all shaken five times over", 5 * 0.25 * G * (MIDY + NECK) / (14 * FOOT.neck ** 2 / 6), PETG.pull[0], "MPa", 5); done();
}
