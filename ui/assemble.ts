/**
 * Puts the parts of an object together over the plate, and takes them apart again. Where each part sits and the way it goes in come from src/assembly.json, worked out from the models themselves.
 * The way from the plate to there is planned here, one part after the other, so that no part passes through another or the plate. Planned apart, played together: Tian et al., "Assemble Them All", 2022.
 */
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";
import ALL from "../src/assembly.json" with { type: "json" };

export type Step = { file: string; /** from the file's own mm to its place: a turn by columns, then a move */ m: number[]; /** the way out, in mm from its place, leg by leg */ way?: number[][]; /** degrees it is turned to lock, about `pivot` */ turn?: number; pivot?: number[]; /** mm it moves in one turn, if it is screwed in */ pitch?: number; /** it is flat, and bends to the ground of this part */ bend?: string };
/** One part as it lies on a plate. */
export type Lying = { file: string; group: THREE.Group; min: number[]; size: number[]; /** on the plate in view, not on one beside it */ here: boolean };

/** How the parts among these files go together, if that is known. */
export function stepsFor(files: string[]): Step[] | undefined {
  const there = new Set(files);
  return Object.values(ALL as Record<string, Step[]>).filter((l) => there.has(l[0].file)).map((l) => l.filter((s) => there.has(s.file))).filter((l) => l.length > 1).sort((a, b) => b.length - a.length)[0];
}

/** How a hand moves something: at rest at both ends, and as smooth as can be in between (Flash and Hogan, 1985). */
const hand = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (10 - 15 * x + 6 * x * x); };
/** Seen five times slower than it happens, or a fall of a centimetre is over in three pictures. */
const SLOW = 5, G = 9810 / SLOW ** 2, BOUNCE = 0.32;
/** Height above the ground of something let go of `high` mm up, `t` seconds ago. */
export function fall(high: number, t: number): number {
  const down = Math.sqrt(2 * high / G);
  if (t < down) return high - G * t * t / 2;
  let v = G * down * BOUNCE, at = t - down;
  while (v > 4) { const air = 2 * v / G; if (at < air) return v * at - G * at * at / 2; at -= air; v *= BOUNCE; }
  return 0;
}
/** A part that goes home is felt by those already there. */
const nudge = (t: number) => t < 0 || t > 0.6 ? 0 : Math.exp(-t / 0.09) * Math.sin(t * 2 * Math.PI / 0.2);

const LIFT = 14, LEAD = 0.5, REST = 0.4, DROP = 7;
/** A part that is turned to lock is set in during this much of its time, and turned in the rest. */
const SET = 0.76;
/** When `hand` is this far. */
const when = (s: number) => { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (hand(m) < s) lo = m; else hi = m; } return lo; };
/** The surface of a part, arranged for finding out quickly whether two touch. */
const solids = new WeakMap<object, THREE.BufferGeometry>();
function solid(group: THREE.Group): THREE.BufferGeometry[] {
  const out = new Set<THREE.BufferGeometry>();
  group.traverse((o) => { const at = (o as THREE.Mesh).geometry?.getAttribute("position"); if (!at) return; let g = solids.get(at); if (!g) { g = new THREE.BufferGeometry(); g.setAttribute("position", at); g.boundsTree = new MeshBVH(g); solids.set(at, g); } out.add(g); });
  return [...out];
}
type Part = {
  lying: Lying; step?: Step; from: number; lasts: number; middle: THREE.Vector3; scale: number; a: THREE.Vector3; qa: THREE.Quaternion; b: THREE.Vector3; qb: THREE.Quaternion;
  /** the way it goes, from the plate to its place, with how far along each point is */ path: THREE.Vector3[]; far: number[]; lifted: number; near: number; /** the turning on the way starts and ends here */ free: number; ready: number; /** mm of the last stretch */ deep: number; /** no free way was found */ stuck?: boolean; shape: THREE.BufferGeometry[]; bent?: THREE.BufferGeometry[]; out: THREE.Vector3; push: number; planes: [THREE.Plane, THREE.Plane][]; back: THREE.Matrix4;
  /** how far each point rises as it bends */ rise?: { mesh: THREE.Mesh; flat: Float32Array; by: Float32Array; at: number };
};

