// The person's own presets, saved in the OrcaSlicer app.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { Kind } from "./profiles.ts";

export type UserPresets = { stamp: string; presets: Record<Kind, Record<string, Record<string, unknown>>> };

function orcaDir() {
  if (process.env.ORCA_DATA_DIR) return process.env.ORCA_DATA_DIR;
  if (process.platform === "darwin") return join(homedir(), "Library/Application Support/OrcaSlicer");
  if (process.platform === "win32") return join(process.env.APPDATA ?? join(homedir(), "AppData/Roaming"), "OrcaSlicer");
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "OrcaSlicer");
}

export function readUserPresets(previous?: UserPresets): UserPresets {
  const root = join(orcaDir(), "user"), files: [Kind, string][] = [];
  let stamp = "";
  for (const account of existsSync(root) ? readdirSync(root) : []) {
    for (const kind of ["machine", "process", "filament"] as const) {
      const dir = join(root, account, kind);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
        if (!f.endsWith(".json")) continue;
        files.push([kind, join(dir, f)]);
        stamp += `${f}:${statSync(join(dir, f)).mtimeMs};`;
      }
    }
  }
  if (previous?.stamp === stamp) return previous;
  const presets: UserPresets["presets"] = { machine: {}, process: {}, filament: {} };
  for (const [kind, f] of files) {
    try {
      const raw = JSON.parse(readFileSync(f, "utf8"));
      presets[kind][raw.name ?? basename(f, ".json")] = raw;
    } catch { console.error(`Skipped an unreadable preset: ${f}`); }
  }
  return { stamp, presets };
}
