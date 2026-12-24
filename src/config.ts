import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const dataDir = () => process.env.SLICEBRIDGE_HOME ?? join(homedir(), ".slicebridge");

export type PrinterConfig = {
  id: string;
  /** Exact OrcaSlicer printer preset, e.g. "Bambu Lab P1S 0.4 nozzle". A job is only sent to a printer with the same preset. */
  preset: string;
  connection: "prusalink" | "bambu-connect" | "bambu-lan";
  host?: string;
  username?: string;
  /** PrusaLink password or Bambu LAN access code. Never returned by a tool. */
  secret?: string;
  serial?: string;
  /** SHA-256 of the printer's TLS certificate, recorded when the person adds the printer. */
  certFingerprint?: string;
  averageWatts?: number;
};

export type CostConfig = {
  currency: string;
  electricityPerKwh: number;
  averageWatts: number;
  machinePerHour: number;
  labourPerHour: number;
  labourMinutes: number;
  failurePercent: number;
  markupPercent: number;
  /** Price per kg by filament preset name; overrides the price in the profile. */
  filamentPerKg: Record<string, number>;
};

export type Config = { printers: PrinterConfig[]; costs: CostConfig };

export const defaultCosts: CostConfig = {
  currency: "USD", electricityPerKwh: 0.17, averageWatts: 120, machinePerHour: 0,
  labourPerHour: 0, labourMinutes: 0, failurePercent: 0, markupPercent: 0, filamentPerKg: {},
};

const file = () => join(dataDir(), "config.json");

export function loadConfig(): Config {
  let raw: Partial<Config> = {};
  try {
    raw = JSON.parse(readFileSync(file(), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw new Error(`Could not read ${file()}: ${(e as Error).message}`);
  }
  return { printers: raw.printers ?? [], costs: { ...defaultCosts, ...raw.costs } };
}

export function saveConfig(c: Config) {
  mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  const tmp = file() + ".tmp";
  writeFileSync(tmp, JSON.stringify(c, null, 2), { mode: 0o600 });
  renameSync(tmp, file());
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
