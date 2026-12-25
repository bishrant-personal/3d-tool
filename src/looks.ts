// Ready-made sets of settings for a kind of result. Where each number comes from is in docs/PRESETS.md.
import { abrasive, bedMax, clogs, enclosed, family, isHard, shipped, type Family } from "./nozzles.ts";
import { first, type Preset } from "./profiles.ts";
import type { Rules } from "./rules.ts";

export type Look = {
  id: string; name: string; goodFor: string; tradeOff: string; avoid: string;
  /** can go on top of another one */ extra: boolean; /** can't be combined at all */ alone: boolean;
  /** what to watch for with this filament */ note?: string; /** why it can't be used now */ no?: string;
  /** the nearest change that would allow it */ fix?: { slots: number[]; filament?: string; nozzle?: { size: number; preset: string } };
  /** the process it belongs to, where that is another one than now */ at?: string;
  process: Rules; /** one set for each filament in the print */ filament: Rules[];
};
type Context = { printer: string; vendor: string; nozzle: number; /** line width in mm */ line: number; movingBed: boolean; enclosed: boolean; sideFan: boolean; relative: boolean; height: number; type: string; f: Family; /** by the Shore D scale, for stiff TPU */ hard: boolean; /** every filament in the print, as the process is shared */ all: Family[] };
/** `no` gives the reason a filament or nozzle doesn't suit, if it doesn't. */
type Recipe = Pick<Look, "name" | "goodFor" | "tradeOff" | "avoid"> & { extra?: true; alone?: true; no: (c: Context) => string | false | undefined; note?: (c: Context) => string | false | undefined; rules: (c: Context) => Rules };

