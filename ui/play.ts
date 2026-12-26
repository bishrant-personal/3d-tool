/** The Play tab: drops, loads, tips and moves the model on the plate. The sums are in src/trials.ts, the picture in ui/stage.ts. */
import type { Inside } from "../src/play.ts";
import { STANDS } from "../src/play.ts";
import { BAR, asBroken, broken, expected, type Broken } from "../src/bar.ts";
import { matterOf } from "../src/matter.ts";
import type { Ask, Better, Lands, Model, Moved, Outcome, Where } from "../src/trials.ts";
import { Bench } from "./bench.ts";
import { calm } from "./calm.ts";
import type { IconName } from "./icons.ts";
import { Stage, two, weight, type Subject } from "./stage.ts";
import type { View3D } from "./view3d.ts";

type Props = Record<string, unknown>;
export type Kit = {
  el: <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props, ...children: (Node | string | false | undefined)[]) => HTMLElementTagNameMap[K];
  button: (label: string, i: IconName | undefined, onclick: () => void, props?: Props) => HTMLElement;
  note: (t: string) => HTMLElement;
  row: (label: string, control: HTMLElement, hint?: string) => HTMLElement;
  unit: (u: string, input: HTMLElement) => HTMLElement;
  number: (value: number | string, onchange: (v: number) => void, props?: Props) => HTMLInputElement;
  choice: (values: [string, string][], now: string, onchange: (v: string) => void, props?: Props) => HTMLElement;
  /** Says what is wrong with a field, right under it. */
  amiss: (input: HTMLInputElement, text: string) => void;
  icon: (name: IconName) => HTMLElement | SVGElement;
  /** Saves the weight a test bar of this filament broke at, or forgets it. */
  keep: (a: { filament: string; type: string; resin: boolean; kg: number | null }) => Promise<void>;
  poses: (label: string, all: { name: string; picture: HTMLElement; on: boolean; pick: () => void }[], across?: number) => HTMLElement;
  drawn: (inside: string) => HTMLElement;
  deck: (...all: HTMLElement[]) => HTMLElement;
  css: (name: string) => string;
  view: View3D;
  /** Where the picture's own words go. */
  dock: HTMLElement;
  render: () => void;
  say: (t: string, look?: string) => void;
  /** Turns the view to the model, away from its pieces or toolpaths. */
  model: () => void;
  /** After the plate is back as it was. */
  back: () => void;
  /** What is tested now: the selected object as it stands on the plate. Undefined without a model. */
  now: () => { item: number; spot: number; type: string; resin: boolean; filament: string; /** kg its test bar broke at */ bar?: number; inner: Inside; /** changes when any of it does */ mark: string } | undefined;
  /** The parts put together, where the model is one of several: the pieces of a cut, or the finished thing of a folder. */
  together: () => Promise<{ points: Float32Array; counts: number[]; colors: string[]; what: "pieces" | "whole" } | undefined>;
};

const TESTS: { id: Ask["test"]; name: string; picture: string }[] = [
  { id: "drop", name: "Drop", picture: `<path class="floor" d="M8 31h32"/><path class="prop" d="M17 3v5M24 1v5M31 3v5"/><path class="shape" d="M24 9l9 8-9 8-9-8z"/>` },
  { id: "load", name: "Load", picture: `<path class="floor" d="M8 31h32"/><path class="shape" d="M10 19q14 6 28 0v5q-14 6-28 0z"/><path class="shape" d="M19 6h10l3 12H16z"/>` },
  { id: "tip", name: "Tip", picture: `<path class="floor" d="M8 31h32"/><path class="shape" d="M19 30L11 11l11-5 8 19z"/><path d="M31 8a14 14 0 0 1 7 12m-3-3l3 3.5 3-4"/>` },
  { id: "moves", name: "Moves", picture: `<path class="shape" d="M9 20l13-6 3 6-13 6z"/><path class="shape" d="M25 14l13 6-3 6-13-6z"/><path d="M34 11a14 14 0 0 0-20 0m0-4v4h4"/>` },
];
const length = (mm: number) => mm >= 995 ? `${two(mm / 1000)} m` : mm >= 100 ? `${two(mm / 10)} cm` : `${two(mm)} mm`;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** A range in the unit of its upper end. */
const range = (from: number, to: number) => { const high = length(to), unit = high.split(" ")[1]; return `${two(from / { m: 1000, cm: 10, mm: 1 }[unit]!)} to ${high.replace(" ", "\u00a0")}`; };
/** Above these the answer says no more than "a lot". */
const HEAVY = 200, HIGH = 10_000;

