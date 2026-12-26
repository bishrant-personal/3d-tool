// How a tested part falls, and how its pieces come apart. All of it is worked out before the picture starts, so the picture only has to show it.
import { Matrix4, Quaternion, Vector3 } from "three";
import { GRAVITY, Rigid, STANDS, STEP, cross, dot, mul, scaled, type Heft, type M3, type V3, type Work } from "./play.ts";
import { Pile, outer, shape, type Shape } from "./pile.ts";
import type { Dropped, Loaded, Shard } from "./trials.ts";

/** Places are kept this often, in seconds. */
export const EVERY = 2 * STEP;
/** Seven numbers for each body at each moment: its middle in mm, and how it is turned as a quaternion. */
export type Track = { bodies: number; moments: number; at: Float32Array };
/** A part that falls from the start of the picture, and what comes after it has landed: its pieces, or the part itself. */
export type Drop = { /** mm/s at the start */ enters: number; /** seconds until it lands */ lands: number; whole: Track; then: Track };
export type Loose = { r: Rigid; loose: boolean; shapes: Shape[] };

const NUMBERS = 7, m = new Matrix4(), q = new Quaternion(), p = new Quaternion(), v = new Vector3();
class Recorder {
  private all: number[] = [];
  private readonly bodies: Rigid[];
  constructor(bodies: Rigid[]) { this.bodies = bodies; this.keep(); }
  keep() { for (const { middle, turn: t } of this.bodies) { q.setFromRotationMatrix(m.set(t[0], t[1], t[2], 0, t[3], t[4], t[5], 0, t[6], t[7], t[8], 0, 0, 0, 0, 1)); this.all.push(...middle, q.x, q.y, q.z, q.w); } }
  get track(): Track { return { bodies: this.bodies.length, moments: this.all.length / NUMBERS / this.bodies.length, at: Float32Array.from(this.all) }; }
}
/** Seconds a track goes on for. */
export const long = (t: Track) => (t.moments - 1) * EVERY;
/** Where the points of a body go at some time, given its middle in the file. */
export function placed(t: Track, body: number, middle: ArrayLike<number>, time: number, to: Matrix4): Matrix4 {
  const x = Math.max(0, Math.min(t.moments - 1, time / EVERY)), i = Math.min(t.moments - 1, Math.floor(x + 1e-6)), j = Math.min(t.moments - 1, i + 1), part = Math.max(0, x - i), a = (i * t.bodies + body) * NUMBERS, b = (j * t.bodies + body) * NUMBERS;
  q.fromArray(t.at, a + 3).normalize(); if (part > 1e-5) q.slerp(p.fromArray(t.at, b + 3).normalize(), part);
  v.set(middle[0], middle[1], middle[2]).applyQuaternion(q);
  return to.makeRotationFromQuaternion(q).setPosition(...[0, 1, 2].map((k) => t.at[a + k] + part * (t.at[b + k] - t.at[a + k]) - v.getComponent(k)) as V3);
}

