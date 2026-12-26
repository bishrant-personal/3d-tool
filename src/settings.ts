// The settings people reach for first, laid out like a slicer's tabs. Every other OrcaSlicer key still works as an override.
import { misfit, styleFits, type Field, type Need } from "./fields.ts";
import { chamberMax, hasnt } from "./makers.ts";
import { first, modernKey, type Preset, type Profiles } from "./profiles.ts";

export type { Field } from "./fields.ts";
export type Group = { title: string; fields: Field[] };
export type Tab = { title: string; kind: "process" | "filament"; groups: Group[] };

const num = (key: string, label: string, unit?: string, min?: number, max?: number): Field => ({ key, label, unit, type: "number", min, max });
const pct = (key: string, label: string, min = 0, max = 100): Field => ({ key, label, unit: "%", type: "percent", min, max });
const bool = (key: string, label: string): Field => ({ key, label, type: "bool" });
const pick = (key: string, label: string, options: string[]): Field => ({ key, label, type: "enum", options });
/** A length, speed or the like, or a percentage of something else. `most` is the highest percentage. */
const text = (key: string, label: string, unit?: string, min = 0, max?: number, most?: number): Field => ({ key, label, unit, type: "text", min, max, most });
const width = (key: string, label: string) => text(key, label, "mm or %", 0, 10, 1000);

const surface = ["monotonic", "monotonicline", "rectilinear", "alignedrectilinear", "concentric", "hilbertcurve", "archimedeanchords", "octagramspiral"];

