import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { footprint } from "../src/plate.ts";
import { calm } from "./calm.ts";
import { Inside, type InsideLook } from "./inside.ts";
import { Saw } from "./saw.ts";

/** The colours slicers use for each feature, so the preview reads the same. Order matches FEATURES in src/gcode.ts. */
export const FEATURE_NAMES = ["Outer wall", "Inner wall", "Overhang wall", "Sparse infill", "Internal solid infill", "Top surface", "Bottom surface", "Bridge", "Internal Bridge", "Gap infill", "Skirt", "Brim", "Support", "Support interface", "Support transition", "Prime tower", "Ironing", "Custom", "Other"];
export const FEATURE_COLORS = ["#f27a35", "#e8c62e", "#3f5bea", "#b03029", "#9654cc", "#f04545", "#665cc7", "#4d80ba", "#4d9393", "#d9d9d9", "#00876e", "#00876e", "#35b84c", "#15803d", "#15803d", "#a3d39b", "#ff8c69", "#5ed194", "#8b979d"];

/** Where a run of layers changes colour, in mm from the plate. */
export type Band = { from: number; color: string };
export type PieceMesh = { id: number; chunks: Uint16Array[]; min: number[]; size: number[]; color: string };
export { calm };
/** The set views, as the way from the part to the camera. */
const way = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
const FROM = { iso: way(-0.62, -1, 0.62), top: way(0, -0.001, 1), front: way(0, -1, 0.02), side: way(1, 0, 0.02), back: way(0, 1, 0.02), left: way(-1, 0, 0.02), bottom: way(0, -0.001, -1) };
export type From = keyof typeof FROM;

/** A model on the plate, once for each of its spots. */
export type Solid = { path: string; /** where it sits against the first one, in the files' own mm */ offset: number[]; colors: string[]; bands: Band[] };
export type Spot = { rotate: number[]; /** 1 is actual size */ scale: number; at: number[] };
export type Item = { solids: Solid[]; spots: Spot[] };
export type Tool = "move" | "rotate" | "scale";
type Thing = { item: number; spot: number; group: THREE.Group; now: Spot; size: number[] };

export type LayerInfo = { z: number; height: number; count: number };

