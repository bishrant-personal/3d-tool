// The settings people reach for first, laid out like a slicer's tabs. Every other OrcaSlicer key still works as an override.
import { first, type Preset, type Profiles } from "./profiles.ts";

export type Field = { key: string; label: string; unit?: string; type: "number" | "percent" | "bool" | "enum" | "text"; options?: string[]; min?: number; max?: number };
export type Group = { title: string; fields: Field[] };
export type Tab = { title: string; kind: "process" | "filament"; groups: Group[] };

const num = (key: string, label: string, unit?: string, min?: number, max?: number): Field => ({ key, label, unit, type: "number", min, max });
const pct = (key: string, label: string, min = 0, max = 100): Field => ({ key, label, unit: "%", type: "percent", min, max });
const bool = (key: string, label: string): Field => ({ key, label, type: "bool" });
const pick = (key: string, label: string, options: string[]): Field => ({ key, label, type: "enum", options });
const text = (key: string, label: string, unit?: string): Field => ({ key, label, unit, type: "text" });

const surface = ["monotonic", "monotonicline", "rectilinear", "alignedrectilinear", "concentric", "hilbertcurve", "archimedeanchords", "octagramspiral"];

export const TABS: Tab[] = [
  { title: "Quality", kind: "process", groups: [
    { title: "Layer height", fields: [num("layer_height", "Layer height", "mm", 0.04, 1), num("initial_layer_print_height", "First layer height", "mm", 0.04, 1)] },
    { title: "Line width", fields: [text("line_width", "Default", "mm or %"), text("outer_wall_line_width", "Outer wall", "mm or %"), text("inner_wall_line_width", "Inner wall", "mm or %"), text("sparse_infill_line_width", "Sparse infill", "mm or %")] },
    { title: "Seam", fields: [pick("seam_position", "Seam position", ["nearest", "aligned", "aligned_back", "back", "random"])] },
    { title: "Precision", fields: [num("xy_hole_compensation", "Hole compensation (XY)", "mm", -2, 2), num("xy_contour_compensation", "Contour compensation (XY)", "mm", -2, 2), num("elefant_foot_compensation", "Elephant foot compensation", "mm", 0, 2), bool("precise_outer_wall", "Precise wall")] },
    { title: "Surface", fields: [pick("ironing_type", "Ironing", ["no ironing", "top", "topmost", "solid"]), pick("wall_generator", "Wall generator", ["classic", "arachne"]), pick("wall_sequence", "Wall order", ["inner wall/outer wall", "outer wall/inner wall", "inner-outer-inner wall"])] },
  ] },
  { title: "Strength", kind: "process", groups: [
    { title: "Walls", fields: [num("wall_loops", "Wall loops", undefined, 0, 1000), bool("detect_thin_wall", "Detect thin walls")] },
    { title: "Top and bottom shells", fields: [num("top_shell_layers", "Top layers", undefined, 0, 1000), num("top_shell_thickness", "Top thickness", "mm", 0), num("bottom_shell_layers", "Bottom layers", undefined, 0, 1000), num("bottom_shell_thickness", "Bottom thickness", "mm", 0), pick("top_surface_pattern", "Top pattern", surface), pick("bottom_surface_pattern", "Bottom pattern", surface)] },
    { title: "Sparse infill", fields: [pct("sparse_infill_density", "Density"), pick("sparse_infill_pattern", "Pattern", ["grid", "gyroid", "cubic", "adaptivecubic", "honeycomb", "3dhoneycomb", "triangles", "tri-hexagon", "rectilinear", "line", "crosshatch", "lightning", "concentric", "quartercubic", "supportcubic", "alignedrectilinear", "zigzag", "tpmsd", "hilbertcurve", "archimedeanchords", "octagramspiral"]), text("infill_anchor", "Anchor length", "mm or %"), text("infill_wall_overlap", "Infill/wall overlap", "%")] },
  ] },
  { title: "Speed", kind: "process", groups: [
    { title: "First layer", fields: [num("initial_layer_speed", "First layer", "mm/s", 1), num("initial_layer_infill_speed", "First layer infill", "mm/s", 1)] },
    { title: "Other layers", fields: [num("outer_wall_speed", "Outer wall", "mm/s", 1), num("inner_wall_speed", "Inner wall", "mm/s", 1), num("sparse_infill_speed", "Sparse infill", "mm/s", 1), num("internal_solid_infill_speed", "Solid infill", "mm/s", 1), num("top_surface_speed", "Top surface", "mm/s", 1), num("bridge_speed", "Bridge", "mm/s", 1), num("travel_speed", "Travel", "mm/s", 1)] },
    { title: "Acceleration", fields: [num("default_acceleration", "Default", "mm/s²", 0), num("outer_wall_acceleration", "Outer wall", "mm/s²", 0), num("initial_layer_acceleration", "First layer", "mm/s²", 0)] },
  ] },
  { title: "Support", kind: "process", groups: [
    { title: "Support", fields: [bool("enable_support", "Enable support"), pick("support_type", "Type", ["normal(auto)", "tree(auto)", "normal(manual)", "tree(manual)"]), pick("support_style", "Style", ["default", "grid", "snug", "organic", "tree_slim", "tree_strong", "tree_hybrid"]), num("support_threshold_angle", "Threshold angle", "°", 0, 90), bool("support_on_build_plate_only", "On build plate only"), num("support_top_z_distance", "Top Z distance", "mm", 0), num("support_interface_top_layers", "Top interface layers", undefined, 0)] },
    { title: "Raft", fields: [num("raft_layers", "Raft layers", undefined, 0, 100)] },
  ] },
  { title: "Others", kind: "process", groups: [
    { title: "Bed adhesion", fields: [pick("brim_type", "Brim", ["auto_brim", "outer_only", "inner_only", "outer_and_inner", "brim_ears", "no_brim"]), num("brim_width", "Brim width", "mm", 0, 100), num("skirt_loops", "Skirt loops", undefined, 0, 10)] },
    { title: "Colour changes", fields: [bool("enable_prime_tower", "Purge tower"), num("prime_tower_width", "Tower width", "mm", 10, 200), num("prime_volume", "Purge per change", "mm³", 1, 500), bool("flush_into_infill", "Purge into infill"), bool("flush_into_support", "Purge into support"), bool("flush_into_objects", "Purge into the part")] },
    { title: "Special", fields: [pick("print_sequence", "Print sequence", ["by layer", "by object"]), bool("spiral_mode", "Spiral vase"), pick("fuzzy_skin", "Fuzzy skin", ["none", "external", "all", "allwalls"])] },
  ] },
  { title: "Nozzle", kind: "filament", groups: [
    { title: "Temperature", fields: [num("nozzle_temperature_initial_layer", "First layer", "°C", 0, 400), num("nozzle_temperature", "Other layers", "°C", 0, 400)] },
    { title: "Flow", fields: [num("filament_flow_ratio", "Flow ratio", undefined, 0.5, 1.5), num("filament_max_volumetric_speed", "Max volumetric speed", "mm³/s", 0.1, 200), bool("enable_pressure_advance", "Set pressure advance"), num("pressure_advance", "Pressure advance", undefined, 0, 2)] },
    { title: "Retraction", fields: [num("filament_retraction_length", "Length", "mm", 0, 10), num("filament_retraction_speed", "Speed", "mm/s", 1, 200), num("filament_z_hop", "Z hop", "mm", 0, 5), bool("filament_wipe", "Wipe while retracting"), num("filament_wipe_distance", "Wipe distance", "mm", 0, 20)] },
  ] },
  { title: "Filament", kind: "filament", groups: [
    { title: "Cooling", fields: [pct("fan_min_speed", "Fan min"), pct("fan_max_speed", "Fan max"), num("slow_down_layer_time", "Slow down below", "s", 0)] },
    { title: "Material", fields: [num("filament_density", "Density", "g/cm³", 0.1, 25)] },
  ] },
];