export const TABS: Tab[] = [
  { title: "Quality", kind: "process", groups: [
    { title: "Layer height", fields: [num("layer_height", "Layer height", "mm", 0.04, 1), num("initial_layer_print_height", "First layer height", "mm", 0.04, 1)] },
    { title: "Line width", fields: [width("line_width", "Default"), width("outer_wall_line_width", "Outer wall"), width("inner_wall_line_width", "Inner wall"), width("sparse_infill_line_width", "Sparse infill")] },
    { title: "Seam", fields: [pick("seam_position", "Seam position", ["nearest", "aligned", "aligned_back", "back", "random"])] },
    { title: "Precision", fields: [num("xy_hole_compensation", "Hole compensation (XY)", "mm", -2, 2), num("xy_contour_compensation", "Contour compensation (XY)", "mm", -2, 2), num("elefant_foot_compensation", "Elephant foot compensation", "mm", 0, 2), bool("precise_outer_wall", "Precise wall")] },
    { title: "Surface", fields: [pick("ironing_type", "Ironing", ["no ironing", "top", "topmost", "solid"]), pick("wall_generator", "Wall generator", ["classic", "arachne"]), pick("wall_sequence", "Wall order", ["inner wall/outer wall", "outer wall/inner wall", "inner-outer-inner wall"])] },
  ] },
  { title: "Strength", kind: "process", groups: [
    { title: "Walls", fields: [num("wall_loops", "Wall loops", undefined, 0, 1000), bool("detect_thin_wall", "Detect thin walls")] },
    { title: "Top and bottom shells", fields: [num("top_shell_layers", "Top layers", undefined, 0, 1000), num("top_shell_thickness", "Top thickness", "mm", 0), num("bottom_shell_layers", "Bottom layers", undefined, 0, 1000), num("bottom_shell_thickness", "Bottom thickness", "mm", 0), pick("top_surface_pattern", "Top pattern", surface), pick("bottom_surface_pattern", "Bottom pattern", surface)] },
    { title: "Sparse infill", fields: [pct("sparse_infill_density", "Density"), pick("sparse_infill_pattern", "Pattern", ["grid", "gyroid", "cubic", "adaptivecubic", "honeycomb", "3dhoneycomb", "triangles", "tri-hexagon", "rectilinear", "line", "crosshatch", "lightning", "concentric", "quartercubic", "supportcubic", "alignedrectilinear", "zigzag", "tpmsd", "hilbertcurve", "archimedeanchords", "octagramspiral"]), text("infill_anchor", "Anchor length", "mm or %", 0, 1000, 1000), text("infill_wall_overlap", "Infill/wall overlap", "%", -100, 100)] },
  ] },
  { title: "Speed", kind: "process", groups: [
    { title: "First layer", fields: [num("initial_layer_speed", "First layer", "mm/s", 1), num("initial_layer_infill_speed", "First layer infill", "mm/s", 1)] },
    { title: "Other layers", fields: [num("outer_wall_speed", "Outer wall", "mm/s", 1), num("inner_wall_speed", "Inner wall", "mm/s", 1), num("sparse_infill_speed", "Sparse infill", "mm/s", 1), num("internal_solid_infill_speed", "Solid infill", "mm/s", 1), num("top_surface_speed", "Top surface", "mm/s", 1), num("bridge_speed", "Bridge", "mm/s", 1), num("travel_speed", "Travel", "mm/s", 1)] },
    { title: "Acceleration", fields: [num("default_acceleration", "Default", "mm/s²", 0), num("outer_wall_acceleration", "Outer wall", "mm/s²", 0), num("initial_layer_acceleration", "First layer", "mm/s²", 0)] },
  ] },
  { title: "Support", kind: "process", groups: [
    { title: "Support", fields: [bool("enable_support", "Enable support"), pick("support_type", "Type", ["normal(auto)", "tree(auto)", "normal(manual)", "tree(manual)"]), pick("support_style", "Style", ["default", "grid", "snug", "organic", "tree_slim", "tree_strong", "tree_hybrid"]), num("support_threshold_angle", "Threshold angle", "°", 0, 90), bool("support_on_build_plate_only", "On build plate only"), num("support_top_z_distance", "Top Z distance", "mm", 0, 5), num("support_interface_top_layers", "Top interface layers", undefined, 0)] },
    { title: "Raft", fields: [num("raft_layers", "Raft layers", undefined, 0, 100)] },
  ] },
  { title: "Others", kind: "process", groups: [
    { title: "Bed adhesion", fields: [pick("brim_type", "Brim", ["auto_brim", "outer_only", "inner_only", "outer_and_inner", "brim_ears", "no_brim"]), num("brim_width", "Brim width", "mm", 0, 100), num("skirt_loops", "Skirt loops", undefined, 0, 10)] },
    { title: "Colour changes", fields: [bool("enable_prime_tower", "Purge tower"), num("prime_tower_width", "Tower width", "mm", 10, 200), { ...num("prime_volume", "Purge per change", "mm³", 1, 500), only: "not bambu" }, bool("flush_into_infill", "Purge into infill"), bool("flush_into_support", "Purge into support")] },
    { title: "Special", fields: [pick("print_sequence", "Print sequence", ["by layer", "by object"]), bool("spiral_mode", "Spiral vase"), pick("fuzzy_skin", "Fuzzy skin", ["none", "external", "hole", "all", "allwalls", "disabled_fuzzy"])] },
  ] },
  { title: "Nozzle", kind: "filament", groups: [
    { title: "Temperature", fields: [num("nozzle_temperature_initial_layer", "First layer", "°C", 0, 400), num("nozzle_temperature", "Other layers", "°C", 0, 400)] },
    { title: "Flow", fields: [num("filament_flow_ratio", "Flow ratio", undefined, 0.5, 1.5), num("filament_max_volumetric_speed", "Max volumetric speed", "mm³/s", 0.1, 200), bool("enable_pressure_advance", "Set pressure advance"), num("pressure_advance", "Pressure advance", undefined, 0, 2)] },
    { title: "Retraction", fields: [num("filament_retraction_length", "Length", "mm", 0, 10), num("filament_retraction_speed", "Speed", "mm/s", 1, 200), num("filament_z_hop", "Z hop", "mm", 0, 5), bool("filament_wipe", "Wipe while retracting"), num("filament_wipe_distance", "Wipe distance", "mm", 0, 20)] },
  ] },
  { title: "Filament", kind: "filament", groups: [
    { title: "Plate temperature", fields: Object.entries({ "Textured PEI Plate": "textured_plate_temp", "High Temp Plate": "hot_plate_temp", "Cool Plate": "cool_plate_temp", "Engineering Plate": "eng_plate_temp", "Supertack Plate": "supertack_plate_temp", "Textured Cool Plate": "textured_cool_plate_temp" })
      .flatMap(([plate, key]) => [{ ...num(`${key}_initial_layer`, "First layer", "°C", 0, 120), plate }, { ...num(key, "Other layers", "°C", 0, 120), plate }]) },
    { title: "Cooling", fields: [pct("fan_min_speed", "Fan min"), pct("fan_max_speed", "Fan max"), num("slow_down_layer_time", "Slow down below", "s", 0, 1000)] },
    { title: "Material", fields: [num("filament_density", "Density", "g/cm³", 0.1, 25)] },
  ] },
];

