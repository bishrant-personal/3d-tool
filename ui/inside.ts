// The part cut open, as it will be printed: its walls, its solid top and bottom, and the pattern that fills it. Worked out from the settings, before anything is sliced.
import * as THREE from "three";
import { hilbert } from "./pictures.ts";

export type InsideLook = { pattern: string; /** 0 to 1 */ density: number; /** turn of the pattern, in degrees */ angle: number; walls: number; /** widths of lines in mm */ outer: number; inner: number; fill: number; /** mm of solid layers */ top: number; bottom: number; layer: number };
/** How each pattern is worked out in the shader. Those that are missing depend on the shape in ways only the slicer knows. */
const KIND: Record<string, number> = { concentric: 0, hilbertcurve: 0, grid: 1, triangles: 2, "tri-hexagon": 3, cubic: 4, quartercubic: 5, gyroid: 6, tpmsd: 7, honeycomb: 8, "3dhoneycomb": 9, crosshatch: 10, rectilinear: 11, line: 11, zigzag: 11, alignedrectilinear: 12, archimedeanchords: 13, octagramspiral: 14 };
export const canDraw = (pattern: string) => pattern in KIND;
/** The distance after which a pattern repeats, in widths of a line at full density. Measured in OrcaSlicer's own G-code. */
const REPEAT = [1, 2, 3, 3, 3, 4, 2.6, 3, 2, 2.14, 1, 1, 1, 1, 1.15];

