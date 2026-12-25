// Publishes the hosted version. Run `npm run build` first, and setup.mjs too if anything outside this folder changed.
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
const from = process.env.LIVE_FROM ?? ".."; // or a frozen copy
process.chdir(import.meta.dirname);
mkdirSync("public", { recursive: true });
const page = readFileSync(`${from}/dist/hosted.html`, "utf8"), mark = /data-panel="(\w+)"/.exec(page)[1];
for (const f of readdirSync("public")) if (/^panel-\w+\.html$/.test(f)) rmSync(`public/${f}`);
copyFileSync(`${from}/dist/hosted.html`, "public/index.html");
copyFileSync(`${from}/dist/panel.html`, `public/panel-${mark}.html`);
execSync("vercel deploy --prod --yes", { stdio: "inherit" });
