import type { CostConfig } from "./config.ts";
import { powerNote, type Power } from "./power.ts";
import { failPercent, wastePercent, type Priced } from "./prices.ts";

export type Cost = { currency: string; material: number; /** material lost besides what is in the print */ waste?: number; electricity: number; machine: number; labour: number; failures: number; total: number; quote: number; perPart: number; quotePerPart: number; assumptions: string[]; /** everything the total is made of, by name */ lines?: [string, number][];
  /** What went into the figures above, so they can be explained. */
  used: { filaments: { preset: string; grams: number; perKg: number }[]; hours: number; watts: number; electricityPerKwh: number; machinePerHour: number; labourPerHour: number; labourMinutes: number; failurePercent: number; markupPercent: number; wash?: number; wasteGrams?: number; wastePercent?: number; /** what one print takes, which a failed one loses */ making?: number; /** the lowest price the person asks, where it counted */ minimum?: number; /** the rates behind washing, film and screen */ resin?: { layers: number; lamp: number; alcohol: number; perLitre: number; disposables: number; film: number; filmLayers: number; screen: number; screenHours: number } } };

/** Kept finer than a cent, so the parts still add up once they are shown in rupees. */
export const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** A material's name without the printer it is tuned for, so a price given once counts on every printer. */
export const spool = (preset: string) => preset.split("@")[0].trim();
export const ownPrice = (preset: string, c: CostConfig) => c.filamentPerKg[preset] ?? Object.entries(c.filamentPerKg).find(([k]) => spool(k) === spool(preset))?.[1];
/** "Bambu PLA Basic at 19.99 USD/kg, the maker's price". */
export const priceNote = (preset: string, perKg: number, c: CostConfig, from: Priced["from"]) => `${spool(preset)} at ${round(perKg)} ${c.currency}/kg, ${ownPrice(preset, c) !== undefined ? "your price" : from === "maker" ? "the maker's price" : from === "shop" ? "a shop's price" : "a usual price for its kind"}`;

/**
 * The same sums for filament and resin. `lines` are what making one print takes, waste included.
 * Of every 100 prints some fail, and each of those costs about what a good one does, so that share is added.
 */
export function settle(lines: [string, number][], failurePercent: number, copies: number, c: CostConfig) {
  const making = lines.reduce((a, [, v]) => a + v, 0), failures = making * failurePercent / 100, labour = c.labourMinutes / 60 * c.labourPerHour, total = making + failures + labour;
  const asked = total * (1 + c.markupPercent / 100), quote = Math.max(asked, c.minimumQuote ?? 0);
  return {
    labour: round(labour), failures: round(failures), total: round(total), quote: round(quote), perPart: round(total / copies), quotePerPart: round(quote / copies),
    lines: [...lines, ["Failed prints", failures], ["Labour", labour]].map(([n, v]) => [n, round(v as number)] as [string, number]),
    used: { making: round(making), labourPerHour: c.labourPerHour, labourMinutes: c.labourMinutes, failurePercent, markupPercent: c.markupPercent, ...(quote > asked ? { minimum: quote } : {}) },
  };
}

export function cost(input: { filaments: ({ preset: string; type: string; grams: number } & Priced)[]; seconds: number; copies: number; power: Power }, c: CostConfig): Cost {
  const hours = input.seconds / 3600, { watts } = input.power, used = input.filaments.filter((f) => f.grams > 0), priced = (used.length ? used : input.filaments).map((f) => ({ ...f, perKg: ownPrice(f.preset, c) ?? f.perKg }));
  // A print fails as often as its most difficult filament does.
  const failurePercent = c.failurePercent ?? Math.max(...priced.map((f) => failPercent(f.type, "filament"))), wasted = priced.map((f) => ({ ...f, grams: f.grams * (c.wastePercent ?? wastePercent(f.type, "filament")) / 100 }));
  const sum = (all: typeof priced) => all.reduce((a, f) => a + f.grams / 1000 * f.perKg, 0), grams = (all: typeof priced) => all.reduce((a, f) => a + f.grams, 0);
  const material = sum(priced), waste = sum(wasted), electricity = watts / 1000 * hours * c.electricityPerKwh, machine = hours * c.machinePerHour;
  const s = settle([["Filament", material], ["Wastage", waste], ["Electricity", electricity], ["Machine wear", machine]], failurePercent, input.copies, c);
  return {
    currency: c.currency, material: round(material), waste: round(waste), electricity: round(electricity), machine: round(machine), ...s,
    used: { ...s.used, filaments: priced.map((f) => ({ preset: f.preset, grams: f.grams, perKg: f.perKg })), hours, watts, electricityPerKwh: c.electricityPerKwh, machinePerHour: c.machinePerHour, wasteGrams: round(grams(wasted)), wastePercent: Math.round(grams(wasted) / (grams(priced) || 1) * 1000) / 10 },
    assumptions: [...new Set(priced.map((f) => priceNote(f.preset, f.perKg, c, f.from))), `${powerNote(input.power)}, ${round(c.electricityPerKwh)} ${c.currency} per kWh`],
  };
}
