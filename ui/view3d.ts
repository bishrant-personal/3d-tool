import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/** The colours slicers use for each feature, so the preview reads the same. Order matches FEATURES in src/gcode.ts. */
export const FEATURE_NAMES = ["Outer wall", "Inner wall", "Overhang wall", "Sparse infill", "Internal solid infill", "Top surface", "Bottom surface", "Bridge", "Internal Bridge", "Gap infill", "Skirt", "Brim", "Support", "Support interface", "Support transition", "Prime tower", "Ironing", "Custom", "Other"];
export const FEATURE_COLORS = ["#f27a35", "#e8c62e", "#3f5bea", "#b03029", "#9654cc", "#f04545", "#665cc7", "#4d80ba", "#4d9393", "#d9d9d9", "#00876e", "#00876e", "#35b84c", "#15803d", "#15803d", "#a3d39b", "#ff8c69", "#5ed194", "#8b979d"];

export type LayerInfo = { z: number; height: number; count: number };

export class View3D {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  private controls: OrbitControls;
  private bed = new THREE.Group();
  private model?: THREE.Mesh;
  private paths?: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private ends: number[] = [];
  private centre = new THREE.Vector3(128, 128, 0);
  private bounds = new THREE.Box3();
  private queued = false;
  private host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    host.prepend(this.renderer.domElement);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener("change", () => this.draw());
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-0.6, -1, 1.6);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x7b8a92, 1.7), sun, this.bed);
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  draw() {
    if (this.queued) return;
    this.queued = true;
    requestAnimationFrame(() => { this.queued = false; this.renderer.render(this.scene, this.camera); });
  }

  setBed(area: number[][], color: string) {
    this.bed.traverse((o) => { if (o instanceof THREE.LineSegments || o instanceof THREE.LineLoop) { o.geometry.dispose(); o.material.dispose(); } });
    this.bed.clear();
    const xs = area.map((p) => p[0]), ys = area.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pts: number[] = [];
    for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) pts.push(x, y0, 0, x, y1, 0);
    for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) pts.push(x0, y, 0, x1, y, 0);
    const line = (a: number[], opacity: number) => ({ g: new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(a, 3)), m: new THREE.LineBasicMaterial({ color, transparent: true, opacity }) });
    const grid = line(pts, 0.45), edge = line(area.flatMap(([x, y]) => [x, y, 0]), 1);
    this.bed.add(new THREE.LineSegments(grid.g, grid.m), new THREE.LineLoop(edge.g, edge.m));
    this.bed.position.z = -0.05;
    this.centre.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    this.placeModel();
    this.draw();
  }

  /** Coordinates are uint16 over the part's bounding box. */
  setModel(chunks: Uint16Array[], size: number[], color: string) {
    this.clearModel();
    const pos = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) for (let i = 0; i < c.length; i++, o++) pos[o] = c[i] / 65535 * size[o % 3];
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    this.model = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.65, side: THREE.DoubleSide }));
    this.model.userData.size = size;
    this.scene.add(this.model);
    this.placeModel();
    this.look("iso");
  }
  private placeModel() {
    if (!this.model) return;
    const s = this.model.userData.size as number[];
    this.model.position.set(this.centre.x - s[0] / 2, this.centre.y - s[1] / 2, 0);
    this.bounds.set(this.model.position.clone(), this.model.position.clone().add(new THREE.Vector3(...s as [number, number, number])));
  }
  clearModel() { if (this.model) { this.scene.remove(this.model); this.model.geometry.dispose(); (this.model.material as THREE.Material).dispose(); this.model = undefined; } }

  setPaths(chunks: Uint8Array[], layers: LayerInfo[]) {
    this.clearPaths();
    const n = layers.reduce((a, l) => a + l.count, 0);
    const ends = new Float32Array(n * 4), dims = new Float32Array(n * 3), feature = new Uint8Array(n);
    const box = new THREE.Box3();
    this.ends = [];
    let s = 0, li = 0, left = layers[0]?.count ?? 0;
    for (const c of chunks) {
      const d = new DataView(c.buffer, c.byteOffset, c.byteLength);
      for (let o = 0; o + 11 <= c.length; o += 11, s++) {
        while (left === 0) { this.ends.push(s); left = layers[++li].count; }
        for (let k = 0; k < 4; k++) ends[s * 4 + k] = d.getUint16(o + k * 2, true) / 100 - 50;
        dims[s * 3] = layers[li].z; dims[s * 3 + 1] = d.getUint16(o + 8, true) / 1000; dims[s * 3 + 2] = layers[li].height;
        feature[s] = c[o + 10];
        if (feature[s] < 10) { box.expandByPoint(new THREE.Vector3(ends[s * 4], ends[s * 4 + 1], layers[li].z)); }
        left--;
      }
    }
    this.ends.push(s);
    const g = new THREE.InstancedBufferGeometry();
    const unit = new THREE.BoxGeometry(1, 1, 1);
    g.index = unit.index;
    g.setAttribute("position", unit.getAttribute("position"));
    g.setAttribute("normal", unit.getAttribute("normal"));
    g.setAttribute("ends", new THREE.InstancedBufferAttribute(ends, 4));
    g.setAttribute("dims", new THREE.InstancedBufferAttribute(dims, 3));
    g.setAttribute("feature", new THREE.InstancedBufferAttribute(feature, 1));
    g.instanceCount = n;
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { colors: { value: FEATURE_COLORS.map((c) => { const k = new THREE.Color(c).convertLinearToSRGB(); return new THREE.Vector3(k.r, k.g, k.b); }) }, shown: { value: FEATURE_COLORS.map(() => 1) } },
      vertexShader: `precision highp float;
        uniform mat4 modelViewMatrix, projectionMatrix; uniform vec3 colors[19]; uniform float shown[19];
        in vec3 position, normal, dims; in vec4 ends; in float feature; out vec3 c;
        void main(){
          int f = int(feature + .5);
          vec2 d = ends.zw - ends.xy; float len = max(length(d), 1e-4); d /= len; vec2 n = vec2(-d.y, d.x);
          vec2 p = (ends.xy + ends.zw) * .5 + d * position.x * (len + dims.y * .6) + n * position.y * dims.y * .94;
          vec3 w = vec3(d * normal.x + n * normal.y, normal.z);
          c = colors[f] * (.5 + .5 * max(dot(w, normalize(vec3(-.45, -.75, 1.1))), 0.) + .12 * w.z);
          gl_Position = shown[f] < .5 ? vec4(2., 2., 2., 1.) : projectionMatrix * modelViewMatrix * vec4(p, dims.x + (position.z - .5) * dims.z, 1.);
        }`,
      fragmentShader: `precision highp float; in vec3 c; out vec4 o; void main(){ o = vec4(c, 1.); }`,
    });
    this.paths = new THREE.Mesh(g, m);
    this.paths.frustumCulled = false;
    this.scene.add(this.paths);
    if (!box.isEmpty()) { box.min.z = 0; this.bounds.copy(box); }
  }
  clearPaths() { if (this.paths) { this.scene.remove(this.paths); this.paths.geometry.dispose(); this.paths.material.dispose(); this.paths = undefined; } }

  /** Shows layers 1 to n. */
  showLayers(n: number) { if (this.paths) { this.paths.geometry.instanceCount = this.ends[n - 1] ?? 0; this.draw(); } }
  showFeature(i: number, on: boolean) { if (this.paths) { this.paths.material.uniforms.shown.value[i] = on ? 1 : 0; this.draw(); } }
  mode(m: "model" | "paths") { if (this.model) this.model.visible = m === "model"; if (this.paths) this.paths.visible = m === "paths"; this.draw(); }

  look(from: "iso" | "top" | "front") {
    const box = this.bounds.isEmpty() ? new THREE.Box3(new THREE.Vector3(this.centre.x - 90, this.centre.y - 90, 0), new THREE.Vector3(this.centre.x + 90, this.centre.y + 90, 20)) : this.bounds;
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(12, box.getSize(new THREE.Vector3()).length() / 2);
    const fit = Math.min(1, this.camera.aspect);
    const dist = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / fit * 1.12;
    const dir = { iso: new THREE.Vector3(-0.62, -1, 0.62), top: new THREE.Vector3(0, -0.001, 1), front: new THREE.Vector3(0, -1, 0.02) }[from].normalize();
    this.controls.target.copy(c);
    this.camera.position.copy(c).addScaledVector(dir, dist);
    this.camera.near = dist / 100; this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }
}
