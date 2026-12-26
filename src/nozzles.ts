// What nozzle a printer ships with, how hot it gets, and which filaments wear it out or clog it. OrcaSlicer checks none of this on the command line. Sources are in docs/PRESETS.md.

import { limits, madeBy } from "./makers.ts";

export type Material = "brass" | "stainless" | "hardened" | "carbide";
export const MATERIALS: Record<Material, string> = { brass: "Brass", stainless: "Stainless steel", hardened: "Hardened steel", carbide: "Tungsten carbide" };
export const isHard = (m: Material) => m === "hardened" || m === "carbide";

/** First match wins. Without a limit, no maker's figure was found. */
const SHIPPED: [RegExp, Material, number?][] = [
  [/^Bambu Lab (A1|A2L|P1)/, "stainless", 300], [/^Bambu Lab H2D Pro/, "carbide", 350], [/^Bambu Lab H2/, "hardened", 350], [/^Bambu Lab X1E/, "hardened", 320], [/^Bambu Lab (X|P2S)/, "hardened", 300],
  [/INDX/, "stainless", 290], [/^Prusa (CORE One|MK4|MK3\.5)/, "brass", 290], [/^Prusa MINI/, "brass", 280], [/^Prusa XL/, "brass", 290], [/^Prusa/, "brass", 300],
  [/Kobra 2 (Neo|Pro|Plus|Max)/, "brass", 260], [/Kobra S1 Max 0\.25/, "brass", 350], [/Kobra (S1 Max|3 Max V2)/, "hardened", 350], [/Kobra X/, "hardened", 300], [/Kobra S1/, "brass", 320], [/Kobra 3/, "brass", 300],
  [/Kobra (0|2 0|Max|Plus|Neo)|i3 Mega S|Vyper|Chiron|4Max/, "brass", 260], [/Predator/, "brass", 250],
];
/** `unconfirmed` marks a cautious limit where no source gives the real one. */
export function shipped(printer: string): { material: Material; maxTemp?: number; unconfirmed?: true } {
  const made = madeBy(printer);
  if (made) { const { hot, sureHot } = limits(made); return { material: made.tip ?? (/Hardened Steel/.test(printer) ? "hardened" : "brass"), maxTemp: hot, ...(sureHot ? {} : { unconfirmed: true as const }) }; }
  const [, material, maxTemp] = SHIPPED.find(([r]) => r.test(printer)) ?? [/./, "brass" as Material], size = /^Bambu Lab .*(\d\.\d) nozzle/.exec(printer)?.[1];
  // Bambu Lab sells 0.2 mm only in stainless steel, and 0.6 and 0.8 mm in hardened steel.
  return { material: size === "0.2" ? "stainless" : material === "stainless" && (size === "0.6" || size === "0.8") ? "hardened" : material, maxTemp };
}

/** The hottest the plate gets, by the maker. First match wins. The MK3S has only a nominal 120, and the X1 Carbon and X1E reach 120 only at 110 V. */
const PLATE: [RegExp, number][] = [[/A1 mini|A2L/, 80], [/^Bambu Lab (A1|P1)/, 100], [/^Bambu Lab (P2S|X1)/, 110], [/^Bambu Lab/, 120], [/^Prusa MINI/, 100], [/^Prusa/, 120], [/Kobra S1/, 120], [/Kobra (2|3) Max|Kobra 2 Plus|Kobra Max/, 90], [/Kobra (X|Plus)|Chiron|Predator|4Max/, 100]];
export function bedLimit(printer: string): { max: number; unconfirmed?: true } {
  const made = madeBy(printer);
  if (!made) return { max: PLATE.find(([r]) => r.test(printer))?.[1] ?? 110 };
  const { bed, sureBed } = limits(made);
  return { max: bed, ...(sureBed ? {} : { unconfirmed: true as const }) };
}
export const bedMax = (printer: string) => bedLimit(printer).max;

/** Printers with walls and a lid around the print. */
export const enclosed = (printer: string) => madeBy(printer) ? !!madeBy(printer)!.closed : /P1S|P2S|X1|X2|H2|CORE One|Kobra S1|4Max/.test(printer);

// ---- Filaments. Many presets give a plain type for a filled filament, so the name counts too.

export type Family = { base: string; silk: boolean; matte: boolean; fibre: boolean; wood: boolean; glow: boolean; /** any solid mixed in */ filled: boolean; soft: boolean; support: boolean };
export function family(preset: string, type: string, support = false): Family {
  const name = preset.replace(/ ?@.*$/, ""), has = (r: RegExp) => r.test(name) || r.test(type);
  const fibre = has(/(^|[\s-])(CF|GF)\d*\b|(PLA|PETG|PET|ABS|ASA|PA\d*|PAHT|PPA|PPS|PP|PC|TPU|Nylon)[ -]?(CF|GF)|carbon|glass|kevlar|aramid/i), wood = has(/wood|bamboo|cork/i), glow = has(/glow|luminous/i);
  return {
    base: /^(PLA|PETG|PCTG|ABS|ASA|PC|TPU|PVA|HIPS)/.exec(type)?.[1] ?? (/^(PA|PPA|PAHT|PPS|Nylon|UltraPA)/i.test(type) ? "PA" : type), silk: /silk/i.test(name), matte: /matte/i.test(name), fibre, wood, glow,
    filled: fibre || wood || glow || has(/marble|sparkle|galaxy|metal|bronze|copper|steel|stone|ceramic|glitter|stardust|\brock\b/i), soft: /^TPU/.test(type) && (/\b([1-8]\d|9[0-4]) ?A\b/.test(name) || /\bTPE\b/.test(name)),
    support: support || /^(PVA|BVOH|HIPS)/.test(type) || /\bsupport\b|breakaway/i.test(name),
  };
}
/** Fibre and glow powder grind a soft nozzle down, and so does Fiberon's PETG-ESD by its maker. Plain nylon is marked as hard as those, though it isn't abrasive. */
export const abrasive = (preset: string, type: string, hrc = 0): boolean => { const f = family(preset, type); return f.fibre || f.glow || /^Fiberon PETG-ESD/.test(preset) || hrc >= 40 && f.base !== "PA"; };

