// node scripts/models/view.mjs <out.png> <a.stl> [b.stl@x,y,z ...]: four shaded views of the parts together, to look at closely.
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright-core";
const [out, ...parts] = process.argv.slice(2), code = `import * as THREE from "three"; import { STLLoader } from "three/addons/loaders/STLLoader.js";
window.draw = (list) => { const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(1600, 1200); document.body.append(r.domElement); r.setScissorTest(true); const s = new THREE.Scene(); s.background = new THREE.Color("#d9d6d0");
 s.add(new THREE.HemisphereLight("#ffffff", "#8a8178", 1.6)); const k = new THREE.DirectionalLight("#fff", 2.4); k.position.set(-1, -1.4, 2); s.add(k); const C = ["#2f6f8f", "#d9a441", "#b5523b", "#6b7f5a", "#7d6b91", "#444b52"];
 const g = new THREE.Group(); list.forEach((x, i) => { const geo = new STLLoader().parse(Uint8Array.from(atob(x.data), (c) => c.charCodeAt(0)).buffer); geo.deleteAttribute('normal'); geo.computeVertexNormals(); const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: C[i % 6], roughness: .6, side: THREE.DoubleSide, flatShading: false })); m.position.set(...x.at); g.add(m); }); s.add(g);
 const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), R = b.getSize(new THREE.Vector3()).length() / 2;
 [[-.7,-1,.5],[0,-1,.04],[1,.5,.3],[-.4,-.7,-.8]].forEach((d, i) => { const cam = new THREE.PerspectiveCamera(30, 4 / 3, 1, 1e4); cam.up.set(0, 0, 1); cam.position.copy(c).addScaledVector(new THREE.Vector3(...d).normalize(), R / Math.sin(Math.PI / 12) * 1.02); cam.lookAt(c); const x = i % 2 * 800, y = i < 2 ? 600 : 0; r.setViewport(x, y, 800, 600); r.setScissor(x, y, 800, 600); r.render(s, cam); }); };`;
const js = (await build({ stdin: { contents: code, resolveDir: process.cwd() }, bundle: true, write: false, format: "iife" })).outputFiles[0].text;
const browser = await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch()), page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
await page.setContent("<body style='margin:0'>"); await page.addScriptTag({ content: js });
await page.evaluate((l) => window.draw(l), parts.map((p) => { const [f, at] = p.split("@"); return { data: readFileSync(f).toString("base64"), at: at ? at.split(",").map(Number) : [0, 0, 0] }; }));
await page.screenshot({ path: out }); await browser.close(); console.log(out);
