// The test bar that anyone can break at home, and what it says about a filament. docs/PLAY.md tells how to do it.
import { GRAVITY } from "./play.ts";
import type { Matter } from "./matter.ts";

/** mm: how long, wide and high it is, and how much of it is clamped. */
export const BAR = { long: 100, wide: 10, high: 4, held: 20 };
/** A bar that was broken: the kg it broke at, the kg that were expected of it, and one by the other. */
export type Broken = { kg: number; should: number; by: number };
/** Outside of these the bar was measured or typed in wrong. No filament is that far from its data sheet: pounds for kilograms are already 2.2 times off. */
export const LEAST = 0.25, MOST = 2;

/** How strong the filament is by its bar, or why that can't be. */
export function broken(kg: number, should: number): Broken | string {
  if (!Number.isFinite(kg) || !(should > 0) || !Number.isFinite(should)) return "Type the weight in kg.";
  if (kg <= 0) return "The weight has to be more than 0 kg.";
  const by = kg / should, about = `This bar should break at about ${+should.toPrecision(2)} kg.`;
  if (by < LEAST) return `${about} ${+kg.toPrecision(2)} kg is too far below that. Check that the weight is in kg, and that the bar was free of cracks.`;
  if (by > MOST) return `${about} ${+kg.toPrecision(2)} kg is too far above that. Check that the weight is in kg, and that 80 mm stick out.`;
  return { kg, should, by };
}
/** The same plastic, as strong as its bar was. How stiff and heavy it is stays, because the bar doesn't tell. */
export const asBroken = (m: Matter, b?: Broken): Matter => b ? { ...m, pull: [m.pull[0] * b.by, m.pull[1] * b.by], bend: [m.bend[0] * b.by, m.bend[1] * b.by] } : m;

/** The kg at the far end that break a solid bar printed flat, by the bending strength of the data sheet: M = F L, and the stress is 6 M / b h². */
export const expected = (m: Matter) => m.bend[0] * BAR.wide * BAR.high ** 2 / 6 / (BAR.long - BAR.held) / GRAVITY;
