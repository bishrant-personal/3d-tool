/** The model while it is tested: it bends, falls, breaks and turns, all from what src/trials.ts worked out. */
import * as THREE from "three";
import { type Dropped, type Loaded, type Moved, type Outcome, type Shard, type Tipped } from "../src/trials.ts";
import { swung } from "../src/moves.ts";
import { long, placed, type Track } from "../src/fall.ts";
import { GRAVITY, Rigid, STANDS, STEP, around, mul, times, type M3, type V3 } from "../src/play.ts";

/** Triangles in mm, as the part stands on the plate. */
export type Subject = { points: Float32Array; counts: number[]; colors: string[]; /** its middle on the plate */ at: THREE.Vector3 };
type Look = { bend: { value: number }; heat: { value: number }; /** how much the colours of the stress cover the part's own */ tint: { value: number } };
/** Something that goes on for a while. It answers what to say about now, and true once it is over. */
type Act = { step: (seconds: number) => boolean; say: () => string; /** straight to the end */ end: () => void };

/** No more digits than the sums are good for. */
export const two = (v: number) => v >= 100 ? (+v.toPrecision(2)).toLocaleString("en") : String(+v.toPrecision(2));
export const weight = (kg: number) => kg >= 0.95 ? `${two(kg)} kg` : `${two(kg * 1000)} g`;
const STEEL = () => new THREE.MeshStandardMaterial({ color: "#6d7a82", roughness: 0.45, metalness: 0.35 });
const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const m4 = (m: M3, at: ArrayLike<number>) => new THREE.Matrix4().set(m[0], m[1], m[2], at[0], m[3], m[4], m[5], at[1], m[6], m[7], m[8], at[2], 0, 0, 0, 1);
/** Where a stiff body puts its own points. */
const pose = (r: Rigid) => { const c = mul(r.turn, r.heft.middle); return m4(r.turn, [r.middle[0] - c[0], r.middle[1] - c[1], r.middle[2] - c[2]]); };

type Piece = { mesh: THREE.Mesh; /** part of the solid that broke */ broke: boolean; middle: V3 };

export class Stage {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private extra = new THREE.Group();
  /** Pieces that aren't out yet. They are drawn without any size, so the graphics card has them before they are needed. */
  private soon = new THREE.Group();
  /** A bit of what the weight and the ring are made of, for the same reason: a shader takes longer to make than a picture may. */
  private steel = new THREE.Mesh(new THREE.BoxGeometry(), STEEL());
  private look: Look = { bend: { value: 0 }, heat: { value: 0 }, tint: { value: 0 } };
  private ring?: THREE.Sprite;
  private act?: Act;
  readonly of: Subject;
  private readonly css: (name: string) => string;
  private whole: THREE.Mesh;
  private stand = 0;
  private span: number;
  private size: THREE.Vector3;
  /** Room the test takes up, for the camera. */
  room = new THREE.Box3();