/** Less common settings, added to the groups above. `only` names what the printer needs to have. */
const MORE: [tab: string, group: string, fields: Field[]][] = [
  ["Quality", "Bridging", [num("bridge_flow", "Bridge flow", undefined, 0.5, 2), bool("thick_bridges", "Thick bridges")]],
  ["Quality", "Ironing", [pct("ironing_flow", "Ironing flow"), num("ironing_spacing", "Ironing line spacing", "mm", 0.05, 1), num("ironing_speed", "Ironing speed", "mm/s", 1)]],
  ["Quality", "Line width", [width("top_surface_line_width", "Top surface")]],
  ["Quality", "Overhangs", [bool("overhang_reverse", "Reverse walls on even layers")]],
  ["Quality", "Precision", [num("slice_closing_radius", "Close small gaps up to", "mm", 0, 1), bool("hole_to_polyhole", "Truer small holes"), pick("enable_arc_fitting", "Arc fitting", ["disabled", "enabled", "sparse_infill"]), num("resolution", "Path detail", "mm", 0.001, 0.1)]],
  ["Quality", "Seam", [pick("seam_slope_type", "Scarf seam", ["none", "external", "all"]), bool("seam_slope_conditional", "Scarf only on smooth curves"), text("scarf_joint_speed", "Scarf seam speed", "mm/s or %", 1), text("seam_gap", "Seam gap", "mm or %")]],
  ["Quality", "Surface", [bool("only_one_wall_top", "One wall on top surfaces"), bool("reduce_crossing_wall", "Avoid crossing walls"), bool("only_one_wall_first_layer", "One wall on first layer"), num("top_solid_infill_flow_ratio", "Top surface flow", undefined, 0.5, 2), pct("min_feature_size", "Smallest printed detail"), text("min_width_top_surface", "One wall threshold", "mm or %"), text("max_travel_detour_distance", "Longest detour", "mm or %")]],
  ["Strength", "Sparse infill", [bool("infill_combination", "Combine infill layers"), text("infill_combination_max_layer_height", "Thickest combined infill", "mm or %"), num("minimum_sparse_infill_area", "Fill small areas solid below", "mm²", 0), num("infill_direction", "Infill direction", "°", 0, 360)]],
  ["Strength", "Top and bottom shells", [pick("ensure_vertical_shell_thickness", "Solid fill under slopes", ["none", "ensure_critical_only", "ensure_moderate", "ensure_all"]), pick("gap_fill_target", "Gap fill", ["everywhere", "topbottom", "nowhere"]), pct("top_bottom_infill_wall_overlap", "Top/bottom overlap with walls"), pick("internal_solid_infill_pattern", "Solid infill pattern", ["monotonic", "monotonicline", "rectilinear", "alignedrectilinear", "concentric", "hilbertcurve", "archimedeanchords", "octagramspiral"])]],
  ["Strength", "Walls", [num("filter_out_gap_fill", "Skip tiny gaps", "mm", 0), bool("alternate_extra_wall", "Extra wall every other layer")]],
  ["Speed", "Acceleration", [num("inner_wall_acceleration", "Inner wall", "mm/s²", 0), num("travel_acceleration", "Travel", "mm/s²", 0), text("sparse_infill_acceleration", "Sparse infill", "mm/s² or %"), num("top_surface_acceleration", "Top surface", "mm/s²", 0)]],
  ["Speed", "Other layers", [num("gap_infill_speed", "Gap fill", "mm/s", 1)]],
  ["Speed", "Overhangs", [bool("enable_overhang_speed", "Slow down for overhangs"), text("overhang_2_4_speed", "Overhang 25-50% speed", "mm/s or %"), text("overhang_3_4_speed", "Overhang 50-75% speed", "mm/s or %"), text("overhang_4_4_speed", "Overhang 75-100% speed", "mm/s or %"), bool("slowdown_for_curled_perimeters", "Slow down where edges curl"), text("overhang_1_4_speed", "Overhang 10-25% speed", "mm/s or %")]],
  ["Speed", "Small details", [num("small_perimeter_threshold", "Small holes: size limit (radius)", "mm", 0), text("small_perimeter_speed", "Small holes: speed", "mm/s or %")]],
  ["Support", "Support", [num("support_object_xy_distance", "Side gap to the part", "mm", 0, 10), num("support_bottom_z_distance", "Bottom Z distance", "mm", 0, 5), pick("support_base_pattern", "Base pattern", ["default", "rectilinear", "rectilinear-grid", "honeycomb", "lightning", "hollow"]), num("support_base_pattern_spacing", "Base pattern spacing", "mm", 0, 20), bool("independent_support_layer_height", "Separate support layer height")]],
  ["Support", "Support interface", [num("support_interface_spacing", "Top contact spacing", "mm", 0), pick("support_interface_pattern", "Contact layer pattern", ["auto", "rectilinear", "concentric", "spiralinset", "rectilinear_interlaced", "grid"]), num("support_interface_bottom_layers", "Bottom interface layers", undefined, -1)]],
  ["Support", "Tree branches", [num("tree_support_wall_count", "Tree support walls", undefined, 0, 2), num("tree_support_tip_diameter", "Tree tip size (organic)", "mm", 0.1, 10), num("tree_support_branch_diameter_organic", "Branch diameter (organic)", "mm", 1, 10), num("tree_support_branch_angle_organic", "Branch angle (organic)", "°", 0, 60)]],
  ["Others", "Bed adhesion", [num("brim_object_gap", "Brim gap", "mm", 0, 2), pick("draft_shield", "Draft shield", ["disabled", "enabled"]), num("skirt_height", "Skirt height", "layers", 1, 10000)]],
  ["Others", "Colour changes", [pick("wipe_tower_wall_type", "Tower shape", ["rectangle", "cone", "rib"]), num("prime_tower_brim_width", "Tower brim", "mm", -1, 20), bool("wipe_tower_no_sparse_layers", "Skip empty tower layers")]],
  ["Others", "Special", [num("fuzzy_skin_thickness", "Fuzzy skin depth", "mm", 0, 2), num("fuzzy_skin_point_distance", "Fuzzy skin grain", "mm", 0.1, 5), { ...bool("spiral_mode_smooth", "Smooth spiral"), only: "relative extrusion" }, pick("slicing_mode", "Slicing mode", ["regular", "even_odd", "close_holes"]), { ...num("spiral_starting_flow_ratio", "Spiral start flow", undefined, 0, 1), only: "relative extrusion" }, bool("fuzzy_skin_first_layer", "Fuzzy first layer")]],
  ["Nozzle", "Retraction", [num("filament_retraction_minimum_travel", "Retract only after a move of", "mm", 0)]],
  ["Filament", "Chamber", [{ ...bool("activate_chamber_temp_control", "Heat the chamber"), only: "heated chamber" }, { ...num("chamber_temperature", "Chamber temperature", "°C", 0, 65), only: "heated chamber" }, { ...bool("activate_air_filtration", "Use exhaust fan"), only: "exhaust fan" }, { ...num("during_print_exhaust_fan_speed", "Exhaust fan while printing", "%", 0, 100), only: "exhaust fan" }]],
  ["Filament", "Colour changes", [{ ...num("filament_prime_volume", "Tower purge per change", "mm³", 1, 500), only: "bambu" }, { ...num("filament_minimal_purge_on_wipe_tower", "Minimum purge on tower", "mm³", 0, 200), only: "not bambu" }, { ...bool("filament_long_retractions_when_cut", "Long retraction when cut"), only: "bambu" }]],
  ["Filament", "Cooling", [bool("dont_slow_down_outer_wall", "Keep outer wall speed steady"), { ...num("additional_cooling_fan_speed", "Side fan speed", "%", 0, 100), only: "side fan" }, { ...num("overhang_fan_speed", "Overhang and bridge fan", "%", 0, 100), hint: "Only works above the usual fan speed" }, num("slow_down_min_speed", "Slowest cooling speed", "mm/s", 1), bool("slow_down_for_layer_cooling", "Slow down so layers cool"), num("close_fan_the_first_x_layers", "No fan for first layers", "layers", 0, 1000), pick("overhang_fan_threshold", "Overhang fan starts at", ["0%", "10%", "25%", "50%", "75%", "95%"]), bool("enable_overhang_bridge_fan", "Extra fan on overhangs")]],
  ["Filament", "Material", [pct("filament_shrink", "Shrinkage (XY)", 90, 110)]],
];
for (const [tab, title, less] of MORE) {
  const fields = less.map((f) => ({ ...f, more: true as const }));
  const { groups } = TABS.find((t) => t.title === tab)!, group = groups.find((g) => g.title === title);
  if (group) group.fields.push(...fields); else groups.push({ title, fields });
}

