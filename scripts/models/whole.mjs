// node scripts/models/whole.mjs <name> <assembled part.stl>...  joins parts that already lie in place into models/whole/<name>.stl, the picture of the finished thing.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Manifold, Mesh, save } from "./kit.mjs";

const [name, ...files] = process.argv.slice(2);
export function read(path) {
  const b = readFileSync(path), n = b.readUInt32LE(80), at = new Map(), v = [], t = [];
  for (let i = 0; i < n * 3; i++) { const o = 84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12, p = [0, 4, 8].map((k) => b.readFloatLE(o + k)), key = p.map((x) => x.toFixed(4)).join(); if (!at.has(key)) { at.set(key, v.length / 3); v.push(...p); } t.push(at.get(key)); }
  const m = new Mesh({ numProp: 3, vertProperties: Float32Array.from(v), triVerts: Uint32Array.from(t) }); m.merge();
  return new Manifold(m);
}
if (name && import.meta.url === pathToFileURL(process.argv[1]).href) save(`../whole/${name}`, Manifold.union(files.map((f) => read(f).simplify(0.06))).simplify(0.05));
