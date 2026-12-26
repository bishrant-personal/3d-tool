// node scripts/models/sheet.mjs <out.png> <id> [part ...]: a contact sheet of a model in its own colours. The finished object from four sides, and the parts the way they print.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { READY } from "./kit.mjs";
import { loadMesh, viewOf } from "../../src/mesh.ts";
import { dressOf, paintWhole, tones } from "../../src/palette.ts";
const [out, id, ...only] = process.argv.slice(2), leaf = JSON.parse(readFileSync(join(READY, `${id}.json`), "utf8"));
const files = (only.length ? only.map((f) => `${id}-${f}.stl`) : leaf.parts.map((p) => p.file)).slice(0, 8), whole = join(READY, "../whole", `${id}.stl`), tiles = [];
const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64"), GREY = "#8C9196";
const add = async (path, painted, views, name) => {
  const v = viewOf(await loadMesh(path)), at = Float32Array.from(v.positions); for (let i = 0; i < at.length; i++) at[i] -= v.min[i % 3];
  let colors = [GREY], of = new Uint8Array(at.length / 9);
  if (painted) { const p = paintWhole(path, at, v.counts, (f) => dressOf(`${f}.stl`)?.looks.map((l) => l.color) ?? /\(([a-z ]+)\)/.exec(leaf.parts.find((x) => x.file === `${f}.stl`)?.name ?? "")?.[1]?.split().map((w) => ({ orange: "#EE7B22", red: "#C8312E", white: "#F7F7F4", black: "#151617" })[w] ?? GREY)); if (p) ({ colors, of } = p); }
  else { const d = dressOf(path), said = /\(([a-z ]+)\)/.exec(leaf.parts.find((x) => path.endsWith(x.file))?.name ?? "")?.[1]; colors = d ? d.looks.map((l) => l.color) : [{ orange: "#EE7B22", red: "#C8312E", white: "#F7F7F4", black: "#151617" }[said] ?? GREY]; of = tones(d, at, v.counts); }
  for (const d of views) tiles.push({ name, at: b64(at), of: b64(of), colors, d });
};
if (existsSync(whole)) await add(whole, true, [[-0.65, -1, 0.55], [0, -1, 0.05], [0.8, 0.8, 0.5], [-0.5, -0.8, -0.7]], leaf.name);
for (const f of files) await add(join(READY, f), false, files.length > 3 ? [[-0.6, -1, 0.7]] : [[-0.6, -1, 0.7], [0.6, -0.8, -0.8]], f);
const code = `import * as THREE from "three"; window.draw = (list) => { const W = 480, H = 380, cols = 4, rows = Math.ceil(list.length / cols), r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W * cols, H * rows); document.body.append(r.domElement); r.setScissorTest(true);
 const un = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
 list.forEach((t, i) => { const s = new THREE.Scene(); s.background = new THREE.Color("#dcd9d3"); s.add(new THREE.HemisphereLight("#fff", "#9a9188", 1.7)); const k = new THREE.DirectionalLight("#fff", 2.6);
  const at = new Float32Array(un(t.at).buffer), of = un(t.of), g = new THREE.BufferGeometry(), c = new Float32Array(at.length), C = t.colors.map((x) => new THREE.Color(x || "#8C9196")); for (let n = 0; n < of.length; n++) for (let j = 0; j < 3; j++) C[of[n]].toArray(c, n * 9 + j * 3);
  g.setAttribute("position", new THREE.BufferAttribute(at, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62 })); s.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(g, 32), new THREE.LineBasicMaterial({ color: "#000", transparent: true, opacity: .28 })));
  const d = new THREE.Vector3(...t.d).normalize(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 2000); cam.up.set(0, 0, 1); const b = new THREE.Box3().setFromObject(m), mid = b.getCenter(new THREE.Vector3()); cam.position.copy(mid).addScaledVector(d, 500); cam.lookAt(mid); cam.updateMatrixWorld(); k.position.copy(d).multiplyScalar(2).add(new THREE.Vector3(-1.2, .3, 1.2)); s.add(k);
  let x = 0, y = 0; const v = new THREE.Vector3(); for (let n = 0; n < at.length; n += 3) { v.set(at[n], at[n + 1], at[n + 2]).applyMatrix4(cam.matrixWorldInverse); x = Math.max(x, Math.abs(v.x)); y = Math.max(y, Math.abs(v.y)); }
  const h = Math.max(y, x * H / W) * 1.08; cam.left = -h * W / H; cam.right = h * W / H; cam.top = h; cam.bottom = -h; cam.updateProjectionMatrix(); const px = i % cols * W, py = (rows - 1 - Math.floor(i / cols)) * H; r.setViewport(px, py, W, H); r.setScissor(px, py, W, H); r.render(s, cam);
  const l = document.createElement("div"); l.textContent = t.name; l.style.cssText = "position:absolute;font:13px sans-serif;color:#333;left:" + (px + 8) + "px;top:" + (Math.floor(i / cols) * H + 6) + "px"; document.body.append(l); }); };`;
const js = (await build({ stdin: { contents: code, resolveDir: process.cwd() }, bundle: true, write: false, format: "iife" })).outputFiles[0].text;
const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch()), page = await browser.newPage({ viewport: { width: 1920, height: 380 * Math.ceil(tiles.length / 4) } });
await page.setContent("<body style='margin:0;position:relative'>"); await page.addScriptTag({ content: js }); await page.evaluate((l) => window.draw(l), tiles); await page.screenshot({ path: out }); await browser.close(); console.log(out);