export class Play {
  private kit: Kit;
  private bench = new Bench();
  private ask = { test: "drop" as Ask["test"], stand: 0, lands: "corner" as Lands, height: 1000, where: "above" as Where, kg: 5 };
  private speed = 1;
  private stage?: Stage;
  /** what the stage shows */
  private staged = "";
  private model?: { mark: string; model: Model; subject: Subject; what?: "pieces" | "whole" };
  private result?: { mark: string; o: Outcome; what?: "pieces" | "whole" };
  private running?: { mark: string; part: number };
  private frame = 0;
  private paused = false;
  private over = false;
  /** The part about the test bar is open. */
  private unfolded = false;
  /** A weight for it that was refused, and why. It stays on show when the panel is drawn again. */
  private refused?: { filament: string; typed: string; why: string };
  private said: HTMLElement;
  constructor(kit: Kit) { this.kit = kit; this.said = kit.el("div", { id: "play-now", hidden: true }); kit.dock.append(this.said); }

  /** For tests of the panel. */
  get state() { return { ran: this.bench.ran, over: this.over, paused: this.paused, running: !!this.running, outcome: this.result?.o }; }
  private mark() { const n = this.kit.now(), a = this.ask; return n && JSON.stringify([n.mark, n.item, n.spot, n.type, n.bar, n.inner, a.test, a.test === "moves" ? 0 : a.stand, a.test === "drop" ? [a.lands, a.height] : a.test === "load" ? [a.where, a.kg] : 0]); }

  /** Puts the plate back as it was, and says true if there was something to put away. */
  leave(): boolean {
    const had = !!this.stage || !!this.running || !!this.result;
    this.bench.stop(); this.running = undefined;
    cancelAnimationFrame(this.frame); this.frame = 0; this.said.hidden = true;
    this.result = undefined; this.staged = "";
    if (!this.stage) return had;
    this.stage.gone(); this.stage = undefined;
    this.kit.view.visit(); this.kit.back();
    return had;
  }
  private async subject(): Promise<NonNullable<Play["model"]> | undefined> {
    const n = this.kit.now(); if (!n) return;
    const whole = this.ask.test === "moves", mark = JSON.stringify([n.mark, n.item, n.spot, n.type, n.bar, n.inner, whole]);
    if (this.model?.mark === mark) return this.model;
    const here = this.kit.view.triangles(n.item, n.spot), all = whole ? await this.kit.together() : undefined; if (!here) return;
    const subject = all ? { ...all, at: here.at } : here, model: Model = { points: subject.points, counts: subject.counts, inner: n.inner, matter: asBroken(matterOf(n.type, n.resin).matter, own(n)), built: !!all };
    return this.model = { mark, model, subject, what: all?.what };
  }
  private set(change: Partial<Play["ask"]>) {
    this.leave(); Object.assign(this.ask, change); this.kit.render();
    // Standing on another side is shown right away.
    if (this.ask.stand && this.ask.test !== "moves") void this.show();
  }
  private async show() {
    const mark = this.mark(), s = await this.subject(); if (!s || mark !== this.mark() || this.running) return;
    this.kit.model(); this.enter(s.subject); this.stage!.set(this.ask.stand); this.look();
  }
  private enter(s: Subject) {
    if (this.stage?.of === s) return;
    this.stage?.gone(); this.stage = new Stage(s, this.kit.css);
  }
  private look() { this.kit.view.visit(this.stage!.group, this.stage!.box()); }

