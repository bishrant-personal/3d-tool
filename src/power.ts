// What a filament printer draws on average while it prints: not the rating of its power supply, and without the few minutes of heating up.
// "maker" is the maker's own figure, "measured" somebody's meter. Anything not listed gets the usual figure from config.ts.
import { type CostConfig } from "./config.ts";

type Draw = { /** by the start of the filament's type; the first is for PLA */ watts: Record<string, number>; from: "maker" | "measured"; url: string };
const WIKI = "https://wiki.bambulab.com/zh/general/power-consumption", FORUM = "https://forum.prusa3d.com/forum/general-discussion-announcements-and-releases/prusa-mini-power-usage", COSTS = "https://filamino.com/blog/3d-printer-electricity-cost";
/** First match wins. */
const DRAWS: [RegExp, Draw][] = [
  [/^Bambu Lab A1 mini/, { watts: { PLA: 80, PETG: 75 }, from: "maker", url: WIKI }],
  [/^Bambu Lab A1 /, { watts: { PLA: 95, ABS: 200, PC: 150 }, from: "maker", url: WIKI }], [/^Bambu Lab A2L/, { watts: { PLA: 145 }, from: "maker", url: WIKI }],
  [/^Bambu Lab P1P/, { watts: { PLA: 110, ABS: 170, PC: 160 }, from: "maker", url: WIKI }], [/^Bambu Lab P1S/, { watts: { PLA: 105, ABS: 140, PC: 135 }, from: "maker", url: WIKI }],
  [/^Bambu Lab X1E/, { watts: { PLA: 185, ABS: 260, PC: 230 }, from: "maker", url: WIKI }], [/^Bambu Lab X1( Carbon)? \d/, { watts: { PLA: 105, ABS: 150, PC: 135 }, from: "maker", url: WIKI }], [/^Bambu Lab X2D/, { watts: { PLA: 250, PC: 550 }, from: "maker", url: WIKI }],
  [/^Bambu Lab H2D \d/, { watts: { PLA: 197, PETG: 150, PC: 395 }, from: "maker", url: WIKI }], [/^Bambu Lab H2C/, { watts: { PLA: 200, PETG: 193, PC: 294 }, from: "maker", url: WIKI }],
  [/^Bambu Lab P2S/, { watts: { PLA: 200 }, from: "maker", url: "https://wiki.bambulab.com/en/p2s/manual/p2s-faq" }],
  [/^Bambu Lab H2S/, { watts: { PLA: 200, PETG: 180, PC: 330 }, from: "maker", url: "https://wiki.bambulab.com/en/h2/manual/h2s-faq" }],
  [/^Prusa CORE One L (HF )?\d/, { watts: { PLA: 90, PETG: 155, ASA: 215, ABS: 215 }, from: "maker", url: "https://www.ifixit.com/Device/Prusa_Core_One_L" }],
  [/^Prusa CORE One (HF |MMU3 )?\d/, { watts: { PLA: 90, ABS: 110, ASA: 110 }, from: "maker", url: "https://www.prusa3d.com/core-one/" }],
  [/^Prusa MK/, { watts: { PLA: 80, ABS: 120, ASA: 120 }, from: "maker", url: "https://help.prusa3d.com/article/faq-frequently-asked-questions_1932" }],
  [/^Prusa MINI/, { watts: { PLA: 100 }, from: "measured", url: FORUM }],
  [/^Creality K1 \(?0/, { watts: { PLA: 100 }, from: "measured", url: COSTS }],
  [/^Prusa XL/, { watts: { PLA: 182 }, from: "measured", url: COSTS }],
  [/^Anycubic Kobra 3 \d/, { watts: { PLA: 205 }, from: "measured", url: "https://igorslab.de/en/anycubic-kobra-3-ace-pro-3d-printer-review/6" }],
];

export type Power = { watts: number; from: "yours" | "maker" | "measured" | "usual"; /** the material the figure is for, where it isn't the one printed */ of?: string; url?: string };
/** `own` is what the person entered for this printer. A general figure they changed counts for every printer without one. */
export function powerOf(printer: string, type: string, costs: Pick<CostConfig, "averageWatts">, own?: number): Power {
  if (own !== undefined) return { watts: own, from: "yours" };
  if (costs.averageWatts !== undefined) return { watts: costs.averageWatts, from: "yours" };
  const draw = DRAWS.find(([r]) => r.test(printer))?.[1];
  if (!draw) return { watts: 120, from: "usual" };
  const kind = Object.keys(draw.watts).find((k) => type.startsWith(k)) ?? "PLA";
  return { watts: draw.watts[kind], from: draw.from, ...(type.startsWith(kind) ? {} : { of: kind }), url: draw.url };
}
/** How sure the figure is, for the list of assumptions. */
export const powerNote = (p: Power) => `${p.watts} W average power, ${p.from === "yours" ? "your figure" : p.from === "usual" ? "a usual figure, as none was found for this printer" : `${p.from === "maker" ? "the maker's figure" : "measured by a user"}${p.of ? ` for ${p.of}` : ""}`}`;