const FIELDS = new Map(TABS.flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => [f.key, { ...f, kind: t.kind }] as const))));

// post_process runs shell commands, custom G-code drives the machine directly, and the rest would relabel a preset.
const BLOCKED = /gcode|^post_process$|^(compatible_.*|inherits|include|name|type|from|instantiation|setting_id|filament_id|print_settings_id|filament_settings_id|version|is_custom_defined|renamed_from|description)$/;

export type Overrides = Record<string, string | number | boolean>;

function normalise(key: string, value: string | number | boolean, field?: Field): string {
  let s = typeof value === "boolean" ? (value ? "1" : "0") : String(value).trim();
  if (/[\r\n]/.test(s)) throw new Error(`${key}: value must be one line`);
  if (!field) return s;
  if (field.type === "bool") {
    s = ({ true: "1", false: "0" } as Record<string, string>)[s] ?? s;
    if (s !== "0" && s !== "1") throw new Error(`${key}: use true or false`);
  } else if (field.type === "enum") {
    if (!field.options!.includes(s)) throw new Error(`${key}: "${s}" is not one of ${field.options!.join(", ")}`);
  } else if (field.type !== "text") {
    const n = Number(s.replace(/%$/, ""));
    if (s === "" || !Number.isFinite(n)) throw new Error(`${key}: "${s}" is not a number`);
    if (field.min !== undefined && n < field.min || field.max !== undefined && n > field.max)
      throw new Error(`${key}: ${n} is outside ${field.min ?? "-∞"} to ${field.max ?? "∞"}${field.unit ? " " + field.unit : ""}`);
    s = String(n);
  }
  return s;
}

