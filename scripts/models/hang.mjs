// Looks for places that would print in the air: node scripts/models/hang.mjs <id>... Every layer is laid on the one below, grown by what a layer can stand out (45 degrees). What is left over and wide hangs; a bridge that ends on both sides is told apart from an island and a shelf.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CrossSection, Manifold, Mesh } from "./kit.mjs";

const dir = join(import.meta.dirname, "..", "..", "models", "ready"), LAYER = 0.2;
function read(f) {
  const b = readFileSync(join(dir, f)), n = b.readUInt32LE(80), at = new Map(), v = [], t = [];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const o = 84 + i * 50 + 12 + k * 12, key = b.toString("latin1", o, o + 12); let j = at.get(key); if (j === undefined) { j = v.length / 3; at.set(key, j); v.push(b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8)); } t.push(j); }
  return new Manifold(new Mesh({ numProp: 3, vertProperties: Float32Array.from(v), triVerts: Uint32Array.from(t) }));
}
let bad = 0;
for (const id of process.argv.slice(2)) for (const f of readdirSync(dir).filter((x) => x.endsWith(".stl") && (x === `${id}.stl` || x.startsWith(`${id}-`)))) {
  const m = read(f), top = m.boundingBox().max[2], found = []; let below = m.slice(0.1);
  for (let z = 0.1 + LAYER; z < top; z += LAYER) {
    const now = m.slice(z);
    for (const c of now.subtract(below.offset(LAYER * 1.35 + 0.05, "Round", 2, 24)).decompose()) {
      if (c.area() < 0.4) continue; const b = c.bounds(), size = [b.max[0] - b.min[0], b.max[1] - b.min[1]], thin = c.offset(-0.3, "Miter", 2).isEmpty(); if (thin) continue;
      const whole = now.decompose().find((q) => q.intersect(c).area() > 0.1), island = !whole || whole.intersect(below).area() < 0.05;
      // How far the middle of it is from what holds it.
      let far = 0; for (const d of [1, 1.5, 2, 3, 4, 6, 8, 12]) if (!c.subtract(below.offset(d, "Round", 2, 24)).isEmpty()) far = d;
      const ends = below.offset(0.4, "Round", 2, 24).intersect(c.offset(0.3, "Miter", 2)).decompose().filter((q) => q.area() > 0.02).length;
      if (island) found.push(`ISLAND at z ${z.toFixed(1)}, ${size.map((s) => s.toFixed(1)).join(" x ")} near ${b.min.map((s) => s.toFixed(0))}`); else if (far >= 1.5) found.push(`${ends > 1 || c.toPolygons().length > 1 ? "bridge or roof" : "shelf"} at z ${z.toFixed(1)}, ${size.map((s) => s.toFixed(1)).join(" x ")}, more than ${far} mm out, near ${b.min.map((s) => s.toFixed(0))}`);
    }
    below = now;
  }
  bad += found.filter((x) => x.startsWith("ISLAND")).length; console.log(`${f}: ${found.length ? found.slice(0, 5).join("; ") + (found.length > 5 ? `; and ${found.length - 5} more` : "") : "nothing hangs"}`);
}
process.exitCode = bad ? 1 : 0;