/** Settings OrcaSlicer counts in whole numbers. It cuts decimals off. */
const WHOLE = /(_loops|_layers|_count|_angle|^skirt_height|_temp|_temperature|_temp_initial_layer|_temperature_initial_layer|^(additional_cooling|overhang|during_print_exhaust)_fan_speed)$/;
const need = (say: string, key: string, is?: string[], not?: string[]): Need => ({ key, is, not, say }), on = (say: string, key: string) => need(say, key, ["1"]);
const tree = need("Only for tree supports", "support_type", ["tree(auto)", "tree(manual)"]), organic = need("Only for the organic style", "support_style", ["default", "organic"]), tower = on("Turn on Purge tower first", "enable_prime_tower"), extra = on("Turn on Extra fan on overhangs first", "enable_overhang_bridge_fan"), slower = on("Turn on Slow down so layers cool first", "slow_down_for_layer_cooling");
/** What each does nothing without, as in OrcaSlicer's own ConfigManipulation.cpp. */
const NEEDS: [RegExp, ...Need[]][] = [
  [/^ironing_(flow|spacing|speed)$/, need("Turn on Ironing first", "ironing_type", undefined, ["no ironing"])],
  [/^fuzzy_skin_/, need("Turn on Fuzzy skin first", "fuzzy_skin", undefined, ["disabled_fuzzy", "none"])],
  [/^spiral_(mode_smooth|starting_flow_ratio)$/, on("Turn on Spiral vase first", "spiral_mode")],
  [/^(seam_slope_conditional|scarf_joint_speed)$/, need("Turn on Scarf seam first", "seam_slope_type", undefined, ["none"])],
  [/^(overhang_\d_4_speed|slowdown_for_curled_perimeters)$/, on("Turn on Slow down for overhangs first", "enable_overhang_speed")],
  [/^infill_combination_max_layer_height$/, on("Turn on Combine infill layers first", "infill_combination")],
  [/^min_feature_size$/, need("Only for the Arachne wall generator", "wall_generator", ["arachne"])], [/^detect_thin_wall$/, need("Only for the Classic wall generator", "wall_generator", ["classic"])],
  [/^min_width_top_surface$/, on("Turn on One wall on top surfaces first", "only_one_wall_top")], [/^max_travel_detour_distance$/, on("Turn on Avoid crossing walls first", "reduce_crossing_wall")],
  [/^small_perimeter_speed$/, need("Set the size limit above 0 first", "small_perimeter_threshold", undefined, ["0"])],
  [/^brim_object_gap$/, need("Choose a brim first", "brim_type", undefined, ["no_brim"])], [/^brim_width$/, need("Choose another brim than None or Automatic first", "brim_type", undefined, ["no_brim", "auto_brim"])],
  [/^(skirt_height|draft_shield)$/, need("Set Skirt loops above 0 first", "skirt_loops", undefined, ["0"])],
  [/^prime_tower_width$/, tower, need("A rib tower sets its own width", "wipe_tower_wall_type", undefined, ["rib"])], [/^(prime_volume|prime_tower_brim_width|wipe_tower_wall_type|wipe_tower_no_sparse_layers)$/, tower],
  [/^tree_support_wall_count$/, tree], [/^tree_support_(tip|branch)_.*(diameter|organic)$/, tree, organic],
  [/^pressure_advance$/, on("Turn on Set pressure advance first", "enable_pressure_advance")], [/^filament_wipe_distance$/, on("Turn on Wipe while retracting first", "filament_wipe")],
  [/^chamber_temperature$/, on("Turn on Heat the chamber first", "activate_chamber_temp_control")], [/^during_print_exhaust_fan_speed$/, on("Turn on Use exhaust fan first", "activate_air_filtration")],
  [/^overhang_fan_(speed|threshold)$/, extra], [/^(slow_down_layer_time|slow_down_min_speed|dont_slow_down_outer_wall)$/, slower],
];
for (const f of TABS.flatMap((t) => t.groups.flatMap((g) => g.fields))) {
  if (f.type === "number" && WHOLE.test(f.key)) f.whole = true;
  const needs = NEEDS.find(([r]) => r.test(f.key))?.slice(1) as Need[] | undefined;
  if (needs) f.needs = needs;
}