/** The outline at a height, as closed lines with the material on their left. `at` has nine numbers for each triangle. */
export function section(at: Float32Array, z: number): number[][] {
  const next = new Map<string, number[][]>(), key = (p: number[]) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)}`;
  for (let i = 0; i < at.length; i += 9) {
    const a = at[i + 2], b = at[i + 5], c = at[i + 8];
    if ((a > z) === (b > z) && (b > z) === (c > z)) continue;
    const p: number[][] = [];
    for (const [u, v] of [[i, i + 3], [i + 3, i + 6], [i + 6, i]]) {
      if (at[u + 2] > z === at[v + 2] > z) continue;
      // Always from the lower end, so that both triangles at an edge find the very same point.
      const [l, h] = at[u + 2] < at[v + 2] ? [u, v] : [v, u], t = (z - at[l + 2]) / (at[h + 2] - at[l + 2]);
      p.push([at[l] + (at[h] - at[l]) * t, at[l + 1] + (at[h + 1] - at[l + 1]) * t]);
    }
    const nx = (at[i + 4] - at[i + 1]) * (c - a) - (b - a) * (at[i + 7] - at[i + 1]), ny = (b - a) * (at[i + 6] - at[i]) - (at[i + 3] - at[i]) * (c - a);
    const [from, to] = (p[1][0] - p[0][0]) * -ny + (p[1][1] - p[0][1]) * nx > 0 ? p : [p[1], p[0]], k = key(from);
    if (k === key(to)) continue;
    const l = next.get(k); if (l) l.push(from, to); else next.set(k, [from, to]);
  }
  const loops: number[][] = [];
  for (const [first, own] of next) while (own.length) {
    const loop: number[] = []; let k = first;
    for (let l: number[][] | undefined; (l = next.get(k))?.length;) { const to = l.pop()!, from = l.pop()!; loop.push(...from); k = key(to); if (k === first) break; }
    if (loop.length > 4) loops.push(loop);
  }
  return loops;
}

export class Inside {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private canvas = document.createElement("canvas");
  private map = new THREE.CanvasTexture(this.canvas);
  constructor(colors: { outer: string; inner: string; fill: string; solid: string }) {
    this.map.flipY = false; this.map.colorSpace = THREE.NoColorSpace; this.map.generateMipmaps = false; this.map.minFilter = THREE.LinearFilter;
    const v = (c: string) => { const k = new THREE.Color(c).convertLinearToSRGB(); return new THREE.Vector3(k.r, k.g, k.b); };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { map: { value: this.map }, lo: { value: new THREE.Vector2() }, size: { value: new THREE.Vector2(1, 1) }, mid: { value: new THREE.Vector2() }, kind: { value: 0 }, rep: { value: 1 }, wide: { value: 0.45 }, high: { value: 0.2 }, turn: { value: 0 }, under: { value: 0 }, cOuter: { value: v(colors.outer) }, cInner: { value: v(colors.inner) }, cFill: { value: v(colors.fill) }, cSolid: { value: v(colors.solid) } },
      vertexShader: "varying vec3 at; void main(){ vec4 p = modelMatrix * vec4(position, 1.); at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
      fragmentShader: `uniform sampler2D map; uniform vec2 lo, size, mid; uniform int kind; uniform float rep, wide, high, turn, under; uniform vec3 cOuter, cInner, cFill, cSolid; varying vec3 at;
        const float PI = 3.14159265;
        float rows(vec2 p, float a, float o){ float u = p.x * cos(a) + p.y * sin(a) - o; return abs(mod(u + rep * .5, rep) - rep * .5); }
        float far(vec3 w){
          float c = cos(turn), s = sin(turn); vec2 p = mat2(c, -s, s, c) * (w.xy - mid); float z = w.z, dx = z * .70710678, T = PI / 3.;
          if (kind == 1) return min(rows(p, 0., 0.), rows(p, PI / 2., 0.));
          if (kind == 2) return min(rows(p, 0., 0.), min(rows(p, T, 0.), rows(p, 2. * T, 0.)));
          if (kind == 3) return min(rows(p, 0., 0.), min(rows(p, T, 0.), rows(p, 2. * T, rep * .5)));
          if (kind == 4) return min(rows(p, 0., dx), min(rows(p, T, -dx), rows(p, 2. * T, dx)));
          if (kind == 5) return min(min(rows(p, 0., dx), rows(p, 0., -dx)), min(rows(p, PI / 2., dx), rows(p, PI / 2., -dx)));
          if (kind == 6 || kind == 7) {
            float k = 2. * PI / rep; vec3 q = vec3(p, z) * k, S = sin(q), C = cos(q); float g; vec3 d;
            if (kind == 6) { g = S.x * C.y + S.y * C.z + S.z * C.x; d = vec3(C.x * C.y - S.z * S.x, C.y * C.z - S.x * S.y, C.z * C.x - S.y * S.z); }
            else { g = S.x * S.y * S.z + S.x * C.y * C.z + C.x * S.y * C.z + C.x * C.y * S.z; d = vec3(C.x * S.y * S.z + C.x * C.y * C.z - S.x * S.y * C.z - S.x * C.y * S.z, S.x * C.y * S.z - S.x * S.y * C.z + C.x * C.y * C.z - C.x * S.y * S.z, S.x * S.y * C.z - S.x * C.y * S.z - C.x * S.y * S.z + C.x * C.y * C.z); }
            return abs(g) / (max(length(d), .35) * k);
          }
          if (kind == 8) {
            vec2 r = vec2(1., 1.7320508) * rep, a = mod(p, r) - r * .5, b = mod(p + r * .5, r) - r * .5; vec2 h = abs(dot(a, a) < dot(b, b) ? a : b);
            return rep * .5 - max(h.x, dot(h, vec2(.5, .8660254)));
          }
          if (kind == 9) {
            vec3 q = vec3(p, z), a = mod(q + rep * .5, rep) - rep * .5, b = mod(q, rep) - rep * .5; if (dot(b, b) < dot(a, a)) { vec3 t = a; a = b; b = t; }
            vec3 h = abs(a); return min(rep * .5 - max(h.x, h.y), (dot(b, b) - dot(a, a)) / (2. * length(b - a)));
          }
          if (kind == 10) {
            // Straight lines one way, then waves that grow until they run the other way.
            float t = mod(z / rep, 2.8), n = t < 1.4 ? 0. : 1.; t -= n * 1.4; float k = t < 1. ? 0. : t < 1.2 ? (t - 1.) * 5. : (1.4 - t) * 5.; if (t > 1.2) n = 1. - n;
            vec2 q = n < .5 ? p : p.yx; float m = mod(q.x / rep, 2.), v = (m < 1. ? m : 2. - m) - .5;
            return abs(mod(q.y - v * rep * k + rep * .5, rep) - rep * .5) / sqrt(1. + k * k);
          }
          if (kind == 11) return rows(p, mod(floor(z / high), 2.) * PI / 2., 0.);
          if (kind == 12) return rows(p, 0., 0.);
          if (kind == 13) { float u = length(p) - rep * atan(p.y, p.x) / (2. * PI); return abs(mod(u + rep * .5, rep) - rep * .5); }
          if (kind == 14) { vec2 h = abs(p); float a = max(h.x, h.y), b = (h.x + h.y) * .70710678, u = min(a, b); return abs(mod(u + rep * .5, rep) - rep * .5); }
          return 1e3;
        }
        /** 0 outside, 1 to be filled, 2 solid, 3 inner wall, 4 outer wall, 5 a line of a flat pattern. */
        int what(vec2 p){ vec4 t = texture2D(map, (p - lo) / size); if (t.a < .5) return 0; if (max(t.r, max(t.g, t.b)) < .5) return 1; if (t.r > .5 && t.g > .5) return 5; return t.b > max(t.r, t.g) ? 4 : t.g > t.r ? 3 : 2; }
        void main(){
          int w = what(at.xy); if (w == 0) discard;
          vec3 c = w == 4 ? cOuter : w == 3 ? cInner : w == 2 ? cSolid : cFill;
          if (w == 2) c *= .9 + .1 * step(wide * .22, abs(mod((at.x + at.y) * .70710678, wide) - wide * .5));
          if (w == 1) {
            vec3 d = normalize(at - cameraPosition), p = at; float side = 0., deep = 0.; bool hit = far(at) < wide * .5;
            // Look down between the lines until something is in the way.
            for (int i = 0; i < 90 && !hit; i++) {
              p += d * .28; deep = at.z - p.z;
              if (p.z < under) { c = cSolid; hit = true; side = .1; break; }
              int q = what(p.xy); if (q == 0 || q > 1) { hit = true; c = q == 5 ? cFill : cInner; side = .3; break; }
              if (far(p) < wide * .5) { hit = true; side = .24; }
              if (deep > 24.) break;
            }
            c *= hit ? (1. - side) * mix(1., .3, clamp(deep / 20., 0., 1.)) * (deep > 0. ? .9 + .1 * step(.3, fract(p.z / high)) : 1.) : .22;
          }
          gl_FragColor = vec4(c, 1.);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }

  /** Draws the cut at a height. The points are in the plate's own mm. */
  cut(at: Float32Array, z: number, o: InsideLook) {
    // Never exactly at a corner of the model.
    const up = z + 0.00137, whole = section(at, up); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, foot = Infinity;
    for (let i = 2; i < at.length; i += 3) if (at[i] < foot) foot = at[i];
    for (const l of whole) for (let i = 0; i < l.length; i += 2) { x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]); }
    this.mesh.visible = whole.length > 0;
    if (!whole.length) return;
    x0 -= 1; y0 -= 1; x1 += 1; y1 += 1;
    const w = x1 - x0, h = y1 - y0, k = Math.min(16, 3072 / Math.max(w, h)), g = this.canvas.getContext("2d")!, wasW = this.canvas.width, wasH = this.canvas.height;
    this.canvas.width = Math.ceil(w * k); this.canvas.height = Math.ceil(h * k);
    if (wasW !== this.canvas.width || wasH !== this.canvas.height) this.map.dispose(); // a texture can't change its size
    const path = (loops: number[][]) => { const p = new Path2D(); for (const l of loops) { p.moveTo(l[0], l[1]); for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]); p.closePath(); } return p; }, area = path(whole);
    g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); g.lineJoin = "round"; g.save(); g.clip(area, "nonzero");
    const all = (c: string) => { g.fillStyle = c; g.fillRect(x0, y0, w, h); }, stroke = (c: string, wide: number) => { if (wide > 0) { g.strokeStyle = c; g.lineWidth = wide; g.stroke(area); } };
    all("#f00");
    const shell = o.walls > 0 ? o.outer + (o.walls - 1) * o.inner : 0, share = Math.min(1, o.density), kind = KIND[o.pattern] ?? -1, rep = REPEAT[Math.max(0, kind)] * (o.fill - o.layer * (1 - Math.PI / 4)) / Math.max(0.01, share);
    if (share < 0.995) {
      g.save();
      if (o.top > 0) g.clip(path(section(at, up + o.top)), "nonzero");
      if (o.bottom > 0) g.clip(path(section(at, up - o.bottom)), "nonzero");
      all("#000");
      if (share > 0 && o.pattern === "concentric") for (let n = Math.min(200, Math.ceil(Math.min(w, h) / 2 / rep)); n >= 0; n--) { stroke("#ff0", 2 * (shell + (n + 1) * rep)); stroke("#000", 2 * (shell + (n + 1) * rep - o.fill)); }
      if (share > 0 && o.pattern === "hilbertcurve") { const n = Math.min(8, Math.max(1, Math.ceil(Math.log2(Math.max(w, h) / rep)))), side = 2 ** n * rep; g.beginPath(); for (const [x, y] of hilbert(n)) g.lineTo((x0 + x1) / 2 + (x - 0.5) * side, (y0 + y1) / 2 + (y - 0.5) * side); g.strokeStyle = "#ff0"; g.lineWidth = o.fill; g.stroke(); }
      g.restore();
    }
    if (o.walls > 0) { stroke("#0f0", 2 * shell); stroke("#00f", 2 * o.outer); }
    g.restore(); g.setTransform(1, 0, 0, 1, 0, 0);
    this.map.needsUpdate = true;
    this.mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, z); this.mesh.scale.set(this.canvas.width / k, this.canvas.height / k, 1);
    this.mesh.position.x = x0 + this.canvas.width / k / 2; this.mesh.position.y = y0 + this.canvas.height / k / 2;
    const u = this.mesh.material.uniforms;
    u.lo.value.set(x0, y0); u.size.value.set(this.canvas.width / k, this.canvas.height / k); u.mid.value.set((x0 + x1) / 2, (y0 + y1) / 2);
    u.kind.value = share > 0 ? Math.max(0, kind) : 0; u.rep.value = rep; u.wide.value = o.fill; u.high.value = o.layer; u.turn.value = (o.angle - (kind === 6 || kind === 7 ? 45 : 0)) * Math.PI / 180; u.under.value = foot + o.bottom;
  }
  drop() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.map.dispose(); }
}
