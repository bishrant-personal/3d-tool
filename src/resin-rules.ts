// How resin settings depend on each other, and what each printer's file can hold. Runs on both sides, so it must stay free of anything from Node.
import type { Need } from "./fields.ts";

type Values = Record<string, string>;

// ---- What a printer's file holds. Found by slicing a small part for each file type and version with a different value in every place, and reading it back out of the file (UVtools 7.2.3).

const both = (...k: string[]) => k.flatMap((x) => [x, `Bottom${x}`]);
const LIFT = both("LiftHeight", "LiftSpeed"), RETURN = ["RetractSpeed"], RETURNS = both("RetractSpeed"), SECOND = both("LiftHeight2", "LiftSpeed2"), SECOND_RETURN = both("RetractHeight2", "RetractSpeed2"), WAITS = both("WaitTimeBeforeCure", "WaitTimeAfterCure", "WaitTimeAfterLift"), POWER = both("LightPWM"), FADE = ["TransitionLayerCount"], GREY = ["greys"];
const ALL = [...LIFT, ...RETURNS, ...SECOND, ...SECOND_RETURN, ...WAITS, ...POWER, ...FADE, ...GREY];
const ANYCUBIC = [...LIFT, ...RETURNS, ...SECOND, "WaitTimeBeforeCure", ...FADE, ...GREY];
/** By file type. The first that fits counts. */
const HOLDS: [format: RegExp, holds: string[], /** up to this version of the type */ upTo?: number][] = [
  [/^ctb$/, [...LIFT, ...RETURNS, ...both("WaitTimeBeforeCure"), ...POWER, ...FADE, ...GREY], 3],
  [/^(ctb|goo|prz|cws|osf|cxdlpv4|zcode|zip)$/, ALL],
  [/^(pm4u|pm7m?|pp1m?|pwsz)$/, [...ANYCUBIC, ...WAITS]],
  [/^(pw0|pws|pwx)$/, [...LIFT, ...RETURN, "WaitTimeBeforeCure", ...FADE, ...GREY]],
  [/^(pm\w+|pw\w+|px6s|m5sp|dl2p|dlp)$/, ANYCUBIC],
  [/^cxdlp$/, [...LIFT, ...RETURN, "WaitTimeBeforeCure", ...POWER, ...GREY]],
  [/^(photon|cbddlp|phz)$/, [...LIFT, ...RETURN, ...both("WaitTimeBeforeCure"), ...POWER, ...FADE, ...GREY]],
  [/^fdg$/, [...LIFT, ...RETURN, ...both("WaitTimeBeforeCure"), "LightPWM", ...FADE, ...GREY]],
  [/^zcodex$/, [...LIFT, ...RETURN, "WaitTimeBeforeCure", ...GREY]],
  [/^lgs/, [...LIFT, ...both("WaitTimeBeforeCure"), ...GREY]],
  [/^jxs$/, ["LiftHeight", ...both("LiftSpeed", "WaitTimeBeforeCure"), ...GREY]],
  [/^nanodlp$/, [...both("LiftHeight"), ...WAITS, "LightPWM", ...FADE, ...GREY]],
  [/^n[47]$/, ["LiftHeight", "LiftSpeed"]],
  [/^(qdt|svgx)$/, []],
];
/** The movements, waits and light a printer's file has a place for, by UVtools' names, and "greys" when it keeps half-lit pixels. */
export const holds = (format: string, version = 0): string[] => HOLDS.find(([is, , upTo]) => is.test(format) && (!upTo || version && version <= upTo))?.[1] ?? [...LIFT, ...GREY];

/** Anycubic's older files give the bottom layers the normal return speed, until a second lift is set. */
export const followsReturn = (keeps: string[]) => keeps.includes("LiftHeight2") && !keeps.includes("WaitTimeAfterLift");

// ---- What each setting does nothing without

const on = (say: string, key: string): Need => ({ key, is: ["1"], say }), above = (say: string, key: string): Need => ({ key, not: ["0", ""], say });
const held = on("Turn on Supports first", "supports_enable"), plain: Need = { key: "support_tree_type", is: ["default"], say: "Only for the Default style" }, branching: Need = { key: "support_tree_type", is: ["branching"], say: "Only for the Branching style" };
const pad = on("Turn on Pad first", "pad_enable"), around = on("Turn on Around the part first", "pad_around_object"), hollow = on("Turn on Hollow the part first", "hollowing_enable");
const NEEDS: [RegExp, ...Need[]][] = [
  [/^support_object_elevation$/, held, { key: "pad_around_object", not: ["1"], say: "A pad around the part keeps it on the plate" }],
  [/^support_(pillar_connection_mode|max_pillar_link_distance|max_bridges_on_pillar|base_safety_distance)$/, held, plain],
  [/^branchingsupport_/, held, branching], [/^support_/, held],
  [/^pad_object_|^pad_around_object_/, pad, around], [/^pad_(?!enable)/, pad],
  [/^hollowing_(?!enable)/, hollow], [/^drain_diameter$/, on("Turn on Make drain holes first", "drain_holes")],
  [/^elefant_foot_min_width$/, above("Set First layer shrink above 0 first", "elefant_foot_compensation")],
  [/^LiftSpeed2$/, above("Set Second height above 0 first", "LiftHeight2")], [/^BottomLiftSpeed2$/, above("Set Second lift height above 0 first", "BottomLiftHeight2")],
  [/^RetractSpeed2$/, above("Set Slow return above 0 first", "RetractHeight2")], [/^BottomRetractSpeed2$/, above("Set Slow return above 0 first", "BottomRetractHeight2")],
];
export const needsOf = (key: string): Need[] | undefined => NEEDS.find(([is]) => is.test(key))?.slice(1) as Need[] | undefined;

