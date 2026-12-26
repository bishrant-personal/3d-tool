// Official printer, process and filament presets, read from the OrcaSlicer release that does the slicing.
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import { evaluate } from "./condition.ts";
import { dataDir } from "./config.ts";
import { cleanName } from "./makers.ts";
import { isHard, shipped, type Material } from "./nozzles.ts";
import { readUserPresets, type UserPresets } from "./user-presets.ts";

export type Kind = "machine" | "process" | "filament";
export type Preset = Record<string, unknown> & { name: string };
type Raw = Record<string, unknown>;
type Store = Record<string, Record<Kind, Record<string, Raw>>>;

const LIBRARY = "OrcaFilamentLibrary";
export const VENDORS = ["BBL", "Prusa", "Anycubic", "Creality", "Elegoo", "Sovol", "Qidi", "Flashforge", "Artillery", "Voron"] as const;
/** Brands as people know them. */
export const BRANDS: Record<string, string> = { ...Object.fromEntries(VENDORS.map((v) => [v, v])), BBL: "Bambu Lab" };
const KINDS: Kind[] = ["machine", "process", "filament"];
/** Keys that identify a preset; an included template must not overwrite them. */
const IDENTITY = new Set(["name", "type", "from", "instantiation", "setting_id", "inherits", "include"]);

/** Packs a profiles directory (BBL/, Prusa/, OrcaFilamentLibrary/) into one object. */
export function readProfileDir(dir: string): Store {
  const store: Store = {};
  for (const vendor of [LIBRARY, ...VENDORS]) {
    store[vendor] = { machine: {}, process: {}, filament: {} };
    for (const kind of KINDS) {
      const base = join(dir, vendor, kind);
      if (!existsSync(base)) continue;
      for (const f of readdirSync(base, { recursive: true, encoding: "utf8" })) {
        if (!f.endsWith(".json")) continue;
        const raw = JSON.parse(readFileSync(join(base, f), "utf8")) as Raw;
        store[vendor][kind][(raw.name as string) ?? basename(f, ".json")] = raw;
      }
    }
  }
  return store;
}

/** Old names of settings that presets still use. Given both, OrcaSlicer's command line takes whichever comes last in the alphabet, so only the new one may stay. As in its PrintConfigDef::handle_legacy. */
const RENAMED: Record<string, [string, (v: string) => string]> = {
  chamber_temperatures: ["chamber_temperature", String], sparse_infill_anchor: ["infill_anchor", (v) => v.replace(",", ".")], sparse_infill_anchor_max: ["infill_anchor_max", (v) => v.replace(",", ".")],
  wall_infill_order: ["wall_sequence", (v) => v.replace(/^infill\/|\/infill$/, "")], rotate_solid_infill_direction: ["solid_infill_rotate_template", (v) => v === "1" ? "0,90" : "0"],
  prime_tower_extra_rib_length: ["wipe_tower_extra_rib_length", String], prime_tower_rib_width: ["wipe_tower_rib_width", String], prime_tower_fillet_wall: ["wipe_tower_fillet_wall", String],
};
export const modernKey = (key: string) => Object.hasOwn(RENAMED, key) ? RENAMED[key][0] : key;
function modern(raw: Raw): Raw {
  for (const [old, [key, convert]] of Object.entries(RENAMED)) if (old in raw) {
    const v = raw[old];
    raw[key] ??= Array.isArray(v) ? v.map((x) => convert(String(x))) : convert(String(v));
    delete raw[old];
  }
  return raw;
}

/** Comparing with `localeCompare` sets this up again for every pair. */
export const byName = new Intl.Collator("en", { numeric: true });

