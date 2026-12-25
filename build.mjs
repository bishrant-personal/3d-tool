import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
mkdirSync("dist", { recursive: true });
// The app bridge logs every message, and the browser keeps what was logged: each model and toolpath would stay in memory, twice.
const QUIET = { pure: ["console.debug"] };
// The Play tab's sums run in a worker made from this text, because the panel is one file.
const worker = await build({ entryPoints: ["src/play-worker.ts"], bundle: true, minify: true, format: "iife", target: "es2022", write: false, metafile: true, legalComments: "none" });
const ui = await build({ entryPoints: ["ui/panel.ts"], bundle: true, define: { PLAY_WORKER: JSON.stringify(worker.outputFiles[0].text) }, minify: true, format: "esm", target: "es2022", write: false, metafile: true, legalComments: "none", ...QUIET });
const js = ui.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
const panel = readFileSync("ui/panel.html", "utf8").replace("/*PANEL*/", () => js), mark = createHash("sha256").update(panel).digest("hex").slice(0, 16);
writeFileSync("dist/panel.html", panel);
// The wait screen, shared by the page on this computer and the hosted one.
const WAIT = `#wait{--bg:#f1f4f5;--ink:#152025;--dim:#566870;--tint:#0a6a71;--warm:#a94c06;position:fixed;inset:0;display:grid;place-items:center;overflow:hidden;background:var(--bg);color:var(--tint)}@media(prefers-color-scheme:dark){#wait{--bg:#12181b;--ink:#e8eef0;--dim:#9cadb5;--tint:#52bec5;--warm:#f2a75f}}#wait canvas{position:absolute;inset:0;width:100%;height:100%}.glow{position:absolute;left:50%;top:50%;width:min(130vmax,1700px);aspect-ratio:1;margin:0;translate:-50% -50%;background:radial-gradient(closest-side,color-mix(in oklab,var(--tint) 26%,transparent),color-mix(in oklab,var(--tint) 9%,transparent) 45%,transparent);animation:glow 3.3s ease-in-out infinite alternate}@keyframes glow{from{opacity:.55;scale:.92}to{opacity:1;scale:1.04}}.halo{position:relative;display:grid;gap:6px;justify-items:center;text-align:center;max-width:min(420px,80vw);padding:64px 88px;}.halo strong{font-size:18px;font-weight:600;line-height:1.4;color:var(--ink)}.halo span{font-size:13px;color:var(--dim);font-variant-numeric:tabular-nums}.over .glow{animation:none}@media(prefers-reduced-motion:reduce){.glow{animation:none}}.halo[hidden]{display:none}.setup{position:relative;box-sizing:border-box;width:min(440px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;padding:28px;border:1px solid color-mix(in srgb,var(--dim) 35%,transparent);border-radius:14px;background:var(--bg);color:var(--ink);font-size:14px;line-height:1.5;box-shadow:0 18px 50px #0003}.setup h1{margin:0 0 6px;font-size:20px;line-height:1.3}.setup p{margin:0;color:var(--dim)}.get{display:block;margin:20px 0 8px;padding:11px 16px;border-radius:8px;background:var(--tint);color:var(--bg);font-weight:600;font-size:15px;text-align:center;text-decoration:none}.get:hover{filter:brightness(1.08)}.get:focus-visible{outline:2px solid var(--tint);outline-offset:2px}.setup small{display:block;text-align:center;color:var(--dim);font-size:12.5px}.setup ol{margin:20px 0;padding-left:20px;display:grid;gap:6px;overflow-wrap:anywhere}.setup .state{padding-top:16px;border-top:1px solid color-mix(in srgb,var(--dim) 30%,transparent);font-size:13px}`;
const local = await build({ entryPoints: ["ui/local.ts"], bundle: true, minify: true, format: "esm", target: "es2022", write: false, metafile: true, legalComments: "none", ...QUIET });
writeFileSync("dist/local.html", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>3D Tool</title><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;font:15px system-ui;color-scheme:light dark}${WAIT}iframe{display:block;width:100%;height:100vh;border:0}</style><body><div id="wait"></div><script type="module">${local.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}</script></body></html>`);
const hosted = await build({ entryPoints: ["ui/hosted.ts"], bundle: true, minify: true, format: "esm", target: "es2022", write: false, metafile: true, legalComments: "none", ...QUIET });
writeFileSync("dist/hosted.html", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>3D Tool</title><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;font:15px system-ui;color-scheme:light dark}${WAIT}#ending{position:fixed;left:50%;top:76px;transform:translateX(-50%);max-width:min(520px,90vw);box-sizing:border-box;margin:0;padding:9px 14px;border-radius:9px;background:#1f2a30;color:#fff;font-size:13px}#ending[hidden]{display:none}iframe{display:block;width:100%;height:100vh;border:0}</style><body data-panel="${mark}"><div id="wait"></div><script type="module">${hosted.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}</script></body></html>`);
const server = await build({ entryPoints: ["src/server.ts", "src/cut-worker.ts", "src/land-worker.ts"], bundle: true, metafile: true, platform: "node", format: "esm", target: "node22", outdir: "dist",
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' } });
chmodSync("dist/server.js", 0o755);
// The STEP converter is LGPL, so it ships as separate files that anyone can replace.
mkdirSync("dist/occt", { recursive: true });
for (const [from, to] of [["occt-import-js.js", "occt-import-js.cjs"], ["occt-import-js.wasm"], ["license.occt-import-js.txt"], ["license.occt.txt"]]) copyFileSync(`node_modules/occt-import-js/dist/${from}`, `dist/occt/${to ?? from}`);

// The geometry library loads its own .wasm from beside it.
mkdirSync("dist/manifold", { recursive: true });
for (const f of ["manifold.js", "manifold.wasm", "LICENSE"]) copyFileSync(`node_modules/manifold-3d/${f}`, `dist/manifold/${f}`);

// Bundled libraries keep their licence texts.
const packages = new Set([ui, local, hosted, server].flatMap((r) => Object.keys(r.metafile.inputs)).map((f) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean));
const notices = [...packages].sort().map((dir) => {
  const { name, version, license } = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  const file = existsSync(dir) && readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  return `${name} ${version} (${license})\n\n${file ? readFileSync(`${dir}/${file}`, "utf8").trim() : "No licence file in the package."}`;
});
writeFileSync("dist/THIRD_PARTY_LICENSES.txt", notices.join(`\n\n${"-".repeat(72)}\n\n`) + "\n");
