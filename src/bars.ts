// The weights at which people's own test bars broke, by filament. They stay in the tool's own folder with the prices.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { broken, expected } from "./bar.ts";
import { dataDir, replaceFile } from "./config.ts";
import { matterOf } from "./matter.ts";
import { product } from "./profiles.ts";

const file = () => join(dataDir(), "bars.json");
/** kg by filament. A damaged file counts as none. */
export function bars(): Record<string, number> {
  try { return Object.fromEntries(Object.entries(JSON.parse(readFileSync(file(), "utf8")) as Record<string, unknown>).filter((x): x is [string, number] => typeof x[1] === "number" && Number.isFinite(x[1]) && x[1] > 0)); } catch { return {}; }
}
/** Keeps one, or forgets it when `kg` is null. */
export function keepBar(a: { filament: string; type: string; resin: boolean; kg: number | null }) {
  const { matter } = matterOf(a.type, a.resin), all = bars(), name = product(a.filament); if (matter.rubbery) throw new Error("This plastic stretches instead of breaking, so a bar can't tell its strength.");
  if (a.kg === null) delete all[name]; else { const b = broken(a.kg, expected(matter)); if (typeof b === "string") throw new Error(b); all[name] = b.kg; }
  mkdirSync(dataDir(), { recursive: true, mode: 0o700 }); replaceFile(file(), JSON.stringify(all, null, 2)); return all;
}