const FILAMENT = /^(filament_|fan_|additional_cooling|dont_slow_down)/;
const on = (c: Context, ...bases: string[]) => bases.includes(c.f.base), PLAS = ["PLA"], PETGS = ["PETG", "PCTG"], ABSS = ["ABS", "ASA"];
const tpu = (c: Context, why: string) => on(c, "TPU") && why;
const times = (a: number, b: number) => +(a * b).toFixed(3), walls = (c: Context, mm: number, least = 1) => `>${Math.max(least, Math.ceil(mm / c.line - 1e-6))}`;
/** Tree supports leave no gap at all under half a layer, and need tips wider than a line. PETG and TPU stick harder. */
const treeSupport = (c: Context): Rules => ({ enable_support: "1", support_type: "tree(auto)", support_base_pattern: "default", support_top_z_distance: `>=${c.all.some((f) => f.base === "TPU") ? 0.3 : c.all.some((f) => PETGS.includes(f.base)) ? 0.25 : 0.2}mm`, ...(c.nozzle >= 0.8 ? { tree_support_tip_diameter: ">1.2" } : {}) });
const RECIPES: Recipe[] = [
  { name: "Smooth", goodFor: "Display pieces with clean walls and fainter layer lines", tradeOff: "Much slower than a standard print", avoid: "Quick prints",
    no: (c) => tpu(c, "Thin layers leave holes in soft filament"),
    rules: (c) => ({ layer_height: `<${times(c.nozzle, c.all.some((f) => f.filled) ? 0.5 : 0.4)}`, outer_wall_speed: "<60", inner_wall_speed: "<150", top_surface_speed: "<150", default_acceleration: /A1 mini/.test(c.printer) ? "<3000" : "<4000", outer_wall_acceleration: "<2000", inner_wall_acceleration: "<4000", sparse_infill_pattern: "gyroid", top_shell_layers: ">4, >1mm thick", bottom_shell_layers: c.nozzle >= 0.6 ? ">3" : ">4" }) },
  { name: "Miniature", goodFor: "Tabletop figures and tiny detailed models", tradeOff: "Very slow, and supports leave small marks", avoid: "Big models",
    no: (c) => c.f.filled ? "Fillers clog fine nozzles and hide detail" : tpu(c, "Too soft and stringy for tiny detail") || (on(c, ...PETGS) ? "Strings spoil small detail" : !on(c, ...PLAS) ? "Tiny parts melt without much fan" : c.nozzle >= 0.5 && "Lines are wider than the details"),
    note: (c) => c.f.silk && "Silk strings more. Plain or matte PLA is cleaner.",
    rules: (c) => {
      const h = c.nozzle < 0.3 ? c.vendor === "Prusa" ? 0.07 : /Kobra 3/.test(c.printer) ? 0.1 : 0.08 : c.vendor === "Prusa" ? 0.1 : /Kobra (2|S1 0)/.test(c.printer) ? 0.12 : 0.08;
      return { layer_height: `<${h}`, wall_loops: ">3", ...(c.nozzle >= 0.3 ? { wall_generator: "arachne", top_shell_layers: ">9" } : {}), outer_wall_speed: "<60", outer_wall_acceleration: "<2000", default_acceleration: "<4000", sparse_infill_pattern: "gyroid", seam_position: "back", ...treeSupport(c), support_style: "organic", support_on_build_plate_only: "0", support_top_z_distance: "=2 layers", brim_type: "outer_only" };
    } },
  { name: "Fast Draft", goodFor: "Checking shape and size quickly", tradeOff: "Clear layer lines, stepped curves and a lighter inside", avoid: "Small text and snap fits",
    no: (c) => tpu(c, "Soft filament has to print slowly anyway") || (c.nozzle < 0.4 ? "A wider nozzle is much faster" : c.height >= times(c.nozzle, 0.6) && "This process is already a draft"),
    rules: (c) => ({ layer_height: String(times(c.nozzle, c.all.some((f) => ["PC", "PA"].includes(f.base)) ? 0.6 : 0.7)), top_shell_layers: "<4, >3, >1mm thick", sparse_infill_density: "<10", ...(c.vendor === "Prusa" ? {} : { support_threshold_angle: ">40" }) }) },
  { name: "Save Plastic", goodFor: "Light models and props that only need to look solid", tradeOff: "Nearly empty and weak inside", avoid: "Parts that are loaded, drilled or screwed",
    no: (c) => tpu(c, "Soft walls sag over nearly empty infill") || on(c, "PC", "PA") && "Wastes a filament bought for its strength",
    rules: (c) => ({ sparse_infill_pattern: "lightning", sparse_infill_density: "15", wall_loops: walls(c, 0.8, 2), top_shell_layers: c.nozzle >= 0.6 ? ">3, >1mm thick" : ">5", top_shell_thickness: ">1" }) },
  { name: "Strong", goodFor: "Brackets, hooks and clips that carry a load", tradeOff: "More plastic and a longer print", avoid: "Display pieces",
    no: (c) => tpu(c, "Bends instead of holding a load") || (c.f.silk || c.f.matte || c.f.wood || c.f.glow) && "Layers of this filament bond weakly",
    note: (c) => c.f.fibre && on(c, ...PLAS) && "Fibre makes PLA stiffer, but more brittle.",
    rules: (c) => ({ wall_loops: walls(c, 2.4, 3), sparse_infill_density: ">25", sparse_infill_pattern: "cubic", top_shell_layers: ">3, >1mm thick", bottom_shell_layers: ">3, >1mm thick", outer_wall_speed: "<60" }) },
  { name: "Exact Fit", goodFor: "Lids, bearing seats and bolt holes that must match their drawn size", tradeOff: "Slower, with rougher steep overhangs", avoid: "Organic shapes",
    no: (c) => tpu(c, "Soft parts give, so exact size means little") || (c.f.silk ? "Silk swells, so sizes drift" : c.f.wood || c.f.glow ? "Coarse filler makes sizes uneven" : c.nozzle >= 0.8 && "Lines are too wide for exact holes"),
    note: (c) => on(c, ...ABSS, "PC", "PA") && "This filament shrinks as it cools. Print a small test first.",
    rules: (c) => ({ wall_sequence: "inner-outer-inner wall", wall_loops: ">3", outer_wall_speed: "<60", hole_to_polyhole: "1", ...(c.nozzle >= 0.4 ? { elefant_foot_compensation: ">0.15" } : {}) }) },
  { name: "Costume Helmet", goodFor: "Wearable helmets, masks and big hollow armour", tradeOff: "About a fifth more plastic, and supported areas need sanding", avoid: "Real head protection",
    no: (c) => tpu(c, "Too floppy for a hard shell") || (!on(c, ...PLAS, ...PETGS, ...(c.enclosed ? ABSS : [])) ? "Big thin shells warp and split" : c.nozzle < 0.4 && "Takes days at helmet size"),
    note: (c) => on(c, ...ABSS) && "Keep the door shut. Big shells can still warp.",
    rules: (c) => ({ ...(c.nozzle === 0.4 ? { layer_height: "0.2" } : {}), wall_loops: walls(c, 1.2, 2), sparse_infill_density: "10", sparse_infill_pattern: "gyroid", ...treeSupport(c), support_style: "default", support_on_build_plate_only: "1", brim_type: "outer_only", brim_width: ">6" }) },
  { name: "Vase", goodFor: "Vases and lampshades printed as one continuous wall with no seam", tradeOff: "One thin, fragile wall with an open top", avoid: "More than one copy or filament, or models that need supports", alone: true,
    no: (c) => tpu(c, "A single soft wall wobbles while printing") || (on(c, "PC", "PA") ? "One tall wall warps and splits" : c.nozzle < 0.4 ? "The single wall would be too thin" : c.f.filled && c.nozzle < 0.6 && "A single filled wall needs a 0.6 mm nozzle"),
    note: (c) => on(c, ...ABSS) && "Tall walls can warp. Keep drafts away.",
    rules: (c) => ({ spiral_mode: "1", wall_loops: "1", top_shell_layers: "0", sparse_infill_density: "0", enable_support: "0", detect_thin_wall: "0", ...(c.relative ? { spiral_mode_smooth: "1" } : {}), bottom_shell_layers: ">5", outer_wall_line_width: "120%" }) },
  { name: "Watertight", goodFor: "Cups, planters and boxes that should hold water", tradeOff: "A much longer print, slightly oversized", avoid: "Food, drinking water, pressure or tight fits",
    no: (c) => tpu(c, "No tested settings for soft filament") || c.f.filled && "Filler leaves tiny leaks between layers",
    note: (c) => `${c.f.silk || c.f.matte ? "Layers bond less than in plain filament, so test with water first. " : ""}If it leaks, print 5 to 10 °C hotter.`,
    rules: (c) => ({ wall_loops: walls(c, 1.6, 2), bottom_shell_layers: ">4, >0.9mm thick", top_shell_layers: ">4, >0.9mm thick", layer_height: `<${times(c.nozzle, 0.375)}`, filament_flow_ratio: "x1.05, <1.05", spiral_mode: "0" }) },
  { name: "Lithophane", goodFor: "Photos that appear when lit from behind, printed standing up", tradeOff: "Very slow, and a tall thin plate can wobble", avoid: "Panels lying flat", alone: true,
    no: (c) => tpu(c, "A thin upright plate would wobble") || (c.f.filled ? "Filler hides the picture" : c.f.silk ? "The shine hides the picture" : !on(c, ...PLAS, ...PETGS) ? "Tall thin plates warp" : c.nozzle > 0.4 && "Lines are too wide for picture detail"),
    note: () => "Use white or natural filament.",
    rules: (c) => { const v = c.movingBed ? "<30" : "<60", a = c.movingBed ? "800" : "2000"; return { layer_height: c.nozzle < 0.3 ? "0.08" : c.nozzle < 0.4 ? "0.1" : "0.12", wall_loops: "99", sparse_infill_density: "100", internal_solid_infill_pattern: "rectilinear", outer_wall_speed: v, inner_wall_speed: v, internal_solid_infill_speed: v, gap_infill_speed: v, outer_wall_acceleration: `<${a}`, inner_wall_acceleration: a, enable_overhang_speed: "0", dont_slow_down_outer_wall: "1", seam_position: "back", brim_type: "outer_only", brim_width: ">8" }; } },
  { name: "Soft Flex", goodFor: "Grips, pads and squeeze toys that give when pressed", tradeOff: "Tears more easily, and the infill may show through", avoid: "Parts that carry load or must seal",
    no: (c) => !on(c, "TPU") ? "Needs TPU" : c.hard ? "This TPU is too stiff to give" : c.nozzle < (c.f.soft ? 0.4 : 0.3) && "Soft filament won't push through this nozzle",
    note: (c) => c.f.soft && c.nozzle < 0.6 && "Filament this soft feeds best through a 0.6 mm nozzle.",
    rules: (c) => ({ sparse_infill_pattern: "gyroid", sparse_infill_density: "10", wall_loops: c.nozzle >= 0.8 ? "1" : "<2", top_shell_layers: "3", top_shell_thickness: "0", bottom_shell_layers: "3", bottom_shell_thickness: "0" }) },
  { name: "Warp Guard", goodFor: "Big ABS, ASA, nylon and polycarbonate parts whose corners lift", tradeOff: "A brim to cut off and a light inside", avoid: "Small parts that need more fan",
    no: (c) => !on(c, ...ABSS, "PC", "PA") ? "Barely warps. A brim is enough" : /A1 mini/.test(c.printer) && "This printer's bed is too cool for these filaments",
    rules: (c) => {
      const k2 = /Kobra 2/.test(c.printer), fan = c.enclosed ? "<30" : "<20";
      return { brim_type: "outer_only", brim_width: ">8", brim_object_gap: "0", initial_layer_speed: k2 ? "20" : "x0.5", initial_layer_infill_speed: k2 ? "25" : "x0.5", sparse_infill_pattern: "gyroid", sparse_infill_density: "10", wall_loops: c.nozzle >= 0.4 ? walls(c, 1.2).slice(1) : walls(c, 1.2), fan_max_speed: fan, fan_min_speed: fan, ...(c.sideFan ? { additional_cooling_fan_speed: "0" } : {}), ...(c.enclosed ? {} : { draft_shield: "enabled", skirt_loops: ">2" }) };
    } },
  { name: "Easy Supports", extra: true, goodFor: "Supports that snap off by hand", tradeOff: "Supported undersides are a little rougher", avoid: "Large flat undersides that must look good",
    no: () => false,
    rules: (c) => ({ ...treeSupport(c), support_style: "organic", support_on_build_plate_only: "0", support_interface_top_layers: ">3", support_interface_spacing: ">0.5", ...(c.all.some((f) => f.base === "TPU") ? { support_object_xy_distance: `>${c.line}` } : {}) }) },
  { name: "Flat Top", extra: true, goodFor: "Signs, lids and coasters with a smooth flat top", tradeOff: "Extra time on every top surface", avoid: "Curved tops",
    no: (c) => tpu(c, "Sticks to the nozzle while ironing") || (c.f.silk ? "Ironing takes away the shine" : c.f.filled ? "Filler drags and leaves scratches" : on(c, "PC", "PA") && "No tested ironing settings"),
    note: (c) => on(c, ...PETGS) && "PETG can leave blobs while ironing. Try a small piece first.",
    rules: (c) => ({ ironing_type: "top", ironing_spacing: `<${Math.max(0.05, Math.min(0.15, times(c.nozzle, 0.375)))}`, ironing_speed: "<30", top_surface_pattern: "monotonicline", top_shell_layers: c.nozzle >= 0.6 ? ">3, >1mm thick" : ">5" }) },
  { name: "Fuzzy Grip", extra: true, goodFor: "Handles and cases with a rough texture that hides layer lines", tradeOff: "Slower walls and a less exact outside size", avoid: "Parts that must fit or slide",
    no: (c) => tpu(c, "Quick small moves make soft filament string") || c.f.silk && "A rough skin hides the shine",
    rules: (c) => ({ fuzzy_skin: "external", fuzzy_skin_thickness: String(Math.min(0.3, times(c.line, 0.7))), fuzzy_skin_point_distance: "0.8", fuzzy_skin_first_layer: "0", outer_wall_speed: "<200" }) },
  { name: "Silk Shine", extra: true, goodFor: "High, even gloss on silk filament", tradeOff: "Small layers get less cooling", avoid: "Tiny towers and sharp tips",
    no: (c) => !c.f.silk && "Needs a silk filament",
    rules: (c) => ({ outer_wall_speed: "<50", dont_slow_down_outer_wall: "1", ...(c.nozzle >= 0.4 ? { filament_max_volumetric_speed: `<${c.nozzle >= 0.8 ? 12 : c.nozzle >= 0.6 ? 9 : 7.5}` } : {}) }) },
];