/** The top of a part, seen from above on a grid of 1 mm. */
function ground(g: THREE.BufferGeometry, [w, d]: number[]) {
  const p = g.getAttribute("position").array, nx = Math.ceil(w) + 1, ny = Math.ceil(d) + 1, top = new Float32Array(nx * ny);
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(i, i + 9), area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (area < 1e-6) continue; // looks down, or stands
    for (let y = Math.ceil(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy); y++) for (let x = Math.ceil(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
      const u = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, v = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const z = u * az + v * bz + (1 - u - v) * cz, k = y * nx + x; if (z > top[k]) top[k] = z;
    }
  }
  // The lowest nearby, so the walls of a groove don't lift what lies in it.
  return (x: number, y: number) => { let low = Infinity; const X = Math.round(x), Y = Math.round(y); for (let j = Math.max(0, Y - 1); j <= Math.min(ny - 1, Y + 1); j++) for (let i = Math.max(0, X - 1); i <= Math.min(nx - 1, X + 1); i++) { const z = top[j * nx + i]; if (z > 0 && z < low) low = z; } return low; };
}

const ray = new THREE.Ray();
/** Whether a small part is wholly inside a big one, where their surfaces don't touch. `to` takes a point of the first to the second. */
function within(small: THREE.BufferGeometry, big: THREE.BufferGeometry, to: THREE.Matrix4): boolean {
  ray.origin.fromBufferAttribute(small.getAttribute("position"), 0).applyMatrix4(to); if (!big.boundingBox) big.computeBoundingBox(); if (!big.boundingBox!.containsPoint(ray.origin)) return false;
  ray.direction.set(0.5773, 0.2113, 0.7887).normalize(); return (big.boundsTree as MeshBVH).raycast(ray, THREE.DoubleSide).length % 2 === 1;
}

export class Assembly {
  readonly group = new THREE.Group();
  /** seconds */
  readonly total: number;
  /** everything as it starts, and the finished object where it stands */
  readonly all = new THREE.Box3(); readonly done = new THREE.Box3();
  private parts: Part[] = [];
  /** all parts that lie there */
  private lay: Lying[];
  private home = new THREE.Vector3();
  private high: number;
  /** when all is in place and it comes down */
  private seated = Infinity;
  private now = new Map<Part, { p: THREE.Vector3; q: THREE.Quaternion }>();
  private was?: { at: Map<Part, { p: THREE.Vector3; q: THREE.Quaternion }>; since: number };