/** Whether its chamber has a heater, by its preset and its maker. */
export const heated = (machine: Preset) => first(machine.support_chamber_temp_control) === "1" && !hasnt(machine.name ?? "", "heater");

/** The tabs without settings this printer has no use for. */
export function tabsFor(machine: Preset, vendor: string, hottestBed = 120): Tab[] {
  const has: Record<NonNullable<Field["only"]>, boolean> = {
    "heated chamber": heated(machine), "side fan": first(machine.auxiliary_fan) === "1" && !hasnt(machine.name ?? "", "side fan"), "exhaust fan": first(machine.support_air_filtration) === "1" && !hasnt(machine.name ?? "", "exhaust fan"),
    "bambu": vendor === "BBL", "not bambu": vendor !== "BBL", "relative extrusion": first(machine.use_relative_e_distances) !== "0",
  };
  const suited = (f: Field): Field => f.plate ? { ...f, max: hottestBed } : f.key === "chamber_temperature" ? { ...f, max: chamberMax(machine.name ?? ""), ...(/X1E|K2 P/.test(machine.name ?? "") ? { hint: "Under 40 °C the heater stays off" } : {}) }
    : f.key === "wipe_tower_wall_type" && vendor === "BBL" ? { ...f, options: f.options!.filter((o) => o !== "cone") } : f; // it prints a rectangle instead
  return TABS.map((t) => ({ ...t, groups: t.groups.map((g) => ({ ...g, fields: g.fields.filter((f) => !f.only || has[f.only]).map(suited) })).filter((g) => g.fields.length) }));
}