/** What else this printer can take. Filaments in the order they should be suggested. */
export type Others = { nozzles: { size: number; preset: string }[]; filaments: Spool[] };
/** `heat` is the hottest the nozzle gets for it, `range` what it stands, and `plate` how hot its plate has to be. Left out where not known. */
type Spool = { preset: string; type: string; heat?: number; range?: number[]; plate?: number };
type Roll = { preset: string; filament: Preset };

const check = (r: Recipe, c: Context): string | undefined => (c.f.support ? "Made for supports, not for models" : r.no(c)) || undefined;
const kind = (preset: string, type: string, support = false) => ({ type, f: family(preset, type, support), hard: /\bD ?[5-9]\d\b|\b[5-9]\d ?D\b/i.test(preset) });

/** OrcaSlicer's own rule: each filament's temperature has to lie within what the other allows. */
const clash = (a: Spool, b: Spool) => [[a, b], [b, a]].some(([x, y]) => !!x.heat && !!y.range?.[1] && (x.heat < y.range[0] || x.heat > y.range[1]));

/** Changing one thing is better than two, and a spool is quicker to change than a nozzle. `slots` are the filaments that don't suit, `all` is every one in the print. */
function nearest(r: Recipe, c: Context, others: Others, slots: number[], all: (Spool & { f: Family })[]): Look["fix"] {
  const works = (x: Partial<Context>) => !check(r, { ...c, ...x, ...(x.nozzle ? { line: times(x.nozzle, 1.05), height: x.nozzle / 2 } : {}) });
  const sizes = others.nozzles.filter((n) => n.size !== c.nozzle).sort((a, b) => Math.abs(a.size - 0.4) - Math.abs(b.size - 0.4));
  const stay = all.filter((_, i) => !slots.includes(i)), parts = stay.filter((x) => !x.f.support), like = (x: Spool) => parts.some((p) => p.f.base === family(x.preset, x.type).base);
  // More of what is already in the print goes first, and nothing this printer can't heat or its nozzle would wear out on.
  const choice = [...others.filaments].sort((a, b) => +like(b) - +like(a));
  const spool = (printer: string, size: number, x: Partial<Context>) => {
    const { material, maxTemp = Infinity } = shipped(printer);
    return choice.find((s) => !clogs(s.preset, s.type, size) && (isHard(material) || !abrasive(s.preset, s.type)) && (s.heat ?? 0) <= maxTemp && (s.plate ?? 0) <= bedMax(printer) && !parts.some((p) => clash(p, s)) && works({ ...x, ...kind(s.preset, s.type) }));
  };
  // A support filament that can't be printed beside the new one has to go too.
  const take = (s: Spool) => ({ slots: all.flatMap((x, i) => slots.includes(i) || x.f.support && clash(x, s) ? [i] : []), filament: s.preset });
  const filament = spool(c.printer, c.nozzle, {});
  if (filament) return take(filament);
  const nozzle = sizes.find((n) => works({ nozzle: n.size }));
  if (nozzle) return { slots, nozzle };
  for (const n of sizes) { const s = spool(n.preset, n.size, { nozzle: n.size }); if (s) return { ...take(s), nozzle: n }; }
}

