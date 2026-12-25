/** A part while it is being cut: a blade of light goes through each place in turn, and the pieces ease apart behind it. */
import * as THREE from "three";

/** Places along one side. There is one more slab than there are places. */
const MOST = 24, SLABS = MOST + 1;
type Blade = { axis: number; at: number; open: number; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> };

/** Splits triangles at the places, so that each lies in one slab along X, Y and Z and can move with it. */
function divide(shapes: { points: ArrayLike<number>; to: THREE.Matrix4 }[], places: number[][]) {
  const points: number[] = [], slabs: number[] = [], own = [0, 0, 0];
  const put = (poly: number[], axis: number) => {
    if (axis === 3) { for (let i = 3; i + 5 < poly.length; i += 3) { points.push(poly[0], poly[1], poly[2], poly[i], poly[i + 1], poly[i + 2], poly[i + 3], poly[i + 4], poly[i + 5]); slabs.push(...own, ...own, ...own); } return; }
    let rest = poly;
    const all = places[axis];
    for (let k = 0; k < all.length; k++) {
      const at = all[k];
      let low = Infinity, high = -Infinity;
      for (let i = axis; i < rest.length; i += 3) { if (rest[i] < low) low = rest[i]; if (rest[i] > high) high = rest[i]; }
      if (low >= at) continue;
      if (high <= at) { own[axis] = k; return put(rest, axis + 1); }
      const under: number[] = [], over: number[] = [], n = rest.length;
      for (let i = 0; i < n; i += 3) {
        const j = (i + 3) % n, a = rest[i + axis] - at, b = rest[j + axis] - at;
        (a <= 0 ? under : over).push(rest[i], rest[i + 1], rest[i + 2]);
        if (a <= 0 !== b <= 0) { const t = a / (a - b); for (const side of [under, over]) for (let c = 0; c < 3; c++) side.push(c === axis ? at : rest[i + c] + (rest[j + c] - rest[i + c]) * t); }
      }
      own[axis] = k; put(under, axis + 1);
      rest = over;
    }
    own[axis] = all.length; put(rest, axis + 1);
  };
  for (const { points: p, to } of shapes) {
    const e = to.elements;
    for (let i = 0; i + 8 < p.length; i += 9) {
      const tri: number[] = [];
      for (let k = i; k < i + 9; k += 3) for (let c = 0; c < 3; c++) tri.push(e[c] * p[k] + e[c + 4] * p[k + 1] + e[c + 8] * p[k + 2] + e[c + 12]);
      put(tri, 0);
    }
  }
  return { points: new Float32Array(points), slabs: new Uint8Array(slabs) };
}

export class Saw {
  readonly group = new THREE.Group();
  private blades: Blade[];
  private apart = { value: new Float32Array(3 * SLABS) };
  /** The blade at work: which way it faces, where it is, and how far through it has come. */
  private now = { value: new THREE.Vector4(0, 0, 0, 0) };
  private any = { value: 0 };
  private gap: number;
  private seen = 0;
  /** How much of the work is done, from 0 to 1. Not known until the server says so. */
  part?: number;