const FIELDS = new Map(TABS.flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => [f.key, { ...f, kind: t.kind }] as const))));

// post_process runs shell commands, custom G-code drives the machine directly, and the rest would relabel a preset.
const BLOCKED = /gcode|^post_process$|^(compatible_.*|inherits|include|name|type|from|instantiation|setting_id|filament_id|print_settings_id|filament_settings_id|version|is_custom_defined|renamed_from|description)$/;

/** Real settings that no preset happens to mention. */
const UNSAID = {
  process: "relative_bridge_angle bridge_line_width set_other_flow_ratios first_layer_flow_ratio outer_wall_flow_ratio inner_wall_flow_ratio overhang_flow_ratio sparse_infill_flow_ratio internal_solid_infill_flow_ratio gap_fill_flow_ratio support_flow_ratio support_interface_flow_ratio brim_flow_ratio brim_use_efc_outline combine_brims brim_ears_outer_only top_surface_expansion top_surface_expansion_margin top_surface_expansion_direction top_surface_fill_order bottom_surface_fill_order small_support_perimeter_speed small_support_perimeter_threshold elefant_foot_layers_density top_layer_direction bottom_layer_direction align_infill_direction_to_model extra_solid_infills adaptive_infill_mode adaptive_infill_interior_density adaptive_infill_gradient gyroid_optimized sparse_infill_smooth_factor fuzzy_skin_ripples_per_layer fuzzy_skin_ripple_offset fuzzy_skin_layers_between_ripple_offset sparse_infill_rotate_template infill_complete_top lateral_lattice_angle_1 lateral_lattice_angle_2 infill_overhang_angle lightning_overhang_angle lightning_prune_angle lightning_straightening_angle ironing_angle_fixed ironing_expansion zaa_enabled zaa_minimize_perimeter_height zaa_dont_alternate_fill_direction zaa_min_z unsupported_wall_last wipe_tower_sparse_layers_combination support_ironing separated_infills center_of_surface_pattern wipe_tower_extra_rib_length wipe_tower_rib_width wipe_tower_fillet_wall enable_tower_interface_cooldown_during_tower hole_to_polyhole_max_edges wall_maximum_resolution wall_maximum_deviation flush_multiplier".split(" "),
  filament: "filament_ironing_flow filament_ironing_spacing filament_ironing_inset filament_ironing_speed initial_layer_fan_speed".split(" "),
};

