import type { CostConfig } from "./config.ts";

export type Cost = { currency: string; material: number; electricity: number; machine: number; labour: number; failures: number; total: number; quote: number; perPart: number; quotePerPart: number; assumptions: string[] };

const round = (n: number) => Math.round(n * 100) / 100;

export function cost(input: { filaments: { preset: string; grams: number; perKg: number }[]; seconds: number; copies: number; watts?: number }, c: CostConfig): Cost {
  const hours = input.seconds / 3600;
  const price = (f: { preset: string; perKg: number }) => c.filamentPerKg[f.preset] ?? f.perKg;
  const watts = input.watts ?? c.averageWatts;
  const material = input.filaments.reduce((sum, f) => sum + f.grams / 1000 * price(f), 0);
  const electricity = watts / 1000 * hours * c.electricityPerKwh;
  const machine = hours * c.machinePerHour;
  const labour = c.labourMinutes / 60 * c.labourPerHour;
  // A failed attempt repeats material, power and machine time: at 10% failures, 1/0.9 attempts per good print.
  const attempt = material + electricity + machine;
  const failures = attempt / (1 - c.failurePercent / 100) - attempt;
  const total = attempt + failures + labour;
  const quote = total * (1 + c.markupPercent / 100);
  return {
    currency: c.currency, material: round(material), electricity: round(electricity), machine: round(machine), labour: round(labour),
    failures: round(failures), total: round(total), quote: round(quote), perPart: round(total / input.copies), quotePerPart: round(quote / input.copies),
    assumptions: [
      ...new Set(input.filaments.map((f) => `${input.filaments.some((x) => x.preset !== f.preset) ? f.preset : "Filament"} at ${price(f)}/kg, ${f.preset in c.filamentPerKg ? "your price" : "the figure in the slicer profile, not a current price"}`)),
      `${watts} W average power, ${c.electricityPerKwh} per kWh`,
    ],
  };
}