  constructor(of: Subject, css: (name: string) => string) {
    this.of = of; this.css = css;
    this.group.position.copy(of.at);
    this.group.add(this.body, this.extra, this.soon); this.soon.scale.setScalar(0);
    const box = new THREE.Box3().setFromArray(of.points as unknown as number[]); this.size = box.getSize(new THREE.Vector3()); this.span = Math.max(...this.size.toArray());
    this.whole = this.mesh(of.points, Stage.shells(of.points, of.counts));
    this.body.add(this.whole);
    const dot = new THREE.DataTexture(new Uint8Array(4), 1, 1); dot.colorSpace = THREE.SRGBColorSpace; dot.needsUpdate = true; this.steel.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, depthTest: false, transparent: true })));
    this.set(0);
  }
  /** The shell each corner is in. */
  private static shells(points: Float32Array, counts: number[]) { const out = new Uint16Array(points.length / 3); let i = 0; counts.forEach((n, s) => out.fill(s, i, i += n * 3)); return out; }
  private colour(shell: number) { return this.of.colors[shell] ?? this.of.colors[0]; }
  private mesh(points: Float32Array, shell: ArrayLike<number>, how: { bend?: Float32Array; heat?: Float32Array; paint?: (shell: number) => THREE.Color } = {}) {
    const g = new THREE.BufferGeometry(), n = points.length / 3, own = new Float32Array(3 * n), known = new Map<number, THREE.Color>();
    for (let i = 0; i < n; i++) { let c = known.get(shell[i]); if (!c) known.set(shell[i], c = how.paint?.(shell[i]) ?? new THREE.Color(this.colour(shell[i]))); own[i * 3] = c.r; own[i * 3 + 1] = c.g; own[i * 3 + 2] = c.b; }
    g.setAttribute("position", new THREE.BufferAttribute(points, 3)); g.setAttribute("own", new THREE.BufferAttribute(own, 3));
    g.setAttribute("bend", new THREE.BufferAttribute(how.bend ?? new Float32Array(3 * n), 3)); g.setAttribute("heat", new THREE.BufferAttribute(how.heat ?? new Float32Array(n), 1));
    g.computeVertexNormals();
    const m = new THREE.MeshStandardMaterial({ roughness: 0.65, side: THREE.DoubleSide }), look = this.look;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { bendBy: look.bend, heatBy: look.heat, tintBy: look.tint });
      s.vertexShader = s.vertexShader.replace("void main() {", "attribute vec3 bend, own; attribute float heat; uniform float bendBy; varying vec3 vOwn; varying float vHeat;\nvoid main() {").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed += bend * bendBy; vOwn = own; vHeat = heat;");
      // Calm to breaking: the blue, green, yellow and red of .strain in ui/panel.html, mixed the way a page mixes them. Both faces get them, because some files have their triangles inside out.
      // Stress falls off fast around the weakest place, so the lower part of the scale is stretched to let that be seen. Both ends stay where they are.
      s.fragmentShader = s.fragmentShader.replace("void main() {", `uniform float heatBy, tintBy; varying vec3 vOwn; varying float vHeat;
        vec3 ramp(float t) { vec3 a = vec3(50., 121., 207.), b = vec3(56., 181., 110.), c = vec3(240., 198., 50.), d = vec3(220., 50., 38.), s = (t < .33 ? mix(a, b, t / .33) : t < .7 ? mix(b, c, (t - .33) / .37) : mix(c, d, min(1., (t - .7) / .3))) / 255.; return pow((s + .055) / 1.055, vec3(2.4)); }
        void main() {`).replace("#include <color_fragment>", "diffuseColor.rgb = mix(gl_FrontFacing ? vOwn : mix(vOwn, vec3(1.), .45), ramp(pow(clamp(vHeat * heatBy, 0., 1.), .65)), tintBy);");
    };
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    return mesh;
  }
  private static clear(g: THREE.Group, keep?: THREE.Object3D) {
    for (const o of [...g.children]) if (o !== keep) { o.traverse((x) => { const m = x as THREE.Mesh; if (!(x instanceof THREE.Sprite)) m.geometry?.dispose(); const k = m.material as THREE.SpriteMaterial | undefined; k?.map?.dispose(); k?.dispose(); }); }
    g.clear(); if (keep) g.add(keep);
  }
  /** Where the points of the file go when the part stands on one of its sides, on the plate and around its middle. */
  private standing(stand: number): THREE.Matrix4 {
    const t = STANDS[stand].turn, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], p = this.of.points;
    for (let i = 0; i < p.length; i += 3) { const v = mul(t, [p[i], p[i + 1], p[i + 2]]); for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], v[k]); high[k] = Math.max(high[k], v[k]); } }
    this.room.set(new THREE.Vector3(...low as V3), new THREE.Vector3(...high as V3));
    const by: V3 = [-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2]];
    this.room.translate(new THREE.Vector3(...by));
    return m4(t, by);
  }
  private home = new THREE.Matrix4();
  /** Whole and still, on one of its sides. */
  set(stand: number) {
    this.act = undefined; this.stand = stand;
    Stage.clear(this.body, this.whole); Stage.clear(this.extra); if (!this.waiting) Stage.clear(this.soon, this.steel); this.ring = this.nearest = undefined;
    this.whole.visible = true; this.look.bend.value = this.look.heat.value = this.look.tint.value = 0;
    this.home = this.standing(stand); this.whole.matrix.copy(this.home);
  }
  /** The room in the world's own mm. */
  box() { return this.room.clone().translate(this.of.at); }

  private mark(at: V3, m: THREE.Matrix4) {
    if (!this.ring) {
      const c = document.createElement("canvas"); c.width = c.height = 96;
      const x = c.getContext("2d", { willReadFrequently: true })!; x.lineWidth = 15; x.strokeStyle = "#fff"; x.beginPath(); x.arc(48, 48, 36, 0, 7); x.stroke(); x.lineWidth = 9; x.strokeStyle = this.css("--bad"); x.beginPath(); x.arc(48, 48, 36, 0, 7); x.stroke();
      this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); this.ring.renderOrder = 6; this.ring.scale.setScalar(this.span * 0.1);
      (this.ring.material.map as THREE.CanvasTexture).colorSpace = THREE.SRGBColorSpace;
      this.extra.add(this.ring);
    }
    this.ring.position.set(...at).applyMatrix4(m);
  }
  /** Puts the colours and the bending of a result on the part, unseen until it plays. */
  give(o: Loaded | Dropped) {
    if (this.whole.geometry.getAttribute("heat").array === o.heat) return;
    const made = this.mesh(o.points, Stage.shells(o.points, o.counts), o); this.whole.geometry.dispose(); this.whole.geometry = made.geometry; (made.material as THREE.Material).dispose();
  }
  /** How much larger than life the bending is drawn: a round number. */
  private larger(bend: Float32Array) {
    let most = 0; for (let i = 0; i < bend.length; i += 3) most = Math.max(most, bend[i] ** 2 + bend[i + 1] ** 2 + bend[i + 2] ** 2);
    const by = 0.07 * this.span / (Math.sqrt(most) || 1); if (by <= 1.5) return 1;
    const ten = 10 ** Math.floor(Math.log10(by)); return Math.min(100_000, [5, 2, 1].find((n) => n * ten <= by)! * ten);
  }
  /** Makes the pieces one by one, so that no picture waits for all of them, and takes them out when it is time. */
  private pieces(shards: Shard[]) {
    if (this.waiting?.of !== shards) { Stage.clear(this.soon, this.steel); this.waiting = { of: shards, made: [] }; }
    const { made } = this.waiting, next = () => { const s = shards[made.length]; if (!s) return; const mesh = this.mesh(s.points, s.shell, { bend: s.bend, heat: s.heat }); this.soon.add(mesh); made.push(mesh); };
    return { next, out: (): Piece[] => { while (made.length < shards.length) next(); this.waiting = undefined; this.whole.visible = false; this.body.add(...made); return shards.map((s, i) => ({ mesh: made[i], broke: s.broke, middle: s.heft.middle })); } };
  }
  private waiting?: { of: Shard[]; made: THREE.Mesh[] };
  /** Makes one piece ahead of time, and says whether there are more to make. */
  prepare(o: Outcome): boolean { const shards = (o.test === "load" || o.test === "drop") && o.shards; if (!shards) return false; this.pieces(shards).next(); return this.waiting!.made.length < shards.length; }
  /** Puts every piece where it is after some seconds, and none of them under the floor. */
  private follow(all: Piece[], track: Track, time: number) { all.forEach((x, i) => placed(track, i, x.middle, time, x.mesh.matrix)); this.lift(...all.map((x) => x.mesh)); }

  /** The piece a place on the part went with. */
  private nearest?: THREE.Object3D;
  private beside(at: V3, loose: Piece[]) {
    if (!this.nearest) { let least = Infinity; for (const { mesh, broke } of loose) { if (!broke) continue; const p = mesh.geometry.getAttribute("position").array; for (let i = 0; i < p.length; i += 9) { const d = Math.hypot(p[i] - at[0], p[i + 1] - at[1], p[i + 2] - at[2]); if (d < least) { least = d; this.nearest = mesh; } } } }
    return this.nearest!.matrix;
  }

  /** Lifts what is bent until none of it is under the floor. */
  private lift(...all: THREE.Object3D[]) {
    const by = this.look.bend.value; if (Math.abs(by) < 1e-4) return; let low = 0;
    for (const mesh of all) { const g = (mesh as THREE.Mesh).geometry, p = g.getAttribute("position").array, b = g.getAttribute("bend").array, e = mesh.matrix.elements; for (let i = 0; i < p.length; i += 3) low = Math.min(low, e[2] * (p[i] + by * b[i]) + e[6] * (p[i + 1] + by * b[i + 1]) + e[10] * (p[i + 2] + by * b[i + 2]) + e[14]); }
    // All by the same, or the pieces would be moved into each other.
    if (low < 0) for (const mesh of all) mesh.matrix.premultiply(new THREE.Matrix4().makeTranslation(0, 0, -low));
  }

  play(o: Outcome, still: boolean) {
    this.set("stand" in o ? o.stand : 0);
    this.act = o.test === "load" ? this.load(o) : o.test === "drop" ? this.drop(o) : o.test === "tip" ? this.tip(o) : o.test === "moves" ? this.moves(o) : undefined;
    if (still) this.finish(); else this.act?.step(0);
  }
  /** Moves on, and says true when there is nothing more to see. */
  step(seconds: number) { const over = this.act ? this.act.step(seconds) : true; if (over) this.gather(); return over; }
  say() { return this.act?.say() ?? ""; }
  finish() { this.act?.end(); this.gather(); }
  /** Pieces can end up outside of what was in view. Then the view is of all of them. */
  private gather() {
    const all = new THREE.Box3(), seen = this.body.children.filter((m) => m.visible) as THREE.Mesh[], v = new THREE.Vector3(); if (seen.length < 2 || this.whole.visible) return;
    for (const m of seen) { const p = m.geometry.getAttribute("position").array; for (let i = 0; i < p.length; i += 3) all.expandByPoint(v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m.matrix)); }
    if (!this.room.containsBox(all)) this.room.copy(all);
  }

  private load(o: Loaded): Act {
    this.give(o);
    const drawn = this.larger(o.bend), top = Math.min(o.kg, o.breaks), way = new THREE.Vector3(...o.push).transformDirection(this.home), spot = new THREE.Vector3(...o.spot).applyMatrix4(this.home), side = o.where === "side";
    const r = Math.max(this.span * 0.045, Math.min(this.span * 0.13, 7 * Math.cbrt(o.kg))), metal = STEEL(), load = new THREE.Group();
    // A weight with a grip on top, or an arrow that pushes.
    if (side) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, r * 2.2, 20), metal), tip = new THREE.Mesh(new THREE.ConeGeometry(r * 0.75, r * 1.3, 28), metal); rod.position.y = -r * 2.3; tip.position.y = -r * 0.65; load.add(rod, tip); load.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way); }
    else { const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r, r * 1.15, 36), metal), grip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.42, r * 0.13, 12, 28), metal); disc.position.y = r * 0.58; grip.position.y = r * 1.3; load.add(disc, grip); load.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)); }
    this.extra.add(load);
    this.room.expandByPoint(spot.clone().addScaledVector(way, -r * 3.5));
    const COME = 0.45, PRESS = 2.4; const pieces = o.shards && this.pieces(o.shards); let t = 0, loose: Piece[] | undefined, fell = 0;
    const show = () => {
      const share = ease((t - COME) / PRESS), away = 1 - ease(t / COME); this.look.bend.value = drawn * share; this.look.heat.value = share; this.look.tint.value = ease(t / COME);
      this.whole.matrix.copy(this.home); this.lift(this.whole);
      load.position.copy(spot).addScaledVector(way, -away * this.span * 0.35 + o.sag * drawn * share); load.position.z += this.whole.matrix.elements[14] - this.home.elements[14];
      if (t > COME) this.mark(o.weak.at, this.whole.matrix);
    };
    const step = (s: number) => {
      t += s;
      if (loose) {
        this.look.bend.value *= Math.exp(-s * 14); this.follow(loose, o.parts!, t - fell);
        this.mark(o.weak.at, this.beside(o.weak.at, loose));
        // The weight is taken off as soon as it gives way.
        load.position.addScaledVector(way, -s * this.span * (side ? 0.6 : 2.2)); load.visible = t - fell < 0.6;
        return t - fell > Math.max(1.4, long(o.parts!));
      }
      show(); pieces?.next();
      if (t < COME + PRESS) return false;
      if (!pieces) return true;
      if (t < COME + PRESS + 0.35) return false;
      fell = t; loose = pieces.out(); this.follow(loose, o.parts!, 0);
      return false;
    };
    return { step, end: () => { t = COME + PRESS; show(); }, say: () => { const now = top * ease((t - COME) / PRESS); return loose ? `Broke at ${weight(o.breaks)}` : `${weight(now)}${drawn > 1 ? `, bending drawn ${drawn.toLocaleString("en")} times larger` : ""}`; } };
  }

  private drop(o: Dropped): Act {
    this.give(o);
    const { fall } = o, drawn = this.larger(o.bend), wide = this.span * 0.75, pieces = o.shards && this.pieces(o.shards); this.room.set(new THREE.Vector3(-wide, -wide, 0), new THREE.Vector3(wide, wide, this.span * 1.35));
    const HOLD = 1.1; let t = 0, loose: Piece[] | undefined;
    const show = (s: number) => {
      const after = t - fall.lands, at = (track: Track, time: number) => { placed(track, 0, o.heft.middle, time, this.whole.matrix); this.lift(this.whole); };
      if (after < HOLD) {
        // It is pressed in the deepest when it breaks, and whole ones spring back from there.
        const share = after < 0 ? 0 : Math.sin(Math.min(1, after / 0.3) * Math.PI / 2); this.look.bend.value = drawn * share * (o.shards ? 1 : 1 - ease((after - 0.7) / 0.4)); this.look.heat.value = share; this.look.tint.value = Math.min(1, share * 3);
        at(fall.whole, t); if (after >= 0) this.mark(o.weak.at, this.whole.matrix); return;
      }
      this.look.bend.value *= Math.exp(-s * 14); this.look.heat.value = this.look.tint.value = 1;
      if (pieces) { loose ??= pieces.out(); this.follow(loose, fall.then, after - HOLD); this.mark(o.weak.at, this.beside(o.weak.at, loose)); }
      else { at(fall.then, after - HOLD); this.mark(o.weak.at, this.whole.matrix); }
    };
    const rests = fall.lands + HOLD + Math.max(1.2, long(fall.then));
    return { step: (s) => { t += s; pieces?.next(); show(s); return t > rests; }, end: () => { t = rests; show(1e3); }, say: () => t < fall.lands ? `${two((fall.enters / 1000 + GRAVITY * t))} m/s` : t < fall.lands + HOLD ? `${o.height >= o.surely ? "Breaks at" : "Hits with"} ${two(o.force)} N${drawn > 1 ? `, bending drawn ${drawn.toLocaleString("en")} times larger` : ""}` : loose ? `Broke into ${loose.length} pieces` : "" };
  }

  private tip(o: Tipped): Act {
    const { stance: a } = o, turn = STANDS[o.stand].turn, axis: V3 = [-a.way[1], a.way[0], 0], shift = new THREE.Vector3().setFromMatrixPosition(this.home), over: V3 = [a.over[0] + shift.x, a.over[1] + shift.y, 0], high = this.size.length() * 0.62;
    this.room.expandByPoint(new THREE.Vector3(...a.way).multiplyScalar(high)); this.room.expandByPoint(new THREE.Vector3(0, 0, high));
    const lean = (deg: number) => { const m = around(axis, deg * Math.PI / 180), c = mul(m, over); const at = m4(m, [over[0] - c[0], over[1] - c[1], 0]).multiply(this.home), e = at.elements; let low = Infinity; const p = o.hull; for (let i = 0; i < p.length; i += 3) low = Math.min(low, e[2] * p[i] + e[6] * p[i + 1] + e[10] * p[i + 2] + e[14]); return at.premultiply(new THREE.Matrix4().makeTranslation(0, 0, -low)); };
    const free = (deg: number) => { const m = lean(deg), r = new Rigid(o.heft, o.corners, times(around(axis, deg * Math.PI / 180), turn), new THREE.Vector3(...o.heft.middle).applyMatrix4(m).toArray() as V3, o.hull); r.bounce = 0.2; return r; };
    type Leg = { to: number; long: number } | "go";
    const legs: Leg[] = a.stands ? [{ to: a.angle * 0.55, long: 0.9 }, "go", { to: a.angle, long: 1.8 }, { to: a.angle, long: 0.6 }, { to: a.angle + 1.2, long: 0.2 }, "go"] : ["go"];
    let leg = 0, at = 0, deg = 0, from = 0, b: Rigid | undefined, left = 0, tipped = false;
    const step = (s: number) => {
      const now = legs[leg]; if (!now) return true;
      at += s;
      if (now === "go") {
        b ??= free(deg); tipped = leg === legs.length - 1;
        for (left -= s; left < 0; left += STEP) b.step(STEP);
        this.whole.matrix.copy(pose(b));
        const done = b.still > 0.3 || at > 6; deg = Math.acos(Math.max(-1, Math.min(1, times(b.turn, [turn[0], turn[3], turn[6], turn[1], turn[4], turn[7], turn[2], turn[5], turn[8]])[8]))) * 180 / Math.PI;
        if (done) { leg++; if (legs[leg]) { b = undefined; deg = from = 0; this.whole.matrix.copy(this.home); } at = left = 0; }
      } else { deg = from + (now.to - from) * ease(at / now.long); this.whole.matrix.copy(lean(deg)); if (at >= now.long) { from = deg; at = 0; leg++; } }
      return !legs[leg];
    };
    return { step, end: () => { leg = legs.length - 1; deg = from = a.stands ? a.angle + 1.2 : 0; for (let i = 0; i < 400 && !step(1 / 60); i++); }, say: () => tipped ? a.stands ? `Fell at ${two(a.angle)}°` : "It falls over" : `Leaning ${Math.round(deg)}°` };
  }

  private moves(o: Moved): Act {
    // Neighbouring parts of one colour get lighter and darker shades, so that each can be followed.
    const paint = (part: number) => (shell: number) => { const c = new THREE.Color(this.colour(shell)), h = c.getHSL({ h: 0, s: 0, l: 0 }); return c.setHSL(h.h, h.s, Math.max(0.12, Math.min(0.88, h.l + (part % 3 - 1) * 0.13))); };
    const p = this.of.points, sorted: { points: number[][]; shells: number[] }[] = Array.from({ length: o.parts }, () => ({ points: [], shells: [] }));
    let i = 0; const chunks: { part: number; from: number; to: number; shell: number }[] = []; this.of.counts.forEach((n, s) => { chunks.push({ part: o.of[s], from: i, to: i += n * 9, shell: s }); });
    if (o.parts < 2) return { step: () => true, end: () => {}, say: () => "" };
    this.whole.visible = false;
    const meshes = sorted.map((_, part) => {
      const mine = chunks.filter((c) => c.part === part), long = mine.reduce((a, c) => a + c.to - c.from, 0), points = new Float32Array(long), shell = new Uint8Array(long / 3); let q = 0;
      for (const c of mine) { points.set(p.subarray(c.from, c.to), q); shell.fill(c.shell, q / 3, (q += c.to - c.from) / 3); }
      const m = this.mesh(points, shell, { paint: paint(part) }); m.matrix.copy(this.home); this.body.add(m); return m;
    });
    const spin = (at: V3, axis: V3, angle: number) => { const m = around(axis, angle), c = mul(m, at); return m4(m, [at[0] - c[0], at[1] - c[1], at[2] - c[2]]); };
    const g = o.gears, fastest = g ? Math.max(...g.rates.map(Math.abs)) : 1, ONE = 0.55, PAUSE = 0.8, L = o.leaves.length, away = L * ONE + PAUSE, long = L ? Math.max(8, 2 * away + PAUSE) : 9;
    const clear = this.room.clone(); for (const l of o.leaves) for (const c of [clear.min.clone(), clear.max.clone()]) this.room.expandByPoint(c.addScaledVector(new THREE.Vector3(...l.way), l.far));
    const dips = o.swings.some((s) => Math.abs(new THREE.Vector3(...s.axis).transformDirection(this.home).z) < 0.99) || o.leaves.some((l) => new THREE.Vector3(...l.way).transformDirection(this.home).z < -0.01);
    let t = 0;
    const show = () => {
      const soft = ease(t / 0.8) * ease((long - t) / 0.8);
      if (g) { const drive = t * 1.9 / fastest, hold = g.ring; g.rates.forEach((r, k) => { if (!r) return; const m = spin(g.at[k], [0, 0, 1], r * drive); if (hold !== undefined) m.premultiply(spin(g.at[hold], [0, 0, 1], -g.rates[hold] * drive)); meshes[k].matrix.copy(this.home).multiply(m); }); }
      for (const [part, m] of swung(o.swings, t, soft)) meshes[part].matrix.copy(this.home).multiply(m4(m.turn, m.shift));
      o.leaves.forEach((l, k) => { const far = l.far * (ease((t - k * ONE) / ONE) - ease((t - away - (L - 1 - k) * ONE) / ONE)); const m = new THREE.Matrix4().makeTranslation(l.way[0] * far, l.way[1] * far, l.way[2] * far); if (l.pitch) m.multiply(spin(o.middles[l.part], l.way, 2 * Math.PI * far / l.pitch)); meshes[l.part].matrix.copy(this.home).multiply(m); });
      // What moves down lifts the rest, as it would on a table.
      if (!dips) return; let low = 0; for (const m of meshes) { const p = m.geometry.getAttribute("position").array, e = m.matrix.elements; for (let i = 0; i < p.length; i += 3) low = Math.min(low, e[2] * p[i] + e[6] * p[i + 1] + e[10] * p[i + 2] + e[14]); }
      if (low < 0) for (const m of meshes) m.matrix.premultiply(new THREE.Matrix4().makeTranslation(0, 0, -low));
    };
    return { step: (s) => { t = Math.min(long, t + s); show(); return t >= long; }, end: () => { t = L ? away - PAUSE / 2 : 1.1; show(); }, say: () => "" };
  }

  /** Takes it all away. */
  gone() { Stage.clear(this.body); Stage.clear(this.extra); Stage.clear(this.soon); this.whole.geometry.dispose(); this.nearest = undefined; this.group.removeFromParent(); }
}