export class View3D {
  private renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  private controls: OrbitControls;
  private bed = new THREE.Group();
  private model?: THREE.Group;
  private shapes = new Map<string, THREE.BufferGeometry>();
  private things: Thing[] = [];
  private held?: Thing;
  private frame = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial());
  private grips = new THREE.Group();
  private gizmo: TransformControls;
  private proxy = new THREE.Object3D();
  private tool: Tool = "rotate";
  private act?: { pointer: number; scaling: boolean; from: THREE.Vector3; at: number[]; reach: number; scale: number; moved: boolean };
  private pieces?: THREE.Group;
  private moving = 0;
  private down?: { x: number; y: number };
  /** Called with the body or piece a person clicks. */
  onpick?: (kind: "body" | "piece" | "nothing", index: number, item: number, spot: number) => void;
  /** Called while an object is dragged, turned or scaled, and once more when it is let go. */
  onedit?: (item: number, spot: number, to: Spot, done: boolean) => void;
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
    this.gizmo = new TransformControls(this.camera, c);
    this.gizmo.setSize(0.85);
    this.gizmo.setRotationSnap(THREE.MathUtils.degToRad(5));
    this.scene.add(this.proxy, this.gizmo.getHelper(), this.frame, this.grips);
    this.frame.visible = this.grips.visible = this.gizmo.enabled = this.gizmo.getHelper().visible = false;
    this.gizmo.addEventListener("change", () => this.draw());
    this.gizmo.addEventListener("dragging-changed", (e) => {
      this.controls.enabled = !e.value;
      if (e.value) this.began = { ...this.held!.now }; else { this.down = undefined; this.settle(); }
    });
    this.gizmo.addEventListener("objectChange", () => this.follow());
    c.addEventListener("pointerdown", (e) => { this.down = { x: e.clientX, y: e.clientY }; cancelAnimationFrame(this.moving); this.grab(e); }, true);
    c.addEventListener("pointermove", (e) => this.drag(e));
    for (const end of ["pointerup", "pointercancel"] as const) c.addEventListener(end, (e) => { if (this.act?.pointer !== e.pointerId) return; const { moved } = this.act; this.act = undefined; this.controls.enabled = true; if (moved) { this.down = undefined; this.settle(); } });
    c.addEventListener("click", (e) => { if (this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) this.pick(e); });
    this.resize();
  }

  private pick(e: MouseEvent) {
    const at = this.renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX - at.left) / at.width * 2 - 1, 1 - (e.clientY - at.top) / at.height * 2), this.camera);
    if (this.pieces?.visible) { const hit = ray.intersectObjects(this.pieces.children)[0]; if (hit) this.onpick?.("piece", hit.object.userData.id, 0, 0); return; }
    if (!this.model?.visible) return;
    const hit = ray.intersectObjects(this.model.children)[0];
    if (!hit) return this.onpick?.("nothing", 0, 0, 0);
    const t = this.things.find((x) => x.group === hit.object.parent)!;
    this.onpick?.("body", (hit.object as THREE.Mesh).geometry.groups.findIndex((g) => hit.faceIndex! * 3 < g.start + g.count), t.item, t.spot);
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
    requestAnimationFrame(() => { this.queued = false; this.ring(); if (this.grips.visible) for (const g of this.grips.children) { const far = this.camera.position.distanceTo(g.position); g.scale.setScalar(Math.max(far * 0.009, Math.min(far * 0.016, Math.hypot(...this.held?.size ?? [0]) * 0.09))); } this.renderer.render(this.scene, this.camera); this.turned?.(this.camera.matrixWorldInverse.elements, this.facing()); });
  }

  /** Keeps the rings around the object, whatever its size on screen. */
  private ring() {
    const t = this.held;
    if (!t || !this.gizmo.enabled || this.gizmo.dragging) return;
    // TransformControls draws a ring of radius 0.5 at a quarter of its size, in proportion to the distance.
    const unit = this.camera.position.distanceTo(this.proxy.position) * 1.9 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / 8, r = Math.hypot(...t.size) / 2;
    this.gizmo.setSize(this.tool === "rotate" ? Math.min(3, Math.max(0.85, r / unit)) : 1);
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
    for (const t of this.things) this.put(t);
    this.handles();
    this.spread();
  }

  /** Coordinates are uint16 over the bounding box. */
  static unpack(chunks: Uint16Array[], size: number[]): THREE.BufferGeometry {
    const pos = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let o = 0;
    for (const c of chunks) for (let i = 0; i < c.length; i++, o++) pos[o] = c[i] / 65535 * size[o % 3];
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }
  private static drop(group?: THREE.Group) {
    group?.removeFromParent();
    group?.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat()) m.dispose(); });
  }

  /** `counts` is the number of triangles in each body. */
  addShape(path: string, chunks: Uint16Array[], size: number[], counts: number[]) {
    this.shapes.get(path)?.dispose();
    const g = View3D.unpack(chunks, size);
    let from = 0;
    counts.forEach((n, i) => { g.addGroup(from * 3, n * 3, i); from += n; });
    this.shapes.set(path, g);
  }
  /** Forgets the shapes that aren't in the list. */
  keepShapes(paths: Set<string>) { for (const [k, g] of this.shapes) if (!paths.has(k)) { g.dispose(); this.shapes.delete(k); } }

  private static matrix(rotate: number[], scale: number): THREE.Matrix4 {
    const [x, y, z] = rotate.map(THREE.MathUtils.degToRad);
    // Turns about X, then Y, then Z, as the slicers do.
    return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, "ZYX")).scale(new THREE.Vector3(scale, scale, scale));
  }
  private box(solids: { path: string; offset: number[] }[], m: THREE.Matrix4) {
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], e = m.elements;
    for (const s of solids) {
      const p = this.shapes.get(s.path)?.getAttribute("position").array, [ox, oy, oz] = s.offset;
      if (p) for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
        const v = e[k] * (p[i] + ox) + e[k + 4] * (p[i + 1] + oy) + e[k + 8] * (p[i + 2] + oz);
        if (v < low[k]) low[k] = v;
        if (v > high[k]) high[k] = v;
      }
    }
    return { low, high };
  }
  /** The size once turned and scaled, and the outline from above around its middle. */
  measure(solids: { path: string; offset: number[] }[], rotate: number[], scale: number): { size: number[]; outline: number[][] } {
    const m = View3D.matrix(rotate, scale), { low, high } = this.box(solids, m), e = m.elements, mid = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2];
    const rows = [e[0], e[4], e[8], e[1], e[5], e[9]];
    const outline = solids.flatMap((s) => { const p = this.shapes.get(s.path)?.getAttribute("position").array, o = [0, 1].map((k) => e[k] * s.offset[0] + e[k + 4] * s.offset[1] + e[k + 8] * s.offset[2] - mid[k]); return p ? footprint([p], rows).flatMap(([x, y]) => [x + o[0], y + o[1], 0]) : []; });
    return { size: low.map((l, k) => high[k] - l), outline: footprint([outline]) };
  }

  /** Everything on the plate. */
  setItems(items: Item[]) {
    const visible = this.model?.visible ?? true, was = this.held;
    View3D.drop(this.model);
    const all = this.model = new THREE.Group();
    this.things = this.build(items, all);
    all.visible = visible;
    this.scene.add(all);
    for (const t of this.things) this.put(t);
    this.held = undefined;
    this.hold(was?.item, was?.spot);
    this.opened();
    this.spread();
  }
  /** Objects like those on the plate, but on their own, for showing them on the move. */
  likeness(items: Item[]): THREE.Group[] { const things = this.build(items, new THREE.Group()); for (const t of things) this.put(t); return things.map((t) => t.group); }
  forget(group: THREE.Group) { View3D.drop(group); }
  /** Whether this is what is shown in place of the plate. */
  visited(guest: THREE.Object3D) { return this.guest === guest; }
  get middle() { return this.centre.clone(); }
  private build(items: Item[], all: THREE.Group): Thing[] {
    return items.flatMap((x, item) => {
      const looks = x.solids.map((s) => {
        const look = (color: string, planes: THREE.Plane[] = []) => this.sliceable(new THREE.MeshStandardMaterial({ color, roughness: 0.65, side: THREE.DoubleSide, clippingPlanes: planes })), g = this.shapes.get(s.path)!;
        if (!s.bands.length) return [g.groups.map((_, i) => look(s.colors[i] ?? s.colors[0]))];
        return s.bands.map((b, i) => { const planes = [new THREE.Plane(new THREE.Vector3(0, 0, 1), i ? -b.from : 1), ...(s.bands[i + 1] ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), s.bands[i + 1].from)] : [])]; return g.groups.map(() => look(b.color, planes)); });
      });
      return x.spots.map((s, spot): Thing => {
        const group = new THREE.Group();
        group.matrixAutoUpdate = false;
        x.solids.forEach((o, k) => { for (const materials of looks[k]) { const m = new THREE.Mesh(this.shapes.get(o.path), materials); m.position.fromArray(o.offset); group.add(m); } });
        group.userData.solids = x.solids;
        all.add(group);
        return { item, spot, group, now: s, size: [0, 0, 0] };
      });
    });
  }
  /** Stands an object on the plate, at its place. */
  private put(t: Thing) {
    const m = View3D.matrix(t.now.rotate, t.now.scale), { low, high } = this.box(t.group.userData.solids, m);
    t.size = low.map((l, k) => high[k] - l);
    t.group.matrix.makeTranslation(this.centre.x + t.now.at[0] - (low[0] + high[0]) / 2, this.centre.y + t.now.at[1] - (low[1] + high[1]) / 2, -low[2]).multiply(m);
    t.group.updateMatrixWorld(true);
  }
  private boxOf(t: Thing) {
    const x = this.centre.x + t.now.at[0], y = this.centre.y + t.now.at[1], [w, d, h] = t.size;
    return new THREE.Box3(new THREE.Vector3(x - w / 2, y - d / 2, 0), new THREE.Vector3(x + w / 2, y + d / 2, h));
  }
  private spread() {
    if (this.model?.visible) { this.bounds.makeEmpty(); for (const t of this.things) this.bounds.union(this.boxOf(t)); }
    this.draw();
  }
  /** Marks the objects that are in the way of another or off the plate. */
  flag(bad: (item: number, spot: number) => boolean) {
    for (const t of this.things) {
      const on = bad(t.item, t.spot);
      if (on === !!t.group.userData.bad) continue;
      t.group.userData.bad = on;
      for (const o of t.group.children as THREE.Mesh[]) o.material = (o.material as THREE.MeshStandardMaterial[]).map((m) => { const own = this.sliceable(m.clone()); own.emissive.set(on ? "#c0281c" : "#000000"); own.emissiveIntensity = 0.55; return own; });
    }
    this.draw();
  }

  /** Shows objects as they would be, while a number is being dragged. */
  preview(item: number, spots: number[], to: Partial<Thing["now"]>) {
    for (const t of this.things) if (t.item === item && spots.includes(t.spot)) { t.now = { ...t.now, ...to }; this.put(t); }
    if (this.held) this.handles(); this.draw();
  }
  /** Puts the handles on one object, or takes them away. */
  hold(item?: number, spot?: number) {
    this.held = this.things.find((t) => t.item === item && t.spot === spot);
    this.handles();
  }
  /** The height of the tallest object on the plate, in mm. */
  tall() { return Math.max(0, ...this.things.map((t) => t.size[2])); }
  use(tool: Tool) { this.tool = tool; this.handles(); }
  private handles() {
    const t = this.held, on = !!t && !!this.model?.visible && !this.cut.on.value, turning = on && this.tool !== "scale";
    this.frame.visible = on; this.grips.visible = on && this.tool === "scale";
    this.gizmo.enabled = this.gizmo.getHelper().visible = turning;
    if (!on) { this.gizmo.detach(); return this.draw(); }
    const box = this.boxOf(t), c = box.getCenter(new THREE.Vector3()), color = getComputedStyle(this.host).getPropertyValue("--accent").trim() || "#52bec5";
    // Corners only, so the part itself stays in plain sight.
    const pts: number[] = [], span = box.getSize(new THREE.Vector3()), arm = Math.min(span.x, span.y, span.z) * 0.22 + 0.5, corners: THREE.Vector3[] = [];
    for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) {
      const p = new THREE.Vector3(x ? box.max.x : box.min.x, y ? box.max.y : box.min.y, z ? box.max.z : box.min.z);
      corners.push(p);
      for (const [k, s] of [["x", x], ["y", y], ["z", z]] as const) { const q = p.clone(); q[k] += (s ? -1 : 1) * Math.min(arm, span[k] / 2); pts.push(...p.toArray(), ...q.toArray()); }
    }
    this.frame.geometry.dispose();
    this.frame.geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    (this.frame.material as THREE.LineBasicMaterial).color.set(color);
    if (this.tool === "scale") {
      if (!this.grips.children.length) for (let i = 0; i < 8; i++) { const g = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true })); g.renderOrder = 5; this.grips.add(g); }
      this.grips.children.forEach((g, i) => { g.position.copy(corners[i]); ((g as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(color); });
    } else {
      if (!this.gizmo.dragging) { this.proxy.position.copy(c); if (this.tool === "move") this.proxy.position.z = 0; this.proxy.quaternion.identity(); this.proxy.updateMatrixWorld(true); }
      const own = getComputedStyle(this.host), hue = (n: string) => own.getPropertyValue(n).trim();
      this.gizmo.setColors(hue("--ax-x"), hue("--ax-y"), hue("--ax-z"), color);
      this.gizmo.setMode(this.tool === "move" ? "translate" : "rotate");
      this.gizmo.showZ = this.tool === "rotate"; this.gizmo.showE = this.gizmo.showXYZE = false;
      this.gizmo.showYZ = this.gizmo.showXZ = false;
      this.gizmo.attach(this.proxy);
    }
    this.draw();
  }
  private began?: Spot;
  /** The object follows the arrows and rings. */
  private follow() {
    const t = this.held, from = this.began;
    if (!t || !from || !this.gizmo.dragging) return;
    if (this.tool === "move") t.now = { ...t.now, at: [this.proxy.position.x - this.centre.x, this.proxy.position.y - this.centre.y].map((v) => Math.round(v * 10) / 10) };
    else {
      const [x, y, z] = from.rotate.map(THREE.MathUtils.degToRad), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "ZYX")).premultiply(this.proxy.quaternion), e = new THREE.Euler().setFromQuaternion(q, "ZYX");
      t.now = { ...t.now, rotate: [e.x, e.y, e.z].map((r) => { const d = Math.round(THREE.MathUtils.radToDeg(r) * 10) / 10; return d === 0 || d === -180 ? Math.abs(d) : d; }) };
    }
    this.show(t);
  }
  private show(t: Thing) { this.put(t); this.spread(); this.handles(); this.onedit?.(t.item, t.spot, t.now, false); }
  private settle() { const t = this.held; if (t) { this.handles(); this.onedit?.(t.item, t.spot, t.now, true); } }

  private aim(e: PointerEvent) {
    const r = this.renderer.domElement.getBoundingClientRect(), p = new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), ray = new THREE.Raycaster();
    ray.setFromCamera(p, this.camera);
    return { ray, p };
  }
  private floor(ray: THREE.Raycaster, z: number) { return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), new THREE.Vector3()); }
  /** Taking hold of the object itself moves it. Anywhere else turns the view. */
  private grab(e: PointerEvent) {
    const t = this.held;
    if (!t || e.button || this.act || !this.model?.visible || this.cut.on.value) return;
    const { ray, p } = this.aim(e);
    if (this.gizmo.enabled) { this.gizmo.pointerHover({ x: p.x, y: p.y, button: 0 } as never); if (this.gizmo.axis) { this.controls.enabled = false; return; } }
    const middle = this.boxOf(t).getCenter(new THREE.Vector3()).project(this.camera), reach = this.reach(p, middle);
    if (this.grips.visible && ray.intersectObjects(this.grips.children).length) this.act = { pointer: e.pointerId, scaling: true, from: middle, at: t.now.at, reach, scale: t.now.scale, moved: false };
    else {
      const hit = ray.intersectObject(this.model)[0];
      if (!hit || hit.object.parent !== t.group) return;
      const from = this.floor(ray, hit.point.z);
      if (!from) return;
      this.act = { pointer: e.pointerId, scaling: false, from: from.setZ(hit.point.z), at: t.now.at, reach, scale: t.now.scale, moved: false };
    }
    this.controls.enabled = false;
    this.renderer.domElement.setPointerCapture(e.pointerId);
  }
  /** Shows that a ring, arrow or corner can be taken hold of. */
  private feel(e: PointerEvent) {
    const c = this.renderer.domElement;
    c.style.cursor = this.held && (this.gizmo.enabled && this.gizmo.axis ? "grab" : this.grips.visible && this.aim(e).ray.intersectObjects(this.grips.children).length && "nwse-resize") || "";
  }
  private reach(p: THREE.Vector2, middle: THREE.Vector3) { return Math.max(0.02, Math.hypot((p.x - middle.x) * this.camera.aspect, p.y - middle.y)); }
  private drag(e: PointerEvent) {
    const a = this.act, t = this.held;
    if (!a) this.feel(e);
    if (!a || !t || a.pointer !== e.pointerId) return;
    if (!a.moved && this.down && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 5) return;
    a.moved = true;
    const { ray, p } = this.aim(e);
    if (a.scaling) t.now = { ...t.now, scale: Math.max(0.01, Math.round(a.scale * this.reach(p, a.from) / a.reach * 100) / 100) };
    else {
      const to = this.floor(ray, a.from.z);
      if (!to || to.distanceTo(a.from) > 5000) return;
      t.now = { ...t.now, at: [a.at[0] + to.x - a.from.x, a.at[1] + to.y - a.from.y].map((v) => Math.round(v * 10) / 10) };
    }
    this.show(t);
  }

  private cut = { on: { value: 0 }, z: { value: 0 }, step: { value: 1 }, glow: { value: new THREE.Color() } };
  private cutting = 0;
  /** Faces that lean out further than this, as the cosine of their angle, are tinted. Above 1 none are. */
  private lean = { value: 2 };
  overhangs(angle: number | undefined) { this.lean.value = angle === undefined ? 2 : Math.cos(THREE.MathUtils.degToRad(angle)); this.draw(); }
  /** Lets `slicing` build a material up from the plate. */
  private sliceable(m: THREE.MeshStandardMaterial) {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { cutOn: this.cut.on, cutZ: this.cut.z, cutStep: this.cut.step, cutGlow: this.cut.glow, lean: this.lean });
      s.vertexShader = s.vertexShader.replace("void main() {", "varying vec3 vAt;\nvoid main() {").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.)).xyz;");
      // Where the part is cut open, its inside gets one flat colour, which reads as the layer being laid.
      s.fragmentShader = s.fragmentShader.replace("void main() {", "uniform float cutOn, cutZ, cutStep, lean; uniform vec3 cutGlow; varying vec3 vAt;\nvoid main() {").replace("#include <opaque_fragment>", `float vUp = vAt.z;
        if (lean < 1.5 && vUp > .3 && normalize(cross(dFdx(vAt), dFdy(vAt))).z * (gl_FrontFacing ? 1. : -1.) < -lean) outgoingLight = mix(outgoingLight, vec3(.78, .1, .07), .72);
        if (cutOn > 0.) {
          if (vUp > cutZ) discard;
          if (cutOn < 1.5) outgoingLight = gl_FrontFacing ? mix(outgoingLight * (.86 + .14 * step(.18, fract(vUp / cutStep))), cutGlow * 1.25, step(cutZ - cutStep, vUp)) : cutGlow * .8;
          else if (!gl_FrontFacing) outgoingLight = cutGlow * .5;
        }
        #include <opaque_fragment>`);
    };
    return m;
  }
  /** Builds the model up from the plate, layer by layer. How long a slice takes isn't known, so it slows down towards the top. */
  slicing(on: boolean, color = "#52bec5") {
    cancelAnimationFrame(this.cutting);
    this.cut.on.value = 0;
    this.handles();
    if (this.open) this.open.mesh.visible = false;
    if (!on || calm() || !this.model?.visible || this.bounds.isEmpty()) return this.opened();
    const tall = this.bounds.max.z, layer = this.cut.step.value = tall / 90, began = performance.now();
    this.cut.on.value = 1; this.handles(); this.cut.glow.value.set(color);
    let last = -1;
    const step = (now: number) => {
      const n = Math.ceil(88 * (1 - Math.exp(-(now - began) / 6500)));
      if (n !== last) { last = n; this.cut.z.value = n * layer; this.draw(); }
      this.cutting = requestAnimationFrame(step);
    };
    step(began);
  }

  private saw?: Saw;
  private shown: "model" | "inside" | "pieces" | "paths" = "model";
  /** Whether the model itself is on show, whole or cut open. */
  private get solid() { return this.shown === "model" || this.shown === "inside"; }
  private open?: Inside;
  private look1?: { z: number; look: InsideLook };
  /** Cuts everything on the plate open at a height, and shows what the settings put inside. */
  inside(z: number, look: InsideLook) { this.look1 = { z, look }; this.opened(); }
  private opened() {
    const on = this.shown === "inside" && !!this.look1 && !this.saw && !this.guest && this.things.length > 0;
    if (!on) { if (this.open) this.open.mesh.visible = false; if (this.cut.on.value === 2) { this.cut.on.value = 0; this.handles(); } return this.draw(); }
    this.open ??= new Inside({ outer: FEATURE_COLORS[0], inner: FEATURE_COLORS[1], fill: FEATURE_COLORS[3], solid: FEATURE_COLORS[4] });
    this.scene.add(this.open.mesh);
    const all = this.things.map((t) => { const x = this.triangles(t.item, t.spot)!; for (let i = 0; i < x.points.length; i += 3) { x.points[i] += x.at.x; x.points[i + 1] += x.at.y; } return x.points; }), at = new Float32Array(all.reduce((n, l) => n + l.length, 0));
    let o = 0; for (const l of all) { at.set(l, o); o += l.length; }
    this.cut.z.value = this.look1!.z; this.cut.on.value = 2; this.cut.glow.value.set(FEATURE_COLORS[1]);
    this.open.cut(at, this.look1!.z, this.look1!.look); this.handles();
  }
  /** Shows one copy of the first model being cut, at places in mm from its lowest corner. Without places it is whole again. */
  sawing(places?: number[][], spot = 0, color = "#52bec5") {
    cancelAnimationFrame(this.cutting);
    this.saw?.drop(); this.saw = undefined;
    const t = places && this.things.find((x) => x.item === 0 && x.spot === spot);
    if (t) {
      const box = this.boxOf(t), low = box.min.toArray(), look = ((t.group.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial[])[0].color;
      const shapes = (t.group.userData.solids as Solid[]).map((s) => ({ points: this.shapes.get(s.path)!.getAttribute("position").array, to: t.group.matrix.clone().multiply(new THREE.Matrix4().makeTranslation(...s.offset as [number, number, number])) }));
      this.saw = new Saw(shapes, box, places.map((all, k) => all.map((v) => low[k] + v)), look, color);
      this.scene.add(this.saw.group);
    }
    if (this.model) this.model.visible = this.solid && !this.saw;
    if (this.saw) { this.saw.group.visible = this.solid; this.saw.step(0, calm()); }
    this.handles();
    if (!this.saw || calm()) return;
    let last = performance.now();
    const step = (now: number) => { this.saw?.step(Math.min(0.1, Math.max(0, now - last) / 1000), false); last = now; this.draw(); this.cutting = requestAnimationFrame(step); };
    this.cutting = requestAnimationFrame(step);
  }
  private guest?: THREE.Object3D;
  /** One object as triangles in mm, standing on the plate with its middle at zero, with the triangles and colour of each shell. */
  triangles(item: number, spot: number): { points: Float32Array; counts: number[]; colors: string[]; at: THREE.Vector3 } | undefined {
    const t = this.things.find((x) => x.item === item && x.spot === spot); if (!t) return;
    const at = new THREE.Vector3(this.centre.x + t.now.at[0], this.centre.y + t.now.at[1], 0), counts: number[] = [], colors: string[] = [], lists = (t.group.userData.solids as Solid[]).map((s) => {
      const g = this.shapes.get(s.path)!, own = Float32Array.from(g.getAttribute("position").array), m = new THREE.Matrix4().makeTranslation(-at.x, -at.y, 0).multiply(t.group.matrix).multiply(new THREE.Matrix4().makeTranslation(...s.offset as [number, number, number]));
      new THREE.BufferAttribute(own, 3).applyMatrix4(m);
      g.groups.forEach((x, i) => { counts.push(x.count / 3); colors.push(s.bands[0]?.color ?? s.colors[i] ?? s.colors[0]); });
      return own;
    });
    const points = new Float32Array(lists.reduce((n, l) => n + l.length, 0)); let o = 0; for (const l of lists) { points.set(l, o); o += l.length; }
    return { points, counts, colors, at };
  }
  /** Shows something else in place of what is on the plate, such as a test of it. Without a guest the plate is as it was. */
  visit(guest?: THREE.Object3D, box?: THREE.Box3) {
    const came = !!guest && guest !== this.guest, left = !guest && !!this.guest;
    if (guest !== this.guest) { this.guest?.removeFromParent(); this.guest = guest; if (guest) this.scene.add(guest); }
    if (this.model) this.model.visible = this.solid && !this.saw && !guest;
    this.handles();
    if (!guest) { if (left && this.model?.visible) { this.spread(); if (!this.bounds.isEmpty()) this.fly(this.bounds, this.camera.position.clone().sub(this.controls.target).normalize()); } return this.draw(); }
    if (this.paths) this.paths.visible = false;
    if (this.pieces) this.pieces.visible = false;
    if (box && (came || !this.bounds.equals(box))) { this.bounds.copy(box); this.fly(this.bounds, this.camera.position.clone().sub(this.controls.target).normalize()); }
    this.draw();
  }
  /** How much of the cut is done, from 0 to 1. */
  sawn(part: number) { if (!this.saw) return; this.saw.part = part; if (calm()) { this.saw.step(0, true); this.draw(); } }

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
    for (const m of this.pieces?.children ?? []) { const k = (m as THREE.Mesh).material as THREE.Material, off = id !== undefined && m.userData.id !== id; k.transparent = off; k.opacity = off ? 0.12 : 1; k.depthWrite = !off; k.needsUpdate = true; }
    this.draw();
  }

  setPaths(chunks: Uint8Array[], layers: LayerInfo[], filaments: string[]) {
    this.clearPaths();
    const n = layers.reduce((a, l) => a + l.count, 0);
    const ends = new Float32Array(n * 4), dims = new Float32Array(n * 3), feature = new Uint8Array(n), tool = new Uint8Array(n);
    const box = new THREE.Box3();
    this.ends = []; this.raft = 1e9;
    let s = 0, li = 0, left = layers[0]?.count ?? 0;
    for (const c of chunks) {
      const d = new DataView(c.buffer, c.byteOffset, c.byteLength);
      for (let o = 0; o + 12 <= c.length; o += 12, s++) {
        while (left === 0) { this.ends.push(s); left = layers[++li].count; }
        for (let k = 0; k < 4; k++) ends[s * 4 + k] = d.getUint16(o + k * 2, true) / 100 - 50;
        dims[s * 3] = layers[li].z; dims[s * 3 + 1] = d.getUint16(o + 8, true) / 1000; dims[s * 3 + 2] = layers[li].height;
        feature[s] = c[o + 10]; tool[s] = Math.min(15, c[o + 11]);
        if (feature[s] < 10) { this.raft = Math.min(this.raft, layers[li].z - layers[li].height); box.expandByPoint(new THREE.Vector3(ends[s * 4], ends[s * 4 + 1], layers[li].z)); }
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
      uniforms: { colors: { value: FEATURE_COLORS.map(vec) }, shown: { value: FEATURE_COLORS.map(() => 1) }, tools: { value: Array.from({ length: 16 }, (_, i) => vec(filaments[i] ?? "#8b979d")) }, byTool: { value: 0 }, onlyAdded: { value: 0 } },
      vertexShader: `precision highp float;
        uniform mat4 modelViewMatrix, projectionMatrix; uniform vec3 colors[19]; uniform float shown[19]; uniform vec3 tools[16]; uniform float byTool, onlyAdded;
        in vec3 position, normal, dims; in vec4 ends; in float feature, tool; out vec3 c;
        void main(){
          int f = int(feature + .5);
          vec2 d = ends.zw - ends.xy; float len = max(length(d), 1e-4); d /= len; vec2 n = vec2(-d.y, d.x);
          vec2 p = (ends.xy + ends.zw) * .5 + d * position.x * (len + dims.y * .6) + n * position.y * dims.y * .94;
          vec3 w = vec3(d * normal.x + n * normal.y, normal.z);
          c = (byTool > .5 ? tools[int(tool + .5)] : colors[f]) * (.5 + .5 * max(dot(w, normalize(vec3(-.45, -.75, 1.1))), 0.) + .12 * w.z);
          gl_Position = (onlyAdded > .5 ? f < 10 || f > 15 : shown[f] < .5) ? vec4(2., 2., 2., 1.) : projectionMatrix * modelViewMatrix * vec4(p, dims.x + (position.z - .5) * dims.z, 1.);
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

  /** How far a raft lifts the part. */
  private raft = 0;
  /** Shows what the slicer adds around the part: supports, brim, skirt, raft and purge tower. The part itself stays as it is. */
  additions(on: boolean) {
    if (this.model) { const up = on && this.paths && this.raft < 100 && this.raft > 0.01 ? this.raft : 0; if (this.model.position.z !== up) { this.model.position.z = up; this.model.updateMatrixWorld(true); } }
    if (!this.paths || !this.model?.visible) return;
    this.paths.visible = on; this.paths.material.uniforms.onlyAdded.value = on ? 1 : 0;
    if (on) this.paths.geometry.instanceCount = this.ends.at(-1) ?? 0;
    this.draw();
  }
  /** Shows layers 1 to n. */
  showLayers(n: number) { if (this.paths) { this.paths.geometry.instanceCount = this.ends[n - 1] ?? 0; this.draw(); } }
  showFeature(i: number, on: boolean) { if (this.paths) { this.paths.material.uniforms.shown.value[i] = on ? 1 : 0; this.draw(); } }
  mode(m: "model" | "inside" | "pieces" | "paths") {
    this.shown = m;
    if (this.model) this.model.visible = this.solid && !this.saw;
    if (this.saw) this.saw.group.visible = this.solid;
    if (this.pieces) this.pieces.visible = m === "pieces";
    if (this.paths) { this.paths.visible = m === "paths"; this.paths.material.uniforms.onlyAdded.value = 0; }
    this.bounds.copy(m === "pieces" ? this.pieceBox : m === "paths" ? this.pathBox : new THREE.Box3());
    this.handles(); this.opened();
    this.spread();
  }

  /** Told on every frame how the camera is turned, and which of the set views that is. */
  turned?: (seen: number[], from: From | undefined) => void;
  private facing() {
    const d = this.camera.position.clone().sub(this.controls.target).normalize();
    return (Object.keys(FROM) as From[]).find((k) => d.dot(FROM[k]) > 0.99985);
  }
  /** Turns the camera around what it looks at, by some radians. */
  turn(across: number, up: number) {
    cancelAnimationFrame(this.moving);
    const d = this.camera.position.clone().sub(this.controls.target), far = d.length(), round = Math.atan2(d.y, d.x) - across, tilt = Math.max(0.001, Math.min(this.controls.maxPolarAngle, Math.acos(Math.max(-1, Math.min(1, d.z / far))) - up));
    this.camera.position.copy(this.controls.target).add(new THREE.Vector3(Math.sin(tilt) * Math.cos(round), Math.sin(tilt) * Math.sin(round), Math.cos(tilt)).multiplyScalar(far));
    this.controls.update(); this.draw();
  }
  look(from: From, still = false) {
    cancelAnimationFrame(this.moving);
    const box = this.bounds.isEmpty() ? new THREE.Box3(new THREE.Vector3(this.centre.x - 90, this.centre.y - 90, 0), new THREE.Vector3(this.centre.x + 90, this.centre.y + 90, 20)) : this.bounds;
    this.fly(box, FROM[from].clone(), still);
  }
  /** Steps back when something on the plate is out of sight. */
  reveal() {
    if (!this.model?.visible || this.bounds.isEmpty()) return;
    this.camera.updateMatrixWorld();
    const seen = this.things.every((t) => { const b = this.boxOf(t); return [0, 1, 2, 3, 4, 5, 6, 7].every((i) => { const p = new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(this.camera); return Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1; }); });
    if (!seen) this.fly(this.bounds, this.camera.position.clone().sub(this.controls.target).normalize());
  }
  private fly(box: THREE.Box3, dir: THREE.Vector3, still = false) {
    cancelAnimationFrame(this.moving);
    const c = box.getCenter(new THREE.Vector3()), r = Math.max(12, box.getSize(new THREE.Vector3()).length() / 2);
    const dist = r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.min(1, this.camera.aspect) * 1.12;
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
