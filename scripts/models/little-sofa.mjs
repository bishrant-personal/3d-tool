// Little Sofa: remotes and glasses sink in between the cushions, on purpose this time. Three places, 56 mm wide each.
import { pathToFileURL } from "node:url";
import { save } from "./kit.mjs";
import { blend, clamp, field, roundBox, stick } from "./stand-kit.mjs";

export const S = { seat: 56, n: 3, wall: 3.4, gap: 29, lean: 12, floor: 12 }; // each place: width, how many, wall between, front to back
const pitch = S.seat + S.wall, half = pitch * S.n / 2, c = Math.cos(S.lean * Math.PI / 180), s = Math.sin(S.lean * Math.PI / 180);
/** x to the back, y across. The room for remotes leans back. */
const places = (x, y, z) => Math.max(...[-1, 0, 1].map((i) => { const u = (x - 8) * c - (z - S.floor) * s, v = (x - 8) * s + (z - S.floor) * c; return roundBox([u, y - i * pitch, v], [S.gap / 2, 0, 90], [S.gap / 2, S.seat / 2, 90], 5); }));
export const sofa = () => field(([x, y, z]) => {
  const w = half + 3, ay = Math.abs(y);
  let d = roundBox([x, y, z], [10, 0, 14], [40, w, 14], 6); // the frame
  for (const i of [-1, 0, 1]) d = Math.max(d, roundBox([x, y, z], [-14, i * pitch, 31], [20, S.seat / 2 + 0.9, 12], 8)); // seat cushions
  const u = (x - 40) * c - (z - 20) * s, v = (x - 40) * s + (z - 20) * c;
  d = blend(d, roundBox([u, y, v], [6, 0, 30], [8.5, w, 44], 7.5), 4); // back
  const arm = Math.max(roundBox([x, ay, z], [11, w + 5, 24], [42, 7.5, 24], 6), stick([x, ay, z], [-26, w + 5.5, 49], [46, w + 5.5, 49], 9.5)); d = blend(d, arm, 3);
  d = -blend(-d, places(x, y, z), 1.6);
  // A row of buttons on the back of the sofa, and a seam below the cushions.
  for (const i of [-1.5, -0.5, 0.5, 1.5]) d = -blend(-d, 2.4 - Math.hypot(u - 15.6, y - i * 42, v - 48), 2);
  return -blend(-d, 1 - Math.hypot(Math.max(0, x + 28 - 0), z - 18.6, Math.max(0, x + 28)) - 0 * ay, 0.8);
}, [-38, -112, -2], [78, 112, 98], 1.25, 0.04);
export const assembled = () => [["#c98a2b", sofa()]];
if (import.meta.url === pathToFileURL(process.argv[1]).href) save("little-sofa", sofa().rotate([0, 0, 90]));
