// What printed plastic is made of, from makers' data sheets. docs/PLAY.md links each one.

/** Two numbers are along the layers and between them. Stiffness and strength in MPa, density in g/cm³. */
export type Matter = { name: string; density: number; /** Young's modulus */ stiff: [number, number]; /** tensile strength */ pull: [number, number]; /** bending strength, which stands in for crushing */ bend: [number, number]; /** stretches instead of snapping */ rubbery?: true; resin?: true };
const m = (name: string, density: number, stiff: [number, number], pull: [number, number], bend: [number, number], more: Partial<Matter> = {}): Matter => ({ name, density, stiff, pull, bend, ...more });
export const MATTER: Record<string, Matter> = {
  PLA: m("PLA", 1.24, [2580, 2060], [35, 31], [76, 59]),
  "PLA-CF": m("PLA-CF", 1.22, [2790, 2160], [38, 26], [96, 49]),
  PETG: m("PETG", 1.28, [1810, 1540], [34, 23], [64, 48]),
  "PETG-CF": m("PETG-CF", 1.25, [2460, 1340], [59, 38], [83, 62]),
  ABS: m("ABS", 1.05, [2200, 1960], [41, 32], [68, 45]),
  ASA: m("ASA", 1.05, [2450, 2120], [52, 35], [74, 42]),
  PC: m("PC", 1.2, [2110, 1450], [62, 56], [108, 55]),
  "PA-CF": m("PA-CF", 1.06, [3860, 2180], [92, 47], [125, 61]),
  "PPA-CF": m("PPA-CF", 1.25, [11800, 4300], [168, 57], [208, 63]),
  "PPS-CF": m("PPS-CF", 1.26, [8230, 2850], [87, 24], [142, 36]),
  TPU: m("TPU", 1.22, [9.8, 7.4], [27.3, 22.3], [27.3, 22.3], { rubbery: true }),
  Resin: m("Standard resin", 1.1, [2750, 2750], [60, 60], [105, 105], { resin: true }),
  "Tough resin": m("Tough resin", 1.1, [1800, 1800], [40.4, 40.4], [67, 67], { resin: true }),
};
/** The numbers for a filament or resin of some type. `like` is said when they are another plastic's. */
export function matterOf(type: string, resin = false): { matter: Matter; like?: string } {
  const t = type.toUpperCase(), of = (k: string, sure = true) => ({ matter: MATTER[k], ...(sure ? {} : { like: MATTER[k].name }) });
  if (resin) return /TOUGH|ABS/.test(t) ? of("Tough resin") : /FLEX/.test(t) ? of("TPU", false) : of("Resin", /STANDARD|CLEAR|HIGH/.test(t));
  const fibre = /-(CF|GF)|CF$|GF$/.test(t);
  if (/TPU|TPE|TPC|PEBA|EVA|FLEX/.test(t)) return of("TPU", t === "TPU");
  if (/^PLA/.test(t)) return fibre ? of("PLA-CF", /CF/.test(t)) : of("PLA", !/AERO|WOOD|SILK/.test(t));
  if (/^(PETG|PCTG|PET)/.test(t)) return fibre ? of("PETG-CF", t === "PETG-CF") : of("PETG", t === "PETG");
  if (/^ASA/.test(t)) return of("ASA", t === "ASA");
  if (/^ABS|HIPS/.test(t)) return of("ABS", t === "ABS");
  if (/^PC/.test(t)) return of("PC", t === "PC");
  if (/^PP[AS]/.test(t) && fibre) return of(t.startsWith("PPA") ? "PPA-CF" : "PPS-CF", /CF/.test(t));
  if (/^(PA|PPA|PPS|PAHT|ULTRAPA)/.test(t)) return fibre ? of("PA-CF", /CF/.test(t)) : of("PETG", false);
  return of("PLA", false);
}
