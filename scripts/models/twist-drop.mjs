// Twist Drop: a twisted star that sinks through its sleeve on its own, turning as it goes. Turn it over and it comes back.
import { pathToFileURL } from "node:url";
import { CrossSection, Manifold } from "./kit.mjs";
import { poly, RAD, reeds, smooth01, tip, turned } from "./house.mjs";
import { build, done, within } from "./set.mjs";

export const D = { r: 17.5, deep: 5.2, arms: 5, lead: 150, tall: 104, sleeve: 46, play: 0.4 };
const d = D, TURN = 360 / d.lead; // degrees for each mm
/** The star: five round arms. more makes it bigger all round. */
const star = (more = 0) => new CrossSection([Array.from({ length: 360 }, (_, i) => { const a = i * RAD, r = d.r - d.deep * (0.5 - 0.5 * Math.cos(a * d.arms)); return [r * Math.cos(a), r * Math.sin(a)]; })]).offset(more, "Round", 2, 64);
const twisted = (cs, h) => Manifold.extrude(cs, h, Math.ceil(h / 0.8), TURN * h);
export function screw() {
  // Rounded at both ends by a turned hull, so it looks the same from either side.
  const e = 5, r = d.r + 0.5, dome = Manifold.revolve(poly([[0, 0], [r - e, 0], ...Array.from({ length: 11 }, (_, i) => { const a = i * 9 * RAD; return [r - e + e * Math.sin(a), e * 0.8 * (1 - Math.cos(a))]; }).slice(1), ...Array.from({ length: 11 }, (_, i) => { const a = i * 9 * RAD; return [r - e + e * Math.cos(a), d.tall - e * 0.8 * (1 - Math.sin(a))]; }), [0, d.tall]]), 192);
  return twisted(star(), d.tall).intersect(dome);
}
export function sleeve() {
  const R = d.r + 7, line = [[R + 6.4, 0], [R + 7.4, 1]]; for (let i = 1; i <= 60; i++) { const t = i / 60; line.push([R + 7.4 * (1 - smooth01(t * 1.15)) + 1.2 * smooth01((t - 0.8) / 0.2), 1 + (d.sleeve - 2.5) * t]); } line.push([R + 0.2, d.sleeve]);
  const out = turned(line, (a, r, z) => r - 0.95 * (1 - Math.cos((a - TURN * z * RAD) * 15)), 480);
  const hole = twisted(star(d.play), d.sleeve + 4).translate([0, 0, -2]).rotate([0, 0, -TURN * 2]);
  const mouth = Manifold.cylinder(1.6, d.r + d.play, d.r + d.play + 1.6, 128).translate([0, 0, d.sleeve - 1.59]).add(Manifold.cylinder(0.8, d.r + d.play + 0.8, d.r + d.play, 128).translate([0, 0, -0.01]));
  return out.subtract(hole).subtract(mouth);
}
/** The star, sunk by z from the place where its foot is level with the foot of the sleeve. */
export const sunk = (z) => screw().rotate([0, 0, TURN * z]).translate([0, 0, z]);
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const s = sleeve(), w = screw(); build("twist-drop", [{ file: "twist-drop-sleeve", at: s }, { file: "twist-drop-star", at: w, way: [[0, 0, 60]], screw: 60 / d.lead, snap: Infinity }]);
  // It turns on its way, so the way is checked here and not by build: every position from bottom to top.
  let most = 0; for (let z = 0; z <= d.sleeve + 10; z += 1) most = Math.max(most, s.intersect(sunk(z)).volume()); within("overlap on the whole way through, 57 positions", most, 0, 0.02, "mm3"); within("gap", s.minGap(sunk(20), 3), 0.3, 0.5);
  const lead = Math.atan(d.lead / (2 * Math.PI * (d.r - d.deep / 2))) / RAD; within("slope of the thread, it sinks by itself above 25", lead, 35, 70, "degrees"); within("weight of the star", w.volume() * 1.24e-3 * 0.45, 15, 80, "g"); within("tips over at", tip(s.add(sunk(40)), { density: 0.7 }).degrees, 10, 90, "degrees"); done();
}
