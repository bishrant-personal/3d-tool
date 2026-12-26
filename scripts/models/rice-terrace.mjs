// Rice Terrace: a tray for the entrance, stepped like the fields in the hills. The wide field below takes a wallet and phone, the small ones keys, coins and rings.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { blend, clamp, field } from "./stand-kit.mjs";

const A = 104, B = 74, STEP = 4.9, FLOOR = 3.4, TOP = 5;
/** How high the hill is, in fields. Two hollows: a wide one and a small one. */
function hill(x, y) {
  const wob = 5 * Math.sin(x / 19 + 1) * Math.cos(y / 23) + 3 * Math.sin((x - y) / 13), big = Math.hypot((x + 22) / 1.24, (y + 8) / 0.98) + wob, small = Math.hypot((x - 72) / 1, (y - 24) / 1.1) + 0.55 * wob;
  return Math.min((big - 43) / 8.2, 1.2 + (small - 13) / 8);
}
const height = (x, y) => { const v = clamp(hill(x, y), 0, TOP - 0.001), k = Math.floor(v), t = v - k, rise = clamp((t - 0.7) / 0.3), s = rise * rise * (3 - 2 * rise), bund = v > 0.99 ? 1.3 * Math.exp(-(((t - 0.09) / 0.1) ** 2)) : 0; return FLOOR + STEP * (k + s * (k < TOP - 1 ? 1 : 0)) + bund; };
export const tray = () => field(([x, y, z]) => {
  const e = (Math.abs(x) / A) ** 3 + (Math.abs(y) / B) ** 3, out = (1 - e ** (1 / 3)) * 62, side = out - 2.4 * clamp((4 - z) / 4) ** 2;
  return -blend(-side, -(height(x, y) - z) * 0.62, 1.6);
}, [-108, -78, -2], [108, 78, 32], 0.95, 0.03);
export const assembled = () => { const m = tray(), out = []; let rest = m; for (const [z, c] of [[20, "#c9b458"], [15, "#9ccb3b"], [10, "#5fae4d"], [5, "#3e9a56"]]) { const [top, low] = rest.splitByPlane([0, 0, 1], z); out.push([c, top]); rest = low; } return [...out, ["#2f6b45", rest]]; };
if (import.meta.url === pathToFileURL(process.argv[1]).href) save("rice-terrace", tray());