  constructor(shapes: { points: ArrayLike<number>; to: THREE.Matrix4 }[], box: THREE.Box3, places: number[][], color: THREE.Color, accent: string) {
    places = places.map((p) => [...p].sort((a, b) => a - b).slice(0, MOST));
    const { points, slabs } = divide(shapes, places), g = new THREE.BufferGeometry(), span = box.getSize(new THREE.Vector3()), glow = new THREE.Color(accent), rim = span.length() * 0.035;
    // The light theme's accent is dark, and a dark line doesn't read as light.
    { const h = glow.getHSL({ h: 0, s: 0, l: 0 }); if (h.l < 0.4) glow.setHSL(h.h, h.s * 0.72, 0.42); }
    this.gap = span.length() * 0.035;
    g.setAttribute("position", new THREE.BufferAttribute(points, 3)); g.setAttribute("slab", new THREE.BufferAttribute(slabs, 3));
    g.computeVertexNormals();
    const low = box.min.clone().subScalar(rim), wide = span.clone().addScalar(2 * rim);
    low.z = box.min.z; wide.z = span.z + rim;
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.65, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { apart: this.apart, blade: this.now, anyOpen: this.any, low: { value: low }, wide: { value: wide }, glow: { value: glow }, hair: { value: span.length() * 0.006 } });
      s.vertexShader = s.vertexShader.replace("void main() {", `attribute vec3 slab; uniform float apart[${3 * SLABS}]; varying vec3 vHere;\nvoid main() {`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>\nvHere = position; transformed += vec3(apart[int(slab.x + .5)], apart[${SLABS} + int(slab.y + .5)], apart[${2 * SLABS} + int(slab.z + .5)]);`);
      // The insides seen through a gap get one flat colour, which reads as the cut face.
      s.fragmentShader = s.fragmentShader.replace("void main() {", "uniform vec4 blade; uniform vec3 low, wide, glow; uniform float hair, anyOpen; varying vec3 vHere;\nvoid main() {").replace("#include <opaque_fragment>", `
        if (!gl_FrontFacing) outgoingLight = mix(outgoingLight, glow * .85, anyOpen);
        else if (blade.w > .5) {
          int a = int(blade.x + .5), b = a == 2 ? 0 : 2;
          float off = (vHere[a] - blade.y) / hair, along = (vHere[b] - low[b]) / wide[b], gone = a == 2 ? along : 1. - along, ahead = (gone - blade.z) * 16.;
          outgoingLight = mix(outgoingLight, glow * 1.3, max(step(gone, blade.z) * exp(-off * off), .55 * exp(-ahead * ahead - off * off * .02)));
        }
        #include <opaque_fragment>`);
    };
    const body = new THREE.Mesh(g, m);
    body.frustumCulled = false;
    this.group.add(body);
    this.blades = places.flatMap((all, axis) => all.map((at): Blade => {
      // Upright blades come down from the top, and level ones go across.
      const down = axis === 2 ? 0 : 2, across = 3 - axis - down, corner = (u: number, v: number) => { const p = [0, 0, 0]; p[axis] = at; p[across] = low.getComponent(across) + wide.getComponent(across) * u; p[down] = low.getComponent(down) + wide.getComponent(down) * (axis === 2 ? v : 1 - v); return p; };
      const q = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)].flat(), 3)).setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      q.setIndex([0, 1, 2, 0, 2, 3]);
      const mesh = new THREE.Mesh(q, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { glow: { value: glow }, front: { value: -1 }, shown: { value: 1 } },
        vertexShader: "varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
        fragmentShader: `uniform vec3 glow; uniform float front, shown; varying vec2 vAt;
          void main() {
            vec2 e = min(vAt, 1. - vAt) / fwidth(vAt); float rim = 1. - smoothstep(.6, 2., min(e.x, e.y)), on = step(0., front), d = (vAt.y - front) * 26.;
            float a = mix(.05 + rim * .3, .05 + .2 * step(vAt.y, front) + rim * .6 + .75 * exp(-d * d), on);
            gl_FragColor = vec4(glow * mix(1., 1.25, on), min(1., a) * shown);
            #include <colorspace_fragment>
          }`,
      }));
      mesh.renderOrder = 4;
      this.group.add(mesh);
      return { axis, at, open: 0, mesh };
    }));
  }

  /** Moves on by some seconds. Held still, it goes straight to where the work is. */
  step(seconds: number, still: boolean) {
    const n = this.blades.length, ease = (rate: number) => still ? 1 : 1 - Math.exp(-seconds * rate);
    this.looped += seconds / 2.2;
    let at: number;
    if (this.part === undefined) at = still ? -1 : this.looped % Math.max(1, n); // no word yet: the blade passes over the places, and nothing comes apart
    else { this.seen += (this.part - this.seen) * ease(this.part >= 1 ? 9 : 3); if (this.part - this.seen < 0.002) this.seen = this.part; at = this.seen * n; }
    this.now.value.w = 0;
    this.blades.forEach((b, i) => {
      const done = this.part !== undefined && at >= i + 1, on = Math.floor(at) === i;
      b.open += ((done ? 1 : 0) - b.open) * ease(7);
      b.mesh.material.uniforms.front.value = done ? 1 : on ? at - i : -1;
      b.mesh.material.uniforms.shown.value = 1 - b.open;
      b.mesh.visible = b.open < 0.99;
      if (on) this.now.value.set(b.axis, b.at, at - i, 1);
    });
    this.any.value = Math.max(0, ...this.blades.map((b) => b.open));
    for (let axis = 0; axis < 3; axis++) {
      const all = this.blades.filter((b) => b.axis === axis), rest = axis === 2 ? all.reduce((s, b) => s + b.open, 0) : 0; // the lowest slab stays on the plate
      const by = (slab: number) => (all.reduce((s, b, k) => s + (slab > k ? b.open : -b.open), 0) + rest) * this.gap / 2;
      for (let k = 0; k <= all.length; k++) this.apart.value[axis * SLABS + k] = by(k);
      all.forEach((b, k) => b.mesh.position.setComponent(axis, (by(k) + by(k + 1)) / 2));
    }
  }
  private looped = 0;
  drop() { this.group.removeFromParent(); for (const m of this.group.children as THREE.Mesh[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
}
