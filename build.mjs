import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
mkdirSync("dist", { recursive: true });
const ui = await build({ entryPoints: ["ui/panel.ts"], bundle: true, minify: true, format: "esm", target: "es2022", write: false, metafile: true, legalComments: "none" });
const js = ui.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
writeFileSync("dist/panel.html", readFileSync("ui/panel.html", "utf8").replace("/*PANEL*/", () => js));
const local = await build({ entryPoints: ["ui/local.ts"], bundle: true, minify: true, format: "esm", target: "es2022", write: false, metafile: true, legalComments: "none" });
writeFileSync("dist/local.html", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SliceBridge</title><style>html,body{margin:0;height:100%;font:15px system-ui;color-scheme:light dark}iframe{display:block;width:100%;height:100vh;border:0}</style><body>Starting SliceBridge…<script type="module">${local.outputFiles[0].text.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--")}</script></body></html>`);
const server = await build({ entryPoints: ["src/server.ts", "src/cut-worker.ts"], bundle: true, metafile: true, platform: "node", format: "esm", target: "node22", outdir: "dist",
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' } });
chmodSync("dist/server.js", 0o755);
// The STEP converter is LGPL, so it ships as separate files that anyone can replace.
mkdirSync("dist/occt", { recursive: true });
for (const [from, to] of [["occt-import-js.js", "occt-import-js.cjs"], ["occt-import-js.wasm"], ["license.occt-import-js.txt"], ["license.occt.txt"]]) copyFileSync(`node_modules/occt-import-js/dist/${from}`, `dist/occt/${to ?? from}`);

// The geometry library loads its own .wasm from beside it.
mkdirSync("dist/manifold", { recursive: true });
for (const f of ["manifold.js", "manifold.wasm", "LICENSE"]) copyFileSync(`node_modules/manifold-3d/${f}`, `dist/manifold/${f}`);

// Bundled libraries keep their licence texts.
const packages = new Set([ui, local, server].flatMap((r) => Object.keys(r.metafile.inputs)).map((f) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean));
const notices = [...packages].sort().map((dir) => {
  const { name, version, license } = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  const file = existsSync(dir) && readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f));
  return `${name} ${version} (${license})\n\n${file ? readFileSync(`${dir}/${file}`, "utf8").trim() : "No licence file in the package."}`;
});
writeFileSync("dist/THIRD_PARTY_LICENSES.txt", notices.join(`\n\n${"-".repeat(72)}\n\n`) + "\n");