/** Bambu Lab's own list of what blocks its nozzles, and Prusa's for its smallest. */
export function clogs(preset: string, type: string, size: number, highFlow = false): boolean {
  const f = family(preset, type);
  return f.filled && size < 0.4 || f.base === "TPU" && size < (f.soft ? 0.4 : 0.3) || f.support && /PVA|BVOH/.test(type) && size < 0.4 || highFlow && f.fibre && size <= 0.4;
}

/** How the makers say to dry it. First match wins, first by name and then by plastic. Sources are in docs/PRESETS.md. */
const DRY_NAMED: [RegExp, string][] = [
  [/^Prusament PLA/, "45 °C for 6 hours"], [/^Prusament PETG/, "55 °C for 6 hours"], [/^Prusament PA11/, "90 °C for 6 hours"], [/^Fiberon (PA|PET-CF|PPS)/, "100 °C for 10 hours"], [/CoPA/, "100 °C for 8 hours"],
];
const DRY: [RegExp, string][] = [
  [/^PLA/, "55 °C for 8 hours"], [/^PETG/, "65 °C for 8 hours"], [/^PCTG/, "70 °C for 6 to 8 hours"], [/^(ABS|ASA|PC)/, "80 °C for 8 hours"], [/^TPU/, "70 °C for 8 hours"], [/^HIPS/, "80 °C for 6 hours"], [/^PVA/, "80 °C for 8 to 12 hours"], [/^BVOH/, "60 °C for 6 to 16 hours"], [/^PVB/, "45 °C for 8 hours"],
  [/^(PPA|PPS)/, "100 to 140 °C for 8 to 12 hours"], [/^(PA|PET\b|Nylon|UltraPA)/i, "80 °C for 8 to 12 hours"],
];
export function drying(preset: string, type: string): string | undefined {
  return (DRY_NAMED.find(([r]) => r.test(preset)) ?? DRY.find(([r]) => r.test(/PVDF|PolyDissolve/.test(preset) ? "" : type)))?.[1] || undefined;
}

/** What can go wrong with these filaments on this printer. One line for each thing, however many filaments it is about. */
export function cautions(filaments: { preset: string; type: string }[], printer: string, plate: string, changer?: "AMS" | "ACE" | "filament changer"): string[] {
  const names = (l: typeof filaments) => [...new Set(l.map((f) => f.preset.replace(/ ?@.*$/, "")))].join(" and "), out: string[] = [];
  const of = (r: RegExp) => filaments.filter((f) => r.test(f.type)), soft = changer ? of(/^TPU/).filter((f) => !/AMS|ACE/.test(f.type + f.preset)) : [], stuck = plate === "High Temp Plate" ? of(/^(PETG|PCTG|TPU)/) : [], warps = enclosed(printer) ? [] : of(/^(ABS|ASA|PC\b|PP\b)/);
  if (soft.length) out.push(`${names(soft)} can jam in ${changer === "filament changer" ? "a" : "an"} ${changer}. Use TPU made for ${changer === "filament changer" ? "one" : changer}, or print it by itself from the outside spool.`);
  if (stuck.length) out.push(`${names(stuck)} can stick to a smooth plate and damage it. Put glue stick on it first, or use a textured plate.`);
  if (warps.length) out.push(`${names(warps)} can warp and crack in moving air. Shield the printer from draughts, and air the room.`);
  return out;
}

// ---- High flow. Prusa has a printer preset of its own for it, Bambu Lab a flag for OrcaSlicer.

export const hasHighFlow = (printer: string, size: number) => size >= 0.4 && /^Bambu Lab (P1|X1|P2S|H2|X2D)/.test(printer);
export const highFlowTwin = (printer: string): string[] => / HF ?(?=\d)/.test(printer) ? [printer.replace(/ HF ?(?=\d)/, " ")] : /^(Prusa|Flashforge Guider 4)/.test(printer) ? [printer.replace(/ (?=\d\.\d+ nozzle)/, " HF "), printer.replace(/ (?=\d\.\d+ nozzle)/, " HF")] : [];
/** Printers where a filament can be given to one of two nozzles, first the one OrcaSlicer numbers 1. */
export const twoNozzles = (printer: string): [string, string] | undefined => /^Bambu Lab (H2D|H2C)/.test(printer) ? ["Left", "Right"] : /^Bambu Lab X2D/.test(printer) ? ["Main", "Auxiliary"] : undefined;
