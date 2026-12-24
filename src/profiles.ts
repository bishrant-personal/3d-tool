// Official printer, process and filament presets, read from the OrcaSlicer release that does the slicing.
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import * as tar from "tar";
import { evaluate } from "./condition.ts";
import { dataDir } from "./config.ts";
import { readUserPresets, type UserPresets } from "./user-presets.ts";

export type Kind = "machine" | "process" | "filament";
export type Preset = Record<string, unknown> & { name: string };
type Raw = Record<string, unknown>;
type Store = Record<string, Record<Kind, Record<string, Raw>>>;

const LIBRARY = "OrcaFilamentLibrary";
export const VENDORS = ["BBL", "Prusa"] as const;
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

export class Profiles {
  store: Store;
  private cache = new Map<string, Preset>();
  private lists = new Map<string, string[]>();
  private user: UserPresets = { stamp: "", presets: { machine: {}, process: {}, filament: {} } };
  constructor(store: Store) { this.store = store; }

  /** Picks up presets the person has saved or changed in the OrcaSlicer app. */
  setUser(u: UserPresets) {
    if (u === this.user) return;
    this.user = u;
    this.cache.clear();
    this.lists.clear();
  }

  /** The official preset that one of the person's own is based on; undefined if it isn't based on one we have. */
  private officialParent(kind: Kind, name: string): { name: string; vendor: string } | undefined {
    for (let n: string | undefined = name, i = 0; n && i < 20; i++) {
      const own: Raw | undefined = this.user.presets[kind][n];
      if (!own) {
        const vendor = [...VENDORS, LIBRARY].find((v) => this.store[v]?.[kind][n!]);
        return vendor ? { name: n, vendor } : undefined;
      }
      n = own.inherits as string | undefined;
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
  /** Names a printer goes by in compatibility lists. */
  systemPrinter = (printer: string) => this.officialParent("machine", printer)?.name ?? printer;

  private raw(vendor: string, kind: Kind, name: string): { raw: Raw; vendor: string } {
    const own = this.user.presets[kind][name];
    if (own) return { raw: own, vendor: this.officialParent(kind, name)?.vendor ?? vendor };
    for (const v of [vendor, LIBRARY]) {
      const raw = this.store[v]?.[kind][name];
      if (raw) return { raw, vendor: v };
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
    const preset = { ...out, name } as Preset;
    this.cache.set(id, preset);
    return preset;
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

  printers() {
    const own = Object.keys(this.user.presets.machine).flatMap((name) => { const o = this.officialParent("machine", name); return o && o.vendor !== LIBRARY ? [{ name, vendor: o.vendor }] : []; });
    const official = VENDORS.flatMap((vendor) => Object.entries(this.store[vendor]?.machine ?? {}).filter(([, r]) => r.type === "machine" && r.instantiation === "true").map(([name]) => ({ name, vendor })));
    return [...own, ...official]
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  }

  /** Process or filament presets that declare themselves compatible with a printer, specific ones first. */
  compatible(printer: string, kind: "process" | "filament"): string[] {
    const id = `${kind}/${printer}`;
    const hit = this.lists.get(id);
    if (hit) return hit;
    const vendor = this.vendorOf(printer);
    const machine = { ...this.resolve(vendor, "machine", printer), num_extruders: 1 };
    const known = this.systemPrinter(printer);
    const own: string[] = [], generic: string[] = [];
    for (const v of [vendor, LIBRARY]) {
      for (const [name, raw] of Object.entries(this.store[v]?.[kind] ?? {})) {
        if (raw.instantiation !== "true") continue;
        const preset = this.resolve(v, kind, name);
        const list = (preset.compatible_printers ?? []) as string[];
        const condition = first(preset.compatible_printers_condition);
        // As in OrcaSlicer, a condition only counts when no printers are listed.
        if (list.length ? list.includes(known) || list.includes(printer) : condition && evaluate(condition, machine)) own.push(name);
        else if (!list.length && !condition) generic.push(name);
      }
    }
    const mine = Object.keys(this.user.presets[kind]).filter((name) => {
      if (!this.officialParent(kind, name)) return false;
      const preset = this.resolve(vendor, kind, name), list = (preset.compatible_printers ?? []) as string[], condition = first(preset.compatible_printers_condition);
      return list.length ? list.includes(known) || list.includes(printer) : !condition || evaluate(condition, machine);
    });
    const sort = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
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
    const process = processes.includes(wanted) ? wanted : processes.reduce((a, b) => off(b) < off(a) - 1e-9 ? b : a);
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
    return String(m.default_bed_type ?? model?.default_bed_type ?? "Textured PEI Plate");
  }

  /** Every key that any preset of a kind sets: the settings OrcaSlicer knows for it. */
  knownKeys(kind: Kind): Set<string> {
    const keys = new Set<string>();
    for (const v of Object.values(this.store)) for (const raw of Object.values(v[kind])) for (const k of Object.keys(raw)) keys.add(k);
    return keys;
  }
}

export const first = (v: unknown): string => String(Array.isArray(v) ? v[0] : v ?? "");

let loaded: { version: string; profiles: Promise<Profiles> } | undefined;

/** Loads presets for an OrcaSlicer version, downloading them from its official repository the first time. */
export function loadProfiles(version: string, log: (m: string) => void = () => {}): Promise<Profiles> {
  if (loaded?.version !== version) {
    const profiles = fetchProfiles(version, log);
    loaded = { version, profiles };
    profiles.catch(() => { loaded = undefined; });
  }
  return loaded!.profiles.then((p) => { p.setUser(user = readUserPresets(user)); return p; });
}
let user: UserPresets | undefined;

async function fetchProfiles(version: string, log: (m: string) => void): Promise<Profiles> {
  if (!/^\d+\.\d+\.\d+(-[a-z0-9]+)?$/.test(version)) throw new Error(`Unexpected OrcaSlicer version "${version}"`);
  const dir = join(dataDir(), "profiles");
  const packed = join(dir, `${version}.json`);
  if (existsSync(packed)) return new Profiles(JSON.parse(readFileSync(packed, "utf8")));
  mkdirSync(dir, { recursive: true });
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