/** Official values that contradict the filament's maker, by preset name. `plate` is for every plate it already prints on. Each figure is from the maker's data sheet or page, except where it says so. */
const CORRECT: [RegExp, Record<string, string>][] = [
  [/^Fiberon PA612-CF/, { plate: "50" }], [/^Fiberon PETG-ESD/, { plate: "70" }], [/^SUNLU Wood PLA/, { plate: "50", filament_density: "1.25" }], [/^SUNLU PLA Matte/, { filament_density: "1.36" }],
  [/^PolyLite PLA @/, { filament_density: "1.17" }], [/^PolyLite PETG @/, { filament_density: "1.25" }], [/^Panchroma PLA Silk/, { filament_density: "1.24" }], [/^Panchroma PLA Matte/, { filament_density: "1.37" }],
  [/^PolyLite ABS @/, { filament_density: "1.04" }], [/^Bambu PPA-CF/, { filament_density: "1.25" }], [/^eSUN PLA-Marble/, { filament_density: "1.24" }], [/^FDplast HIPS/, { filament_density: "1.04" }],
  [/^Prusament PC Blend .*@XL/, { filament_density: "1.22" }], [/^Prusament PC Blend Carbon Fiber/, { nozzle_temperature_range_high: "285" }],
  [/^(Generic|Anycubic) PC(-[CG]F)?( ?@|$)/, { filament_density: "1.2" }], // what Bambu Lab gives for its PC
  [/^Anycubic A[BS][SA] @/, { filament_density: "1.04" }], // as in Anycubic's presets for the Kobra S1
  [/^(Generic|Anycubic) ABS @Anycubic Kobra 3 (V2 )?0\.4/, { nozzle_temperature_range_low: "240", nozzle_temperature_range_high: "280" }], // these had the range of PLA
  [/^Anycubic TPU @Anycubic Kobra 3 Max/, { plate: "<60", hot: "<230" }], [/^Anycubic PETG @Anycubic Kobra 3 Max/, { hot: ">230" }], [/^HP-TPU @/, { hot: "<220" }], [/^Anycubic TPU 95A @/, { nozzle_temperature_range_low: "190" }],
  [/^Bambu PPA-CF @System/, { filament_cost: "195.99" }], // as in its presets for one printer
  [/^Flashforge (HS )?PLA.*@FF G4 HF/, { plate: "<60" }], [/^Generic TPU @Sovol/, { plate: "<60" }], [/^Overture ASA/, { plate: "<95" }],
  [/^Generic PETG-CF @SPARKX/, { nozzle_temperature_range_low: "240", nozzle_temperature_range_high: "270" }], // Bambu Lab's, as this one's 280 to 320 leaves out its own 260
];
/** Printers whose official preset is bigger than the maker says. */
const SIZES: [RegExp, number, number, number][] = [[/^Anycubic Vyper /, 245, 245, 260], [/^Creality Ender-5 S1 [(\d]/, 220, 220, 280], [/^Creality Ender-3 V3 KE /, 220, 220, 240], [/^Artillery M1 Pro /, 260, 260, 260]];
/** The same, where the middle of the plate is the middle of the preset's: Elegoo's comparison of the Neptune 3s and product pages, the Giga's manual, Anycubic's shop, Artillery's Hornet manual, and Prusa's and MatterHackers' pages. */
const TRIMS: [RegExp, number, number, number][] = [
  [/^Elegoo Neptune 3 Pro /, 225, 225, 280], [/^Elegoo Neptune 3 Plus /, 320, 320, 400], [/^Elegoo Neptune 3 Max /, 420, 420, 500], [/^Elegoo Neptune 4 (Pro )?[(\d]/, 225, 225, 265], [/^Elegoo Neptune 4 Plus /, 320, 320, 385], [/^Elegoo Neptune 4 Max /, 420, 420, 480],
  [/^Elegoo OrangeStorm Giga /, 800, 800, 1000], [/^Anycubic Kobra 3 Max /, 420, 420, 500], [/^Artillery Hornet /, 220, 220, 250], [/^Bambu Lab X2D /, 256, 256, 260], [/^Prusa CORE One L /, 300, 300, 330],
];
/** Cuts a plate and its height down to a size, about the middle. */
function trim(preset: Raw, x: number, y: number, z: number): void {
  const at = (preset.printable_area as string[]).map((p) => p.split("x").map(Number)), ends = [0, 1].map((k) => { const v = at.map((p) => p[k]), mid = (Math.min(...v) + Math.max(...v)) / 2, half = [x, y][k] / 2; return [mid - half, mid + half]; });
  preset.printable_area = at.map((p) => p.map((v, k) => Math.min(Math.max(v, ends[k][0]), ends[k][1])).join("x"));
  if (Number(first(preset.printable_height)) > z) preset.printable_height = String(z);
  if (Array.isArray(preset.extruder_printable_height)) preset.extruder_printable_height = preset.extruder_printable_height.map((h) => String(Math.min(Number(h), z)));
}
/** What a plastic weighs where a preset gives nothing or another plastic's. From OrcaSlicer's own generic presets for Bambu Lab. */
const WEIGHS: Record<string, number> = { ABS: 1.04, ASA: 1.04, PC: 1.2, PETG: 1.27, TPU: 1.22, EVA: 0.94, PE: 0.95, "PE-CF": 0.95 };
function correct(p: Raw, name: string): void {
  const plates = Object.keys(p).filter((k) => /_plate_temp(_initial_layer)?$/.test(k));
  for (const [which, values] of CORRECT) if (which.test(name)) for (const [k, v] of Object.entries(values)) {
    if (k === "hot") for (const key of ["nozzle_temperature", "nozzle_temperature_initial_layer"]) p[key] = [p[key]].flat().map((t) => String((v[0] === "<" ? Math.min : Math.max)(Number(t), +v.slice(1))));
    else if (k !== "plate") p[k] = [v];
    else for (const key of plates) { const t = Number(first(p[key])); if (t > 0 && (v[0] !== "<" || t > +v.slice(1))) p[key] = [v.replace("<", "")]; }
  }
  const type = String(first(p.filament_type)), usual = WEIGHS[type], density = Number(first(p.filament_density));
  if (usual && (!density || density === 1.24 && usual < 1.1 || type === "PC" && density < 1.1)) p.filament_density = [String(usual)];
  // Prusa's INDX ABS gives how much it shrinks where OrcaSlicer wants what is left, and refuses to slice.
  const left = parseFloat(String(first(p.filament_shrinkage_compensation_z)));
  if (left < 50) p.filament_shrinkage_compensation_z = [`${100 - left}%`];
  // Full fan cracks these. OrcaSlicer has 10 to 60 % for the same Overture ASA on every other printer.
  if (/^A[BS][SA]$/.test(type) && Number(first(p.fan_min_speed)) === 100) { p.fan_min_speed = ["10"]; p.fan_max_speed = ["60"]; }
  // The Kobra 3 Max comes with a textured plate, and these list every plate but that one.
  if (/^Generic \w+ @Anycubic$/.test(name)) for (const end of ["", "_initial_layer"]) if (!Number(first(p[`textured_plate_temp${end}`]))) p[`textured_plate_temp${end}`] = p[`hot_plate_temp${end}`];
}

/** Anycubic keeps a value for each nozzle material beside the plain one, which is often far too cold. OrcaSlicer reads only the plain one, so this fills it in. `from` is the nozzle it was last filled in for: anything else there was typed by hand and stays. */
export function forNozzle<T extends Raw>(preset: T, material: Material, from?: Material): T {
  const end = (m: Material) => isHard(m) ? "_HS" : "_BRASS", out: Raw = { ...preset };
  for (const k of Object.keys(preset)) {
    if (!k.endsWith(end(material))) continue;
    const plain = k.slice(0, -end(material).length), v = first(preset[k]);
    if (v === "" || v === "nil" || /temperature/.test(k) && !Number(v) || from && first(preset[plain]) !== first(preset[plain + end(from)])) continue;
    out[plain] = preset[k];
  }
  return out as T;
}

export class Profiles {
  store: Store;
  private cache = new Map<string, Preset>();
  private lists = new Map<string, string[]>();
  private user: UserPresets = { stamp: "", presets: { machine: {}, process: {}, filament: {} } };
  /** Printers under a cleaner name than OrcaSlicer's: from its name to ours, and back. */
  private ours = new Map<string, string>();
  private theirs = new Map<string, string>();
  /** Brands that aren't in it, because it was saved before they were added. */
  missing: string[];
  constructor(store: Store) {
    this.store = store;
    this.missing = VENDORS.filter((v) => !store[v]).map((v) => BRANDS[v]);
    for (const v of VENDORS) for (const [name, raw] of Object.entries(store[v]?.machine ?? {})) {
      const clean = cleanName(name);
      if (raw.instantiation !== "true" || clean === name || store[v].machine[clean]) continue;
      this.ours.set(name, clean); this.theirs.set(clean, name);
      store[v].machine[clean] = raw;
      delete store[v].machine[name];
    }
  }

  /** Picks up presets the person has saved or changed in the OrcaSlicer app. */
  setUser(u: UserPresets) {
    if (u === this.user) return;
    this.user = u;
    this.cache.clear();
    this.lists.clear();
  }

  /** The official preset that one of the person's own is based on; undefined if it isn't based on one we have. */
  private officialParent(kind: Kind, name: string): { name: string; vendor: string } | undefined {
    const clean = (n?: string) => kind === "machine" && n !== undefined ? this.ours.get(n) ?? n : n;
    for (let n: string | undefined = clean(name), i = 0; n && i < 20; i++) {
      const own: Raw | undefined = this.user.presets[kind][n];
      if (!own) {
        const vendor = [...VENDORS, LIBRARY].find((v) => this.store[v]?.[kind][n!]);
        return vendor ? { name: n, vendor } : undefined;
      }
      n = clean(own.inherits as string | undefined);
    }
    return undefined;
  }
  /** The same printer with another size of nozzle. */
  withNozzle(printer: string, size: number): string {
    this.vendorOf(printer);
    const at = /\d\.\d+(?= nozzle)/, name = printer.replace(at, String(size));
    const all = this.printers().map((p) => p.name);
    if (all.includes(name)) return name;
    const sizes = all.filter((n) => n.replace(at, "") === printer.replace(at, "")).map((n) => at.exec(n)?.[0]);
    throw new Error(`There is no ${size} mm nozzle preset for ${printer}. Sizes: ${sizes.join(", ")} mm.`);
  }
  /** The preset this printer has for the same filament or process: its own name, then the same product, then the same material or kind.
   *  Coming from another printer (`moved`), one made for this printer goes before a general "@System" one. */
  carry(printer: string, kind: "process" | "filament", name?: string, moved = false): string | undefined {
    const list = this.compatible(printer, kind);
    if (!name || list.includes(name) && !(moved && /@System$/.test(name))) return name;
    const twin = list.find((n) => product(n) === product(name) && !/@System$/.test(n)) ?? list.find((n) => product(n) === product(name));
    if (twin) return twin;
    if (kind === "filament") {
      const type = this.typeOf(name), like = list.filter((n) => type && this.typeOf(n) === type);
      return like.find((n) => n.startsWith("Generic ")) ?? like[0];
    }
    // "0.20mm Strength" on a 0.4 nozzle is "0.30mm Strength" on a 0.6.
    const word = (n: string) => product(n).replace(/^[\d.]+ ?mm /, "").toLowerCase(), size = (n: string) => Number(/(\d\.\d+) nozzle/.exec(n)?.[1]) || 0.4;
    const target = (parseFloat(name) || 0.2) / size(name) * size(printer), near = (n: string) => Math.abs((parseFloat(n) || 0.2) - target);
    return list.filter((n) => word(n) === word(name)).sort((a, b) => near(a) - near(b))[0];
  }
  private types = new Map<string, string>();
  /** The material of a filament preset, whichever brand of printer it is for. */
  typeOf(name: string): string {
    let t = this.types.get(name);
    if (t === undefined) {
      const vendor = [...VENDORS, LIBRARY].find((v) => this.store[v]?.filament[name]) ?? LIBRARY;
      try { t = first(this.resolve(vendor, "filament", name).filament_type); } catch { t = ""; }
      this.types.set(name, t);
    }
    return t;
  }
  /** Names a printer goes by in compatibility lists. */
  systemPrinter = (printer: string) => { const name = this.officialParent("machine", printer)?.name ?? printer; return this.theirs.get(name) ?? name; };

  /** The official printer a preset is or is based on, by the name used here. */
  cleanPrinter = (printer: string) => this.officialParent("machine", printer)?.name ?? printer;

  private raw(vendor: string, kind: Kind, name: string): { raw: Raw; vendor: string } {
    if (kind === "machine") name = this.ours.get(name) ?? name;
    const own = this.user.presets[kind][name];
    if (own) return { raw: modern(own), vendor: this.officialParent(kind, name)?.vendor ?? vendor };
    for (const v of [vendor, LIBRARY]) {
      const raw = this.store[v]?.[kind][name];
      if (raw) return { raw: modern(raw), vendor: v };
    }
    throw new Error(`Unknown ${kind} preset "${name}"`);
  }

  /** Flattens a preset the way OrcaSlicer does: parent, then each include in order, then its own keys. */
  resolve(vendor: string, kind: Kind, name: string): Preset {
    const id = `${vendor}/${kind}/${name}`;
    const hit = this.cache.get(id);
    if (hit) return hit;
    const { raw, vendor: v } = this.raw(vendor, kind, name);
    const out: Raw = raw.inherits ? { ...this.resolve(v, kind, raw.inherits as string) } : {};
    const includes = raw.include === undefined ? [] : [raw.include].flat() as string[];
    for (const inc of includes) {
      for (const [k, val] of Object.entries(this.raw(v, kind, inc).raw)) if (!IDENTITY.has(k)) out[k] = val;
    }
    Object.assign(out, raw);
    delete out.inherits;
    delete out.include;
    let preset = { ...out, name } as Preset;
    // Some of Creality's give the corners of the plate as one text.
    if (kind === "machine") for (const k of ["printable_area", "bed_exclude_area"]) if (typeof preset[k] === "string") preset[k] = (preset[k] as string).split(",").map((p) => p.trim()).filter(Boolean);
    if (kind === "machine" && raw.instantiation === "true" && raw !== this.user.presets.machine[name]) for (const [which, x, y, z] of SIZES) if (which.test(name)) { preset.printable_area = ["0x0", `${x}x0`, `${x}x${y}`, `0x${y}`]; preset.printable_height = String(z); }
    if (kind === "machine" && raw.instantiation === "true" && raw !== this.user.presets.machine[name]) for (const [which, x, y, z] of TRIMS) if (which.test(name)) trim(preset, x, y, z);
    // Only official ones: what the person saved is theirs.
    if (kind === "filament" && raw.instantiation === "true" && raw !== this.user.presets.filament[name]) {
      correct(preset, name);
      if (v === "Anycubic") preset = forNozzle(preset, shipped(first(preset.compatible_printers)).material);
    }
    // Its only process for the 0.25 mm nozzle has layers thicker than the printer preset allows. The newer MINI presets have 0.15.
    if (kind === "process" && name === "0.20mm Standard @MINI 0.25") preset.layer_height = preset.initial_layer_print_height = "0.15";
    this.cache.set(id, preset);
    return preset;
  }

  /** One key of what `resolve` gives, without flattening the whole preset. */
  value(vendor: string, kind: Kind, name: string, key: string): unknown {
    for (;;) {
      const { raw, vendor: v } = this.raw(vendor, kind, name);
      if (key in raw) return raw[key];
      const includes = raw.include === undefined ? [] : [raw.include].flat() as string[];
      for (let i = includes.length - 1; i >= 0; i--) { const from = this.raw(v, kind, includes[i]).raw; if (key in from) return from[key]; }
      if (!raw.inherits) return undefined;
      vendor = v; name = raw.inherits as string;
    }
  }

  vendorOf(printer: string): string {
    const own = this.user.presets.machine[printer] && this.officialParent("machine", printer);
    const official = own ? own.name : printer;
    const v = VENDORS.find((x) => this.store[x]?.machine[official]?.instantiation === "true");
    if (!v) {
      const words = printer.toLowerCase().split(/\s+/);
      const near = this.printers().filter((p) => words.some((w) => w.length > 1 && p.name.toLowerCase().includes(w))).slice(0, 12);
      throw new Error(`Unknown printer preset "${printer}".${near.length ? ` Did you mean: ${near.map((p) => p.name).join("; ")}?` : ""}`);
    }
    return v;
  }

  /** The brands there are presets for, each with the printer to start from: a common current model, or the first. */
  brands(): { name: string; start: string; printers: string[] }[] {
    const all = this.printers(), usual = ["Bambu Lab P1S 0.4 nozzle", "Prusa CORE One HF 0.4 nozzle", "Anycubic Kobra 3 V2 0.4 nozzle", "Creality K1C 0.4 nozzle", "Elegoo Centauri Carbon 0.4 nozzle", "Sovol SV08 0.4 nozzle", "Qidi Q2 0.4 nozzle", "Flashforge Adventurer 5M 0.4 nozzle", "Artillery Sidewinder X4 Plus 0.4 nozzle", "Voron 2.4 350 0.4 nozzle"];
    return VENDORS.map((v) => ({ name: BRANDS[v], printers: all.filter((p) => p.vendor === v).map((p) => p.name) })).filter((b) => b.printers.length)
      .map((b) => ({ ...b, start: b.printers.find((p) => usual.includes(p)) ?? b.printers[0] }));
  }

  printers() {
    const own = Object.keys(this.user.presets.machine).flatMap((name) => { const o = this.officialParent("machine", name); return o && o.vendor !== LIBRARY ? [{ name, vendor: o.vendor }] : []; });
    const official = VENDORS.flatMap((vendor) => Object.entries(this.store[vendor]?.machine ?? {}).filter(([, r]) => r.type === "machine" && r.instantiation === "true").map(([name]) => ({ name, vendor })));
    return [...own, ...official]
      .sort((a, b) => byName.compare(a.name, b.name));
  }

  /** Process or filament presets that declare themselves compatible with a printer, specific ones first. */
  compatible(printer: string, kind: "process" | "filament"): string[] {
    const id = `${kind}/${printer}`;
    const hit = this.lists.get(id);
    if (hit) return hit;
    const vendor = this.vendorOf(printer);
    const machine = { ...this.resolve(vendor, "machine", printer), num_extruders: 1 };
    const known = this.systemPrinter(printer);
    const own: string[] = [], generic: string[] = [], met = new Map<string, boolean>();
    const meets = (condition: string) => { let is = met.get(condition); if (is === undefined) met.set(condition, is = evaluate(condition, machine)); return is; };
    for (const v of [vendor, LIBRARY]) {
      for (const [name, raw] of Object.entries(this.store[v]?.[kind] ?? {})) {
        if (raw.instantiation !== "true") continue;
        const list = (this.value(v, kind, name, "compatible_printers") ?? []) as string[];
        const condition = first(this.value(v, kind, name, "compatible_printers_condition"));
        // As in OrcaSlicer, a condition only counts when no printers are listed.
        if (list.length ? list.includes(known) || list.includes(printer) : condition && meets(condition)) own.push(name);
        else if (!list.length && !condition) generic.push(name);
      }
    }
    const mine = Object.keys(this.user.presets[kind]).filter((name) => {
      if (!this.officialParent(kind, name)) return false;
      const preset = this.resolve(vendor, kind, name), list = (preset.compatible_printers ?? []) as string[], condition = first(preset.compatible_printers_condition);
      return list.length ? list.includes(known) || list.includes(printer) : !condition || evaluate(condition, machine);
    });
    const sort = byName.compare;
    const all = [...mine.sort(sort), ...own.sort(sort), ...generic.sort(sort)];
    this.lists.set(id, all);
    return all;
  }

  defaults(printer: string) {
    const m = this.resolve(this.vendorOf(printer), "machine", printer);
    const processes = this.compatible(printer, "process"), filaments = this.compatible(printer, "filament");
    if (!processes.length || !filaments.length) throw new Error(`OrcaSlicer has no ${processes.length ? "filament" : "process"} presets for ${printer}`);
    // Some printer presets name a default made for another nozzle. Fall back to the same layer height, and to PLA.
    const wanted = first(m.default_print_profile);
    const target = parseFloat(wanted) || 0.2;
    const off = (n: string) => Math.abs((parseFloat(n) || 99) - target);
    let process = processes.includes(wanted) ? wanted : processes.reduce((a, b) => off(b) < off(a) - 1e-9 ? b : a);
    // Some of Creality's name one with layers too thick for a small nozzle. The thickest it can print is the nearest to that.
    const height = (n: string) => Number(first(this.resolve(this.vendorOf(printer), "process", n).layer_height)), most = Number(first(m.max_layer_height));
    if (most && height(process) > most + 1e-6) process = processes.filter((n) => height(n) <= most + 1e-6).reduce((a, b) => !a || height(b) > height(a) ? b : a, "") || process;
    const wantedFilament = first(m.default_filament_profile);
    const filament = filaments.includes(wantedFilament) ? wantedFilament
      : [/^Prusament PLA @/, /^Generic PLA @/, /\bPLA\b(?! ?-?(CF|GF))/].map((re) => filaments.find((n) => re.test(n))).find(Boolean) ?? filaments[0];
    return { process, filament, bedType: this.defaultBed(printer) };
  }

  /** The command line falls back to "Cool Plate", whatever the printer has, so the plate is always set explicitly. */
  defaultBed(printer: string): string {
    const vendor = this.vendorOf(printer);
    const m = this.resolve(vendor, "machine", printer);
    const model = this.store[vendor].machine[String(m.printer_model)];
    const said = String(m.default_bed_type || model?.default_bed_type || "Textured PEI Plate");
    // Elegoo gives the plate by its number in OrcaSlicer's list.
    return /^\d$/.test(said) ? ["Cool Plate", "Engineering Plate", "High Temp Plate", "Textured PEI Plate", "Textured Cool Plate", "Supertack Plate"][+said - 1] ?? "Textured PEI Plate" : said;
  }

  /** The plate to use when nobody chose one. If the preset doesn't say which it ships with, it is one the filament has a temperature for. */
  bedFor(printer: string, temperatures: Record<string, number>): string {
    const m = this.resolve(this.vendorOf(printer), "machine", printer), usual = this.defaultBed(printer);
    const said = m.default_bed_type ?? this.store[this.vendorOf(printer)].machine[String(m.printer_model)]?.default_bed_type;
    return said || temperatures[usual] ? usual : ["High Temp Plate", ...Object.keys(temperatures)].find((b) => temperatures[b]) ?? usual;
  }

  isFilament(name: string): boolean {
    return name in this.user.presets.filament || Object.values(this.store).some((v) => name in v.filament);
  }

  /** Every key that any preset of a kind sets: the settings OrcaSlicer knows for it. */
  knownKeys(kind: Kind): Set<string> {
    const keys = new Set<string>();
    for (const v of Object.values(this.store)) for (const raw of Object.values(v[kind])) for (const k of Object.keys(raw)) keys.add(k);
    return keys;
  }
}

/** Corrects official printer presets that OrcaSlicer's app accepts but its command line refuses. */
export function forCommandLine(machine: Preset, vendor = ""): Preset {
  const m = { ...machine };
  // With relative extrusion, on unless a preset turns it off, the count has to restart at each layer. It changes nothing in the print.
  const layer = first(m.layer_change_gcode);
  if (vendor === "Anycubic" && /^marlin/.test(first(m.gcode_flavor)) && first(m.use_relative_e_distances) !== "0" && !/^\s*G92 E0/m.test(`${layer}\n${first(m.before_layer_change_gcode)}`)) m.layer_change_gcode = `${layer}\nG92 E0`.trim();
  // Elegoo sets the plate back to the first layer's heat after OrcaSlicer changed it, so the heat for other layers never came.
  if (/^Elegoo OrangeStorm Giga/.test(m.name)) m.layer_change_gcode = String(first(m.layer_change_gcode)).replaceAll("[bed_temperature_initial_layer_single]", "{bed_temperature[initial_extruder]}");
  // Several nozzles that aren't all the plain kind need theirs named, or OrcaSlicer crashes. Prusa's INDX presets leave it out.
  const tips = [m.nozzle_diameter].flat().length;
  if (tips > 1 && !m.extruder_type && first(m.default_nozzle_volume_type) && first(m.default_nozzle_volume_type) !== "Standard") m.extruder_type = Array(tips).fill("Direct Drive");
  // Unused while long retraction is off, yet still checked against its limits.
  if (m.retraction_distances_when_cut) m.retraction_distances_when_cut = [m.retraction_distances_when_cut].flat().map((v) => Number(v) >= 10 && Number(v) <= 18 ? v : "18");
  // Some presets close off a border by listing the plate's outline and then an inner one. The command line takes that as the whole plate.
  const points = (v: unknown) => [v ?? []].flat().map((p) => String(p).split("x").map(Number)), plate = points(m.printable_area), closed = points(m.bed_exclude_area);
  if (plate.length === 4 && closed.length > 5 && plate.every(([x, y]) => closed.some(([a, b]) => a === x && b === y))) {
    const [w, d] = [0, 1].map((k) => Math.max(...plate.map((p) => p[k]))), inner = closed.filter(([x, y]) => x > 0 && y > 0 && x < w && y < d);
    if (inner.length) {
      const [x0, y0, x1, y1] = [Math.min(...inner.map((p) => p[0])), Math.min(...inner.map((p) => p[1])), Math.max(...inner.map((p) => p[0])), Math.max(...inner.map((p) => p[1]))];
      m.printable_area = [`${x0}x${y0}`, `${x1}x${y0}`, `${x1}x${y1}`, `${x0}x${y1}`];
      m.bed_exclude_area = [];
    }
  }
  return m;
}

/** Presets for printers with several kinds of nozzle list a value for each kind. This puts the high flow ones first, where `first` looks. */
export function withHighFlow(preset: Preset): Preset {
  const kinds = [preset.filament_extruder_variant ?? preset.print_extruder_variant ?? []].flat().map(String), at = kinds.indexOf("Direct Drive High Flow");
  return at < 1 ? preset : Object.fromEntries(Object.entries(preset).map(([k, v]) => [k, Array.isArray(v) && v.length === kinds.length && !/extruder_(variant|id)$/.test(k) ? [v[at], ...v.slice(1)] : v])) as Preset;
}

/** The part of a preset's name before the printer: "Bambu PLA Basic @BBL P1S 0.4 nozzle" is Bambu PLA Basic. */
export const product = (preset: string) => preset.replace(/ ?@.*$/, "").trim();
export const first = (v: unknown): string => String(Array.isArray(v) ? v[0] : v ?? "");

let loaded: { version: string; profiles: Promise<Profiles> } | undefined;

/** Loads presets for an OrcaSlicer version, downloading them from its official repository the first time. */
export function loadProfiles(version: string, log: (m: string) => void = () => {}): Promise<Profiles> {
  if (loaded?.version !== version) {
    const profiles = fetchProfiles(version, log);
    loaded = { version, profiles };
    profiles.catch(() => { loaded = undefined; });
  }
  return loaded!.profiles.then((p) => {
    if (p.missing.length) refresh(version, log);
    p.setUser(user = readUserPresets(user));
    return p;
  });
}
let refreshing: Promise<void> | undefined, failed: { at: number; why: string } | undefined;
/** What to tell about brands that aren't there yet; undefined when all are. */
export const news = (p: Profiles) => p.missing.length ? `${p.missing.join(", ")}: ${failed && !refreshing ? `these brands couldn't be downloaded (${failed.why}). Tried again every 10 minutes.` : "these brands are being downloaded. They appear in the list when that is done."}` : undefined;
/** Fetches presets that were saved before some brands were added. The old ones work until it is done, and stay if it fails. */
function refresh(version: string, log: (m: string) => void) {
  if (refreshing || failed && Date.now() - failed.at < 600_000) return;
  refreshing = fetchProfiles(version, log, true).then((p) => { failed = undefined; if (loaded?.version === version) loaded = { version, profiles: Promise.resolve(p) }; }, (e: Error) => { failed = { at: Date.now(), why: e.message }; log(`Could not refresh the presets: ${e.message}`); }).finally(() => { refreshing = undefined; });
}
let user: UserPresets | undefined;

async function fetchProfiles(version: string, log: (m: string) => void, whole = false): Promise<Profiles> {
  if (!/^\d+\.\d+\.\d+(-[a-z0-9]+)?$/.test(version)) throw new Error(`Unexpected OrcaSlicer version "${version}"`);
  const dir = join(dataDir(), "profiles");
  const packed = join(dir, `${version}-${VENDORS.join("-")}.json`);
  if (existsSync(packed)) return new Profiles(JSON.parse(readFileSync(packed, "utf8")));
  mkdirSync(dir, { recursive: true });
  // Presets saved for fewer brands are good enough to start with. `loadProfiles` gets the rest.
  const older = whole ? undefined : readdirSync(dir).filter((f) => f.startsWith(`${version}-BBL`) && f.endsWith(".json")).sort((a, b) => b.length - a.length)[0];
  if (older) try { const p = new Profiles(JSON.parse(readFileSync(join(dir, older), "utf8"))); if (p.printers().length) return p; } catch { /* damaged, so fetched again */ }
  // What is left of a download that was stopped halfway, unless that program is still at it.
  for (const f of readdirSync(dir)) { const pid = Number(/^\.tmp-(\d+)$/.exec(f)?.[1]); if (pid && pid !== process.pid) try { process.kill(pid, 0); } catch { rmSync(join(dir, f), { recursive: true, force: true }); } }
  const work = join(dir, `.tmp-${process.pid}`);
  mkdirSync(work, { recursive: true });
  try {
    let source = process.env.SLICEBRIDGE_PROFILES;
    if (!source) {
      const url = `https://codeload.github.com/OrcaSlicer/OrcaSlicer/tar.gz/refs/tags/v${version}`;
      log(`Downloading official presets for OrcaSlicer ${version} (about 130 MB, once)`);
      const res = await fetch(url);
      if (!res.ok || !res.body) throw new Error(`Downloading presets failed: HTTP ${res.status} from ${url}`);
      const tgz = join(work, "src.tgz");
      await pipeline(Readable.fromWeb(res.body as never), createWriteStream(tgz));
      const wanted = new RegExp(`^[^/]+/resources/profiles/(${[LIBRARY, ...VENDORS].join("|")})/.*\\.json$`);
      await tar.x({ file: tgz, cwd: work, strip: 3, filter: (p) => wanted.test(p) });
      source = work;
    }
    const store = readProfileDir(source);
    if (!Object.keys(store.BBL.machine).length) throw new Error(`No presets found for OrcaSlicer ${version}`);
    const tmp = `${packed}.${process.pid}`;
    writeFileSync(tmp, JSON.stringify(store));
    renameSync(tmp, packed);
    return new Profiles(store);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