const joined = (all: Float32Array[]) => { const out = new Float32Array(all.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of all) { out.set(x, o); o += x.length; } return out; };
function* scatter(shards: Shard[], turn: M3, place: (p: V3) => V3, how: (s: Shard, i: number, low: number) => { speed: V3; spin: V3 } | undefined): Work<Loose[]> {
  const out: Loose[] = [];
  for (const [i, s] of shards.entries()) {
    yield i / shards.length; const r = new Rigid(s.heft, s.corners, turn, place(s.heft.middle), outer(joined(s.hard))), start = how(s, i, r.lowest()); if (start) { r.speed = start.speed; r.spin = start.spin; }
    yield i / shards.length; out.push({ r, loose: !!start, shapes: s.hard.filter((x) => x.length > 27).map(shape) });
  }
  return out;
}
/** The whole part as it enters the picture. The start of a long fall is left out, and it comes in as fast as it would be by then. */
export function falling(o: Pick<Dropped, "heft" | "corners" | "turn" | "height" | "shards">, skin: Float32Array, span: number): Rigid {
  const low = Math.min(...o.corners.map((c) => mul(o.turn, c.map((x, k) => x - o.heft.middle[k]))[2])), seen = Math.min(o.height, span * 1.5), b = new Rigid(o.heft, o.corners, o.turn, [0, 0, seen - low], skin); b.speed[2] = -Math.sqrt(2 * GRAVITY * 1000 * (o.height - seen));
  // It breaks while it is pressed in the deepest. By then it has stopped there, and nothing has sprung back yet.
  if (o.shards) b.bounce = 0;
  return b;
}
/** The pieces of a dropped part at the moment it breaks. `b` has just landed, and `before` is how fast it came. */
export function parted(shards: Shard[], b: Rigid, before: V3, span: number): Work<Loose[]> {
  // Every piece goes on as fast as that part of the whole went. What the bent part gives back drives them apart, as much one way as the other, and it is a tenth of what the blow took at most.
  const arm = (x: { heft: Heft }) => mul(b.turn, x.heft.middle.map((c, k) => c - b.heft.middle[k])), all = shards.map((x) => ({ m: x.heft.mass, d: arm(x) })), whole = all.reduce((a, x) => a + x.m, 0), mean = [0, 1, 2].map((k) => all.reduce((a, x) => a + x.m * x.d[k], 0) / whole), wide = all.reduce((a, x) => a + x.m * x.d.reduce((s, c, k) => s + (c - mean[k]) ** 2, 0), 0);
  const lost = Math.max(0, b.heft.mass * (dot(before, before) - dot(b.speed, b.speed)) - dot(b.spin, mul(b.easy(true), b.spin))), apart = Math.min((90 + span * 1.2) / Math.sqrt(wide / whole || 1), Math.sqrt(0.1 * lost / (wide || 1)));
  return scatter(shards, b.turn, (x) => mul(b.turn, x.map((c, k) => c - b.heft.middle[k])).map((c, k) => c + b.middle[k]) as V3, (x) => { const d = arm(x); return { speed: cross(b.spin, d).map((c, k) => b.speed[k] + c + (d[k] - mean[k]) * apart) as V3, spin: [...b.spin] }; });
}
/** Follows them until all lie still, for `most` seconds at the longest. */
function* followed(all: Loose[], most: number): Work<Track> {
  const pile = new Pile(all), kept = new Recorder(all.map((x) => x.r)), times = Math.ceil(most / EVERY); let quiet = 0;
  for (let i = 1; i <= times && quiet < 0.1 / EVERY; i++) { yield i / times; pile.step(STEP); yield i / times; pile.step(STEP); kept.keep(); quiet = all.every((x) => !x.loose || x.r.still > 0.3) ? quiet + 1 : 0; }
  return kept.track;
}
/** Lets it fall until it lands. `before` is how fast it was just before that. */
export function* landed(b: Rigid): Work<{ before: V3; lands: number; whole: Track }> {
  const kept = new Recorder([b]); let before: V3 = [0, 0, 0], n = 0;
  while (!b.struck && n < 8 / STEP) { before = [...b.speed]; b.step(STEP); if (++n % 2 === 0 || b.struck) kept.keep(); if (n % 100 === 0) yield 0; }
  return { before, lands: n * STEP, whole: kept.track };
}
export function* dropped(o: Pick<Dropped, "heft" | "corners" | "turn" | "height" | "shards">, points: Float32Array): Work<Drop> {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < points.length; i++) { const k = i % 3; low[k] = Math.min(low[k], points[i]); high[k] = Math.max(high[k], points[i]); }
  const span = Math.max(...high.map((x, k) => x - low[k])), b = falling(o, outer(points), span), enters = -b.speed[2], { before, lands, whole } = yield* landed(b);
  return { enters, lands, whole, then: yield* followed(o.shards ? yield* scaled(parted(o.shards, b, before, span), 0, 0.1) : [{ r: b, loose: true, shapes: [] }], 7.9) };
}
/** The pieces of a loaded part. What reaches the floor stays, because its foot is held. `home` is how far the part is moved to stand in the middle of the plate. */
export function* released(o: Pick<Loaded, "push" | "stand" | "where">, shards: Shard[], home: V3): Work<Track> {
  const t = STANDS[o.stand].turn, way = mul(t, o.push), side = o.where === "side", out = way.map((x) => x * (side ? 140 : 20)) as V3;
  return yield* followed(yield* scaled(scatter(shards, t, (x) => mul(t, x).map((c, k) => c + home[k]) as V3, (_, i, low) => low < 0.6 ? undefined : { speed: [...out], spin: side ? [-way[1] * 1.5, way[0] * 1.5, 0] : [0.6 * Math.cos(i), 0.6 * Math.sin(i), 0] }), 0, 0.1), 5);
}