// ---- Light, medium and heavy supports, as in UVtools' own print profiles

export const STRENGTHS = ["light", "medium", "heavy"] as const;
export type Strength = typeof STRENGTHS[number];
const SIZES: Record<Strength, [upTo: number, tip: number, depth: number, post: number][]> = {
  light: [[0.07, 0.5, 0.3, 1], [0.12, 0.5, 0.4, 1.3], [1, 0.7, 0.4, 1.3]],
  medium: [[0.07, 0.8, 0.4, 1.2], [1, 0.9, 0.5, 1.3]],
  heavy: [[0.07, 1, 0.6, 1.5], [1, 1, 0.7, 1.5]],
};
export const SIZED = ["support_head_front_diameter", "support_head_penetration", "support_pillar_diameter"];
export function sizesFor(strength: Strength, layer: number): Values {
  const [, ...mm] = SIZES[strength].find(([upTo]) => layer <= upTo)!;
  return Object.fromEntries(SIZED.map((k, i) => [k, String(mm[i])]));
}
/** A rule of thumb, not a calculation: a part this heavy, in grams, usually needs this much. Creality's advice is the same without numbers: https://wiki.creality.com/en/halot-series/halot-sky-2025/FAQ */
export const strengthFor = (grams: number): Strength => grams < 10 ? "light" : grams < 60 ? "medium" : "heavy";

// ---- What follows from what

export type Fitted = {
  /** what had to change so that everything goes together */ set: Values;
  /** a line under a setting: why it changed, or what it now means */ say: Values;
  /** what the person set that can't work, and what would */ wrong: Values;
  /** the one these sizes are, unless they are the person's own */ strength?: Strength;
};
const mm = (n: number) => String(Math.round(n * 1000) / 1000), up = (n: number) => mm(Math.ceil((n + 0.005) * 10) / 10);
/** How far supports of this size need the part raised, in mm. PrusaSlicer refuses less, and the exact sum too. */
export const roomFor = (tip: number, neck: number, post: number, depth: number) => Number(up(tip + neck + post - depth));
/** The seconds the plate moves for one layer. `b` is "Bottom" for the bottom layers, which return at the normal speed when they have none of their own. */
export function moving(v: Values, b = ""): number {
  const n = (k: string) => Number(v[b + k]) || 0, lift = n("LiftHeight"), more = n("LiftHeight2"), back = n("RetractHeight2"), travel = (h: number, speed: number) => h && speed ? h / speed * 60 : 0;
  return travel(lift, n("LiftSpeed")) + travel(more, n("LiftSpeed2")) + travel(lift + more - back, n("RetractSpeed") || Number(v.RetractSpeed) || 0) + travel(back, n("RetractSpeed2"));
}

/**
 * Makes one valid whole out of `base` (the printer, the resin and any preset) and what the person set themselves, which wins.
 * Only values the person left alone are moved. Where two of their own clash, it says so instead.
 */
