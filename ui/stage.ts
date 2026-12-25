/** The model while it is tested: it bends, falls, breaks and turns, all from what src/trials.ts worked out. */
import * as THREE from "three";
import { above, type Dropped, type Loaded, type Moved, type Outcome, type Shard, type Tipped } from "../src/trials.ts";
import { GRAVITY, Rigid, STANDS, STEP, around, mul, times, type M3, type V3 } from "../src/play.ts";

/** Triangles in mm, as the part stands on the plate. */
export type Subject = { points: Float32Array; counts: number[]; colors: string[]; /** its middle on the plate */ at: THREE.Vector3 };
type Look = { bend: { value: number }; heat: { value: number }; /** how much the colours of the stress cover the part's own */ tint: { value: number } };
/** Something that goes on for a while. It answers what to say about now, and true once it is over. */
type Act = { step: (seconds: number) => boolean; say: () => string; /** straight to the end */ end: () => void };

/** No more digits than the sums are good for. */
export const two = (v: number) => v >= 100 ? (+v.toPrecision(2)).toLocaleString("en") : String(+v.toPrecision(2));
export const weight = (kg: number) => kg >= 0.95 ? `${two(kg)} kg` : `${two(kg * 1000)} g`;
const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const m4 = (m: M3, at: ArrayLike<number>) => new THREE.Matrix4().set(m[0], m[1], m[2], at[0], m[3], m[4], m[5], at[1], m[6], m[7], m[8], at[2], 0, 0, 0, 1);
/** Where a stiff body puts its own points. */
const pose = (r: Rigid) => { const c = mul(r.turn, r.heft.middle); return m4(r.turn, [r.middle[0] - c[0], r.middle[1] - c[1], r.middle[2] - c[2]]); };

