// Cable Keel: a heavy pebble for the edge of the desk. Five bent slots keep the ends of charging cables from sliding off.
import { pathToFileURL } from "node:url";
import { Manifold, save } from "./kit.mjs";
import { blend, clamp, field, stick } from "./stand-kit.mjs";

export const K = { long: 132, deep: 48, high: 30, slot: 6.4, xs: [-46, -23, 0, 23, 46], coin: 27, coinT: 8 };
/** Every slot goes down, then sideways and further down, so a cable has to be lifted to get out. */
const slotAt = (x, y, z) => Math.max(...K.xs.map((c) => { const s = c > 0 ? -1 : 1, p = [x - c, 0, z], r = K.slot / 2, mouth = clamp((z - 23) / 8) * 2; return Math.max(stick(p, [0, 0, 60], [0, 0, 16.6], r) + mouth, stick(p, [0, 0, 18.4], [s * 8, 0, 14.6], r)); }));
const body = ([x, y, z]) => {
  const ex = Math.abs(x) / (K.long / 2), ey = Math.abs(y) / (K.deep / 2), ez = (z - 9) / (z > 9 ? K.high - 9 : 13);
  const k = (ex ** 2.8 + ey ** 2.6 + Math.abs(ez) ** 2.3) ** (1 / 2.5), d = (1 - k) * 15;
  return -blend(-d, slotAt(x, y, z), 2.4);
};
export function keel() {
  let m = field(body, [-70, -28, -2], [70, 28, 32], 0.9, 0.02);
  // Two wells underneath for coins or washers.
  for (const x of [-34.5, 34.5]) m = m.subtract(Manifold.cylinder(K.coinT, K.coin / 2, K.coin / 2, 128).translate([x, 0, -0.01]));
  return m;
}
export const assembled = () => [["#1f3a78", keel()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) save("cable-keel", keel());