/** `rolls` is every filament in the print: a look has to suit all of them, and each gets numbers of its own. */
export function looks(printer: string, vendor: string, machine: Preset, rolls: Roll[], values: Record<string, string>, others: Others = { nozzles: [], filaments: [] }): Look[] {
  const c = {
    printer, vendor, nozzle: Number(first(machine.nozzle_diameter)) || 0.4, movingBed: !/corexy|hbot|delta/.test(first(machine.printer_structure)) && !/^Prusa XL|Predator/.test(printer), // these two presets don't say
    enclosed: enclosed(printer), sideFan: first(machine.auxiliary_fan) === "1", relative: first(machine.use_relative_e_distances) !== "0",
    height: Number(values.layer_height) || 0.2,
  };
  const width = values.inner_wall_line_width || values.line_width || "", line = /%$/.test(width) ? c.nozzle * parseFloat(width) / 100 : Number(width) || times(c.nozzle, 1.05);
  const kinds = rolls.map((x) => kind(x.preset, first(x.filament.filament_type), first(x.filament.filament_is_support) === "1"))
  // A filament only for supports has no say in how the part is printed, unless there is nothing else.
  const plain = kinds.filter((k) => !k.f.support), body = plain.length ? plain : kinds, main = kinds.indexOf(body[0]);
  const each = kinds.map((k): Context => ({ ...c, line, ...k, all: body.map((x) => x.f) }));
  const all = rolls.map((x, i) => ({ preset: x.preset, type: kinds[i].type, f: kinds[i].f, heat: Number(first(x.filament.nozzle_temperature)) || 0, range: [x.filament.nozzle_temperature_range_low, x.filament.nozzle_temperature_range_high].map((v) => Number(first(v)) || 0) }));
  return RECIPES.map((r) => {
    const { name, goodFor, tradeOff, avoid } = r, out: Look = { id: name.toLowerCase().replace(/\W+/g, "-"), name, goodFor, tradeOff, avoid, extra: !!r.extra, alone: !!r.alone, process: {}, filament: [] };
    const found = each.map((x) => plain.length && x.f.support ? undefined : check(r, x)), slots = found.flatMap((x, i) => x ? [i] : []), [bad] = slots;
    if (slots.length) {
      const why = found[bad]!, fix = nearest(r, each[bad], others, slots, all);
      return { ...out, no: rolls.length > 1 ? `${why} (filament ${bad + 1} is ${each[bad].type})` : why, ...(fix ? { fix } : {}) };
    }
    const hint = each.map((x) => r.note?.(x)).find(Boolean);
    if (hint) out.note = hint;
    const part = (rules: Rules, mine: boolean) => Object.fromEntries(Object.entries(rules).filter(([k]) => FILAMENT.test(k) === mine));
    return { ...out, process: part(r.rules(each[main]), false), filament: each.map((x) => plain.length && x.f.support ? {} : part(r.rules(x), true)) };
  });
}