  private async start() {
    const mark = this.mark(); if (!mark || this.running) return;
    this.kit.model();
    const { test, stand } = this.ask, ask = this.ask as Ask, run = this.running = { mark, part: 0 };
    cancelAnimationFrame(this.frame); this.said.hidden = true; this.result = undefined;
    this.kit.render();
    try {
      const s = await this.subject(), next = () => { this.kit.view.draw(); return new Promise((r) => requestAnimationFrame(() => setTimeout(r))); }; if (!s || this.running !== run) return;
      // The part on the stage is on the graphics card before the picture starts.
      this.enter(s.subject); this.stage!.set(test === "moves" ? 0 : stand); this.look();
      const o = await this.bench.run(s.model, { ...ask, test, stand: test === "moves" ? 0 : stand } as Ask, (part) => { run.part = part; const b = document.getElementById("play-go"); if (b && this.running === run) { b.style.setProperty("--at", `${Math.round(part * 100)}%`); b.lastChild!.textContent = this.wait(); } });
      if (this.running !== run) return;
      if (o?.test === "load" || o?.test === "drop") { this.stage!.give(o); await next(); while (this.running === run && calm() && this.stage!.prepare(o)) await next(); if (this.running !== run) return; }
      this.running = undefined; if (!o) return this.kit.render();
      if (o.test === "none" || o.test === "moves" && still(o)) { this.leave(); this.result = { mark, o, what: s.what }; return this.kit.render(); }
      this.result = { mark, o, what: s.what }; this.staged = ""; this.again();
    } catch (e) { if (this.running === run) { this.running = undefined; this.kit.say((e as Error).message, "bad"); this.kit.render(); } }
  }
  private wait() { return `Working it out, ${Math.round((this.running?.part ?? 0) * 100)}%`; }
  private again() {
    const r = this.result; if (!r || !this.stage) return;
    this.stage.play(r.o, calm()); this.staged = r.mark; this.look();
    this.paused = false; this.over = calm(); this.tell(); this.kit.render();
    document.getElementById("play-verdict")?.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    if (!this.over) this.roll();
  }
  private roll() {
    cancelAnimationFrame(this.frame); let last = performance.now();
    const step = (now: number) => {
      const s = Math.min(0.05, Math.max(0, (now - last) / 1000)) * this.speed; last = now;
      if (!document.hidden) { this.over = this.stage!.step(s); this.tell(); this.kit.view.draw(); }
      if (this.over) { this.frame = 0; this.look(); return this.kit.render(); }
      this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  private tell() { const t = this.stage?.say() ?? ""; this.said.textContent = t; this.said.hidden = !t; }
  private hold() { this.paused = !this.paused; if (this.paused) cancelAnimationFrame(this.frame); else this.roll(); this.kit.render(); }

  tab(): HTMLElement[] {
    const { el, button, note, row, unit, number, choice, poses, drawn, deck } = this.kit, a = this.ask, out: HTMLElement[] = [el("h2", { textContent: "Play" })];
    const now = this.kit.now(), mark = this.mark();
    if (!now) return [...out, note("Open a model first.")];
    // Something else changed what is tested, so what was found no longer holds.
    if (this.result && this.result.mark !== mark || this.running && this.running.mark !== mark) this.leave();
    out.push(el("h3", { textContent: "Test" }), poses("Test", TESTS.map((t) => ({ name: t.name, picture: drawn(t.picture), on: a.test === t.id, pick: () => { if (a.test !== t.id) this.set({ test: t.id }); } })), 4));
    const rows: HTMLElement[] = [], bound = (v: number, min: number, max: number, or: number) => Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or;
    if (a.test !== "moves") rows.push(row("Stands on", choice(STANDS.map((s, i) => [String(i), s.name]), String(a.stand), (v) => this.set({ stand: +v }), { id: "play-stand", "aria-label": "Stands on" })));
    if (a.test === "drop") rows.push(
      row("Falls from", unit("cm", number(+(a.height / 10).toFixed(1), (v) => this.set({ height: bound(v, 1, 1000, a.height / 10) * 10 }), { id: "play-height", min: 1, max: 1000, "aria-label": "Height in cm" }))),
      row("Lands on", choice([["corner", "A corner"], ["edge", "An edge"], ["flat", "Its foot"]], a.lands, (v) => this.set({ lands: v as Lands }), { id: "play-lands", "aria-label": "Lands on" })));
    if (a.test === "load") rows.push(
      row("Weight", unit("kg", number(a.kg, (v) => this.set({ kg: bound(v, 0.01, 1000, a.kg) }), { id: "play-kg", min: 0.01, max: 1000, "aria-label": "Weight in kg" }))),
      row("Presses", choice([["above", "On top"], ["side", "Sideways"], ["end", "On the end"]], a.where, (v) => this.set({ where: v as Where }), { id: "play-where", "aria-label": "Presses" })));
    if (!calm()) rows.push(row("Speed", choice([["0.25", "Quarter"], ["0.5", "Half"], ["1", "Normal"], ["2", "Double"]], String(this.speed), (v) => { this.speed = +v; }, { id: "play-speed", "aria-label": "Speed" })));
    if (rows.length) out.push(el("div", { className: "sect" }, ...rows));
    if (a.test === "load" || a.test === "drop") out.push(...this.strength(now));
    const r = this.result, seen = !!r && this.staged === r.mark;
    if (r) out.push(...this.card(r, now));
    out.push(this.running ? deck(button(this.wait(), "loader", () => {}, { id: "play-go", className: "main wide going", style: `--at:${Math.round(this.running.part * 100)}%`, disabled: true }), button("Stop", "x", () => { this.leave(); this.kit.render(); }, { id: "play-stop" }))
      : !seen ? deck(button("Play", "play", () => void this.start(), { id: "play-go", className: "main wide", disabled: !!r }))
      : this.over ? deck(button("Again", "reset", () => this.again(), { id: "play-go", className: "main wide" }))
      : deck(button(this.paused ? "Play" : "Pause", this.paused ? "play" : "pause", () => this.hold(), { id: "play-go", className: "main wide" }), button("Again", "reset", () => this.again(), { id: "play-again" })));
    return out;
  }

  /** How strong this filament really is, by a bar the person broke. */
  private strength(now: Now): HTMLElement[] {
    const { el, button, note, row, unit, number, amiss, icon } = this.kit, { matter } = matterOf(now.type, now.resin), bar = own(now); if (matter.rubbery) return [];
    if (this.refused?.filament !== now.filament) this.refused = undefined;
    const refuse = (why: string) => { this.refused = { filament: now.filament, typed: input.value, why }; amiss(input, why); };
    const save = async (kg: number | null) => { this.refused = undefined; try { await this.kit.keep({ filament: now.filament, type: now.type, resin: now.resin, kg }); this.leave(); this.kit.render(); } catch (e) { refuse((e as Error).message); } };
    const input: HTMLInputElement = number(bar ? bar.kg : "", (v) => {
      // An empty field and letters both give no number, and only the empty one means that it should be forgotten.
      if (Number.isNaN(v)) { if (input.validity.badInput) refuse("Type the weight in kg."); else if (bar) void save(null); else this.refused = undefined; return; }
      const b = broken(v, expected(matter)); if (typeof b === "string") refuse(b); else void save(v);
    }, { id: "play-bar", min: 0, placeholder: `about ${two(expected(matter))}`, "aria-label": "Weight the test bar broke at, in kg" });
    const box = el("details", { className: "sect fitted prices", id: "play-own", open: this.unfolded }, el("summary", {}, el("h3", { textContent: "Test bar" }), icon("down")),
      note(`Print a flat bar of ${BAR.long} × ${BAR.wide} × ${BAR.high} mm in ${now.filament} with 100% infill. Clamp ${BAR.held} mm of it and hang weight on the other end until it breaks.`),
      row("Broke at", unit("kg", input), bar ? `${percent(bar)} of the data sheet` : "Not used yet"),
      bar ? row("Back to the data sheet", button("Reset", "reset", () => void save(null), { id: "play-bar-reset", style: "grid-column:3" })) : false);
    if (this.refused) { if (this.refused.typed) input.value = this.refused.typed; amiss(input, this.refused.why); }
    box.ontoggle = () => { this.unfolded = box.open; };
    return [box];
  }

  private card({ o, what }: NonNullable<Play["result"]>, now: Now): HTMLElement[] {
    const { type, resin } = now, bar = own(now), { el, note } = this.kit, out: HTMLElement[] = [el("h3", { textContent: "Result" })], { like } = matterOf(type, resin);
    const tiles = (...all: [string, string, string, boolean?][]) => el("dl", { className: "sizes short" }, ...all.map(([name, value, sub, bad]) => el("div", { className: bad ? "over" : "" }, el("dt", { textContent: name }), el("dd", { textContent: value }), el("dd", { className: "quiet", textContent: sub }))));
    const verdict = (t: string) => el("p", { className: "verdict", id: "play-verdict", textContent: t }), scale = (w: { limit: number }) => { const top = `${two(w.limit)} MPa`; return el("div", { className: "strain", role: "img", "aria-label": `Colours from blue, where it is calm, to red, where it breaks at ${top}` }, el("i"), el("span", { textContent: "0% calm" }), el("span", { textContent: `100% breaks, ${top}` })); };
    const weak = (w: { between: boolean }) => w.between ? "The ring marks the weakest place. It splits between two layers there." : "The ring marks the weakest place.";
    const advice = (b: Better | undefined, to: (v: number) => string) => b ? [note(b.how === "turn" ? `Print it lying another way, so its layers don't meet there. Then it would take ${to(b.to)}.` : b.how === "walls" ? `With two more walls and 40% infill it would take ${to(b.to)}.` : `In ${b.filament} it would take ${to(b.to)}.`)] : [];
    const rough = (thin: boolean, extra = "") => note(`${extra}${bar ? `Your test bar is used: ${percent(bar)} of the strength on the data sheet. ` : ""}An estimate${like ? ` with the numbers of ${like}` : ""}, not a safety test.${thin ? " Its walls are too thin to work out exactly, which makes it rougher." : ""}`);
    if (o.test === "none") return [...out, verdict(o.why)];
    if (o.test === "load") {
      const broke = o.kg >= o.breaks && !matterOf(type, resin).matter.rubbery, most = Math.max(HEAVY, o.kg), far = !broke && o.breaks > most, at = o.where === "end" ? " on what sticks out" : o.where === "side" ? " from the side" : " from above";
      out.push(verdict(o.bows && broke ? `It bows out sideways and breaks under ${weight(o.kg)}${at}.` : o.floppy && !broke ? `It bends out of shape under ${weight(Math.min(o.kg, o.breaks))}${at}.` : broke ? `It breaks under ${weight(o.kg)}${at}.` : `It holds ${weight(o.kg)}${at}.`),
        tiles(["Breaks at", far ? weight(most) : weight(o.breaks), far ? "or more" : "about", broke], ["Bends", o.sag < 0.1 ? "0.1 mm" : length(o.sag), o.sag < 0.1 ? "or less" : broke ? "as it breaks" : `under ${weight(Math.min(o.kg, o.breaks))}`], ["Uses", broke ? "All" : `${Math.max(1, Math.min(100, Math.round(100 * o.kg / o.breaks)))}%`, "of its strength", broke]), scale(o.weak), note(weak(o.weak)));
      if (o.bows) out.push(note("It is slender, so it bows out sideways before the plastic itself gives."));
      if (o.tips !== undefined) out.push(note(o.tips < o.kg ? `This is with its foot held down. Loose, it tips over at about ${weight(o.tips)}.` : `Its foot is held down here. Loose, it tips over at about ${weight(o.tips)}.`));
      out.push(...advice(o.better, (v) => v > HEAVY ? `more than ${HEAVY} kg` : `about ${weight(v)}`), rough(o.thin, o.floppy ? "It bends too far for exact numbers. " : ""));
    } else if (o.test === "drop") {
      const rubbery = matterOf(type, resin).matter.rubbery, broke = o.height >= o.breaks && !rubbery, sure = o.height >= o.surely, reach = (a: number, b: number) => b > HIGH ? length(Math.min(a, HIGH)) : range(a, b), from = length(o.height), on = { corner: " on a corner", edge: " on an edge", flat: " on its foot" }[o.lands];
      out.push(verdict(rubbery ? `It bounces and springs back after ${from}.` : broke && !sure ? `It may break falling ${from}${on}.` : broke ? o.shards ? `It breaks falling ${from}${on}.` : `It cracks falling ${from}${on}.` : `It survives ${from}${on}.`),
        tiles(["Breaks from", rubbery ? `${HIGH / 1000} m` : reach(o.breaks, o.surely), rubbery || o.surely > HIGH ? "or more" : "about", broke], ["Lands at", `${two(Math.sqrt(2 * 9.81 * o.height / 1000))} m/s`, "the moment it hits"], [broke && sure ? "Breaks at" : "Hits with", `${two(o.force)} N`, `like ${weight(o.force / 9.81)}`]), scale(o.weak), note(weak(o.weak)),
        ...advice(o.better, (v) => o.better!.from! > HIGH ? `more than ${HIGH / 1000} m` : `about ${reach(o.better!.from!, v)}${v > HIGH ? " or more" : ""}`), rough(o.thin, "Drops are the roughest test here. "));
    } else if (o.test === "tip") {
      const { stance: s, steadier } = o, shaky = s.stands && s.angle < 12;
      out.push(verdict(!s.stands ? "It doesn't stand this way up." : shaky ? "It stands, but wobbles and falls easily." : s.angle < 25 ? "It stands. A firm push knocks it over." : "It stands firmly."),
        tiles(["Falls past", s.stands ? `${two(s.angle)}°` : "0°", "of lean", !s.stands || shaky], ["Shaking", s.stands ? `${two(9.81 * Math.tan(Math.min(80, s.angle) * Math.PI / 180))}` : "0", "m/s² before it rocks"], ["Weighs", weight(o.heft.mass), "as printed"]));
      if (steadier) out.push(note(`${STANDS[steadier.stand].name}, it stands better: up to ${two(steadier.angle)}°.`));
      if (s.stands && s.angle > o.slides) out.push(note(`On a slope it slides before it falls, at about ${two(o.slides)}°.`));
      out.push(note("An estimate for a hard, level floor that isn't slippery."));
    } else out.push(...movement(o, what).map((t, i) => i ? note(t) : verdict(t)));
    return out;
  }
}

type Now = NonNullable<ReturnType<Kit["now"]>>;
/** The person's own test bar of this filament. One that makes no sense any more isn't used. */
const own = (n: Now): Broken | undefined => { const { matter } = matterOf(n.type, n.resin), b = n.bar === undefined || matter.rubbery ? undefined : broken(n.bar, expected(matter)); return typeof b === "string" ? undefined : b; };
const percent = (b: Broken) => `${Math.round(100 * b.by)}%`;
/** Nothing to show. */
const still = (o: Moved) => o.parts < 2 || !o.gears && !o.swings.length && !o.leaves.length || o.loose;
function movement(o: Moved, what?: "pieces" | "whole"): string[] {
  if (o.parts < 2) return [what ? "Put together, this model is one solid here, so its parts can't be told apart." : "This is one solid piece, so nothing moves."];
  if (o.loose) return [`These ${o.parts} parts lie apart, so nothing moves together.`];
  const out: string[] = [], g = o.gears;
  if (g) { const n = g.rates.filter(Boolean).length, ring = g.ring, inner = g.teeth.map((t, i) => ({ t, i })).filter((x) => x.t && x.i !== ring); out.push(`Its ${n} gears turn together.`); if (ring !== undefined && inner.length) { const sun = inner.sort((a, b) => b.t - a.t)[0]; out.push(`The middle gear has ${sun.t} teeth and the ring ${g.teeth[ring]}. They turn without touching where they shouldn't.`); } }
  const round = o.swings.filter((s) => s.to - s.from > 6.2).length, bend = o.swings.length - round;
  if (bend) { const deg = o.swings.filter((s) => s.to - s.from <= 6.2).map((s) => (s.to - s.from) / 2 * 180 / Math.PI), a = Math.round(Math.min(...deg)), b = Math.round(Math.max(...deg)); out.push(`${many(bend, "joint swings", "joints swing")}, ${a === b ? `${a}°` : `${a}° to ${b}°`} each way.`); }
  if (round) out.push(`${many(round, "part turns", "parts turn")} all the way round.`);
  const off = o.leaves.filter((l) => !l.pitch), screws = o.leaves.length - off.length, snaps = off.filter((l) => l.snaps).length;
  if (off.length) out.push(`${off.length === o.parts - 1 ? "It comes apart" : `${many(off.length, "part comes", "parts come")} off`} in ${many(off.length, "step")} and goes back together.`);
  if (snaps) out.push(`${many(snaps, "part snaps", "parts snap")} past a small lip.`);
  if (screws) out.push(`${many(screws, "screw turns in its thread", "screws turn in their threads")}.`);
  if (o.stuck) out.push(out.length ? `${many(o.stuck, "part is", "parts are")} held by the others.` : `No way was found to move its ${o.parts} parts.`);
  return out;
}
