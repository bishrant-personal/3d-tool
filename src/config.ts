import { mkdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const dataDir = () => process.env.SLICEBRIDGE_HOME ?? join(homedir(), ".slicebridge");

export type PrinterConfig = {
  id: string;
  /** Exact OrcaSlicer printer preset, e.g. "Bambu Lab P1S 0.4 nozzle". A job is only sent to a printer with the same preset. */
  preset: string;
  connection: "prusalink" | "bambu-connect" | "bambu-lan" | "moonraker" | "octoprint" | "sdcp";
  host?: string;
  username?: string;
  /** PrusaLink password, Bambu LAN access code, or API key. Never returned by a tool. */
  secret?: string;
  /** Serial number, or the number of a resin printer's network board. */
  serial?: string;
  /** SHA-256 of the printer's TLS certificate, recorded when the person adds the printer. */
  certFingerprint?: string;
  averageWatts?: number;
};

export type CostConfig = {
  currency: string;
  electricityPerKwh: number;
  /** Left out, each printer has its own figure. */
  averageWatts?: number;
  machinePerHour: number;
  labourPerHour: number;
  labourMinutes: number;
  /** Left out, both go by the material. */
  failurePercent?: number; wastePercent?: number;
  markupPercent: number;
  /** No quote is lower than this. */
  minimumQuote?: number;
  /** Price per kg by filament preset name; overrides the price in the profile. */
  filamentPerKg: Record<string, number>;
  /** Resin printing. Left out, each has a usual figure for the size of the printer. */
  alcoholPerLitre?: number; /** gloves, towel and filter */ disposablesPerPrint?: number; filmPrice?: number; screenPrice?: number; resinMachinePerHour?: number; resinWatts?: number;
  /** What the panel shows amounts in, when prices are in USD. */
  showIn?: "USD" | "NPR";
  /** The person's own rate, instead of the published one. */
  nprPerUsd?: number;
  /** Prices given in rupees, by field, or "kg " and the preset. They stay as they are when the dollar moves. */
  rupees?: Record<string, number>;
  /** Which defaults the figures were saved with. */
  since?: number;
};

export type Config = { printers: PrinterConfig[]; costs: CostConfig };

/** Starting points, not market figures: Nepal's household tariff of about NRs 11, wear and upkeep of a mid-price printer, and half the cost on top to sell. */
export const defaultCosts: CostConfig = {
  currency: "USD", electricityPerKwh: 0.074, machinePerHour: 0.2, showIn: "NPR", since: 2,
  labourPerHour: 0, labourMinutes: 0, markupPercent: 50, filamentPerKg: {},
};

/** Older versions saved their defaults with everything else. Those give way to the new ones. */
const OLD: Partial<CostConfig> = { electricityPerKwh: 0.17, averageWatts: 120, failurePercent: 15 };
const fresh = (c: Partial<CostConfig> = {}) => c.since ? c : Object.fromEntries(Object.entries(c).filter(([k, v]) => OLD[k as keyof CostConfig] !== v));

const file = () => join(dataDir(), "config.json");

/** The fields that are amounts of money. */
export const MONEY = ["electricityPerKwh", "machinePerHour", "labourPerHour", "minimumQuote", "alcoholPerLitre", "disposablesPerPrint", "filmPrice", "screenPrice", "resinMachinePerHour"] as const;
/** Rupees per dollar: the person's own, or the last one that was fetched. */
export function lastRate(c: Partial<CostConfig>): number {
  if (c.nprPerUsd) return c.nprPerUsd;
  try { return Number(JSON.parse(readFileSync(join(dataDir(), "rate.json"), "utf8")).rate.nprPerUsd) || 0; } catch { return 0; }
}
/** Puts prices that were given in rupees in dollars, at today's rate. */
function atRate(c: CostConfig): CostConfig {
  const rate = c.rupees && lastRate(c);
  if (!rate) return c;
  const out = { ...c, filamentPerKg: { ...c.filamentPerKg } };
  for (const [k, v] of Object.entries(c.rupees!)) if (k.startsWith("kg ")) out.filamentPerKg[k.slice(3)] = v / rate; else if ((MONEY as readonly string[]).includes(k)) out[k as typeof MONEY[number]] = v / rate;
  return out;
}

export function loadConfig(): Config {
  let raw: Partial<Config> = {};
  try {
    raw = JSON.parse(readFileSync(file(), "utf8").replace(/^\uFEFF/, ""));
    if (!raw || typeof raw !== "object" || raw.printers && !Array.isArray(raw.printers)) throw new SyntaxError();
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    // The parser's own message quotes the file, passwords and all.
    if (code !== "ENOENT") throw new Error(`Could not read ${file()}: ${code ?? "it is damaged. Correct it, or delete it and add your printers again"}`);
  }
  return { printers: raw.printers ?? [], costs: atRate({ ...defaultCosts, ...fresh(raw.costs) }) };
}

export function saveConfig(c: Config) {
  mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  replaceFile(file(), JSON.stringify(c, null, 2), 0o600);
}
const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** Writes a file whole or not at all. Another copy of the tool may be reading or writing it just then, which Windows refuses for a moment. */
export function replaceFile(path: string, data: string | Uint8Array, mode?: number) {
  const tmp = `${path}.${process.pid}-${Math.random().toString(36).slice(2, 8)}.tmp`;
  writeFileSync(tmp, data, { mode });
  for (let n = 0; ; n++) try { renameSync(tmp, path); return; } catch (e) {
    if (n > 40 || !/EPERM|EBUSY|EACCES/.test((e as NodeJS.ErrnoException).code ?? "")) { rmSync(tmp, { force: true }); throw e; }
    nap(10 + n);
  }
}
/** Lets one copy of the tool at a time change what is saved. A lock left behind by one that was stopped is ignored after 5 s. */
export function alone<T>(name: string, change: () => T): T {
  const lock = join(dataDir(), `${name}.lock`);
  mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  for (;;) try { mkdirSync(lock); break; } catch (e) {
    if (!/EEXIST|EPERM|EBUSY|EACCES/.test((e as NodeJS.ErrnoException).code ?? "")) throw e;
    let age = 0;
    try { age = Date.now() - statSync(lock).mtimeMs; } catch { /* just gone */ }
    if (age > 5000) try { rmdirSync(lock); } catch { /* another was first */ } else nap(8);
  }
  try { return change(); } finally { try { rmdirSync(lock); } catch { /* already gone */ } }
}
/** Loads the settings, changes them and saves them, with no other copy of the tool in between. */
export function changeConfig(change: (c: Config) => void): Config {
  return alone("config", () => { const c = loadConfig(); change(c); saveConfig(c); return loadConfig(); });
}

export function publicPrinter(p: PrinterConfig) {
  const { secret, certFingerprint, ...rest } = p;
  return { ...rest, hasSecret: !!secret };
}

export function findPrinter(id: string): PrinterConfig {
  const { printers } = loadConfig();
  const p = printers.find((x) => x.id === id);
  if (!p) throw new Error(`No printer "${id}". Configured: ${printers.map((x) => x.id).join(", ") || "none (add one in the panel's Printers tab, or with `slicebridge add-printer`)"}`);
  return p;
}
