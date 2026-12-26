// node scripts/models/slices.mjs <id> ...: slices every part of these models with the settings of their leaflets, one at a time, and lists what each takes. Files that didn't change are not sliced again.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { READY } from "./kit.mjs";
import { slice } from "../../src/orca.ts";
import { loadMesh } from "../../src/mesh.ts";
const P = "Bambu Lab P1S 0.4 nozzle", memo = join(process.env.SLICEBRIDGE_HOME ?? ".", "slices.json"), known = existsSync(memo) ? JSON.parse(readFileSync(memo, "utf8")) : {}; let bad = 0;
const ROLL = { PETG: "Bambu PETG Basic @BBL X1C", TPU: "Bambu TPU 95A @BBL X1C" };
for (const id of process.argv.slice(2)) { const l = JSON.parse(readFileSync(join(READY, `${id}.json`), "utf8")); let g = 0, h = 0;
  for (const p of l.parts) { const f = join(READY, p.file), set = { ...(p.settings ?? l.settings ?? {}) }, mat = /^(TPU|PETG)/.exec(p.material ?? l.material ?? "PETG")?.[0] ?? "PETG", key = createHash("sha1").update(readFileSync(f)).update(JSON.stringify([set, mat])).digest("hex");
    if (!known[key]) { const m = await loadMesh(f), j = await slice({ model: f, printer: P, orient: "keep", overrides: set, filament: ROLL[mat] }); known[key] = { file: p.file, min: Math.round(j.seconds / 60), g: j.grams, warnings: j.warnings, tight: m.watertight, size: m.size.map((x) => +x.toFixed(1)), bodies: m.bodies.length }; writeFileSync(memo, JSON.stringify(known)); }
    const k = known[key], n = p.size ? 0 : p.copies ?? 1; g += k.g * n; h += k.min * n; if (!k.tight) bad++; console.log(`${p.file.padEnd(38)} ${k.size.join(" x ").padEnd(22)} ${String(k.min).padStart(4)} min ${String(k.g).padStart(6)} g ${mat} ${k.tight ? "closed" : "OPEN"} ${k.bodies > 1 ? `${k.bodies} solids ` : ""}${k.warnings.join(" | ")}`); }
  if (g) console.log(`${id}: ${Math.floor(h / 60)} h ${h % 60} min, ${g.toFixed(0)} g without the parts that come in sizes`); }
process.exit(bad ? 1 : 0);
