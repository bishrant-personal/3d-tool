import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/** The colours slicers use for each feature, so the preview reads the same. Order matches FEATURES in src/gcode.ts. */
export const FEATURE_NAMES = ["Outer wall", "Inner wall", "Overhang wall", "Sparse infill", "Internal solid infill", "Top surface", "Bottom surface", "Bridge", "Internal Bridge", "Gap infill", "Skirt", "Brim", "Support", "Support interface", "Support transition", "Prime tower", "Ironing", "Custom", "Other"];
export const FEATURE_COLORS = ["#f27a35", "#e8c62e", "#3f5bea", "#b03029", "#9654cc", "#f04545", "#665cc7", "#4d80ba", "#4d9393", "#d9d9d9", "#00876e", "#00876e", "#35b84c", "#15803d", "#15803d", "#a3d39b", "#ff8c69", "#5ed194", "#8b979d"];

/** Where a run of layers changes colour, in mm from the plate. */
export type Band = { from: number; color: string };
export type PieceMesh = { id: number; chunks: Uint16Array[]; min: number[]; size: number[]; color: string };
export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export type LayerInfo = { z: number; height: number; count: number };

export class View3D {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  private controls: OrbitControls;
  private bed = new THREE.Group();
  private model?: THREE.Group;
  private shape?: THREE.BufferGeometry;
  private pieces?: THREE.Group;
  private matrix = new THREE.Matrix4();
  private box = new THREE.Box3();
  private moving = 0;
  private down?: { x: number; y: number };
  /** Called with the body or piece a person clicks. */
  onpick?: (kind: "body" | "piece", index: number) => void;
  private paths?: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private ends: number[] = [];
  private centre = new THREE.Vector3(128, 128, 0);
  private bounds = new THREE.Box3();
  private queued = false;
  private host: HTMLElement;