/** Applies overrides to copies of the presets. Throws on an unknown, blocked or out-of-range setting. */
export function applyOverrides(profiles: Profiles, processPreset: Preset, filamentPreset: Preset, overrides: Overrides) {
  const out = { process: { ...processPreset } as Preset, filament: { ...filamentPreset } as Preset };
  const known = { process: profiles.knownKeys("process"), filament: profiles.knownKeys("filament") };
  const applied: Record<string, string> = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (BLOCKED.test(key)) throw new Error(`"${key}" can't be overridden here: it runs commands, drives the printer directly or identifies the preset`);
    const field = FIELDS.get(key);
    const kind = field?.kind ?? (known.process.has(key) ? "process" : known.filament.has(key) ? "filament" : undefined);
    if (!kind) {
      const word = key.split("_")[0];
      const near = [...known.process, ...known.filament].filter((k) => k.includes(word) && !BLOCKED.test(k)).slice(0, 10);
      throw new Error(`Unknown setting "${key}".${near.length ? ` Similar: ${near.join(", ")}` : ""}`);
    }
    let s = normalise(key, value, field);
    const old = out[kind][key];
    if (field?.type === "percent" && (first(old).endsWith("%") || kind === "process")) s += "%";
    out[kind][key] = Array.isArray(old) ? old.map(() => s) : kind === "filament" ? [s] : s;
    applied[key] = s;
  }
  // The maker's own range for this filament is the limit, not a generic one.
  const lo = Number(first(out.filament.nozzle_temperature_range_low)), hi = Number(first(out.filament.nozzle_temperature_range_high));
  for (const key of ["nozzle_temperature", "nozzle_temperature_initial_layer"]) {
    if (!(key in applied) || !lo || !hi) continue;
    const t = Number(applied[key]);
    if (t < lo || t > hi) throw new Error(`${key}: ${t} °C is outside this filament's range of ${lo} to ${hi} °C`);
  }
  return { ...out, applied };
}

/** Current values for the panel's tabs. */
export function fieldValues(processPreset: Preset, filamentPreset: Preset): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, f] of FIELDS) {
    const v = (f.kind === "process" ? processPreset : filamentPreset)[key];
    if (v !== undefined) values[key] = first(v).replace(f.type === "percent" ? /%$/ : /$^/, "");
  }
  return values;
}

/** Plate temperatures by plate type; 0 or missing means the filament's maker does not support that plate. */
const PLATES: Record<string, string> = {
  "Textured PEI Plate": "textured_plate_temp", "High Temp Plate": "hot_plate_temp", "Cool Plate": "cool_plate_temp",
  "Engineering Plate": "eng_plate_temp", "Supertack Plate": "supertack_plate_temp", "Textured Cool Plate": "textured_cool_plate_temp",
};
export const BED_TYPES = Object.keys(PLATES);
export function bedTemperatures(filament: Preset): Record<string, number> {
  return Object.fromEntries(Object.entries(PLATES).map(([name, key]) => [name, Number(first(filament[key]) || 0)]));
}