export type Overrides = Record<string, string | number | boolean>;

function normalise(key: string, value: string | number | boolean, field: Field | undefined, old: string): string {
  let s = typeof value === "boolean" ? (value ? "1" : "0") : String(value).trim();
  if (/[\r\n]/.test(s)) throw new Error(`${key}: value must be one line`);
  if (!field) {
    if (typeof value === "string" && /^[01]$/.test(old)) s = ({ true: "1", false: "0" } as Record<string, string>)[s] ?? s;
    // OrcaSlicer reads "0,4" as 0 and a word as nothing at all.
    if (/^-?[\d.]+%?$/.test(old) && !/template$/.test(key) && s !== "nil" && !/^-?(\d+\.?\d*|\.\d+)%?$/.test(s)) throw new Error(`${key}: "${s}" is not a number. It is ${old} now`);
    return s;
  }
  if (field.type === "bool") {
    s = ({ true: "1", false: "0" } as Record<string, string>)[s] ?? s;
    if (s !== "0" && s !== "1") throw new Error(`${key}: use true or false`);
  } else if (field.type === "enum") {
    if (!field.options!.includes(s)) throw new Error(`${key}: "${s}" is not one of ${field.options!.join(", ")}`);
  } else {
    const range = misfit(field, s);
    if (range) throw new Error(`${key}: "${s}" should be ${range}`);
    s = field.type === "text" ? s.replace(/\s+%$/, "%") : String(Number(s.replace(/\s*%$/, "")));
  }
  return s;
}

/** Applies overrides to copies of the presets. Throws on an unknown, blocked or out-of-range setting. */
export function applyOverrides(profiles: Profiles, processPreset: Preset, filamentPreset: Preset, overrides: Overrides) {
  const out = { process: { ...processPreset } as Preset, filament: { ...filamentPreset } as Preset };
  const known = { process: profiles.knownKeys("process"), filament: profiles.knownKeys("filament") };
  for (const kind of ["process", "filament"] as const) for (const k of UNSAID[kind]) known[kind].add(k);
  const applied: Record<string, string> = {};
  for (const [typed, value] of Object.entries(overrides)) {
    const key = modernKey(typed);
    if (BLOCKED.test(key)) throw new Error(`"${key}" can't be overridden here: it runs commands, drives the printer directly or identifies the preset`);
    if (key === "flush_into_objects" && !/^(0|false)$/.test(String(value))) throw new Error(`"${key}" would purge into everything on the plate, so all of it would lose its colours. Use flush_into_infill instead`);
    const field = FIELDS.get(key);
    const kind = field?.kind ?? (known.process.has(key) ? "process" : known.filament.has(key) ? "filament" : undefined);
    if (!kind) {
      const word = key.split("_")[0];
      const near = [...known.process, ...known.filament].filter((k) => k.includes(word) && !BLOCKED.test(k)).slice(0, 10);
      throw new Error(`Unknown setting "${key}".${near.length ? ` Similar: ${near.join(", ")}` : ""}`);
    }
    const old = out[kind][key];
    let s = normalise(key, value, field, first(old));
    if (field?.type === "percent" && (first(old).endsWith("%") || kind === "process" || key === "filament_shrink")) s += "%";
    out[kind][key] = Array.isArray(old) ? old.map(() => s) : kind === "filament" ? [s] : s;
    applied[key] = s;
  }
  if (!styleFits(first(out.process.support_style), first(out.process.support_type))) out.process.support_style = "default"; // as OrcaSlicer does
  // The maker's own range for this filament is the limit, not a generic one.
  const lo = Number(first(filamentPreset.nozzle_temperature_range_low)), hi = Number(first(filamentPreset.nozzle_temperature_range_high));
  for (const key of ["nozzle_temperature", "nozzle_temperature_initial_layer"]) {
    if (!(key in applied) || !lo || !hi) continue;
    const t = Number(applied[key]);
    if (t < lo || t > hi) throw new Error(`${key}: ${t} °C is outside this filament's range of ${lo} to ${hi} °C`);
  }
  return { ...out, applied };
}