  constructor(host: HTMLElement) {
    this.host = host;
    host.prepend(this.renderer.domElement);
    this.renderer.localClippingEnabled = true;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.addEventListener("change", () => this.draw());
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-0.6, -1, 1.6);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x7b8a92, 1.7), sun, this.bed);
    new ResizeObserver(() => this.resize()).observe(host);
    const c = this.renderer.domElement;
    c.addEventListener("pointerdown", (e) => { this.down = { x: e.clientX, y: e.clientY }; cancelAnimationFrame(this.moving); });
    c.addEventListener("click", (e) => { if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) this.pick(e); });
    this.resize();
  }

  private pick(e: MouseEvent) {
    const at = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX - at.left) / at.width * 2 - 1, 1 - (e.clientY - at.top) / at.height * 2), this.camera);
    if (this.pieces?.visible) { const hit = ray.intersectObjects(this.pieces.children)[0]; if (hit) this.onpick?.("piece", hit.object.userData.id); return; }
    if (!this.model?.visible) return;
    const hit = ray.intersectObjects(this.model.children)[0];
    if (hit) this.onpick?.("body", this.shape!.groups.findIndex((g) => hit.faceIndex! * 3 < g.start + g.count));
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

  setBed(area: number[][], color: string, plate: string) {
    this.bed.traverse((o) => { if (o instanceof THREE.LineSegments || o instanceof THREE.LineLoop || o instanceof THREE.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
    this.bed.clear();
    const xs = area.map((p) => p[0]), ys = area.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pts: number[] = [];
    for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) pts.push(x, y0, 0, x, y1, 0);
    for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) pts.push(x0, y, 0, x1, y, 0);
    const line = (a: number[], opacity: number) => ({ g: new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(a, 3)), m: new THREE.LineBasicMaterial({ color, transparent: true, opacity }) });
    const grid = line(pts, 0.45), edge = line(area.flatMap(([x, y]) => [x, y, 0]), 1);
    const slab = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(area.map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ color: plate, side: THREE.DoubleSide, transparent: true, opacity: 0.7, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
    slab.position.z = -0.15;
    this.bed.add(slab, new THREE.LineSegments(grid.g, grid.m), new THREE.LineLoop(edge.g, edge.m));
    this.bed.position.z = -0.05;
    this.centre.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    this.placeModel();
    this.draw();
  }

  /** Coordinates are uint16 over the bounding box. */
  private static unpack(chunks: Uint16Array[], size: number[]): THREE.BufferGeometry {
    const pos = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) for (let i = 0; i < c.length; i++, o++) pos[o] = c[i] / 65535 * size[o % 3];
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  private static drop(group?: THREE.Group) {
    group?.removeFromParent();
    for (const o of group?.children ?? []) for (const m of [(o as THREE.Mesh).material].flat()) m.dispose();
  }

  /** `counts` is the number of triangles in each body. */
  setModel(chunks: Uint16Array[], size: number[], counts: number[]) {
    this.clearModel();
    const g = this.shape = View3D.unpack(chunks, size);
    let from = 0;
    counts.forEach((n, i) => { g.addGroup(from * 3, n * 3, i); from += n; });
  }
  clearModel() { View3D.drop(this.model); this.model = undefined; this.shape?.dispose(); this.shape = undefined; }

  /** Colours bodies, or bands of height when there are any. */
  paint(bodies: string[], bands: Band[]) {
    if (!this.shape) return;
    const visible = this.model?.visible ?? true;
    View3D.drop(this.model);
    const group = this.model = new THREE.Group(), look = (color: string, planes: THREE.Plane[] = []) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, side: THREE.DoubleSide, clippingPlanes: planes });
    if (bands.length) bands.forEach((b, i) => {
      const planes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), i ? -b.from : 1), ...(bands[i + 1] ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), bands[i + 1].from)] : [])];
      group.add(new THREE.Mesh(this.shape, this.shape!.groups.map(() => look(b.color, planes))));
    });
    else group.add(new THREE.Mesh(this.shape, this.shape.groups.map((_, i) => look(bodies[i] ?? bodies[0]))));
    group.visible = visible;
    this.scene.add(group);
    this.placeModel();
  }

  /** Turns about X, then Y, then Z, as the slicer does. Returns the size it then has. */
  place(rotate: number[], scale: number): number[] {
    const [x, y, z] = rotate.map(THREE.MathUtils.degToRad);
    this.matrix.makeRotationFromEuler(new THREE.Euler(x, y, z, "ZYX")).scale(new THREE.Vector3(scale, scale, scale));
    this.box.makeEmpty();
    const p = this.shape?.getAttribute("position"), v = new THREE.Vector3();
    if (p) for (let i = 0; i < p.count; i++) this.box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(this.matrix));
    this.placeModel();
    return this.box.getSize(v).toArray();
  }
  private placeModel() {
    if (!this.model || this.box.isEmpty()) return;
    const c = this.box.getCenter(new THREE.Vector3());
    const by = new THREE.Vector3(this.centre.x - c.x, this.centre.y - c.y, -this.box.min.z);
    this.model.matrixAutoUpdate = false;
    this.model.matrix.copy(new THREE.Matrix4().makeTranslation(by).multiply(this.matrix));
    this.model.updateMatrixWorld(true);
    if (this.model.visible) this.bounds.copy(this.box).translate(by);
    this.draw();
  }

  setPieces(list: PieceMesh[]) {
    this.clearPieces();
    const group = this.pieces = new THREE.Group(), box = new THREE.Box3();
    for (const p of list) box.expandByPoint(new THREE.Vector3(...p.min as [number, number, number])).expandByPoint(new THREE.Vector3(...p.min.map((m, k) => m + p.size[k]) as [number, number, number]));
    const c = box.getCenter(new THREE.Vector3()), by = new THREE.Vector3(this.centre.x - c.x, this.centre.y - c.y, -box.min.z);
    for (const p of list) {
      const m = new THREE.Mesh(View3D.unpack(p.chunks, p.size), new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.65, side: THREE.DoubleSide }));
      const home = new THREE.Vector3(...p.min as [number, number, number]).add(by);
      m.userData = { id: p.id, home, away: new THREE.Vector3(p.min[0] + p.size[0] / 2 - c.x, p.min[1] + p.size[1] / 2 - c.y, p.min[2] - box.min.z) };
      m.position.copy(home);
      group.add(m);
    }
    this.pieceBox = box.translate(by);
    this.scene.add(group);
  }
  private pieceBox = new THREE.Box3();
  clearPieces() { for (const m of this.pieces?.children ?? []) (m as THREE.Mesh).geometry.dispose(); View3D.drop(this.pieces); this.pieces = undefined; }
  /** 0 is assembled, 1 is well apart. */
  explode(t: number) { for (const m of this.pieces?.children ?? []) m.position.copy(m.userData.home).addScaledVector(m.userData.away, 0.7 * t); this.draw(); }
  /** Dims every piece but one. */
  focus(id?: number) {
    for (const m of this.pieces?.children ?? []) { const k = (m as THREE.Mesh).material as THREE.Material, off = id !== undefined && m.userData.id !== id; k.transparent = off; k.opacity = off ? 0.18 : 1; k.depthWrite = !off; k.needsUpdate = true; }
    this.draw();
  }

  setPaths(chunks: Uint8Array[], layers: LayerInfo[], filaments: string[]) {
    this.clearPaths();
    const n = layers.reduce((a, l) => a + l.count, 0);
    const ends = new Float32Array(n * 4), dims = new Float32Array(n * 3), feature = new Uint8Array(n), tool = new Uint8Array(n);
    const box = new THREE.Box3();
    this.ends = [];
    let s = 0, li = 0, left = layers[0]?.count ?? 0;
    for (const c of chunks) {
      const d = new DataView(c.buffer, c.byteOffset, c.byteLength);
      for (let o = 0; o + 12 <= c.length; o += 12, s++) {
        while (left === 0) { this.ends.push(s); left = layers[++li].count; }
        for (let k = 0; k < 4; k++) ends[s * 4 + k] = d.getUint16(o + k * 2, true) / 100 - 50;
        dims[s * 3] = layers[li].z; dims[s * 3 + 1] = d.getUint16(o + 8, true) / 1000; dims[s * 3 + 2] = layers[li].height;
        feature[s] = c[o + 10]; tool[s] = Math.min(15, c[o + 11]);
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
    g.setAttribute("tool", new THREE.InstancedBufferAttribute(tool, 1));
    g.instanceCount = n;
    const vec = (c: string) => { const k = new THREE.Color(c).convertLinearToSRGB(); return new THREE.Vector3(k.r, k.g, k.b); };
    const m = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { colors: { value: FEATURE_COLORS.map(vec) }, shown: { value: FEATURE_COLORS.map(() => 1) }, tools: { value: Array.from({ length: 16 }, (_, i) => vec(filaments[i] ?? "#8b979d")) }, byTool: { value: 0 } },
      vertexShader: `precision highp float;
        uniform mat4 modelViewMatrix, projectionMatrix; uniform vec3 colors[19]; uniform float shown[19]; uniform vec3 tools[16]; uniform float byTool;
        in vec3 position, normal, dims; in vec4 ends; in float feature, tool; out vec3 c;
        void main(){
          int f = int(feature + .5);
          vec2 d = ends.zw - ends.xy; float len = max(length(d), 1e-4); d /= len; vec2 n = vec2(-d.y, d.x);
          vec2 p = (ends.xy + ends.zw) * .5 + d * position.x * (len + dims.y * .6) + n * position.y * dims.y * .94;
          vec3 w = vec3(d * normal.x + n * normal.y, normal.z);
          c = (byTool > .5 ? tools[int(tool + .5)] : colors[f]) * (.5 + .5 * max(dot(w, normalize(vec3(-.45, -.75, 1.1))), 0.) + .12 * w.z);
          gl_Position = shown[f] < .5 ? vec4(2., 2., 2., 1.) : projectionMatrix * modelViewMatrix * vec4(p, dims.x + (position.z - .5) * dims.z, 1.);
        }`,
      fragmentShader: `precision highp float; in vec3 c; out vec4 o; void main(){ o = vec4(c, 1.); }`,
    });
    this.paths = new THREE.Mesh(g, m);
    this.paths.frustumCulled = false;
    this.scene.add(this.paths);
    box.min.z = 0; this.pathBox = box;
  }
  private pathBox = new THREE.Box3();
  /** Colours toolpaths by filament instead of by feature. */
  byFilament(on: boolean) { if (this.paths) { this.paths.material.uniforms.byTool.value = on ? 1 : 0; this.draw(); } }
  clearPaths() { if (this.paths) { this.scene.remove(this.paths); this.paths.geometry.dispose(); this.paths.material.dispose(); this.paths = undefined; } }

  /** Shows layers 1 to n. */
  showLayers(n: number) { if (this.paths) { this.paths.geometry.instanceCount = this.ends[n - 1] ?? 0; this.draw(); } }
  showFeature(i: number, on: boolean) { if (this.paths) { this.paths.material.uniforms.shown.value[i] = on ? 1 : 0; this.draw(); } }
  mode(m: "model" | "pieces" | "paths") {
    if (this.model) this.model.visible = m === "model";
    if (this.pieces) this.pieces.visible = m === "pieces";
    if (this.paths) this.paths.visible = m === "paths";
    this.bounds.copy(m === "pieces" ? this.pieceBox : m === "paths" ? this.pathBox : new THREE.Box3());
    if (m === "model") this.placeModel();
    this.draw();
  }

  look(from: "iso" | "top" | "front" | "side", still = false) {
    cancelAnimationFrame(this.moving);
    const box = this.bounds.isEmpty() ? new THREE.Box3(new THREE.Vector3(this.centre.x - 90, this.centre.y - 90, 0), new THREE.Vector3(this.centre.x + 90, this.centre.y + 90, 20)) : this.bounds;
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(12, box.getSize(new THREE.Vector3()).length() / 2);
    const fit = Math.min(1, this.camera.aspect);
    const dist = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / fit * 1.12;
    const dir = { iso: new THREE.Vector3(-0.62, -1, 0.62), top: new THREE.Vector3(0, -0.001, 1), front: new THREE.Vector3(0, -1, 0.02), side: new THREE.Vector3(1, 0, 0.02) }[from].normalize();
    const to = c.clone().addScaledVector(dir, dist), start = this.camera.position.clone(), aim = this.controls.target.clone(), began = performance.now();
    const step = (now: number) => {
      const t = still || calm() ? 1 : Math.min(1, (now - began) / 320), e = 1 - (1 - t) ** 3;
      this.controls.target.lerpVectors(aim, c, e);
      this.camera.position.lerpVectors(start, to, e);
      this.controls.update();
      this.draw();
      if (t < 1) this.moving = requestAnimationFrame(step);
    };
    this.camera.near = dist / 100; this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    step(began);
  }
}