export function fit(base: Values, mine: Values, keeps: string[] = ALL): Fitted {
  const set: Values = {}, say: Values = {}, wrong: Values = {}, at = (k: string) => mine[k] ?? set[k] ?? base[k] ?? "", n = (k: string) => Number(at(k)) || 0, yes = (k: string) => at(k) === "1";
  /** Moves the first of these the person didn't set. */
  const move = (...ways: [key: string, value: string, why: string][]) => {
    const way = ways.find(([k]) => !(k in mine));
    if (!way) return false;
    if (at(way[0]) !== way[1]) { set[way[0]] = way[1]; say[way[0]] = way[2]; }
    return true;
  };
  const layer = n("layer_height") || 0.05, supported = yes("supports_enable"), strength = mine.support_strength as Strength | undefined;

  if (strength && STRENGTHS.includes(strength)) Object.assign(set, sizesFor(strength, layer));
  if (supported) {
    const [tip, depth, post] = SIZED, neck = "support_head_width", foot = "support_base_diameter", raise = "support_object_elevation";
    if (n(tip) > n(post) && !move([post, at(tip), "As thick as the tip, which can't be wider"], [tip, at(post), "No wider than the post"])) wrong[tip] = `Can't be wider than the post, ${at(post)} mm`;
    if (n(depth) > n(neck) && !move([depth, at(neck), "No deeper than the tip is long"], [neck, at(depth), "As long as the tip is deep"])) wrong[depth] = `Can't be more than the tip length, ${at(neck)} mm`;
    if (n(foot) < n(post)) move([foot, at(post), "At least as wide as the post"]);
    if (yes("pad_enable") && yes("pad_around_object")) {
      if (n("support_base_safety_distance") < n("pad_object_gap") && !move(["support_base_safety_distance", at("pad_object_gap"), "Keeps posts out of the gap around the part"], ["pad_object_gap", at("support_base_safety_distance"), "No wider than the space between posts and part"])) wrong.pad_object_gap = `Can't be more than Post to part, ${at("support_base_safety_distance")} mm`;
    } else {
      const need = roomFor(n(tip), n(neck), n(post), n(depth));
      if (n(raise) < need && !move([raise, String(need), "Raised to make room for these supports"])) wrong[raise] = `These supports need at least ${need} mm`;
      if (n("elefant_foot_compensation") > 0) say.elefant_foot_compensation = "The part is raised on supports, so this only changes the pad";
    }
  } else {
    if (yes("pad_enable")) {
      // Nothing of a pad is left under a part that stands on the plate, and one around it is only made with "everywhere".
      if (!yes("pad_around_object")) { const why = "Without supports a pad only goes around the part"; if (!move(...("pad_enable" in mine ? [["pad_around_object", "1", why]] : [["pad_enable", "0", why]]) as [string, string, string][])) wrong.pad_around_object = `${why}. Turn this on, or the pad off`; }
      if (yes("pad_enable") && yes("pad_around_object")) set.pad_around_object_everywhere = "1";
    }
    say.supports_enable = "Off. Red areas have nothing under them, so turn the part until they are gone, or turn this on";
  }
  const steep = n("pad_wall_slope") * Math.PI / 180, rim = Math.max(0.1, steep ? n("pad_wall_thickness") / Math.tan(steep) : 0);
  if (yes("pad_enable") && at("pad_brim_size") !== "" && n("pad_brim_size") < rim - 1e-6 && !move(["pad_brim_size", up(rim), "Wide enough for sides this sloped"], ["pad_wall_slope", mm(Math.min(90, Math.ceil(Math.atan(n("pad_wall_thickness") / Math.max(0.1, n("pad_brim_size"))) * 180 / Math.PI + 0.5))), "Steeper, so that it fits the edge"])) wrong.pad_brim_size = `A pad this thick and sloped needs at least ${up(rim)} mm`;
  if (!yes("pad_enable") && yes("pad_around_object")) set.pad_around_object = "0";

  if (yes("hollowing_enable") && !yes("drain_holes") && !move(["drain_holes", "1", "Lets the liquid resin out of the hollow"])) say.drain_holes = "Without holes the liquid resin stays inside, and can crack the part later";

  if (followsReturn(keeps) && n("RetractSpeed") && !n("BottomRetractSpeed")) {
    if (n("LiftHeight2") || n("BottomLiftHeight2")) set.BottomRetractSpeed = at("RetractSpeed");
    say.BottomRetractSpeed = "The same as the other layers";
  }
  for (const b of ["", "Bottom"]) {
    const [first, second, speed, faster, back, slowly, slower] = ["LiftHeight", "LiftHeight2", "LiftSpeed", "LiftSpeed2", "RetractSpeed", "RetractHeight2", "RetractSpeed2"].map((k) => b + k);
    if (keeps.includes(second) && n(second) > 0) {
      if (!n(faster)) move([faster, mm(Math.min(300, n(speed) * 3)), "3 times the first speed, up to 300"]);
      // Files with a second lift but no second return hold a speed for it all the same.
      if (!keeps.includes(slowly) && (n(back) || n("RetractSpeed"))) set[slower] = String(n(back) || n("RetractSpeed"));
    }
    if (keeps.includes(slowly) && n(slowly) > 0) {
      const whole = n(first) + n(second);
      if (n(slowly) > whole && !move([slowly, mm(whole), "No longer than the whole lift"])) wrong[slowly] = `Can't be more than the whole lift, ${mm(whole)} mm`;
      if (!n(slower)) move([slower, mm(Math.max(20, Math.round((n(back) || n("RetractSpeed")) / 3))), "A third of the return speed"]);
    }
    const now = { ...base, ...set, ...mine };
    if (keeps.includes(first) && moving(now, b) && n(speed) && (n(back) || followsReturn(keeps))) say[first] = `${n(second) > 0 ? `${mm(n(first) + n(second))} mm in all. ` : ""}The plate moves ${Math.round(moving(now, b) * 10) / 10} s for each ${b ? "bottom " : ""}layer`;
  }

  if (n("faded_layers")) say.faded_layers = `${mm(n("faded_layers") * layer)} mm in all`;
  if (n("zcorrection_layers")) say.zcorrection_layers = `${mm(n("zcorrection_layers") * layer)} mm off the underside`;
  if (n("initial_exposure_time") && n("initial_exposure_time") < n("exposure_time")) say.initial_exposure_time = "Less light than the other layers, so the part may not hold on to the plate";
  for (const k of Object.keys(set)) if (set[k] === base[k]) delete set[k];
  return { set, say, wrong, strength: STRENGTHS.find((s) => Object.entries(sizesFor(s, layer)).every(([k, v]) => Number(v) === n(k))) };
}
