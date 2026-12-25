// The colours each filament is really sold in. Bambu Lab's come from the list OrcaSlicer keeps, the rest from the sources named in colours.json.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { orcaPath } from "./orca.ts";
import { byName, first, product, type Profiles } from "./profiles.ts";
import known from "./colours.json" with { type: "json" };

/** Name, then its colour as #RRGGBB. A spool of several colours has more than one. */
export type Colour = [name: string, ...hex: string[]];
const key = (name: string) => product(name).toLowerCase();

const table = new Map(Object.entries(known.filaments as unknown as Record<string, Colour[]>).map(([k, v]) => [key(k), v]));
let bambu: Map<string, Colour[]> | undefined;
function bambuColours(): Map<string, Colour[]> {
  if (bambu) return bambu;
  const found = new Map<string, Colour[]>(), exe = orcaPath();
  for (const up of ["resources", "../resources", "../Resources"]) try {
    const { data } = JSON.parse(readFileSync(join(dirname(exe!), up, "profiles/BBL/filament/filaments_color_codes.json"), "utf8")) as { data: { fila_type: string; fila_color: string[]; fila_color_name: { en: string } }[] };
    for (const c of data) { const k = key(`Bambu ${c.fila_type}`); found.set(k, [...found.get(k) ?? [], [c.fila_color_name.en, ...c.fila_color.map((h) => h.slice(0, 7).toUpperCase())]]); }
    break;
  } catch { /* another layout, or an OrcaSlicer without the list */ }
  return bambu = found;
}
export const coloursOf = (preset: string): Colour[] => table.get(key(preset)) ?? bambuColours().get(key(preset)) ?? [];

const sampled = new Set(known.sampled.map(key));
/** The maker gives no codes for these, so they were read from its pictures. */
export const roughly = (preset: string) => sampled.has(key(preset));

/** Filaments by maker: the printer's own first, then the general ones, then the rest by name. */
export function makers(pr: Profiles, vendor: string, filaments: string[], chosen: string[]): { name: string; filaments: string[] }[] {
  const by = new Map<string, string[]>(), seen = new Set<string>();
  for (const f of filaments) {
    // A preset tuned for this printer comes first, and stands in for the general one of the same filament.
    if (seen.has(key(f)) && !chosen.includes(f)) continue;
    seen.add(key(f));
    const maker = first(pr.value(vendor, "filament", f, "filament_vendor")) || "Other";
    const name = maker === "Prusa Polymers" ? "Prusament" : maker;
    by.set(name, [...by.get(name) ?? [], f]);
  }
  const own = { BBL: "Bambu Lab", Prusa: "Prusament", Anycubic: "Anycubic" }[vendor], rank = (n: string) => n === own ? 0 : n === "Generic" ? 1 : 2;
  return [...by].map(([name, list]) => ({ name, filaments: list.sort(byName.compare) })).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}