/** What OrcaSlicer uses where a preset gives nothing. From its PrintConfig.cpp, version 2.5.4, and the same in what it slices. */
const ORCA_USES: Record<string, string> = {
  slice_closing_radius: "0.049", scarf_joint_speed: "100%", seam_gap: "10%", seam_slope_type: "none", seam_slope_conditional: "0", hole_to_polyhole: "0", precise_outer_wall: "1", overhang_reverse: "0", wall_generator: "arachne", min_feature_size: "25",
  only_one_wall_top: "0", only_one_wall_first_layer: "0", min_width_top_surface: "300%", top_solid_infill_flow_ratio: "1", thick_bridges: "0", filter_out_gap_fill: "0", gap_fill_target: "nowhere", alternate_extra_wall: "0", ensure_vertical_shell_thickness: "ensure_all",
  top_bottom_infill_wall_overlap: "25", internal_solid_infill_pattern: "monotonic", infill_anchor: "400%", infill_combination_max_layer_height: "100%", enable_overhang_speed: "1", slowdown_for_curled_perimeters: "0", small_perimeter_speed: "50%", small_perimeter_threshold: "0",
  independent_support_layer_height: "1", support_bottom_z_distance: "0.2", support_interface_pattern: "auto", tree_support_tip_diameter: "0.8", tree_support_branch_diameter_organic: "2", tree_support_branch_angle_organic: "40", brim_type: "auto_brim",
  prime_volume: "45", flush_into_infill: "0", flush_into_support: "1", wipe_tower_wall_type: "rib", prime_tower_brim_width: "3", fuzzy_skin: "disabled_fuzzy", fuzzy_skin_thickness: "0.2", fuzzy_skin_point_distance: "0.3", fuzzy_skin_first_layer: "0",
  spiral_mode_smooth: "0", spiral_starting_flow_ratio: "0", slicing_mode: "regular", enable_pressure_advance: "0", pressure_advance: "0.02", dont_slow_down_outer_wall: "0", enable_overhang_bridge_fan: "1", filament_shrink: "100", activate_chamber_temp_control: "0",
};
/** Current values for the panel's tabs. */
export function fieldValues(processPreset: Preset, filamentPreset: Preset): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, f] of FIELDS) {
    const v = (f.kind === "process" ? processPreset : filamentPreset)[key];
    if (v !== undefined) values[key] = first(v).replace(f.type === "percent" ? /%$/ : /$^/, "");
    else if (key in ORCA_USES) values[key] = ORCA_USES[key];
    if (key === "enable_arc_fitting" && /^[01]$/.test(values[key])) values[key] = values[key] === "1" ? "enabled" : "disabled"; // older presets
  }
  return values;
}

/** Plate temperatures by plate type; 0 or missing means the filament's maker does not support that plate. */
export const PLATES: Record<string, string> = {
  "Textured PEI Plate": "textured_plate_temp", "High Temp Plate": "hot_plate_temp", "Cool Plate": "cool_plate_temp",
  "Engineering Plate": "eng_plate_temp", "Supertack Plate": "supertack_plate_temp", "Textured Cool Plate": "textured_cool_plate_temp",
};
export const BED_TYPES = Object.keys(PLATES);
export function bedTemperatures(filament: Preset): Record<string, number> {
  return Object.fromEntries(Object.entries(PLATES).map(([name, key]) => [name, Number(first(filament[key]) || 0)]));
}
