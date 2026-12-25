// Leans earbud case parts to the angle at which they sliced without loose spots or suction hollows
// (Elegoo Mars 3, 0.05 mm). Run it once after the case scripts, which write the parts upright:
//   node scripts/models/lean.mjs <design-case-model> ...   or nothing for all
import { readFileSync, writeFileSync } from "node:fs";
const DIR = new URL("../../models/ready/", import.meta.url), only = process.argv.slice(2);
const LEAN = {
  "himalaya-case-airpods-2-body": [10, 0], "newar-case-airpods-3-body": [-10, 0], "newar-case-airpods-4-body": [-10, 0], "newar-case-airpods-pro-3-lid": [10, 0],
  "newar-case-galaxy-buds-2-body": [-10, 0], "newar-case-galaxy-buds-2-lid": [0, 12], "newar-case-galaxy-buds-3-body": [-20, 0],
};
const DENSE = ["dragon-case-airpods-pro-1", "newar-case-airpods-pro-3", "newar-case-galaxy-buds-3"];
for (const [name, [rx, ry]] of Object.entries(LEAN)) {
  if (only.length && !only.some((o) => name.startsWith(o + "-"))) continue;
  const url = new URL(name + ".stl", DIR), b = readFileSync(url), count = b.readUInt32LE(80), [cx, sx, cy, sy] = [rx, rx, ry, ry].map((d, i) => (i % 2 ? Math.sin : Math.cos)(d * Math.PI / 180));
  if (b.toString("latin1", 0, 6) === "leaned") { console.log(name, "already leaned"); continue; }
  let low = Infinity;
  for (let t = 0; t < count; t++) for (let v = 0; v < 4; v++) {
    const o = 84 + t * 50 + v * 12, x = b.readFloatLE(o), y0 = b.readFloatLE(o + 4), z0 = b.readFloatLE(o + 8), y = y0 * cx - z0 * sx, z = y0 * sx + z0 * cx, h = -x * sy + z * cy;
    b.writeFloatLE(x * cy + z * sy, o); b.writeFloatLE(y, o + 4); b.writeFloatLE(h, o + 8); if (v) low = Math.min(low, h);
  }
  for (let t = 0; t < count; t++) for (let v = 1; v < 4; v++) { const o = 84 + t * 50 + v * 12 + 8; b.writeFloatLE(b.readFloatLE(o) - low, o); }
  if (count) b.writeFloatLE(-0, 84); // keeps a reader from taking it for text
  b.fill(0, 0, 80); b.write("leaned", 0, "latin1"); writeFileSync(url, b); console.log(name, rx, ry);
}
for (const id of DENSE) {
  if (only.length && !only.includes(id)) continue;
  const url = new URL(id + ".json", DIR), d = JSON.parse(readFileSync(url, "utf8")); d.settings.support_points_density_relative = "160"; writeFileSync(url, JSON.stringify(d, null, 2) + "\n");
}
