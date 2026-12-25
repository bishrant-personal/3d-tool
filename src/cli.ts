// `slicebridge <command>`, for setting things up from a terminal. With no command the program is the MCP server.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { loadConfig, type PrinterConfig } from "./config.ts";
import { localPanel } from "./local.ts";
import { orcaVersion, profiles } from "./orca.ts";
import { connect, savePrinter, waysOf } from "./printers.ts";

const home = homedir(), roaming = process.env.APPDATA ?? join(home, "AppData/Roaming");
/** Apps that keep MCP servers in a JSON file under "mcpServers". */
const FILES: Record<string, string> = {
  "claude-desktop": process.platform === "darwin" ? join(home, "Library/Application Support/Claude/claude_desktop_config.json")
    : process.platform === "win32" ? join(roaming, "Claude/claude_desktop_config.json") : join(home, ".config/Claude/claude_desktop_config.json"),
  cursor: join(home, ".cursor/mcp.json"),
  windsurf: join(home, ".codeium/windsurf/mcp_config.json"),
  gemini: join(home, ".gemini/settings.json"),
};
const quote = (s: string) => /^[\w./:@=-]+$/.test(s) ? s : `"${s.replace(/"/g, '\\"')}"`;
/** Apps with their own command for adding a server. */
const COMMANDS: Record<string, (command: string, args: string[]) => string> = {
  "claude-code": (c, a) => `claude mcp add --scope user slicebridge -- ${[c, ...a].map(quote).join(" ")}`,
  codex: (c, a) => `codex mcp add slicebridge -- ${[c, ...a].map(quote).join(" ")}`,
  vscode: (c, a) => `code --add-mcp ${quote(JSON.stringify({ name: "slicebridge", command: c, args: a }))}`,
};

/** Adds SliceBridge to an app's settings, leaving everything else in them alone. */
export function addToFile(file: string, command: string, args: string[]) {
  let settings: Record<string, any> = {};
  if (existsSync(file)) {
    const old = readFileSync(file, "utf8");
    try { settings = old.trim() ? JSON.parse(old) : {}; } catch { throw new Error(`${file} isn't plain JSON, so it was left alone. Add this under "mcpServers" yourself:\n"slicebridge": ${JSON.stringify({ command, args })}`); }
    copyFileSync(file, `${file}.before-slicebridge`);
  }
  settings.mcpServers = { ...settings.mcpServers, slicebridge: { ...settings.mcpServers?.slicebridge, command, args } };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(settings, null, 2) + "\n");
}

function setup(app = "") {
  const command = process.execPath, args = [join(import.meta.dirname, "server.js")];
  if (FILES[app]) { addToFile(FILES[app], command, args); console.log(`Added to ${FILES[app]}. Restart the app to use it.`); }
  else if (COMMANDS[app]) console.log(`Run this:\n${COMMANDS[app](command, args)}`);
  else console.log(`Say which app: slicebridge setup ${[...Object.keys(FILES), ...Object.keys(COMMANDS)].join(" | ")}\n\nAny other app that runs local MCP servers needs these:\n${JSON.stringify({ mcpServers: { slicebridge: { command, args } } }, null, 2)}`);
}

/** Reads a line without showing it. */
function hidden(label: string): Promise<string> {
  process.stdout.write(label);
  process.stdin.setRawMode(true).setEncoding("utf8").resume();
  return new Promise((resolve, reject) => {
    let s = "";
    const done = () => { process.stdin.off("data", onData); process.stdin.setRawMode(false).pause(); process.stdout.write("\n"); };
    const onData = (d: string) => {
      for (const c of d) {
        if (c === "\r" || c === "\n") { done(); return resolve(s); }
        if (c === "\u0003") { done(); return reject(new Error("Cancelled")); }
        if (c === "\u007f" || c === "\b") s = s.slice(0, -1); else s += c;
      }
    };
    process.stdin.on("data", onData);
  });
}

async function addPrinter() {
  if (!process.stdin.isTTY) throw new Error("Run this in a terminal, so the password can be typed without showing it");
  const ask = async (label: string) => { const rl = createInterface({ input: process.stdin, output: process.stdout }); try { return (await rl.question(label)).trim(); } finally { rl.close(); } };
  const pr = await profiles(), words = (await ask("Printer model and nozzle, e.g. P1S 0.4: ")).toLowerCase().split(/\s+/);
  const found = pr.printers().map((p) => p.name).filter((n) => words.every((w) => n.toLowerCase().includes(w)));
  if (!found.length) throw new Error("No preset matches that");
  found.forEach((n, i) => console.log(`  ${i + 1}. ${n}`));
  const preset = found.length === 1 ? found[0] : found[Number(await ask("Number: ")) - 1];
  if (!preset) throw new Error("That number isn't in the list");
  const id = await ask("A short name for it: ");
  const ways = await waysOf(preset);
  let connection: PrinterConfig["connection"] = ways[0];
  if (ways[1] !== "bambu-lan") connection = ways[Number(await ask(`${ways.map((w, i) => `${i + 1}. ${w}`).join("\n")}\nNumber: `)) - 1] ?? ways[0];
  else connection = /^2/.test(await ask("1. Bambu Connect: you press print in Bambu's app\n2. LAN Developer Mode: direct control, not supported by Bambu Lab\nNumber: ")) ? "bambu-lan" : "bambu-connect";
  const p: PrinterConfig = { id, preset, connection };
  if (connection !== "bambu-connect") {
    p.host = await ask("Address, e.g. 192.168.1.20: ");
    if (connection === "bambu-lan") p.serial = await ask("Serial number: ");
    if (connection !== "sdcp") p.secret = await hidden({ prusalink: "PrusaLink password (not shown): ", "bambu-lan": "Access code (not shown): ", octoprint: "API key (not shown): ", moonraker: "API key, if it has one (not shown): ", sdcp: "" }[connection]);
  }
  await savePrinter(p);
  console.log(`Saved ${id}.`);
}

async function doctor() {
  let bad = false;
  const check = async (label: string, run: () => Promise<string>) => { try { console.log(`ok    ${label}: ${await run()}`); } catch (e) { bad = true; console.log(`FAIL  ${label}: ${(e as Error).message}`); } };
  await check("OrcaSlicer", orcaVersion);
  await check("Presets", async () => `${(await profiles()).printers().length} printers`);
  for (const p of loadConfig().printers) await check(p.id, async () => p.connection === "bambu-connect" ? "opens in Bambu Connect" : (await connect(p).status()).state);
  if (bad) process.exitCode = 1;
}

export async function cli([command, ...rest]: string[]) {
  try {
    if (command === "setup") setup(rest[0]);
    else if (command === "add-printer") await addPrinter();
    else if (command === "doctor") await doctor();
    else if (command === "ui") await localPanel(rest[0]);
    else {
      console.log("slicebridge                 run as an MCP server (AI apps do this)\nslicebridge ui [model]      open the panel in your browser, without an AI app\nslicebridge setup <app>     add it to an AI app\nslicebridge add-printer     add a printer\nslicebridge doctor          check the slicer, presets and printers");
      if (command !== "help" && command !== "--help") process.exitCode = 1;
    }
  } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
}
