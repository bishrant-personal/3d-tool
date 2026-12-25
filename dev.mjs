// `npm run dev`: the panel on a fixed address. It rebuilds when a source file changes, and open tabs reload themselves.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { watch } from "node:fs";
const env = { ...process.env, SLICEBRIDGE_PORT: process.env.SLICEBRIDGE_PORT ?? "8147", SLICEBRIDGE_TOKEN: process.env.SLICEBRIDGE_TOKEN ?? randomBytes(24).toString("hex") };
let server, timer, leaving = false;
function restart() {
  const b = spawnSync(process.execPath, ["build.mjs"], { encoding: "utf8" });
  if (b.status) return console.error(b.stderr, "\nStill serving the last version that built.");
  const go = () => { leaving = false; server = spawn(process.execPath, ["dist/server.js", "ui"], { env: { ...env, SLICEBRIDGE_DEV: Date.now().toString(36), ...(server ? { SLICEBRIDGE_OPEN: "false" } : {}) }, stdio: "inherit" }); };
  // One server at a time: while the old one is leaving, the start that follows takes the newest build anyway.
  if (leaving) return;
  if (server && server.exitCode === null && server.signalCode === null) { leaving = true; server.once("exit", go); server.kill(); } else go();
}
for (const dir of ["ui", "src"]) watch(dir, { recursive: true }, () => { clearTimeout(timer); timer = setTimeout(restart, 600); });
process.on("SIGINT", () => { server?.kill(); process.exit(0); });
restart();
