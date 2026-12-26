// Watches a test on the Play tab picture by picture, and measures with manifold-3d what the pieces share. That is another method than the one that keeps them apart.
import { build } from "esbuild";
import Module from "manifold-3d";
import { join } from "node:path";
import { MATTER, finish, type Inside } from "../src/play.ts";
import type { Matter } from "../src/matter.ts";
import { trial, type Ask, type Dropped, type Moved } from "../src/trials.ts";

const wasm = await Module(); wasm.setup();
const code = await build({ stdin: { contents: `export * as THREE from "three"; export { Stage } from "./ui/stage.ts";`, resolveDir: join(import.meta.dirname, "..") }, bundle: true, write: false, format: "esm" });
// The picture asks for a canvas for its ring, and nothing is drawn here.
(globalThis as any).document ??= { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }) };
const { THREE, Stage } = await import(`data:text/javascript;base64,${Buffer.from(code.outputFiles[0].text).toString("base64")}`) as any;

/** A closed solid, and how many edges have no neighbour. */
export function solid(p: ArrayLike<number>) {
  const ids = new Map<string, number>(), at: number[] = [], t: number[] = [];
  for (let i = 0; i < p.length; i += 9) { const f = [0, 3, 6].map((o) => { const k = `${p[i + o]},${p[i + o + 1]},${p[i + o + 2]}`; let q = ids.get(k); if (q === undefined) { ids.set(k, q = at.length / 3); at.push(p[i + o], p[i + o + 1], p[i + o + 2]); } return q; }); if (f[0] !== f[1] && f[1] !== f[2] && f[2] !== f[0]) t.push(...f); }
  const n = at.length / 3, edges = new Map<number, number>(); for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) { const e = t[i + k] * n + t[i + (k + 1) % 3]; edges.set(e, (edges.get(e) ?? 0) + 1); }
  let open = 0; for (const [e, c] of edges) if ((edges.get(e % n * n + Math.floor(e / n)) ?? 0) !== c) open++;
  let m; try { m = new wasm.Manifold(new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(at), triVerts: Uint32Array.from(t) })); } catch { m = undefined; }
  return { m, open };
}
/** How deep an overlap is: the least width of each part of it, looked for across its own faces and in many directions between them. */
export function depth(m: NonNullable<ReturnType<typeof solid>["m"]>) {
  let most = 0;
  for (const c of m.decompose()) {
    const { vertProperties: v, triVerts: t } = c.getMesh(), ways = Array.from({ length: 120 }, (_, i) => { const z = 1 - (i + 0.5) / 120, r = Math.sqrt(1 - z * z), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), z]; }), faces: { n: number[]; l: number }[] = [];
    for (let i = 0; i < t.length; i += 3) { const [a, b, d] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3], u = [0, 1, 2].map((k) => v[b + k] - v[a + k]), w = [0, 1, 2].map((k) => v[d + k] - v[a + k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l > 1e-9) faces.push({ n: n.map((x) => x / l), l }); }
    let least = Infinity; for (const d of [...ways, ...faces.sort((a, b) => b.l - a.l).slice(0, 100).map((f) => f.n)]) { let lo = Infinity, hi = -Infinity; for (let k = 0; k < v.length; k += 3) { const s = v[k] * d[0] + v[k + 1] * d[1] + v[k + 2] * d[2]; lo = Math.min(lo, s); hi = Math.max(hi, s); } least = Math.min(least, hi - lo); }
    most = Math.max(most, least); c.delete();
  }
  return most;
}
export type Seen = { pieces: number; /** mm under the floor */ under: number; deep: number; mm3: number; when: number; open: number; /** pairs that are made into each other in the file */ wed: number; frames: number; /** ms for a picture, usual and slowest */ ms: number; slowest: number; sums: number; rests: boolean; o: any; stage: any };
export function watch(s: { points: Float32Array; counts: number[] }, inner: Inside, ask: Ask, { matter = MATTER.PLA as Matter, speed = 1, each = (_: any, __: boolean) => {} } = {}): Seen {
  const start = performance.now(), o = finish(trial({ ...s, inner, matter }, ask, MATTER)) as any, sums = performance.now() - start, stage = new Stage({ ...s, colors: ["#fff"], at: new THREE.Vector3() }, () => "#f00");
  const out: Seen = { pieces: (o as Dropped).shards?.length ?? (o as Moved).parts ?? 1, under: 0, deep: 0, mm3: 0, when: 0, open: 0, wed: 0, frames: 0, ms: 0, slowest: 0, sums: Math.round(sums), rests: false, o, stage };
  stage.play(o, false); const made = new Map<any, ReturnType<typeof solid>[]>(), wed = new Map<string, number>(), lain = new Map<string, string>(), rel = new THREE.Matrix4();
  for (let q = 0; q < 1500 / speed; q++) {
    const t0 = performance.now(), over = stage.step(speed / 60), took = performance.now() - t0; out.frames++; out.ms += took; out.slowest = Math.max(out.slowest, took); each(stage, over);
    const seen = stage.body.children.filter((x: any) => x.visible), by = stage.look.bend.value;
    for (const x of seen) { const p = x.geometry.getAttribute("position").array, b = x.geometry.getAttribute("bend").array, e = x.matrix.elements; for (let i = 0; i < p.length; i += 3) out.under = Math.max(out.under, -(e[2] * (p[i] + by * b[i]) + e[6] * (p[i + 1] + by * b[i + 1]) + e[10] * (p[i + 2] + by * b[i + 2]) + e[14])); }
    if (seen.length > 1) {
      if (!made.size) seen.forEach((x: any, i: number) => { const p = x.geometry.getAttribute("position").array; let z = 0; const long: number[] = o.shards ? o.shards[i].solids : s.counts.filter((_, j) => o.of[j] === i), all = long.map((n) => solid(p.subarray(z, z += n * 9))); for (const y of all) out.open += y.open; made.set(x, all); });
      for (let i = 0; i < seen.length; i++) for (let j = i + 1; j < seen.length; j++) {
        rel.copy(seen[j].matrix).invert().multiply(seen[i].matrix); let v = 0, d = 0; const id = `${i},${j}`, lay = rel.elements.map((x: number) => x.toFixed(6)).join(); if (lain.get(id) === lay) continue; lain.set(id, lay); // Nothing moved since it was measured.
       
        for (const a of made.get(seen[i])!) { if (!a.m) continue; const moved = a.m.transform(rel.elements), A = moved.boundingBox(); for (const b of made.get(seen[j])!) { if (!b.m) continue; const B = b.m.boundingBox(); if ([0, 1, 2].some((k) => A.min[k] > B.max[k] || B.min[k] > A.max[k])) continue; const c = moved.intersect(b.m), vol = c.volume(); if (vol > 1e-3) { v += vol; const B = c.boundingBox(); if (Math.min(...[0, 1, 2].map((k) => B.max[k] - B.min[k])) > Math.max(d, out.deep)) d = Math.max(d, depth(c)); } c.delete(); } moved.delete(); }
        if (!wed.has(id)) { wed.set(id, v); if (v > 0.5) out.wed++; } if (wed.get(id)! > 0.5) { if (v < 0.01) wed.set(id, 0); continue; }
        out.mm3 = Math.max(out.mm3, v); if (d > out.deep) { out.deep = d; out.when = (q + 1) * speed / 60; }
      }
    }
    if (over) { out.rests = true; break; }
  }
  for (const l of made.values()) for (const x of l) x.m?.delete(); out.ms /= out.frames; return out;
}