  constructor(lying: Lying[], steps: Step[], centre: THREE.Vector3) {
    this.lay = lying;
    const left = [...lying], used = steps.flatMap((step) => { const i = left.findIndex((l) => l.file === step.file && l.here), k = i < 0 ? left.findIndex((l) => l.file === step.file) : i; return k < 0 ? [] : [{ step, lying: left.splice(k, 1)[0] }]; });
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(), k = used[0] ? (used[0].lying.group.matrix.decompose(p, q, s), s.x) : 1;
    const boxed = (l: Lying, m: THREE.Matrix4) => new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(...l.size as [number, number, number])).applyMatrix4(m);
    // Where they lie, and the finished object around its own middle.
    let tallest = 0, below = 0; const built = new THREE.Box3();
    const places = used.map(({ step, lying: l }) => {
      const [a, b, c, d, e, f, g, h, i, x, y, z] = step.m, m = new THREE.Matrix4().set(a, d, g, x, b, e, h, y, c, f, i, z, 0, 0, 0, 1).premultiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(l.min[0], l.min[1], l.min[2]));
      const box = boxed(l, m); built.union(box); below = Math.min(below, ...(step.way ?? []).map((w) => box.min.z + w[2] * k)); return m;
    });
    for (const l of lying) { const b = boxed(l, l.group.matrix); if (l.here) { this.all.union(b); tallest = Math.max(tallest, b.max.z); } }
    this.high = tallest + LIFT + 26 - below;
    // Parts that are not used stay where they are, so the finished object stands clear of them.
    const stays = left.filter((l) => l.here).map((l) => boxed(l, l.group.matrix)), size = built.getSize(new THREE.Vector3());
    const clear = (x: number, y: number) => stays.every((b) => b.min.x > x + size.x / 2 + 5 || b.max.x < x - size.x / 2 - 5 || b.min.y > y + size.y / 2 + 5 || b.max.y < y - size.y / 2 - 5);
    this.home.copy(centre).setZ(0);
    find: for (let r = 0; r <= 400; r += 20) for (let t = 0; t < 12; t++) { const x = centre.x + r * Math.cos(t * Math.PI / 6), y = centre.y + r * Math.sin(t * Math.PI / 6); if (clear(x, y)) { this.home.set(x, y, 0); break find; } }
    this.done.copy(built).translate(this.home);
    this.all.union(built.clone().translate(this.home).translate(new THREE.Vector3(0, 0, this.high)));

    const up = new THREE.Vector3(0, 0, 1), volume = (l: Lying) => l.size[0] * l.size[1] * l.size[2], around = Math.hypot(size.x, size.y) / 2;
    let whole = 0; this.parts = [];
    used.forEach(({ step, lying: l }, n) => {
      const middle = new THREE.Vector3(...l.size.map((v) => v / 2) as [number, number, number]), f = l.group.matrix, qa = new THREE.Quaternion(), scale = new THREE.Vector3(); f.decompose(p, qa, scale);
      const a = middle.clone().applyMatrix4(f), b = middle.clone().applyMatrix4(places[n]).add(this.home), qb = new THREE.Quaternion(); places[n].decompose(p, qb, s);
      const legs = (step.way ?? []).map((w) => new THREE.Vector3(...w as [number, number, number]).multiplyScalar(k)), out = (legs[0]?.clone() ?? up.clone()).normalize();
      whole += volume(l);
      const planes = new Map<THREE.Plane, THREE.Plane>(), inv = f.clone().invert();
      l.group.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat()) for (const plane of m.clippingPlanes ?? []) if (!planes.has(plane)) planes.set(plane, plane.clone()); });
      const x: Part = { lying: l, step, from: 0, lasts: 1, middle, scale: scale.x, a, qa, b, qb, path: [], far: [], lifted: 0, near: 1, free: 0, ready: 1, deep: legs[0]?.length() ?? 1, shape: solid(l.group), out, push: Math.min(1.1, 0.012 * size.length()) * Math.min(1, volume(l) / whole), planes: [...planes], back: inv };
      this.parts.push(x);
      if (step.bend && this.parts.some((y) => y.step!.file === step.bend)) {
        const on = this.parts.findIndex((y) => y.step!.file === step.bend), mesh = x.lying.group.children[0] as THREE.Mesh;
        const under = this.parts[on], g = mesh.geometry = mesh.geometry.clone(), flat = (g.getAttribute("position").array as Float32Array).slice(), by = new Float32Array(flat.length / 3), to = places[on].clone().invert().multiply(places[n]), at = ground((under.lying.group.children[0] as THREE.Mesh).geometry, under.lying.size);
        for (let i = 0; i < by.length; i++) { p.fromArray(flat, i * 3).applyMatrix4(to); const z = at(p.x, p.y); by[i] = Number.isFinite(z) ? z : NaN; }
        const known = [...by].filter((v) => !Number.isNaN(v)), mean = known.reduce((a, b) => a + b, 0) / Math.max(1, known.length);
        for (let i = 0; i < by.length; i++) by[i] = Number.isNaN(by[i]) ? mean : by[i];
        x.rise = { mesh, flat, by, at: -1 };
        const bent = flat.slice(); for (let i = 0; i < by.length; i++) bent[i * 3 + 2] += by[i];
        x.bent = solid(new THREE.Group().add(new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(bent, 3)))));
      }
      // Turned to lock: it goes in turned back by as much.
      const seat = b.clone(); if (step.turn) { const back = this.twist(x, 1); seat.sub(back.about).applyQuaternion(back.turn).add(back.about); }
      const top = seat.setZ(seat.z + this.high), gate = top.clone().add(legs.at(-1) ?? new THREE.Vector3(0, 0, 12)), away = (legs.length > 1 ? legs.at(-1)!.clone().sub(legs.at(-2)!) : legs[0]?.clone() ?? up.clone()).normalize();
      const own = Math.hypot(...l.size) * scale.x / 2, side = a.clone().sub(this.home).setZ(0); if (side.length() < 1) side.set(n % 2 ? 1 : -1, -0.6, 0); side.normalize();
      const over = Math.max(20, this.high + size.z + own - a.z);
      /** Ways to try: how far it is lined up before it goes in, how high it is lifted first, and which way round it goes. */
      const ways: { path: THREE.Vector3[]; length: number; far: number[]; free: number; ready: number; near: number }[] = [];
      const add = (first: THREE.Vector3[], c1: THREE.Vector3, c2: THREE.Vector3, lined: THREE.Vector3) => {
        const start = first.at(-1)!, path = [a, ...first, ...new THREE.CubicBezierCurve3(start, c1, c2, lined).getPoints(40).slice(1), gate, ...legs.slice(0, -1).reverse().map((g) => top.clone().add(g)), top], far = [0], f = first.length;
        for (let i = 1; i < path.length; i++) far.push(far[i - 1] + path[i].distanceTo(path[i - 1]));
        ways.push({ path, far, length: far.at(-1)!, free: far[f], ready: far[f + 40], near: far[f + 41] });
      };
      for (const e of [14, 45, 90 + own]) for (const h of [LIFT + own * 0.3, LIFT + own, (LIFT + over) / 2, over]) for (const w of [0, 0.5, -0.5, 1.1, -1.1, Math.PI]) {
        const start = a.clone().setZ(a.z + h), lined = gate.clone().addScaledVector(away, e), reach = Math.max(20, start.distanceTo(lined));
        const round = side.clone().applyAxisAngle(up, w).multiplyScalar(w ? (around + own) * (Math.abs(w) > 1 ? 1.5 : 0.8) : 0);
        const c1 = start.clone().addScaledVector(up, reach * 0.35).add(round), c2 = lined.clone().addScaledVector(away, reach * 0.35).add(round);
        add([start], c1, c2, lined);
      }
      // Out from under what hangs there first, low over the plate, and only then up.
      for (const e of [14, 60 + own]) for (const w of [0, 0.6, -0.6, 1.2, -1.2, 2.2, Math.PI]) {
        const low = a.clone().setZ(a.z + LIFT), clear = side.clone().applyAxisAngle(up, w).multiplyScalar(around + own + 12).add(this.home).setZ(low.z), lined = gate.clone().addScaledVector(away, e), reach = clear.distanceTo(lined);
        add([low, clear], clear.clone().addScaledVector(up, reach * 0.5), lined.clone().addScaledVector(away, reach * 0.35), lined);
      }
      ways.sort((x, y) => x.length - y.length);
      const last = this.parts[n - 1], same = last && last.step!.file === step.file && last.step!.way?.[0].join() === step.way?.[0].join() && !!step.way;
      const take = (w: typeof ways[number]) => { x.path = w.path; x.far = w.far; x.lifted = LIFT / w.length; x.ready = w.ready / w.length; x.near = w.near / w.length; x.free = w.free / w.length; x.lasts = Math.min(2.4, Math.max(1.25, 0.9 + w.length / 520)) + (step.pitch ? 1 : 0) + (step.turn ? 0.5 : 0); };
      /** The same part again follows close behind. Another one lines up while the last goes in, and goes in when that one is home. */
      const soonest = () => !last ? LEAD : same ? last.from + 0.16 : Math.max(last.from + last.lasts * 0.3, last.from + last.lasts - when(x.near) * x.lasts * (step.turn ? SET : 1));
      let least = Infinity, best: { w: typeof ways[number]; from: number } | undefined;
      plan: for (const wait of last ? [0, 0.35, 0.8, 9] : [0]) for (const w of ways) {
        take(w); x.from = wait === 9 ? last!.from + last!.lasts : soonest() + wait;
        const hits = this.meets(n, least); if (hits < least) { least = hits; best = { w, from: x.from }; if (!hits) break plan; }
      }
      take(best!.w); x.from = best!.from; x.stuck = least > 0;
    });
    const end = Math.max(...this.parts.map((x) => x.from + x.lasts));
    // The picture takes in the whole way of every part that starts on this plate.
    const m = new THREE.Matrix4(); for (const x of this.parts) for (let i = x.lying.here ? 0 : 6; i <= 10; i++) { const { p, q } = this.pose(x, x.from + x.lasts * i / 10, false); this.matrix(x, p, q, m); this.all.union(this.around(x.lying, m)); }
    // Many parts go quicker, so that nobody has to wait long.
    const quick = Math.min(1, 15 / end); for (const x of this.parts) { x.from *= quick; x.lasts *= quick; }
    this.seated = end * quick + REST; this.total = this.seated + 1.6;
    for (const l of lying) this.group.add(l.group);
    this.show(LEAD * quick, false);
  }
  /** Where the first part starts to move. */
  get start() { return this.parts[0].from; }

  /** Names of parts for which no free way was found. */
  get stuck() { return this.parts.filter((x) => x.stuck).map((x) => x.step!.file); }
  /** How often a part, on its way as planned now, would be in another part or the plate. Stops counting at `enough`. Its last stretch into its place among parts that are home was checked when the data was made. */
  private meets(n: number, enough: number): number {
    const x = this.parts[n], own = x.shape, corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => new THREE.Vector3(...x.lying.size.map((v, i) => c >> i & 1 ? v : 0) as [number, number, number])), m = new THREE.Matrix4(), other = new THREE.Matrix4(), inv = new THREE.Matrix4(), box = new THREE.Box3(), c = new THREE.Vector3(), back = new THREE.Matrix4();
    const steps = Math.ceil(x.far.at(-1)! / Math.min(5, Math.max(1.5, Math.min(...x.lying.size)))); let hits = 0;
    const still = this.lay.filter((l) => !this.parts.some((y, i) => i <= n && y.lying === l));
    // The middle first: that is where most ways fail.
    for (let i = 0; i <= steps; i++) {
      const k = (i * 7 + (steps >> 1)) % (steps + 1), s = (steps + 1) % 7 ? k / steps : i / steps; if (s <= 0 || s >= 1) continue;
      const t = x.from + when(s) * x.lasts * (x.step!.turn ? SET : 1), { p, q } = this.pose(x, t, false); this.matrix(x, p, q, m); inv.copy(m).invert();
      box.makeEmpty(); for (const v of corners) box.expandByPoint(c.copy(v).applyMatrix4(m));
      let met = box.min.z < -0.05;
      if (x.bent) { box.max.z += 80; }
      const touch = (l: Lying, shape: THREE.BufferGeometry[], at: THREE.Matrix4) => { const b = this.around(l, at); if (!b.intersectsBox(box)) return false; const to = new THREE.Matrix4().multiplyMatrices(inv, at); return (x.bent && s > (x.lifted + x.ready) / 2 ? x.bent : own).some((g) => shape.some((h) => (g.boundsTree as MeshBVH).intersectsGeometry(h, to) || within(g, h, back.copy(to).invert()) || within(h, g, to))); };
      for (const l of still) if (!met && touch(l, l === x.lying ? [] : solid(l.group), l.group.matrix)) met = true;
      for (let j = 0; j < n && !met; j++) { const y = this.parts[j], home = t >= y.from + y.lasts; if (home && s >= x.near - 1e-6) continue; const at = this.pose(y, t, false); this.matrix(y, at.p, at.q, other); if (touch(y.lying, y.shape, other)) met = true; }
      if (met && ++hits >= enough) return hits;
    }
    return hits;
  }
  private boxes = new Map<Lying, THREE.Box3>();
  private around(l: Lying, at: THREE.Matrix4) { let b = this.boxes.get(l); if (!b) this.boxes.set(l, b = new THREE.Box3()); return b.set(new THREE.Vector3(), new THREE.Vector3(...l.size as [number, number, number])).applyMatrix4(at); }
  private matrix(x: Part, p: THREE.Vector3, q: THREE.Quaternion, into: THREE.Matrix4) { return into.compose(p, q, new THREE.Vector3().setScalar(x.scale)).multiply(new THREE.Matrix4().makeTranslation(-x.middle.x, -x.middle.y, -x.middle.z)); }
  /** The turn that is still to come before it is locked, `v` of it. */
  private twist(x: Part, v: number) { const { turn = 0, pivot = [0, 0] } = x.step!; return { turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), turn * Math.PI / 180 * v), about: new THREE.Vector3(this.home.x + pivot[0], this.home.y + pivot[1], 0) }; }

  /** Height of the whole above its place on the plate. */
  private hover(t: number, back: boolean) {
    const u = t - this.seated; if (u <= 0) return this.high;
    if (back) return this.high * (1 - hand(u / 1.1));
    return u < 1 ? DROP + (this.high - DROP) * (1 - hand(u)) : fall(DROP, u - 1);
  }
  private pose(x: Part, t: number, back: boolean) {
    const p = x.a.clone(), q = x.qa.clone(), step = x.step!, u = (t - x.from) / x.lasts, along = step.turn ? u / SET : u;
    if (u >= 1) { p.copy(x.b).setZ(x.b.z + this.hover(t, back)); q.copy(x.qb); return { p, q }; }
    const s = hand(along);
    if (back && s < x.lifted) p.z += fall(LIFT, Math.max(0, (when(x.lifted) - along) * x.lasts * (step.turn ? SET : 1))); // let go of just above the plate
    else if (u > 0) {
      const at = s * x.far.at(-1)!; let i = 1; while (i < x.far.length - 1 && x.far[i] < at) i++;
      p.lerpVectors(x.path[i - 1], x.path[i], Math.min(1, (at - x.far[i - 1]) / Math.max(1e-6, x.far[i] - x.far[i - 1])));
      const to = x.qb.clone(), left = step.turn ? this.twist(x, 1) : undefined; if (left) to.premultiply(left.turn);
      q.slerpQuaternions(x.qa, to, hand((s - x.free) / Math.max(0.05, x.ready - x.free)));
      // As its thread leads it over the last stretch into its place. A fine thread makes whole turns, and a steep one is turned ready on the way there.
      if (step.pitch) {
        const turns = x.deep / step.pitch, steep = Math.abs(turns) < 1.5, ready = steep ? hand((s - x.free) / Math.max(0.05, x.ready - x.free)) : 1;
        q.premultiply(new THREE.Quaternion().setFromAxisAngle(x.out, (steep ? turns : Math.round(turns)) * ready * 2 * Math.PI * Math.min(1, (1 - s) * x.far.at(-1)! / x.deep)));
      }
      if (left && along > 1) { const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -(step.turn! * Math.PI / 180) * hand((u - SET) / (1 - SET))); p.sub(left.about).applyQuaternion(turn).add(left.about); q.premultiply(turn); }
    }
    return { p, q };
  }
  /** The picture at a moment. `back` while it is taken apart: then parts are let go of over the plate. */
  show(t: number, back: boolean) {
    const m = new THREE.Matrix4(), one = new THREE.Vector3(), mix = this.was ? 1 - hand((performance.now() - this.was.since) / 260) : 0;
    if (!mix) this.was = undefined;
    // A part that goes home pushes all that hangs there, as one piece.
    const shove = new THREE.Vector3(); for (const y of this.parts.slice(1)) { const home = y.from + y.lasts, by = nudge(back ? home - t : t - home); if (by) shove.addScaledVector(y.out, -Math.abs(by) * Math.sign(by) * y.push * (back ? -1 : 1)); }
    this.parts.forEach((x) => {
      const { p, q } = this.pose(x, t, back);
      if (t >= x.from + x.lasts) p.add(shove);
      const w = this.was?.at.get(x); if (w) { p.lerp(w.p, mix); q.slerp(w.q, mix); }
      this.now.set(x, { p, q });
      const g = x.lying.group; g.matrix.compose(p, q, one.setScalar(x.scale)).multiply(m.makeTranslation(-x.middle.x, -x.middle.y, -x.middle.z)); g.updateMatrixWorld(true);
      if (x.rise) {
        const { mesh, flat, by } = x.rise, on = hand((hand((t - x.from) / x.lasts) - x.lifted) / (x.ready - x.lifted)); // bent before it goes in
        if (on !== x.rise.at) { x.rise.at = on; const at = mesh.geometry.getAttribute("position"), a = at.array as Float32Array; for (let i = 0; i < by.length; i++) a[i * 3 + 2] = flat[i * 3 + 2] + by[i] * on; at.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.boundingSphere = null; }
      }
      if (x.planes.length) { m.multiplyMatrices(g.matrix, x.back); for (const [live, still] of x.planes) live.copy(still).applyMatrix4(m); }
    });
  }
  gone() { for (const x of this.parts) x.rise?.mesh.geometry.dispose(); }
  /** Turning round halfway carries on from where everything is. */
  turnRound() { this.was = { at: new Map(this.now), since: performance.now() }; this.now = new Map(); }
}