export class Stage {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private extra = new THREE.Group();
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
    this.group.add(this.body, this.extra);
    const box = new THREE.Box3().setFromArray(of.points as unknown as number[]); this.size = box.getSize(new THREE.Vector3()); this.span = Math.max(...this.size.toArray());
    const shell = new Uint8Array(of.points.length / 3); { let i = 0; of.counts.forEach((n, s) => shell.fill(s, i, i += n * 3)); }
    this.whole = this.mesh(of.points, shell);
    this.body.add(this.whole);
    this.set(0);
  }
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
      // Calm to breaking: blue, green, yellow, red. The inside, seen through a crack, is paler than the skin.
      s.fragmentShader = s.fragmentShader.replace("void main() {", `uniform float heatBy, tintBy; varying vec3 vOwn; varying float vHeat;
        vec3 ramp(float t) { vec3 a = vec3(.03, .2, .62), b = vec3(.04, .46, .16), c = vec3(.88, .56, .03), d = vec3(.72, .03, .02); return t < .33 ? mix(a, b, t * 3.) : t < .7 ? mix(b, c, (t - .33) / .37) : mix(c, d, min(1., (t - .7) / .3)); }
        void main() {`).replace("#include <color_fragment>", "diffuseColor.rgb = mix(gl_FrontFacing ? vOwn : mix(vOwn, vec3(1.), .45), ramp(clamp(vHeat * heatBy, 0., 1.)), gl_FrontFacing ? .92 * tintBy : 0.);");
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
    Stage.clear(this.body, this.whole); Stage.clear(this.extra); this.ring = this.nearest = undefined;
    this.whole.visible = true; this.look.bend.value = this.look.heat.value = this.look.tint.value = 0;
    this.home = this.standing(stand); this.whole.matrix.copy(this.home);
  }
  /** The room in the world's own mm. */
  box() { return this.room.clone().translate(this.of.at); }

  private mark(at: V3, m: THREE.Matrix4) {
    if (!this.ring) {
      const c = document.createElement("canvas"); c.width = c.height = 96;
      const x = c.getContext("2d")!; x.lineWidth = 15; x.strokeStyle = "#fff"; x.beginPath(); x.arc(48, 48, 36, 0, 7); x.stroke(); x.lineWidth = 9; x.strokeStyle = this.css("--bad"); x.beginPath(); x.arc(48, 48, 36, 0, 7); x.stroke();
      this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true })); this.ring.renderOrder = 6; this.ring.scale.setScalar(this.span * 0.1);
      (this.ring.material.map as THREE.CanvasTexture).colorSpace = THREE.SRGBColorSpace;
      this.extra.add(this.ring);
    }
    this.ring.position.set(...at).applyMatrix4(m);
  }
  private give(bend: Float32Array, heat: Float32Array) { const g = this.whole.geometry; g.setAttribute("bend", new THREE.BufferAttribute(bend, 3)); g.setAttribute("heat", new THREE.BufferAttribute(heat, 1)); }
  /** How much larger than life the bending is drawn: a round number. */
  private larger(bend: Float32Array) {
    let most = 0; for (let i = 0; i < bend.length; i += 3) most = Math.max(most, bend[i] ** 2 + bend[i + 1] ** 2 + bend[i + 2] ** 2);
    const by = 0.07 * this.span / (Math.sqrt(most) || 1); if (by <= 1.5) return 1;
    const ten = 10 ** Math.floor(Math.log10(by)); return Math.min(100_000, [5, 2, 1].find((n) => n * ten <= by)! * ten);
  }
  /** Loose pieces, each falling on its own. Those that are held stay. */
  private scatter(shards: Shard[], from: THREE.Matrix4, turn: M3, how: (s: Shard, i: number, low: number) => { speed: V3; spin: V3 } | undefined) {
    this.whole.visible = false;
    return shards.map((s, i) => {
      const mesh = this.mesh(s.points, s.shell, { bend: s.bend, heat: s.heat }); mesh.matrix.copy(from); this.body.add(mesh);
      const middle = new THREE.Vector3(...s.heft.middle).applyMatrix4(from).toArray() as V3, r = new Rigid(s.heft, s.corners, turn, middle), start = how(s, i, r.lowest());
      if (start) { r.speed = start.speed; r.spin = start.spin; }
      const low = [0, 1, 2].map((k) => Math.min(...s.corners.map((c) => c[k]))), size = low.map((l, k) => Math.max(...s.corners.map((c) => c[k])) - l).sort((a, b) => a - b);
      return { mesh, r, broke: s.broke, loose: !!start, wide: (size[0] + size[1]) / 4 };
    });
  }

  /** The piece a place on the part went with. */
  private nearest?: THREE.Object3D;
  private beside(at: V3, loose: ReturnType<Stage["scatter"]>) {
    if (!this.nearest) { let least = Infinity; for (const { mesh, broke } of loose) { if (!broke) continue; const p = mesh.geometry.getAttribute("position").array; for (let i = 0; i < p.length; i += 9) { const d = Math.hypot(p[i] - at[0], p[i + 1] - at[1], p[i + 2] - at[2]); if (d < least) { least = d; this.nearest = mesh; } } } }
    return this.nearest!.matrix;
  }
  /** Pieces don't push on each other in the sums, so those that lie in one place are eased apart. */
  private static part(loose: ReturnType<Stage["scatter"]>) {
    for (const [i, a] of loose.entries()) for (const b of loose.slice(i + 1)) {
      const x = b.r.middle[0] - a.r.middle[0], y = b.r.middle[1] - a.r.middle[1], d = Math.hypot(x, y) || 1, over = Math.min(1.5, (a.wide + b.wide - Math.hypot(d, b.r.middle[2] - a.r.middle[2])) * 0.12); if (over <= 0) continue;
      const share = !a.loose ? 0 : !b.loose ? 1 : b.r.heft.mass / (a.r.heft.mass + b.r.heft.mass);
      for (const [k, v] of [x / d, y / d].entries()) { a.r.middle[k] -= v * over * share; b.r.middle[k] += v * over * (1 - share); }
    }
  }

  play(o: Outcome, still: boolean) {
    this.set("stand" in o ? o.stand : 0);
    this.act = o.test === "load" ? this.load(o) : o.test === "drop" ? this.drop(o) : o.test === "tip" ? this.tip(o) : o.test === "moves" ? this.moves(o) : undefined;
    if (still) this.finish(); else this.act?.step(0);
  }
  /** Moves on, and says true when there is nothing more to see. */
  step(seconds: number) { return this.act ? this.act.step(seconds) : true; }
  say() { return this.act?.say() ?? ""; }
  finish() { this.act?.end(); }
  /** Runs an act to its end without showing it. */
  private static rush(step: (s: number) => boolean) { return () => { for (let i = 0; i < 4000 && !step(1 / 60); i++); }; }

  private load(o: Loaded): Act {
    this.give(o.bend, o.heat);
    const drawn = this.larger(o.bend), top = Math.min(o.kg, o.breaks), way = new THREE.Vector3(...o.push).transformDirection(this.home), spot = new THREE.Vector3(...o.spot).applyMatrix4(this.home), side = o.where === "side";
    const r = Math.max(this.span * 0.045, Math.min(this.span * 0.13, 7 * Math.cbrt(o.kg))), metal = new THREE.MeshStandardMaterial({ color: "#6d7a82", roughness: 0.45, metalness: 0.35 }), load = new THREE.Group();
    // A weight with a grip on top, or an arrow that pushes.
    if (side) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.28, r * 0.28, r * 2.2, 20), metal), tip = new THREE.Mesh(new THREE.ConeGeometry(r * 0.75, r * 1.3, 28), metal); rod.position.y = -r * 2.3; tip.position.y = -r * 0.65; load.add(rod, tip); load.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way); }
    else { const disc = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r, r * 1.15, 36), metal), grip = new THREE.Mesh(new THREE.TorusGeometry(r * 0.42, r * 0.13, 12, 28), metal); disc.position.y = r * 0.58; grip.position.y = r * 1.3; load.add(disc, grip); load.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)); }
    this.extra.add(load);
    this.room.expandByPoint(spot.clone().addScaledVector(way, -r * 3.5));
    const COME = 0.45, PRESS = 2.4; let t = 0, loose: ReturnType<Stage["scatter"]> | undefined, left = 0, fell = 0;
    const show = () => {
      const share = ease((t - COME) / PRESS), away = 1 - ease(t / COME); this.look.bend.value = drawn * share; this.look.heat.value = share; this.look.tint.value = ease(t / COME);
      load.position.copy(spot).addScaledVector(way, -away * this.span * 0.35 + o.sag * drawn * share);
      if (t > COME) this.mark(o.weak.at, this.home);
    };
    const step = (s: number) => {
      t += s;
      if (loose) {
        left -= s; for (; left < 0; left += STEP) for (const x of loose) if (x.loose) x.r.step(STEP);
        Stage.part(loose);
        for (const x of loose) if (x.loose) x.mesh.matrix.copy(pose(x.r));
        this.mark(o.weak.at, this.beside(o.weak.at, loose));
        this.look.bend.value *= Math.exp(-s * 14); this.look.tint.value = 1 - ease((t - fell) / 1.4);
        if (!side) { load.position.z = Math.max(0, load.position.z - 9810 * (t - fell) * s); }
        return t - fell > 1.4 && loose.every((x) => !x.loose || x.r.still > 0.3) || t - fell > 5;
      }
      show();
      if (t < COME + PRESS) return false;
      if (!o.shards) return true;
      if (t < COME + PRESS + 0.35) return false;
      fell = t; const out = way.clone().multiplyScalar(side ? 140 : 20);
      loose = this.scatter(o.shards, this.home, STANDS[o.stand].turn, (_, i, low) => low < 0.6 ? undefined : { speed: [out.x, out.y, out.z], spin: side ? [-way.y * 1.5, way.x * 1.5, 0] : [0.6 * Math.cos(i), 0.6 * Math.sin(i), 0] });
      return false;
    };
    return { step, end: () => { t = COME + PRESS; show(); }, say: () => { const now = top * ease((t - COME) / PRESS); return loose ? `Broke at ${weight(o.breaks)}` : `${weight(now)}${drawn > 1 ? `, bending drawn ${drawn.toLocaleString("en")} times larger` : ""}`; } };
  }

  private drop(o: Dropped): Act {
    this.give(o.bend, o.heat);
    // The start of a long fall is left out of the picture, and it enters with the speed it would have by then.
    const start = above(o.corners, o.heft.middle, o.turn, 0), seen = Math.min(o.height, this.span * 1.5), drawn = this.larger(o.bend), b = new Rigid(o.heft, o.corners, o.turn, [0, 0, start[2] + seen]);
    b.speed[2] = -Math.sqrt(2 * GRAVITY * 1000 * (o.height - seen));
    const wide = this.span * 0.75; this.room.set(new THREE.Vector3(-wide, -wide, 0), new THREE.Vector3(wide, wide, this.span * 1.35));
    let t = 0, left = 0, hit = -1, loose: ReturnType<Stage["scatter"]> | undefined, before: V3 = [0, 0, 0];
    this.whole.matrix.copy(pose(b));
    const HOLD = 1.1;
    const step = (s: number) => {
      t += s;
      if (hit < 0) {
        for (left -= s; left < 0 && !b.struck; left += STEP) { before = [...b.speed]; b.step(STEP); }
        this.whole.matrix.copy(pose(b)); if (b.struck) { hit = t; left = 0; } return t > 8;
      }
      if (t < hit + HOLD) { const share = Math.sin(Math.min(1, (t - hit) / 0.3) * Math.PI / 2); this.look.bend.value = drawn * share * (o.shards ? 1 : 1 - ease((t - hit - 0.7) / 0.4)); this.look.heat.value = share; this.look.tint.value = Math.min(1, share * 3); this.mark(o.weak.at, this.whole.matrix); return false; }
      if (o.shards && !loose) {
        const c = b.middle;
        loose = this.scatter(o.shards, this.whole.matrix, b.turn, (x) => { const m = new THREE.Vector3(...x.heft.middle).applyMatrix4(this.whole.matrix), d = [m.x - c[0], m.y - c[1], 0], far = Math.hypot(...d) || 1, out = 90 + this.span * 1.2; return { speed: [d[0] / far * out, d[1] / far * out, Math.min(500, -before[2] * 0.12)], spin: [-d[1] / far * 3, d[0] / far * 3, 0] }; });
      }
      const calm = ease((t - hit - HOLD) / 1.2); this.look.tint.value = 1 - calm;
      this.look.bend.value *= Math.exp(-s * 14);
      for (left -= s; left < 0; left += STEP) if (loose) for (const x of loose) x.r.step(STEP); else b.step(STEP);
      if (loose) { Stage.part(loose); for (const x of loose) x.mesh.matrix.copy(pose(x.r)); this.mark(o.weak.at, this.beside(o.weak.at, loose)); } else { this.whole.matrix.copy(pose(b)); if (this.ring) this.mark(o.weak.at, this.whole.matrix); }
      const quiet = loose ? loose.every((x) => x.r.still > 0.3) : b.still > 0.3;
      return quiet && t > hit + HOLD + 1.2 || t > hit + 9;
    };
    return { step, end: Stage.rush(step), say: () => hit < 0 ? `${two(Math.hypot(...b.speed) / 1000)} m/s` : t < hit + HOLD ? `Hits with ${two(o.force)} N${drawn > 1 ? `, bending drawn ${drawn.toLocaleString("en")} times larger` : ""}` : loose ? `Broke into ${loose.length} pieces` : "" };
  }

  private tip(o: Tipped): Act {
    const { stance: a } = o, turn = STANDS[o.stand].turn, axis: V3 = [-a.way[1], a.way[0], 0], shift = new THREE.Vector3().setFromMatrixPosition(this.home), over: V3 = [a.over[0] + shift.x, a.over[1] + shift.y, 0], high = this.size.length() * 0.62;
    this.room.expandByPoint(new THREE.Vector3(...a.way).multiplyScalar(high)); this.room.expandByPoint(new THREE.Vector3(0, 0, high));
    const lean = (deg: number) => { const m = around(axis, deg * Math.PI / 180), c = mul(m, over); return m4(m, [over[0] - c[0], over[1] - c[1], 0]).multiply(this.home); };
    const free = (deg: number) => { const m = lean(deg), r = new Rigid(o.heft, o.corners, times(around(axis, deg * Math.PI / 180), turn), new THREE.Vector3(...o.heft.middle).applyMatrix4(m).toArray() as V3); r.bounce = 0.2; return r; };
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
    return { step, end: Stage.rush(step), say: () => tipped ? a.stands ? `Fell at ${two(a.angle)}°` : "It falls over" : `Leaning ${Math.round(deg)}°` };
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
    let t = 0;
    const show = () => {
      const soft = ease(t / 0.8) * ease((long - t) / 0.8);
      if (g) { const drive = t * 1.9 / fastest, hold = g.ring; g.rates.forEach((r, k) => { if (!r) return; const m = spin(g.at[k], [0, 0, 1], r * drive); if (hold !== undefined) m.premultiply(spin(g.at[hold], [0, 0, 1], -g.rates[hold] * drive)); meshes[k].matrix.copy(this.home).multiply(m); }); }
      const to = new Map<number, THREE.Matrix4>(), depth = new Map<number, number>();
      for (const s of o.swings) {
        const on = to.get(s.on) ?? new THREE.Matrix4(), d = (depth.get(s.on) ?? 0) + 1, round = s.to - s.from > 6.2, angle = round ? t * 1.6 : soft * ((s.to + s.from) / 2 + (s.to - s.from) / 2 * 0.94 * Math.sin(t * 2.4 - d * 0.75));
        const m = on.clone().multiply(spin(s.at, s.axis, angle)); to.set(s.part, m); depth.set(s.part, d); meshes[s.part].matrix.copy(this.home).multiply(m);
      }
      o.leaves.forEach((l, k) => { const far = l.far * (ease((t - k * ONE) / ONE) - ease((t - away - (L - 1 - k) * ONE) / ONE)); meshes[l.part].matrix.copy(this.home).multiply(new THREE.Matrix4().makeTranslation(l.way[0] * far, l.way[1] * far, l.way[2] * far)); });
    };
    return { step: (s) => { t = Math.min(long, t + s); show(); return t >= long; }, end: () => { t = L ? away - PAUSE / 2 : 1.1; show(); }, say: () => "" };
  }

  /** Takes it all away. */
  gone() { Stage.clear(this.body); Stage.clear(this.extra); this.whole.geometry.dispose(); this.nearest = undefined; this.group.removeFromParent(); }
}
