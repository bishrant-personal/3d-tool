// What was done on each printer, and what it answered. Kept on this computer, one line of JSON each, without passwords or codes.
import { appendFileSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./config.ts";

export type Entry = { at: string; printer: string; what: string; detail?: string; ok: boolean; /** how long it took */ ms?: number };
const file = () => join(dataDir(), "printer-log.jsonl"), KEEP = 2000;

export function readLog(): Entry[] {
  let text = "";
  try { text = readFileSync(file(), "utf8"); } catch { return []; }
  // A line cut short by a crash is left out.
  return text.split("\n").flatMap((l) => { try { return l ? [JSON.parse(l) as Entry] : []; } catch { return []; } });
}

export const mask = (text: string, secrets: (string | undefined)[]) => secrets.reduce<string>((t, s) => s ? t.replaceAll(s, "•••") : t, text);

/** Never throws: a full disk must not stop a print from being paused. */
export function record(e: Omit<Entry, "at">, secrets: (string | undefined)[] = []) {
  try {
    const detail = e.detail && mask(e.detail, secrets);
    mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
    appendFileSync(file(), JSON.stringify({ at: new Date().toISOString(), ...e, ...(detail ? { detail: detail.slice(0, 500) } : {}) }) + "\n", { mode: 0o600 });
    if (statSync(file()).size < 600_000) return;
    const tmp = `${file()}.${process.pid}.tmp`;
    writeFileSync(tmp, readLog().slice(-KEEP).map((x) => JSON.stringify(x) + "\n").join(""), { mode: 0o600 });
    renameSync(tmp, file());
  } catch { /* nothing to be done */ }
}

export const clearLog = () => rmSync(file(), { force: true });
