// Spice Wave: jars lie in a drawer on a sloping wave and show their labels. Modules hook together to the side and behind each other.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { prism, edge, rect, smooth, disc } from "./soft.mjs";
import { across, clamp, field, poly } from "./stand-kit.mjs";

export const S = { pitch: 54, n: 2, long: 112, jar: 26.5, slope: 11, low: 3.4, lip: 9 }; // for jars up to 52 mm wide and 105 mm long
const W = S.pitch * S.n, tan = Math.tan(S.slope * Math.PI / 180), PLAY = 0.2;
const wave = (y) => { const v = Math.abs(((y / S.pitch + 100) % 1) - 0.5) * S.pitch, q = S.jar - Math.sqrt(Math.max(0, S.jar ** 2 - Math.min(v, 21) ** 2)); return q + Math.max(0, v - 21) * 0.25; };
/** Key for the joints: a mushroom, bigger by g. */
const key = (g, h) => prism(smooth(rect(5 + 2 * g, 8, 0.4).translate([0, 0]).add(rect(10 + 2 * g, 4.4 + 2 * g, 1.6).translate([0, 4.4])), 0.6, 0), [[0, 0.3], [0.3, 0], [h, 0]]);
export function module() {
  const f = ([x, y, z]) => { const u = x + S.long / 2, foot = clamp((9 - u) / 7); const top = S.low + u * tan + wave(y) + S.lip * foot * foot * (3 - 2 * foot); return Math.min(top - z, 60); };
  let m = field(f, [-S.long / 2 - 3, -W / 2 - 3, -2], [S.long / 2 + 3, W / 2 + 3, 46], 1, 0.02).intersect(prism(rect(S.long, W, 2.5), edge(60, 0.6, 0)));
  // Tunnels under every crest and through the wedge: light, and they print without supports.
  const tun = []; for (let i = 0; i <= S.n; i++) { const y = -W / 2 + i * S.pitch, roof = (u) => S.low + u * tan + 10; tun.push(Manifold.hull([poly([[-1, -1], [1, -1], [1, 1], [-1, 1]]).extrude(0.1).rotate([90, 0, 90]).translate([-S.long / 2 + 12, y, 0]), poly([[-15, -1], [15, -1], [15, 1], [0.6, 17], [-0.6, 17], [-15, 1]]).extrude(0.1).rotate([90, 0, 90]).translate([S.long / 2 - 5, y, 0])])); }
  m = m.subtract(Manifold.union(tun).intersect(Manifold.cube([300, W - 9, 60], true)));
  const cols = [-22, 26]; // joints to the side: keys on one side, slots on the other. They drop in from above.
  for (const x of cols) m = m.add(key(0, 5).translate([x, W / 2 - 0.5, 0])).subtract(key(PLAY, 5.6).translate([x, -W / 2 - 0.5, -0.01]));
  const front = key(0, 3.4).rotate([0, 0, 90]).translate([-S.long / 2 + 0.5, 0, 0]);
  return m.add(front).subtract(key(PLAY, 4).rotate([0, 0, 90]).translate([S.long / 2 + 0.5, 0, -0.01]));
}
const jar = () => Manifold.cylinder(80, 25.4, 25.4, 96).add(Manifold.cylinder(20, 22, 22, 96).translate([0, 0, 80])).rotate([0, 90, 0]).rotate([0, -S.slope, 0]);
export const assembled = () => { const m = module(), at = (y) => jar().translate([-S.long / 2 + 9.5, y, S.low + 9.5 * tan + 25.9]); return [["#d97f2e", m], ["#f1e6cf", m.translate([0, W, 0])], ["#8fa685", at(-S.pitch / 2)], ["#a34a35", at(S.pitch / 2)]]; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) { const m = module(); save("spice-wave", m.rotate([0, 0, 90])); console.log("neighbours overlap", m.intersect(m.translate([0, W, 0])).volume().toFixed(3), m.intersect(m.translate([S.long, 0, 0])).volume().toFixed(3), "jar", m.intersect(assembled()[2][1]).volume().toFixed(2)); }
