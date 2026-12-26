import { App, applyDocumentTheme } from "@modelcontextprotocol/ext-apps";
import { MATERIALS, isHard, type Material } from "../src/nozzles.ts";
import { home, type Section as SetPart } from "./home.ts";
import { Play } from "./play.ts";
import { marked, searchable } from "./find.ts";
import { solid, type Solid } from "./solid.ts";
import { icon, type IconName } from "./icons.ts";
import { calm, FEATURE_COLORS, FEATURE_NAMES, View3D, type Item, type LayerInfo, type PieceMesh, type Tool, type From } from "./view3d.ts";
import type { CostConfig } from "../src/config.ts";
import type { Asset } from "../src/library.ts";
import type { Rate } from "../src/rate.ts";
import { Assembly, stepsFor, type Lying } from "./assemble.ts";
import { arrange as rows, isRound, overlap, plan, type Place, type Thing } from "../src/plate.ts";
import { canDraw } from "./inside.ts";
import { GOOD_FOR, PICTURES } from "./pictures.ts";
import type { Dress } from "../src/palette.ts";
import type { Extra, SliceResult } from "../src/orca.ts";
import type { Entry } from "../src/log.ts";
import type { Found } from "../src/discover.ts";
import type { Loaded, Match, Status, Way } from "../src/printers.ts";
import { misfit, styleFits, unmet, type Field } from "../src/fields.ts";
import type { Tab } from "../src/settings.ts";
import { fit, SIZED, strengthFor, type Fitted } from "../src/resin-rules.ts";
import { stack as layered } from "../src/rules.ts";
import type { Cut, Piece } from "../src/split.ts";
import { JOINTS, jointName, type Connector, type Kind } from "../src/joints.ts";

type Printer = { id: string; preset: string; connection: Way; host?: string; username?: string; serial?: string; averageWatts?: number; hasSecret: boolean };
type Colour = [name: string, ...hex: string[]];
type State = {
  /** what changed in how this brand prints lately */ brandNews?: string; /** what this printer needs before it can be reached */ wayNote?: string;
  /** the nozzle: what it shipped with, and what else this printer takes */ fitted: { material: Material; maxTemp?: number; /** the limit is a careful guess */ unconfirmed?: boolean; highFlow: boolean; sides?: [string, string]; /** Prusa's other preset, for the other kind of flow */ twin?: string };
  tech: "filament" | "resin"; /** what the cost uses where no price is given */ usual?: Partial<Record<keyof CostConfig, number>>; /** the programs that slice for resin printers are installed */ resinReady: boolean;
  screen?: { pixels: number[]; pixel: number[]; size: number[]; format: string; tilt: boolean; holds: string[] };
  /** Running on a server, out of reach of any printer. */
  hosted: boolean;
  /** How prints can be sent to this printer from here. None: its file goes by hand. */
  ways: Way[];
  engine: string; printer: string; process: string; filament: string; bedType: string; brands: { name: string; start: string; printers: string[]; resin: string[] }[]; processes: string[]; filaments: string[];
  slots: number; nozzles: { size: number; preset: string }[]; room: number[]; layer: number[];
  /** One for each filament in the print. */
  rolls: { preset: string; type: string; values: Record<string, string>; range: number[]; /** how to dry it */ dry?: string; hardened: boolean; clogs: boolean; clogsFast: boolean; colours: Colour[]; roughly?: boolean; resin?: { source?: string; quality: "maker" | "profile" | "third party" | "guess"; hollowOnly: boolean; wash: string; cure: string; note?: string; perKg: number }; price: { perKg: number; from: "maker" | "shop" | "kind"; own?: true } }[];
  swaps: { from: string; to: string }[]; /** why these filaments can't share a print */ clash?: string;
  beds: { name: string; temperature: number }[]; makers: { name: string; filaments: string[] }[]; tabs: Tab[]; looks: Look[]; bed: { area: number[][]; height: number }; costs: CostConfig; printers: Printer[]; /** the kg at which the person's own test bars broke, by filament */ bars: Record<string, number>;
};
/** `checked` is the filament its colour was last matched to, and `name` that colour's name. `overrides` holds what was changed by hand, and `kept` the same for filaments it was before. */
type Roll = { /** which of two nozzles prints it */ nozzle?: number; checked?: string; name?: string; preset?: string; color: string; overrides: Record<string, string>; kept?: Record<string, Record<string, string>> };
type Look = import("../src/looks.ts").Look;
/** Each joint in the few words that fit on its card. */
const IN_SHORT: Record<Exclude<Connector, "auto">, string> = { dowels: "Loose, to glue", deep: "Deeper, resist bending", pegs: "Built in, no loose parts", dovetail: "Can't pull apart", snap: "Click in, come out", bolts: "Strongest, come apart", none: "Glue only" };
type Section = "Part" | "Nozzle" | "Filament" | "Presets" | "Settings" | "Cut" | "Play" | "Cost" | "Printers";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Child = Node | string | false | undefined;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k in e && k !== "style") (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, String(v));
  e.append(...children.filter((c): c is Node | string => !!c));
  return e;
}
const button = (label: string, i: IconName | undefined, onclick: () => void, props: Record<string, unknown> = {}) => el("button", { onclick, ...props }, i && icon(i), label);
/** A button that shows only an icon still says what it does. */
const small = (label: string, i: IconName, onclick: () => void, props: Record<string, unknown> = {}) => el("button", { onclick, title: label, "aria-label": label, ...props, className: `icon ${props.className ?? "bare"}` }, icon(i));
const note = (t: string) => el("p", { className: "note", textContent: t });
const warn = (t: string) => el("div", { className: "warn" }, icon("alert"), el("span", { textContent: t }));
const dot = (color: string) => el("i", { className: "dot", style: `background:${color}` });
const field = (label: string, input: HTMLElement) => el("label", {}, el("span", { textContent: label }), input);
const number = (value: number | string, onchange: (v: number) => void, props: Record<string, unknown> = {}) => el("input", { type: "number", step: "any", ...props, value: String(value), onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value; onchange(v === "" ? NaN : +v); } });
/** Says what is wrong with a field right under it, until it is typed in again. */
function amiss(input: HTMLInputElement, text: string) {
  const under = input.closest<HTMLElement>(".row, label") ?? input, id = `${input.id || (input.id = `in-${Math.random().toString(36).slice(2, 8)}`)}-wrong`;
  document.getElementById(id)?.remove();
  const line = el("p", { id, className: "wrong", role: "alert" }, icon("alert", 14), el("span", { textContent: text }));
  if (under === input) input.after(line); else under.append(line);
  input.setAttribute("aria-invalid", "true"); input.setAttribute("aria-describedby", id);
  input.addEventListener("input", () => { line.remove(); input.removeAttribute("aria-invalid"); input.removeAttribute("aria-describedby"); }, { once: true });
}
/** What a number field takes, in words. */
const span = (i: HTMLInputElement, u = "") => i.min && i.max ? `from ${i.min} to ${i.max}${u && ` ${u}`}` : i.min ? `${i.min}${u && ` ${u}`} or more` : i.max ? `${i.max}${u && ` ${u}`} or less` : "a number";
/** True if the fields can be used; else the first wrong one says why and gets the cursor. */
function sound(fields: HTMLInputElement[]) {
  const bad = fields.filter((i) => !i.checkValidity());
  for (const i of bad) amiss(i, i.validity.badInput || i.min || i.max ? `Must be ${span(i)}.` : i.validationMessage);
  bad[0]?.closest("details")?.setAttribute("open", ""); bad[0]?.focus();
  return !bad.length;
}
type Option = [value: string, label: string, colours?: string[]];
const spool = (c: string[]) => el("i", { className: "dot", style: `background:${c.length > 1 ? `linear-gradient(100deg,${c.map((x, i) => `${x} ${i * 100 / c.length}% ${(i + 1) * 100 / c.length}%`).join(",")})` : c[0]}` });
/** What's inside a dropdown. A name too long for it ends in "…", and is there in full when pointed at. */
const listed = (values: (Option | { group: string; values: Option[] })[], now: string): Node[] => {
  const one = ([v, t, c]: Option) => el("option", { value: v, title: t, selected: v === now }, c && spool(c), el("span", { className: "name", textContent: t }));
  return [el("button", { type: "button" }, el("selectedcontent" as "span")), ...values.map((x) => Array.isArray(x) ? one(x) : el("optgroup", { label: x.group }, ...x.values.map(one)))];
};
const choice = (values: (Option | { group: string; values: Option[] })[], now: string, onchange: (v: string) => void, props: Record<string, unknown> = {}) => el("select", { ...props, title: values.flatMap((x) => Array.isArray(x) ? [x] : x.values).find(([v]) => v === now)?.[1] ?? "", onchange: (e: Event) => { const x = e.target as HTMLSelectElement; x.title = x.selectedOptions[0]?.text ?? ""; onchange(x.value); } }, ...listed(values, now));
const chips = (label: string, values: [string, string][], now: string, pick: (v: string) => void) => el("div", { className: "chips", role: "group", "aria-label": label }, ...values.map(([v, t]) => el("button", { textContent: t, "aria-pressed": String(v === now), onclick: () => pick(v) })));
const clamp = (v: number, low: number, high: number, or: number) => Number.isFinite(v) ? Math.max(low, Math.min(high, v)) : or;

const COLORS = ["#2F8F96", "#F2F2F0", "#E4572E", "#1F2A30", "#F2B632", "#3C6FD1", "#8E5BC4", "#4CA64C", "#D64B8A", "#8A5A3B", "#9AA5AB", "#17B1C4", "#B7D334", "#7A1F2B", "#F59E8B", "#2B3A8C"];
const PIECE_COLORS = ["#2F8F96", "#E0A63A", "#6E7FC9", "#CF6A4C", "#5FA463", "#B56AA3", "#8FB8DE", "#A67C52", "#C9C15A", "#7A5AA8", "#D98CA0", "#4F7F6A"];
const app = new App({ name: "SliceBridge", version: "0.3.0" }, {}, { autoResize: true });
const view = new View3D($("stage"));
let state: State | undefined, job: SliceResult | undefined, model: string | undefined;
let overrides: Record<string, string> = {}, bed: string | undefined, orient = "keep";
/** What the person says is fitted, for each printer. */
const tips = new Map<string, { material?: Material; highFlow?: boolean }>();
const bareName = (printer: string) => printer.replace(/( HF)? ?\d\.\d+(?= nozzle)/, "");
const tip = () => { const t = tips.get(bareName(state!.printer)) ?? {}, f = state!.fitted; return { material: t.material ?? f.material, highFlow: f.highFlow && !!t.highFlow }; };
type Paint = "one" | "body" | "height";
let rolls: Roll[] = [{ color: COLORS[0], overrides: {} }], active = 0, paint: Paint = "one", bodyFilaments: number[] = [], bands: { from: number; filament: number }[] = [];
type Mesh = { min: number[]; size: number[]; volume: number; counts: number[]; triangles: number; watertight: boolean; simplified: boolean };
/** What is open, by path. `mesh` is the main model's, and `size` its size as turned and scaled. */
const meshes = new Map<string, Mesh>();
let mesh: Mesh | undefined, size = [0, 0, 0];
/** One object on the plate. Scale is in percent. `at` is its middle, in mm from the middle of the plate: either every object has one, or the plate arranges itself. */
type Spot = { rotate: number[]; scale: number; at?: number[] };
type Added = { model: string; filament: number; /** inlaid in the main model */ attached?: boolean; spots: Spot[] };
const fresh = (path?: string): Spot => ({ rotate: path ? [...lieOf(path)] : [0, 0, 0], scale: 100 });
/** How to turn models that lie badly in their files, by path. Resin prints lean on purpose, so there they stay as they are. */
const lies = new Map<string, number[]>();
const lieOf = (path: string, tech = state?.tech) => tech !== "resin" && lies.get(path) || [0, 0, 0];
/** From a filament printer to a resin one, or back: what the person has not turned lies as suits the other. */
function lieAgain(was: State["tech"]) { if (was !== state!.tech) for (const [path, all] of [[model, spots], ...extras.map((e) => [e.model, e.spots] as const)] as [string | undefined, Spot[]][]) if (path && lies.has(path)) for (const s of all) if (String(s.rotate) === String(lieOf(path, was))) s.rotate = [...lieOf(path)]; }
let spots: Spot[] = [fresh()], extras: Added[] = [];
/** The object the Part tab shows: 0 is the main model, and the others follow. `held` says it has its handles on. */
let pick = { item: 0, spot: 0 }, held = false, tool: Tool = "rotate";
const spotsOf = (item: number) => item ? extras[item - 1].spots : spots, pathOf = (item: number) => item ? extras[item - 1].model : model!;
const main = () => spots[pick.item ? 0 : pick.spot] ?? spots[0], mine = () => spotsOf(pick.item)[pick.spot];
let cut: Cut | undefined, chosen: number | undefined, cutJobs = new Map<string, { id: string; label: string; result?: SliceResult; error?: string; /** what it was asked for */ asked: string }>(), cutFrom = "";
const how = { way: "auto" as "auto" | "grid" | "exact", grid: [1, 1, 1], exact: ["", "", ""], connector: "auto" as Connector, dowel: "", clearance: 0.15, numbers: true };
let section: Section = "Part", settingsTab = "Quality", query = "", stale = false, busy = 0, layers: LayerInfo[] = [], modelLoad = 0, shown: "model" | "inside" | "pieces" | "paths" = "model", byFilament = false, playing = 0;

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const time = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : `${s} s`; };
/** The browser's own reader is about a hundred times faster; older ones get a plain loop. */
const bytes = (b64: string): Uint8Array<ArrayBuffer> => {
  const native = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array<ArrayBuffer> }).fromBase64;
  if (native) return native.call(Uint8Array, b64);
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
};
/** Undoes `columns` in src/gcode.ts. */
function lines(c: Uint8Array): Uint8Array {
  const n = c.length / 12, out = new Uint8Array(c.length);
  let x = 0, y = 0;
  for (let i = 0, o = 0; i < n; i++, o += 12) {
    const d = (k: number) => c[k * 2 * n + i] | c[(k * 2 + 1) * n + i] << 8;
    for (let k = 0; k < 2; k++) { x = x + d(k * 2) & 65535; y = y + d(k * 2 + 1) & 65535; out[o + k * 4] = x; out[o + k * 4 + 1] = x >> 8; out[o + k * 4 + 2] = y; out[o + k * 4 + 3] = y >> 8; }
    for (let k = 8; k < 12; k++) out[o + k] = c[k * n + i];
  }
  return out;
}
/** Prices are kept in one currency. Dollars can also be shown in rupees. */
let rate: Rate | undefined;
const inRupees = () => state?.costs.currency === "USD" && state.costs.showIn === "NPR" && perDollar() > 0;
const perDollar = () => state?.costs.nprPerUsd || rate?.nprPerUsd || 0;
const amount = (v: number, digits = 2) => v.toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits });
/** Large rupee amounts are rounded to the rupee, except in sums that should add up. A price per unit keeps up to four decimals. */
function money(v: number, currency: string, as: "short" | "sum" | "unit" = "short"): string {
  if (currency === "USD" && inRupees()) { const r = v * perDollar(); return `NRs ${amount(r, as === "short" && r >= 100 ? 0 : 2)}`; }
  const n = as === "unit" ? v.toFixed(4).replace(/0{1,2}$/, "") : v.toFixed(2);
  return currency === "USD" ? `$${n}` : `${n} ${currency}`;
}
const moneyIn = () => chips("Show amounts in", [["USD", "USD"], ["NPR", "NRs"]], inRupees() ? "NPR" : "USD", (v) => work(v === "NPR" ? "Getting the rate…" : "Saving…", async () => {
  if (v === "NPR" && !state!.costs.nprPerUsd) rate = (await call<{ rate: Rate }>("panel_rate", {})).rate;
  state!.costs = (await call<{ costs: CostConfig }>("panel_costs", { showIn: v })).costs;
  say(""); render(); stats(); library.reword();
}));
/** Names people gave their models. */
const called = new Map<string, string>();
/** The finished thing each part belongs to, put together. */
const wholes = new Map<string, string>();
const fileName = (path: string) => called.get(path) ?? path.split(/[\\/]/).pop()!;
const mm = (s: number[], digits = 1) => s.map((n) => n.toFixed(digits)).join(" × ");

/** Layers dropping onto each other, for as long as a slice runs. */
function stack() {
  const s = el("i", { className: "stacking" });
  s.innerHTML = `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">${[19, 14.5, 10, 5.5].map((y, i) => `<path style="--i:${i}" d="M16 ${y}l11 5.5-11 5.5-11-5.5z"/>`).join("")}</svg>`;
  return s;
}
let sliceBegan = 0;
function clock(began = sliceBegan) {
  const t = el("time"), tick = () => { const n = Math.floor((Date.now() - began) / 1000); t.textContent = `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
  tick();
  const timer = setInterval(() => t.isConnected ? tick() : clearInterval(timer), 1000);
  return t;
}
/** A model on its way in: its picture is printed in until the real one is ready. */
let coming: { say: (t: string) => void; part: (n: number, of: number) => void } | undefined;
async function arrive(name: string, from: HTMLCanvasElement | undefined, run: () => Promise<unknown>) {
  if (coming) return run();
  const box = $("coming"), words = el("span", { textContent: "Opening…" }), began = performance.now(), still = calm(), print = el("div", { className: "print" }), drawn = !!from && !blank(from);
  let real = 0, frame = 0, over = false, shownAt = 0;
  if (drawn) for (let i = 0; i < 2; i++) { const c = el("canvas", { width: from!.width, height: from!.height }); c.getContext("2d")!.drawImage(from!, 0, 0); print.append(c); }
  const fill = (v: number) => { shownAt = v; print.style.setProperty("--done", v.toFixed(2)); };
  // How long it takes isn't known, so it slows down as it gets near the top and only finishes when the model is there.
  const step = () => { if (over) return; const t = (performance.now() - began) / 1000; fill(Math.max(shownAt, real * 92, 92 * (1 - Math.exp(-t / 1.6)))); frame = requestAnimationFrame(step); };
  box.classList.remove("full"); box.replaceChildren(drawn ? print : stack(), el("strong", { textContent: name }), words); box.hidden = false; box.getAnimations().forEach((a) => a.cancel());
  coming = { say: (t) => { words.textContent = t; }, part: (n, of) => { real = n / of; if (of > 1) words.textContent = `Reading part ${Math.min(of, n + 1)} of ${of}…`; } };
  say(""); $("drop").hidden = true; for (const id of ["over", "cube", "home-view", "dock", "info"]) $(id).style.visibility = "hidden";
  render(); stats(); buttons();
  if (still) fill(100); else step();
  const at = !still && drawn && picturedAt; picturedAt = undefined;
  if (at) { const to = print.getBoundingClientRect(); if (to.width) print.animate([{ transform: `translate(${at.x + at.width / 2 - to.x - to.width / 2}px,${at.y + at.height / 2 - to.y - to.height / 2}px) scale(${at.width / to.width})` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" }); }
  try { return await run(); }
  finally {
    over = true; cancelAnimationFrame(frame); coming = undefined;
    for (const id of ["over", "cube", "home-view", "dock", "info"]) $(id).style.visibility = "";
    $("drop").hidden = !!mesh; render(); stats(); buttons();
    if (mesh && !still && drawn) {
      const rise = shownAt, t0 = performance.now();
      await new Promise<void>((done) => { const up = () => { const t = Math.min(1, (performance.now() - t0) / 260); fill(rise + (100 - rise) * (1 - (1 - t) ** 3)); if (t < 1 && !coming) requestAnimationFrame(up); else done(); }; up(); });
      box.classList.add("full");
    }
    if (!coming) { if (!still) await box.animate({ opacity: [1, 0] }, { duration: 260, easing: "ease-out" }).finished.catch(() => {}); if (!coming) { box.hidden = true; box.replaceChildren(); } }
  }
}
/** Where the picture that was pressed stood on the home page. */
let picturedAt: DOMRect | undefined;
const blank = (c: HTMLCanvasElement) => { try { const s = el("canvas", { width: 16, height: 12 }), x = s.getContext("2d")!; x.drawImage(c, 0, 0, 16, 12); return !x.getImageData(0, 0, 16, 12).data.some((v, i) => i % 4 === 3 && v > 0); } catch { return true; } };
/** Grey bars where the side panel's words will be. */
const ghosts = () => [["60%", "18px"], ["40%", "12px"], ["100%", "34px"], ["34%", "14px"], ["100%", "34px"], ["100%", "34px"], ["100%", "88px"]].map(([w, h]) => el("div", { className: "ghost", style: `--w:${w};--h:${h}`, "aria-hidden": "true" }));
function say(message: string, kind: "" | "bad" | "busy" = "", by?: HTMLElement) {
  if (coming && kind === "busy") return; // the picture says it
  const m = $("msg");
  $("body").querySelector(".wrong.here")?.remove();
  m.hidden = !message;
  // What went wrong is said right under the button that was pressed, if that is in the side panel.
  const same = (b: HTMLElement) => b.id ? `#${b.id}` : b.getAttribute("aria-label") ?? b.textContent, at = kind === "bad" && by && (by.isConnected ? by : [...$("body").querySelectorAll("button")].find((b) => same(b) === same(by)));
  if (at && $("body").contains(at)) {
    m.hidden = true; m.className = ""; m.replaceChildren();
    const line = el("p", { className: "wrong here", role: "alert" }, icon("alert", 14), el("span", { textContent: message }));
    (at.closest<HTMLElement>(".line, .row, .two") ?? at).after(line); line.scrollIntoView({ block: "nearest" });
    return;
  }
  const build = slicing && kind === "busy";
  m.className = build ? "busy build" : kind;
  m.replaceChildren(build ? stack() : icon(kind === "bad" ? "alert" : kind === "busy" ? "loader" : "info"), el("span", { textContent: message }), build ? clock() : "", small("Dismiss", "x", () => say("")));
}
const said = () => $("msg").querySelector("span")?.textContent;
async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await app.callServerTool({ name, arguments: args }, { timeout: 11 * 60_000 });
  if (r.isError) throw new Error((r.content ?? []).map((c) => c.type === "text" ? c.text : "").join("\n") || "That didn't work");
  return r.structuredContent as T;
}
async function work<T>(label: string, run: (progress: (text: string) => void) => Promise<T>): Promise<T | undefined> {
  const by = (window.event?.type === "click" && (window.event.target as HTMLElement).closest?.("button")) || undefined;
  busy++; buttons(); say(label, "busy");
  let text = label;
  try { const r = await run((t) => { if (said() === text) say(text = t, "busy"); }); if (said() === text) say(""); return r; }
  catch (e) { busy--; buttons(); busy++; say((e as Error).message, "bad", by); }
  finally { busy--; buttons(); }
}
/** Bambu Lab and Prusa printers are asked for on the first print. Others can still be fed by hand, so they keep Download until one is added. */
const sends = () => state!.ways.some((w) => w === "bambu-connect" || w === "prusalink") || state!.ways.length > 0 && state!.printers.some((p) => bare(p.preset) === bare(state!.printer));
function buttons() { joinButton();
  const s = $<HTMLButtonElement>("slice"), p = $<HTMLButtonElement>("print");
  s.disabled = !!busy || !model || !state;
  s.hidden = shown === "pieces"; // pieces have a button of their own
  const ready = !!job && !stale;
  s.replaceChildren(icon(busy && !slicing ? "loader" : "layers"), job ? "Slice again" : "Slice");
  // The highlighted button is the next step.
  s.className = ready ? "" : "main"; p.className = ready ? "main" : "";
  const [kind, i, words]: [string, IconName, string] = slicing ? ["", "layers", "Slicing…"] : live.job ? ["", "loader", shown === "model" ? "Updating supports…" : "Updating…"] : !job ? ["", "box", "Not sliced yet"] : stale ? ["changed", "alert", "Changed since slicing"] : ["done", "check", "Sliced"];
  $("status").hidden = !model || !!coming || shown === "pieces" || !!cutting;
  $("status").className = kind;
  $("status").replaceChildren(i === "box" ? solid("waiting", 20) : icon(i), words);
  $<HTMLButtonElement>("home-button").disabled = !!busy;
  p.disabled = !!busy || !job || stale;
  p.replaceChildren(...state && !sends() ? [icon("download"), "Download"] : [icon("printer"), "Print…"]);
  $("working").hidden = !busy || !!coming || slicing && !calm() || !!cutting; // the model itself shows the work
  for (const b of document.querySelectorAll<HTMLButtonElement>("#body [data-idle]")) b.disabled = !!busy;
}
let slicing = false;
const touch = () => { if (shown === "inside" && mesh) openUp(); if (job) stale = !mesh || keyOf(wish()) !== live.made; stats(); buttons(); rail(); lively(); };

function options(id: string, values: (Option | { group: string; values: Option[] })[], current: string) {
  const x = $<HTMLSelectElement>(id);
  x.replaceChildren(...listed(values, current));
  x.title = x.selectedOptions[0]?.text ?? "";
}
/** "Bambu PLA Basic @BBL P1S 0.4 nozzle" repeats the printer, which is already chosen. It goes, unless that leaves two alike. */
const short = (all: string[]) => {
  const cut = (v: string) => v.replace(/ ?@.*$/, "").trim() || v, times = new Map<string, number>();
  for (const v of all) times.set(cut(v), (times.get(cut(v)) ?? 0) + 1);
  return (v: string): Option => [v, times.get(cut(v)) === 1 ? cut(v) : v];
};
/** The colours a filament is sold in, once asked for. */
const range = new Map<string, Colour[]>();
const plain: Colour[] = [["White", "#F2F2F0"], ["Grey", "#9AA5AB"], ["Black", "#1F2A30"], ["Red", "#D2322D"], ["Orange", "#F07A24"], ["Yellow", "#F2B632"], ["Green", "#4CA64C"], ["Teal", "#2F8F96"], ["Blue", "#3C6FD1"], ["Purple", "#8E5BC4"], ["Pink", "#D64B8A"], ["Brown", "#8A5A3B"]];
const coloursFor = (preset?: string) => { const c = range.get(preset ?? ""); return c?.length ? c : plain; };
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Another filament comes in other colours: keep the one of the same name, or else take the closest. */
function match(r: Pick<Roll, "preset" | "checked" | "name" | "color">) {
  if (r.preset === r.checked || !range.has(r.preset ?? "")) return;
  // A spool that changes colour on the way is only for who picks it.
  const all = coloursFor(r.preset), one = all.filter((x) => x.length === 2), [a, b, c] = rgb(r.color), off = (h: string) => { const [x, y, z] = rgb(h), m = (a + x) / 2; return (2 + m / 256) * (a - x) ** 2 + 4 * (b - y) ** 2 + (2 + (255 - m) / 256) * (c - z) ** 2; };
  if (!all.some((x) => x[1] === r.color)) { const best = all.find((x) => x[0].toLowerCase() === r.name?.toLowerCase()) ?? (one.length ? one : all).reduce((p, x) => off(x[1]) < off(p[1]) ? x : p); [r.name, r.color] = best; }
  else r.name = (all.find((x) => x[1] === r.color && x[0] === r.name) ?? all.find((x) => x[1] === r.color)!)[0];
  r.checked = r.preset;
}
type Tint = { name?: string; color: string };
/** The colour each model is meant to be, as named with it or picked by the person, by path. */
const wished = new Map<string, Tint>();
/** Those that come in several colours, by path. */
const dressed = new Map<string, Dress>();
/** Models the person gave another colour than they come in. */
const recoloured = new Set<string>();
/** Added models shown in the colour of their filament, by path. */
const asSpool = new Set<string>();
/** The first filament's own colour, while it wears the one of the model. */
let ownColour: Tint | undefined;
/** The main model is printed in the first filament, so that takes its colour. A model without one gives the filament its own back. */
function wearColour() {
  const w = model && wished.get(model), r = rolls[0];
  if (!w && !ownColour) return;
  const to: Tint = w || ownColour!;
  ownColour = w ? ownColour ?? { name: r.name, color: r.color } : undefined;
  r.name = to.name; r.color = to.color; r.checked = undefined;
  match(r);
}
/** An added model that shares its filament can still be shown in the colour it is meant to be. */
function tintOf(e: Added): Tint | undefined {
  const w = !e.attached && !asSpool.has(e.model) ? wished.get(e.model) : undefined, preset = rolls[e.filament - 1]?.preset;
  if (!w) return;
  const t = { ...w, preset }; match(t); return t;
}
const colourOfAdded = (e: Added) => tintOf(e)?.color ?? (rolls[e.filament - 1] ?? rolls[0]).color;
/** The person's own filaments, set aside while an object brings more colours. */
let setAside: { tech: State["tech"]; rolls: Roll[]; spare: Roll[]; ownColour?: Tint } | undefined;
function ownRolls() {
  if (!setAside) return;
  const { tech, ...was } = setAside, there = shelf.get(tech);
  setAside = undefined;
  if (tech === state!.tech) { const now = rolls[0]; if (was.rolls.length === 1) Object.assign(was.rolls[0], { preset: now.preset, checked: undefined, overrides: now.overrides, kept: now.kept }); ({ rolls, spare, ownColour } = was); active = 0; paint = "one"; bands = []; bodyFilaments = []; }
  else if (there) Object.assign(there, was, { active: 0, paint: "one", bands: [], bodyFilaments: [] });
}
/** Gives everything on the plate a filament of its colour, as far as the printer takes that many at once. */
async function fillRolls() {
  const d = dressed.get(model!), many = state!.tech === "filament", several = many && !!d && d.looks.length <= state!.slots;
  const tints: (Tint | undefined)[] = several ? [...d.looks] : [wished.get(model!)];
  const by = extras.map((e) => { const t = wished.get(e.model); let k = tints.findIndex((x) => x?.color === t?.color); if (k < 0 && many && tints.length < state!.slots) k = tints.push(t) - 1; return Math.max(0, k) + 1; });
  if (tints.length < 2) { wearColour(); if (state!.rolls.length !== rolls.length) await pickPreset(); return; }
  await pickPreset({}, () => {
    const back = keepRolls(), had = setAside;
    setAside ??= structuredClone({ tech: state!.tech, rolls, spare, ownColour });
    const { preset, overrides: set, name, color } = rolls[0], own: Tint = ownColour ?? { name, color };
    rolls = tints.map((t) => ({ preset, overrides: { ...set }, name: (t ?? own).name, color: (t ?? own).color })); ownColour = undefined;
    active = 0; spare = []; extras.forEach((e, i) => { e.filament = by[i]; });
    paint = !several ? "one" : d.solids ? "body" : "height"; bodyFilaments = several && d.solids ? d.solids.map((n) => n + 1) : []; bands = several && d.from ? d.from.map((from, i) => ({ from, filament: i + 2 })) : [];
    return () => { back(); setAside = had; };
  });
}
/** Keeps a colour with its models, for the next time they are opened and for their pictures on Home. */
function keepColour(paths: string[], t: Tint) {
  if (!paths.length) return;
  for (const p of paths) { wished.set(p, { ...t }); if (dressed.delete(p) || !recoloured.has(p)) recoloured.add(p); }
  void call("panel_colour", { paths, name: t.name ?? "", color: t.color }).catch(() => say("The colour couldn't be saved, so it lasts until the page closes.", "bad"));
}
/** The part of a preset's name before the printer. */
const product = (preset: string) => preset.replace(/ ?@.*$/, "");
/** Filaments a printer with fewer slots has no room for. They come back with a printer that has. */
let spare: Roll[] = [];
/** Shows what follows from the printer, process and filaments chosen. Returns what had to change along the way. */
function setState(s: State): string[] {
  const printerChanged = state?.printer !== s.printer, before = state?.tech === s.tech ? bed : undefined, news = s.swaps.map((x) => `${x.from} isn't made for this printer and nozzle, so it's now ${x.to}.`);
  state = s;
  const all = [...rolls, ...spare], had = rolls.length;
  rolls = all.slice(0, s.rolls.length); spare = all.slice(s.rolls.length);
  if (rolls.length < had && model) parted = { model, count: had, bodyFilaments, bands };
  for (const [k, w] of mistyped) if (byRoll(k) && w.roll >= rolls.length) mistyped.delete(k);
  if (rolls.length < had) news.push(`This printer takes ${s.slots} filament${s.slots > 1 ? "s" : ""}, so the rest are set aside.`);
  active = Math.min(active, rolls.length - 1);
  s.rolls.forEach((x, i) => {
    const r = rolls[i], was = r.preset;
    r.preset = x.preset; range.set(x.preset, x.colours);
    if (!was || product(was) === product(x.preset)) return;
    // Numbers set by hand for one filament are wrong for another. They wait for it to come back.
    const n = Object.keys(r.overrides).length;
    (r.kept ??= {})[product(was)] = r.overrides;
    r.overrides = r.kept[product(x.preset)] ?? {};
    if (n) news.push(`${n} change${n > 1 ? "s" : ""} made for ${product(was)} ${n > 1 ? "are" : "is"} off.`);
  });
  rolls.forEach(match);
  if (parted && parted.model === model && rolls.length > had && rolls.length >= parted.count) { ({ bodyFilaments, bands } = parted); parted = undefined; }
  bodyFilaments = bodyFilaments.map((n) => Math.min(n, rolls.length));
  bands = bands.map((b) => ({ ...b, filament: Math.min(b.filament, rolls.length) }));
  for (const e of extras) e.filament = Math.min(e.filament ?? 1, rolls.length);
  if (!bed || !s.beds.some((b) => b.name === bed)) bed = s.beds.some((b) => b.name === s.bedType) ? s.bedType : s.beds[0]?.name;
  const brand = brandOf(s);
  if (brand) lastPrinter.set(brand.name, s.printer);
  const resinOnly = s.brands.filter((b) => !b.printers.length), names = (list: typeof s.brands) => list.map((b): Option => [b.name, b.name]);
  options("brand", resinOnly.length ? [...names(s.brands.filter((b) => b.printers.length)), { group: "Resin only", values: names(resinOnly) }] : names(s.brands), brand?.name ?? "");
  const kinds = ([["Filament printers", brand?.printers], ["Resin printers", brand?.resin]] as const).flatMap(([group, list]) => list?.length ? [{ group, values: list.map((v): Option => [v, v.replace(/^Original /, "").replace(new RegExp(`^${brand!.name} `, "i"), "")]) }] : []);
  options("printer", kinds, s.printer);
  $("process-label").textContent = s.tech === "resin" ? "Layer height" : "Process";
  $("bed-label").hidden = s.tech === "resin";
  options("process", s.processes.map(short(s.processes)), s.process);
  options("bed", s.beds.map((b): Option => [b.name, `${b.name} (${b.temperature} °C)`]), bed ?? "");
  if (printerChanged) { view.setBed(s.bed.area, css("--grid"), css("--plate")); if (mesh) arrange(); view.look("iso", !mesh); modes(); }
  if (before && before !== bed && bed) news.push(`Plate is now ${bed}.`);
  const gone = refit();
  if (gone) news.push(`${gone} switched off. It doesn't suit this choice.`);
  recolor(); fits(); render(); buttons();
  if (batch && batch.made !== shape()) { batch.made = shape(); setTimeout(() => batch && work("Sharing the parts out again…", async () => { share(); await showPlate(0); })); }
  return news;
}
/** Who had which filament before a printer that takes fewer. */
let parted: { model: string; count: number; bodyFilaments: number[]; bands: typeof bands } | undefined;
const brandOf = (s: State) => s.brands.find((b) => b.printers.includes(s.printer) || b.resin.includes(s.printer));
/** Going back to a brand goes back to the printer chosen for it. */
const lastPrinter = new Map<string, string>();
/** A resin print and a filament print have nothing in common, so each keeps its own choices while the other is on. */
const shelf = new Map<State["tech"], { rolls: Roll[]; spare: Roll[]; active: number; overrides: typeof overrides; worn: string[]; paint: Paint; bands: typeof bands; bodyFilaments: number[]; process?: string; clearance: number; bed?: string; printer?: string; orient: typeof orient; ownColour?: Tint }>();
function swapTech(to: State["tech"]): { process?: string; printer?: string } {
  const kept = shelf.get(to);
  // Going back after presets failed to load, what is on the shelf is all there is of it.
  if (state!.tech !== to) shelf.set(state!.tech, { rolls, spare, active, overrides, worn, paint, bands, bodyFilaments, process: state!.process, clearance: how.clearance, bed, orient, printer: state!.printer, ownColour });
  const x = kept ?? { rolls: [{ color: to === "resin" ? "#8C9196" : COLORS[0], overrides: {} }], spare: [], active: 0, overrides: {}, worn: [], paint: "one" as Paint, bands: [], bodyFilaments: [], process: undefined, clearance: to === "resin" ? 0.1 : 0.15, orient: "keep" as typeof orient, printer: undefined };
  ({ rolls, spare, active, overrides, worn, paint, bands, bodyFilaments } = x);
  ownColour = kept?.ownColour;
  how.clearance = x.clearance; settingsTab = ""; orient = x.orient; mistyped.clear();
  if (kept?.bed) bed = kept.bed;
  return x;
}
/** One at a time, as each starts from what the one before it left. `first` makes the change here, and gives back how to undo it. */
let picking: Promise<unknown> = Promise.resolve();
const pickPreset = (change: Partial<Pick<State, "printer" | "process">> = {}, first?: () => () => void) => work("Loading presets…", () => {
  const mine = picking.then(async () => {
    const back = first?.();
    try { await loadPresets(change); }
    catch (e) {
      // What is on show has to be what gets sliced.
      back?.();
      const brand = state && brandOf(state)?.name;
      if (brand) $<HTMLSelectElement>("brand").value = brand;
      if (state) { $<HTMLSelectElement>("printer").value = state.printer; $<HTMLSelectElement>("process").value = state.process; recolor(); render(); }
      throw e;
    }
  });
  picking = mine.catch(() => {});
  return mine;
});
/** Takes off settings this resin printer's file has no place for, or that it takes less of. */
function shed(): string[] {
  const taken = new Map(state!.tabs.flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => [f.key, f] as const)))); let n = 0;
  for (const mine of [overrides, rolls[0].overrides]) for (const k of Object.keys(mine)) { const f = taken.get(k); if (f ? f.type === "bool" || f.type === "enum" ? !f.options || f.options.includes(mine[k]) : !misfit(f, mine[k]) : !/^(Bottom)?(Lift|Retract|WaitTime|Light|Transition)|^(gamma_correction|edge_blur)$/.test(k)) continue; delete mine[k]; n++; }
  if (n) { refit(); render(); }
  return n ? [`${n} change${n > 1 ? "s" : ""} this printer can't use ${n > 1 ? "are" : "is"} off.`] : [];
}
async function loadPresets(change: Partial<Pick<State, "printer" | "process">>) {
  const to = change.printer && state!.brands.some((b) => b.resin.includes(change.printer!)) ? "resin" : change.printer ? "filament" : state!.tech;
  if (to !== state!.tech) {
    const { process, printer: from } = swapTech(to), known = rolls.every((r) => r.preset);
    try { setState((await call<{ state: State }>("panel_state", { printer: change.printer, ...(from && from !== change.printer ? { moved: true } : {}), high_flow: !!tips.get(bareName(change.printer!))?.highFlow, ...(process ? { process } : {}), ...(known ? { filaments: [...rolls, ...spare].map((r) => r.preset!) } : {}) })).state); }
    catch (e) { swapTech(state!.tech); throw e; }
    lieAgain(to === "resin" ? "filament" : "resin");
    if (paint === "one") wearColour();
    const off = to === "resin" ? shed() : [];
    recolor(); render(); touch();
    if (off.length) say(off.join(" "));
    return;
  }
  const height = state!.rolls[0].values.layer_height, was = [state!.printer, state!.process, state!.filament].join();
  const news = setState((await call<{ state: State }>("panel_state", { ...(change.printer && change.printer !== state!.printer ? { moved: true } : {}), high_flow: !!tips.get(bareName(change.printer ?? state!.printer))?.highFlow, printer: state!.printer, process: state!.process, filaments: [...rolls, ...spare].map((r) => r.preset ?? state!.filament), ...change })).state);
  if (change.process && state!.rolls[0].values.layer_height !== height) {
    // Picking a process is picking its layer height, whatever a preset says.
    delete overrides.layer_height;
    if (dress.process.layer_height) { overrides.layer_height = state!.rolls[0].values.layer_height; news.push(`Layers are ${overrides.layer_height} mm now, not the preset's ${dress.process.layer_height} mm.`); }
    render();
  }
  // A time typed in was for that printer, resin and layer height only.
  const typed = ["exposure_time", "initial_exposure_time", "faded_layers"].filter((k) => k in rolls[0].overrides);
  if (to === "resin" && typed.length && was !== [state!.printer, state!.process, state!.filament].join()) { for (const k of typed) delete rolls[0].overrides[k]; render(); news.push(`Exposure is back to ${state!.rolls[0].values.exposure_time} s, the time for this resin at ${state!.process}.`); }
  if (to === "resin" && change.printer) news.push(...shed());
  touch();
  if (news.length) say(news.join(" "));
}
/** Shows another filament of the print. Nothing about the print changes. */
const activate = (i: number) => { active = i; recolor(); render(); };

// What the view shows
function recolor() {
  if (state) options("filament", state.makers.map((m) => ({ group: m.name, values: m.filaments.map(short(m.filaments)) })), rolls[active].preset ?? state.filament);
  $("filament-label").replaceChildren(...(rolls.length > 1 ? [dot(rolls[active].color), `Filament ${active + 1}`] : [state?.tech === "resin" ? "Resin" : "Filament"]));
  if (!mesh) return;
  const at = (n: number) => rolls[n - 1]?.color ?? rolls[0].color;
  const inlays = extras.filter((e) => e.attached && meshes.has(e.model)), offset = (path: string) => meshes.get(path)!.min.map((v, k) => v - mesh!.min[k]);
  const bandsOf = paint === "height" && bands.length ? [{ from: 0, color: at(1) }, ...[...bands].sort((a, b) => a.from - b.from).map((b) => ({ from: b.from, color: at(b.filament) }))] : [];
  items = [{ solids: [{ path: model!, offset: [0, 0, 0], colors: mesh.counts.map((_, i) => paint === "body" ? at(bodyFilaments[i] ?? 1) : at(1)), bands: bandsOf }, ...inlays.map((e) => ({ path: e.model, offset: offset(e.model), colors: [at(e.filament)], bands: [] }))] },
    ...extras.map((e) => ({ solids: e.attached || !meshes.has(e.model) ? [] : [{ path: e.model, offset: [0, 0, 0], colors: [colourOfAdded(e)], bands: [] }] }))];
  stand();
}
let items: Pick<Item, "solids">[] = [];
/** Sizes and outlines, kept because working them out means going through every point. */
const measured = new Map<string, { size: number[]; outline: number[][] }>();
function measure(item: number, s: Spot) {
  const { solids } = items[item], key = JSON.stringify([solids.map((x) => [x.path, x.offset]), s.rotate, s.scale]);
  let m = measured.get(key);
  if (!m) { if (measured.size > 300) measured.clear(); measured.set(key, m = view.measure(solids, s.rotate, s.scale / 100)); }
  return m;
}
type Standing = { item: number; spot: number; at: number[]; size: number[]; outline: number[][] };
/** Everything on the plate, where it stands, and whether it all found room. */
let standing: Standing[] = [], crowded = false;
const placed = () => spots.some((s) => s.at), GAP = 5;
function lay(): Standing[] {
  const all = items.flatMap((x, item) => x.solids.length ? spotsOf(item).map((s, spot): Standing => ({ item, spot, at: s.at ?? [0, 0], ...measure(item, s) })) : []);
  crowded = false;
  if (placed()) return all;
  const [w, d] = state!.room, list = all.map((x, i) => ({ i, w: x.size[0], d: x.size[1] })), plan = (width: number, depth: number) => rows(list, width, depth, GAP), found = plan(w, d) ?? plan(w + 10, d + 10);
  crowded = !found && all.length > 1;
  for (const s of found ?? plan(Math.max(w, ...list.map((x) => x.w)), 1e9)!) all[s.i].at = [s.x, s.y].map((v) => Math.round(v * 10) / 10);
  return all;
}
/** Shows every object where it stands. */
function stand() {
  if (!mesh || !state || !items.length) return;
  standing = lay();
  view.setItems(items.map((x, item) => ({ solids: x.solids, spots: x.solids.length ? standing.filter((s) => s.item === item).map((s) => ({ rotate: spotsOf(item)[s.spot].rotate, scale: spotsOf(item)[s.spot].scale / 100, at: s.at })) : [] })));
  hold();
  told();
}
const hold = () => { view.use(tool); view.hold(...held && !slicing ? [pick.item, pick.spot] as const : []); tools(); };
/** The line under the view, and what is wrong with the plate. */
function told() {
  size = measure(0, main()).size;
  const s = standing.find((x) => x.item === pick.item && x.spot === pick.spot) ?? standing[0], m = meshes.get(pathOf(s.item))!;
  $("info").textContent = `${fileName(pathOf(s.item))}, ${mm(s.size)} mm${m.watertight ? "" : ", not watertight"}${m.simplified ? `. ${m.triangles.toLocaleString("en")} triangles, simplified here only: the slicer gets them all` : ""}`;
  const [xs, ys] = [0, 1].map((k) => state!.bed.area.map((q) => q[k])), wide = Math.max(...xs) - Math.min(...xs), deep = Math.max(...ys) - Math.min(...ys);
  const off = (x: Standing) => isRound(state!.bed.area) ? x.outline.some(([u, v]) => Math.hypot(u + x.at[0], v + x.at[1]) > Math.min(wide, deep) / 2 + 0.05) : Math.abs(x.at[0]) + x.size[0] / 2 > wide / 2 + 0.05 || Math.abs(x.at[1]) + x.size[1] / 2 > deep / 2 + 0.05;
  wrong = { off: standing.filter(off), joined: placed() ? standing.filter((a) => standing.some((b) => a !== b && overlap(a.outline, b.outline, [b.at[0] - a.at[0], b.at[1] - a.at[1]]))) : [] };
  view.flag((item, spot) => [...wrong.off, ...wrong.joined].some((x) => x.item === item && x.spot === spot));
  fits();
}
let wrong: { off: Standing[]; joined: Standing[] } = { off: [], joined: [] };
const arrange = () => stand();
/** Room the part may take, whichever way round it lies on the plate. */
function tooBig() {
  if (!state || !mesh) return false;
  return !roomFor(size);
}
function roomFor(size: number[]) {
  const [w, d, h] = state!.room, flat = (size[0] <= w + 10 && size[1] <= d + 10) || (size[1] <= w + 10 && size[0] <= d + 10);
  return flat && size[2] <= h + 2;
}
/** How to turn a part that is too big as it stands but fits on another side. */
function otherSide(): Spot["rotate"] | undefined {
  if (!tooBig() || main().rotate.some(Boolean)) return;
  const [x, y, z] = size;
  return roomFor([x, z, y]) ? [90, 0, 0] : roomFor([z, y, x]) ? [0, 90, 0] : undefined;
}
const layDown = (to: Spot["rotate"], look = "") => button("Turn it to fit", "turn", () => edit(() => { orient = "keep"; for (const s of spots) { s.rotate = [...to]; delete s.at; } }), look ? { className: look } : {});
function fits() {
  const big = tooBig(), onView = shown === "model" && !!mesh && !cutting, over = standing.find((x) => x.item && !roomFor(x.size));
  const tidy = () => button("Arrange", "grid", tidyUp);
  const aside = big && otherSide();
  const [text, act]: [string, HTMLElement?] = aside ? ["Too big this way up, but it fits on another side.", layDown(aside)] : big ? [`Too big for this printer (${mm(state!.room, 0)} mm usable).`, button("Cut it into pieces", "scissors", () => go("Cut"))] : over ? [`${fileName(pathOf(over.item))} is too big for this printer.`]
    : wrong.off.length && placed() ? [wrong.off.length > 1 ? `${wrong.off.length} objects hang over the edge of the plate.` : `${fileName(pathOf(wrong.off[0].item))} hangs over the edge of the plate.`, tidy()]
    : wrong.joined.length ? [state!.tech === "resin" ? "Objects overlap, so they will print joined together." : "Objects overlap. Move them apart, or arrange the plate.", tidy()] : crowded ? ["Not everything fits on one plate. Remove something or make it smaller."] : [""];
  $("fit").hidden = !onView || !text;
  if (text) $("fit").replaceChildren(icon("alert"), text, ...(act ? [act] : []));
}
/** The bar under a selected object. */
function tools() {
  const on = held && shown === "model" && !!mesh && !slicing && !cutting;
  $("tools").hidden = !on;
  if (!on) return;
  const kinds: [Tool, IconName, string][] = [["move", "move", "Move (M)"], ["rotate", "rotate", "Rotate (R)"], ["scale", "scale", "Scale (S)"]];
  const focus = document.activeElement?.id;
  $("tools").replaceChildren(el("div", { className: "group", role: "group", "aria-label": "Edit by hand" }, ...kinds.map(([t, i, title]) => el("button", { id: `tool-${t}`, title, "aria-pressed": String(t === tool), onclick: () => { tool = t; hold(); } }, icon(i), el("span", { textContent: cap(t) })))),
    el("div", { className: "group" }, el("button", { id: "tool-copy", title: "Duplicate (Ctrl+D)", disabled: !!busy, onclick: duplicate }, icon("copy"), el("span", { textContent: "Duplicate" })), el("button", { id: "tool-delete", title: "Delete (Del)", disabled: !!busy, onclick: () => remove() }, icon("trash"), el("span", { textContent: "Delete" }))),
    el("output", { id: "readout", textContent: readout() }));
  if (focus?.startsWith("tool-")) $(focus)?.focus();
}
const short1 = (n: number) => String(Math.round(n * 10) / 10);
const readout = (s = mine(), at = whereIs()) => tool === "move" ? `X ${short1(at[0])}, Y ${short1(at[1])} mm` : tool === "scale" ? `${short1(s.scale)} %` : s.rotate.map((r, i) => `${"XYZ"[i]} ${short1(r)}°`).join(", ");
const whereIs = () => mine().at ?? standing.find((x) => x.item === pick.item && x.spot === pick.spot)?.at ?? [0, 0];

// Changing what is on the plate
type Plate = { model?: string; spots: Spot[]; extras: Added[]; orient: string; paint: Paint; bodyFilaments: number[]; bands: typeof bands; pick: typeof pick };
const past: string[] = [];
const snapshot = () => JSON.stringify({ model, spots, extras, orient, paint, bodyFilaments, bands, pick } satisfies Plate);
/** Does something to the plate that Undo can take back. */
function edit(what: () => void, byDrag = false) {
  const was = snapshot();
  what();
  if (snapshot() === was) return;
  past.push(was); if (past.length > 60) past.shift();
  after();
  if (!byDrag) view.reveal();
}
function after() {
  mesh = model ? meshes.get(model) : undefined;
  $("drop").hidden = !!mesh;
  if (!mesh) { items = []; standing = []; held = false; size = [0, 0, 0]; view.setItems([]); $("info").textContent = ""; $("fit").hidden = true; tools(); }
  else recolor();
  modes(); change();
}
function undo() {
  if (busy) return;
  const to = past.pop();
  if (!to) return;
  const p = JSON.parse(to) as Plate, was = model;
  ({ model, spots, extras, orient, paint, bodyFilaments, bands, pick } = p);
  const n = rolls.length, cap_ = (f: number) => Math.min(f, n);
  bodyFilaments = bodyFilaments.map(cap_); bands = bands.map((b) => ({ ...b, filament: cap_(b.filament) })); for (const e of extras) e.filament = cap_(e.filament);
  if (n < 2) { paint = "one"; bands = []; }
  if (was !== model && paint === "one") wearColour();
  if (shown !== "model" && meshes.has(model ?? "")) mode("model");
  after(); view.reveal();
}
/** From the first move by hand, everything keeps its place. */
const pin = () => { if (!placed()) for (const s of standing) spotsOf(s.item)[s.spot].at = s.at; };
/** Turning or moving something by hand means the slicer no longer chooses. */
const byHand = () => { orient = "keep"; };
const tidyUp = () => edit(() => { for (const s of [spots, ...extras.map((e) => e.spots)].flat()) delete s.at; });
/** The free place nearest the middle, or beside the plate's middle if there is none. */
function room(item: number, s: Spot): number[] {
  const { size: [w, d], outline } = measure(item, s), [rw, rd] = state!.room, free = (at: number[]) => standing.every((x) => !overlap(x.outline, outline, [at[0] - x.at[0], at[1] - x.at[1]], GAP));
  const tries: number[][] = [], step = Math.max(4, Math.min(w, d) / 4);
  for (let x = 0; x <= (rw - w) / 2; x += step) for (let y = 0; y <= (rd - d) / 2; y += step) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) tries.push([a * x, b * y]);
  return (tries.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)).find(free) ?? [Math.min(GAP * 2, rw / 8), 0]).map((v) => Math.round(v * 10) / 10);
}
const LIMIT = (item: number) => item ? 50 : 100;
const duplicate = () => { const all = spotsOf(pick.item); if (!busy && all.length < LIMIT(pick.item)) edit(() => { const s: Spot = { rotate: [...mine().rotate], scale: mine().scale }; if (placed()) s.at = room(pick.item, s); all.push(s); pick = { ...pick, spot: all.length - 1 }; }); };
/** How many there are of one model. */
const count = (item: number, n: number) => edit(() => {
  const all = spotsOf(item);
  while (all.length > n) all.splice(all.length - 1 === pick.spot && pick.item === item && all.length > 1 ? all.length - 2 : all.length - 1, 1);
  if (pick.item === item) pick.spot = Math.min(pick.spot, all.length - 1);
  while (all.length < n) { const s: Spot = { rotate: [...mine().rotate], scale: mine().scale }; if (placed()) { s.at = room(item, s); standing.push({ item, spot: all.length, at: s.at, ...measure(item, s) }); } all.push(s); }
});
/** Takes one object off the plate, or every copy of a model. */
function remove(item = pick.item, spot: number | undefined = pick.spot) {
  if (busy) return;
  const what = fileName(pathOf(item)), all = spotsOf(item);
  edit(() => {
    if (spot !== undefined && all.length > 1) all.splice(spot, 1);
    else if (item) extras.splice(item - 1, 1);
    else {
      // The next model takes the main one's place, in its own filament. What was inlaid in the main one goes with it.
      const next = extras.find((e) => !e.attached);
      model = next?.model; spots = next?.spots ?? [fresh()]; extras = extras.filter((e) => e !== next && !e.attached); bands = []; paint = "one"; bodyFilaments = [];
      if (next && next.filament > 1) { paint = "body"; bodyFilaments = meshes.get(next.model)!.counts.map(() => next.filament); }
      else wearColour();
    }
    held = false; pick = { item: 0, spot: 0 };
  });
  say(`${what} removed. Press Ctrl+Z to undo.`);
}
function select(item: number, spot: number, handles = true) { pick = { item, spot }; held = handles && !extras[item - 1]?.attached; if (shown !== "model" && held) mode("model"); hold(); told(); render(); }
const letGo = () => { held = false; hold(); render(); };
view.onedit = (item, spot, to, done) => {
  const s = spotsOf(item)[spot];
  if (!done) {
    const x = standing.find((q) => q.item === item && q.spot === spot)!;
    if (tool === "move" || to.at.some((v, i) => v !== x.at[i])) $("readout").textContent = `X ${short1(to.at[0])}, Y ${short1(to.at[1])} mm`; else $("readout").textContent = readout({ rotate: to.rotate, scale: to.scale * 100 });
    return;
  }
  const at = standing.find((q) => q.item === item && q.spot === spot)!.at, moved = to.at.some((v, i) => Math.abs(v - at[i]) > 0.05);
  edit(() => { if (moved) { pin(); s.at = to.at; } s.rotate = to.rotate; s.scale = Math.round(to.scale * 1e4) / 100; byHand(); }, true);
};
function mode(m: typeof shown) {
  shown = m;
  putAway();
  if (sim.leave()) render();
  stopPlaying();
  view.mode(m); hold(); added();
  if (m === "paths" && layers.length) layer(nth); else if (m === "inside") openUp();
  for (const b of $("modes").children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.mode === m));
  $("legend").hidden = m !== "paths"; $("layers").hidden = m !== "paths" && m !== "inside";
  $("extra").hidden = m !== "paths" || (job?.filaments.length ?? 1) < 2;
  $("apart").hidden = m !== "pieces";
  fits(); stats(); buttons();
}
function modes() {
  const all: [typeof shown, string, Solid, boolean][] = [["model", "Model", "model", !!mesh], ...(state?.tech === "filament" ? [["inside", "Inside", "inside", !!mesh] as [typeof shown, string, Solid, boolean]] : []), ["pieces", "Pieces", "pieces", !!cut], ["paths", state?.tech === "resin" ? "Layers" : "Toolpaths", "paths", !!layers.length]];
  $("modes").replaceChildren(...all.filter(([m]) => m !== "pieces" || cut).map(([m, label, i, on]) => el("button", { onclick: () => { mode(m); view.look("iso"); }, "data-mode": m, disabled: !on, "aria-pressed": String(m === shown) }, solid(i), label)));
}

// The side panel
// In the order they depend on each other: what a preset can do follows from the nozzle and the filament.
const ALL: [Section, IconName][] = [["Part", "box"], ["Nozzle", "thermometer"], ["Filament", "palette"], ["Presets", "swatches"], ["Settings", "sliders"], ["Cut", "scissors"], ["Play", "play"], ["Cost", "coins"], ["Printers", "printer"]];
const sections = () => {
  const all = ALL.filter(([n]) => n !== "Printers" || !state?.hosted);
  // The layer heights on the Screen tab are the ones the resin has exposure times for, so the resin comes first.
  if (state?.tech === "resin") [all[1], all[2]] = [all[2], all[1]];
  return all;
};
/** Resin printers have a screen where others have a nozzle. */
const named = (n: Section) => state?.tech === "resin" ? { Nozzle: "Screen", Filament: "Resin" }[n as string] ?? n : n;
const keysOf = (title: string) => new Set(state!.tabs.find((t) => t.title === title)?.groups.flatMap((g) => g.fields.map((f) => f.key)));
/** Tabs of settings that have a section of their own. */
const APART = ["Nozzle", "Screen", "Exposure"];
function rail() {
  if (!state) return;
  const mine = Object.keys({ ...changed("process") }), own = Object.keys(changed("filament")), resin = state.tech === "resin", nozzle = keysOf(resin ? "Screen" : "Nozzle"), of = (list: string[], inside: boolean) => list.filter((k) => nozzle.has(k) === inside).length;
  const count: Partial<Record<Section, number>> = resin ? { Nozzle: of(mine, true), Filament: own.length, Presets: worn.length, Settings: of(mine, false) } : { Nozzle: of(own, true), Presets: worn.length, Settings: mine.length + of(own, false), Filament: rolls.length > 1 ? rolls.length : 0 };
  const focus = document.activeElement?.id;
  $("tabs").replaceChildren(...sections().map(([n, i], at) => el("button", {
    role: "tab", id: `tab-${n}`, "aria-label": named(n), "aria-selected": String(n === section), "aria-controls": "body", tabIndex: n === section ? 0 : -1, onclick: () => go(n),
    onkeydown: (e: KeyboardEvent) => { const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); { const all = sections(); go(all[(at + by + all.length) % all.length][0], true); }; } },
  }, icon(n === "Nozzle" && resin ? "layers" : n === "Filament" && resin ? "drop" : i, 19), named(n), count[n] ? el("b", { textContent: String(count[n]), title: n === "Filament" && !resin ? "Filaments" : n === "Presets" ? "Presets on" : "Changed settings" }) : false)));
  if (focus?.startsWith("tab-")) $(focus)?.focus();
}
function go(n: Section, focus = false) { section = n; render(); $("body").scrollTop = 0; if (focus) $(`tab-${n}`).focus(); }
function render() {
  if (!state) return;
  if (section !== "Play") sim.leave();
  rail();
  const body = $("body"), top = body.scrollTop, id = document.activeElement?.closest("#body") ? document.activeElement.id : "";
  body.setAttribute("aria-labelledby", `tab-${section}`);
  body.replaceChildren(...coming ? ghosts() : { Part: partTab, Nozzle: state.tech === "resin" ? screenTab : nozzleTab, Filament: state.tech === "resin" ? resinTab : filamentTab, Presets: presetsTab, Settings: settingsPane, Cut: cutTab, Play: () => sim.tab(), Cost: costTab, Printers: printersTab }[section]());
  body.scrollTop = top;
  if (id) $(id)?.focus();
}
const change = () => { const gone = refit(); touch(); render(); if (gone) say(offNews(gone)); };
const offNews = (names: string) => state!.tech === "resin" ? `${names} switched off. It needs another resin or layer height.` : overrides.enable_support === "1" ? `${names} switched off. It can't print with supports.` : `${names} switched off. It prints one copy of one model in one filament.`;

/** A number with its unit inside the box. */
const unit = (u: string, input: HTMLElement) => el("span", { className: "with", style: "--room:26px" }, input, el("span", { className: "u", textContent: u }));
/** A number that changes as it is dragged sideways, like the ones in Blender. A click types in it, Shift is finer and Ctrl goes in steps. */
function scrub(axis: string, label: string, value: number, u: string, [min, max]: [number, number], live: (v: number) => void, done: (v: number) => void, or = 0) {
  const input = number(value, (v) => done(clamp(v, min, max, or)), { min, max, "aria-label": label }), box = el("div", { className: "scrub", title: "Drag sideways, or click to type" }, el("b", { className: `ax-${axis}`, textContent: axis }), input, el("span", { className: "u", textContent: u }));
  let from: { x: number; v: number; now: number; on: boolean } | undefined;
  const over = () => { from = undefined; box.classList.remove("held"); };
  box.onpointerdown = (e) => { if (e.button || document.activeElement === input) return; e.preventDefault(); from = { x: e.clientX, v: value, now: value, on: false }; box.setPointerCapture(e.pointerId); };
  box.onpointermove = (e) => {
    if (!from) return;
    const far = e.clientX - from.x; if (!from.on && Math.abs(far) < 4) return;
    from.on = true; box.classList.add("held");
    const step = e.shiftKey ? 0.1 : e.ctrlKey ? u === "°" ? 15 : 10 : 1, v = Math.round((from.v + far * (e.shiftKey ? 0.05 : 0.5)) / step) * step;
    from.now = clamp(Math.round(v * 10) / 10, min, max, or); input.value = String(from.now); live(from.now);
  };
  box.onpointerup = () => { const f = from; over(); if (!f) return; if (!f.on) { input.focus(); input.select(); } else if (f.now !== f.v) done(f.now); };
  box.onpointercancel = () => { const f = from; over(); if (f?.on) { input.value = String(f.v); live(f.v); } };
  return box;
}
/** A small count, with a button either side. */
const stepper = (id: string, value: number, max: number, set: (v: number) => void, label = "Copies", one = "copy") => {
  const to = (v: number) => set(Math.round(clamp(v, 1, max, 1)));
  return el("span", { className: "step" }, small(`One ${one} less`, "minus", () => to(value - 1), { id: `${id}-less`, disabled: value <= 1 }),
    number(value, to, { id, min: 1, max, "aria-label": label }), small(`One ${one} more`, "plus", () => to(value + 1), { id: `${id}-more`, disabled: value >= max }));
};
const row = (label: string, control: HTMLElement, hint?: string) => el("div", { className: "row" }, el("span", {}, label, hint && el("span", { className: "quiet hint", textContent: hint })), control);
/** A block on the plate seen from the side, leaning by some degrees, with what holds it up. */
function leaning(degrees: number) {
  const s = el("i", { className: "pose" }), r = degrees * Math.PI / 180, w = 13, h = 21, x = 24 - (h * Math.sin(r) - w * Math.cos(r)) / 2, y = 29;
  s.innerHTML = `<svg viewBox="0 0 48 34" width="48" height="34" aria-hidden="true">${degrees ? [0.4, 0.7, 0.97].map((t) => `<path class="prop" d="M${x - w * t * Math.cos(r)} ${y - w * t * Math.sin(r)}V${y}"/>`).join("") : ""}<rect x="${x - w}" y="${y - h}" width="${w}" height="${h}" rx="1.5" transform="rotate(${degrees} ${x} ${y})"/><path class="floor" d="M6 ${y + 1}H42"/></svg>`;
  return s;
}
const poses = (label: string, all: { name: string; picture: HTMLElement; on: boolean; pick: () => void; no?: string | false; sub?: string; look?: string }[], across = all.length > 5 ? 4 : Math.max(2, all.length)) => el("div", { className: "poses", role: "group", "aria-label": label, style: `--n:${across}` }, ...all.map((x, i) => el("button", { id: `pose-${label.replaceAll(" ", "-")}-${i}`, "aria-pressed": String(x.on), disabled: !!x.no, title: x.no || "", className: x.look ?? "", onclick: x.pick }, x.picture, x.name, x.sub && el("small", { textContent: x.sub }))));
const drawn = (inside: string) => { const s = el("i", { className: "pose" }); s.innerHTML = `<svg viewBox="0 0 48 34" width="48" height="34" aria-hidden="true">${inside}</svg>`; return s; };

/** An object's size, against the room this printer has for it. */
function sizes(size: number[]) {
  const [w, d, h] = state!.room, turned = (size[0] > w + 10 || size[1] > d + 10) && size[1] <= w + 10 && size[0] <= d + 10, room = turned ? [d, w, h] : [w, d, h], slack = [10, 10, 2];
  return el("dl", { className: "sizes fit" }, ...["Width", "Depth", "Height"].map((n, i) => el("div", { className: size[i] > room[i] + slack[i] ? "over" : "" }, el("dt", { textContent: n }), el("dd", {}, size[i].toFixed(1), el("small", { textContent: " mm" })), el("dd", { className: "cm", textContent: `${(size[i] / 10).toFixed(2)} cm` }),
    el("i", { className: "gauge", style: `--at:${Math.min(100, size[i] / room[i] * 100)}%` }), el("dd", { className: "quiet", textContent: `max ${room[i].toFixed(0)} mm` }))));
}
const addModel = () => pickFile((f) => work(`Adding ${f.name}…`, async (p) => {
  const path = await upload(f, p);
  await learn(path);
  edit(() => { const s = fresh(path), item = extras.push({ model: path, filament: 1, spots: [s] }); items.push({ solids: [{ path, offset: [0, 0, 0], colors: [colourOfAdded(extras[extras.length - 1])], bands: [] }] }); if (placed()) s.at = room(item, s); pick = { item, spot: 0 }; });
  select(pick.item, 0);
}));
/** The colour of one object, out of those its filament or resin is sold in. */
function colourRow(item: number): HTMLElement {
  const e = extras[item - 1], path = pathOf(item), r = rolls[(e?.filament ?? 1) - 1], all = coloursFor(r.preset), now: Tint = e && tintOf(e) || r, at = all.findIndex((c) => c[1] === now.color && (!now.name || c[0] === now.name));
  // On a filament of its own, the filament is what gets the colour. One that is shared keeps its own.
  const alone = !!e && e.filament > 1 && !bodyFilaments.includes(e.filament) && !bands.some((b) => b.filament === e.filament) && !extras.some((x) => x !== e && x.filament === e.filament);
  // Several colours, or none picked by the person: what it comes in.
  const own = dressed.has(path) && !e && paint !== "one", back = own || recoloured.has(path);
  return row(own ? "Colours" : "Colour", choice([...(back ? [["own", own ? "The colours it comes in" : "Back to what it comes in", own ? [rolls.map((x) => x.color)[0]] : undefined] as unknown as Option] : []), ...(at >= 0 ? [] : [[now.color, `Other, ${now.color}`, [now.color]] as Option]), ...all.map((c, k): Option => [String(k), c[0], c.slice(1)])], own ? "own" : String(at >= 0 ? at : now.color), (v) => {
    if (v === "own") return void work("Changing the colour…", () => asMade(item));
    const [name, color] = all[+v] ?? [now.name, now.color];
    if (e) asSpool.delete(path);
    keepColour([path], { name, color });
    if (own) return void work("Changing the colour…", async () => { ownRolls(); paint = "one"; bands = []; bodyFilaments = []; await fillRolls(); recolor(); touch(); render(); });
    if (!e) wearColour(); else if (alone) Object.assign(r, { name, color, checked: r.preset });
    recolor(); if (!e || alone) touch(); render();
  }, { "aria-label": `Colour of ${fileName(path)}` }), product(r.preset ?? state!.filament));
}
/** Takes the person's colour off a model again. */
async function asMade(item: number) {
  const path = pathOf(item), { dress } = await call<{ dress: Dress | null }>("panel_colour", { paths: [path], name: "" });
  recoloured.delete(path); asSpool.delete(path); clothe(path, dress ?? undefined);
  if (item && rolls.length > 1 && !dress) asSpool.add(path);
  if (!item || rolls.length > 1) await fillRolls();
  recolor(); touch(); render();
}
function clothe(path: string, d?: Dress, tall = meshes.get(path)?.size[2] ?? Infinity) {
  // A colour that starts above the top of this part would only take up a filament.
  if (d?.from && !d.solids) { const n = d.from.filter((z) => z < tall - 0.3).length; d = { ...d, looks: d.looks.slice(0, n + 1), from: d.from.slice(0, n), main: Math.min(d.main ?? 0, n) }; }
  if (d) wished.set(path, d.looks[d.main ?? 0]); else wished.delete(path);
  if (d && d.looks.length > 1) dressed.set(path, d); else dressed.delete(path);
}
/** The object being printed and its plates, above the tab. */
function batchBar(): HTMLElement[] {
  if (!batch) return [];
  const { name, plates, at, parts, apart } = batch, n = parts.reduce((s, p) => s + (p.copies ?? 1), 0), several = state!.slots > 1 && new Set(parts.flatMap((p) => coloursIn(p.path))).size > 1;
  const to = (i: number) => work("Loading the parts…", () => showPlate(i)), whole = !batch.bySection || !batch.sections, { sections, of } = batch, mine = of.flatMap((s, i) => s === of[at] ? [i] : []);
  return [el("div", { className: "batch" },
    el("div", { className: "line" }, el("span", { className: "grow" }, el("strong", { textContent: name }), el("span", { className: "quiet", textContent: whole ? plates.length > 1 ? `Plate ${at + 1} of ${plates.length}, ${n} parts in all` : `All ${n} parts on one plate` : `Section ${of[at] + 1} of ${sections!.length}${mine.length > 1 ? `, plate ${mine.indexOf(at) + 1} of ${mine.length}` : ""}` })),
      ...(plates.length > 1 ? [small(whole ? "Plate before" : "Before this", "prev", () => to(at - 1), { id: "plate-back", disabled: !at || !!busy, ...(at ? { "data-idle": "" } : {}) }), small(whole ? "Next plate" : "Next section", "next", () => to(at + 1), { id: "plate-next", disabled: at === plates.length - 1 || !!busy, ...(at < plates.length - 1 ? { "data-idle": "" } : {}) })] : [])),
    // Which section is on the plate, by name, and what is in it.
    ...(whole ? [] : [row("Section", choice(sections!.map((s, i) => [String(i), `${i + 1}. ${s.name}`]), String(of[at]), (v) => to(of.indexOf(+v)), { "aria-label": "Section to print" })), el("span", { className: "quiet", textContent: `On this plate: ${plates[at].map((p) => `${p.n > 1 ? `${p.n} × ` : ""}${parts.find((x) => x.path === p.path)!.name.replace(/ \(.*\)$/s, "")}`).join(", ")}` })]),
    ...(several ? [chips("Colours", [["together", "Colours together"], ["apart", "One colour a plate"]], apart ? "apart" : "together", (v) => { if ((v === "apart") !== apart) work("Sharing the parts out…", async () => { batch!.apart = v === "apart"; share(); await showPlate(0); }); })] : []))];
}
function partTab(): HTMLElement[] {
  const choose = () => pickFile(openUpload), resin = state!.tech === "resin";
  if (!model) return [el("h2", { textContent: "No model open" }), note("STL, 3MF, OBJ or STEP."), button("Open a model", "open", choose, { className: "wide" }), ...(past.length ? [button("Undo", "undo", undo, { className: "wide", style: "margin-top:8px" })] : [])];
  const { item, spot } = pick, path = pathOf(item), m = meshes.get(path), all = spotsOf(item), s = all[spot], added = extras[item - 1];
  const about = m && `${m.triangles.toLocaleString("en")} triangles${m.counts.length > 1 ? `, ${m.counts.length} separate solids` : ""}`;
  const out: HTMLElement[] = [...batchBar(), el("div", { className: "file" }, el("i", { className: "tile" }, icon("box", 20)), el("div", { className: "grow" }, el("h2", { className: "name", textContent: fileName(path), title: fileName(path) }), about && el("span", { className: "quiet", textContent: all.length > 1 ? `${held ? `Copy ${spot + 1} of ${all.length}` : `${all.length} copies`}, ${about}` : about })), small("Open another model", "open", choose, { className: "edge" }))];
  if (!mesh || !m) return out;
  // With one copy picked in the view, only that one changes.
  const own = held ? [s] : all, turn = (what: (s: Spot) => void) => edit(() => { own.forEach(what); byHand(); }), place = (what: () => void) => { held = true; edit(() => { what(); byHand(); }); };
  const inlay = added && el("label", { className: "row switch" }, el("span", {}, "Belongs in the main part", el("span", { className: "quiet hint", textContent: "Keeps the position from its file" })), el("input", { type: "checkbox", checked: !!added.attached, onchange: (x: Event) => { const on = (x.target as HTMLInputElement).checked; edit(() => { added.attached = on; added.spots = on || !placed() ? [fresh()] : [{ ...fresh(), at: [0, 0] }]; pick = { item, spot: 0 }; held = false; }); } }));
  const roll = added && rolls.length > 1 && row("Filament", choice(rolls.map((_, k) => [String(k + 1), `Filament ${k + 1}`]), String(added.filament), (v) => edit(() => { added.filament = +v; asSpool.add(path); recolor(); }), { "aria-label": `Filament for ${fileName(path)}` }));
  if (added?.attached) out.push(el("div", { className: "sect", style: "margin-top:12px" }, roll, inlay), note("It moves, turns and scales with the main part."));
  else {
    const at = whereIs();
    out.push(sizes(measure(item, s).size));
    if (item || paint === "one" || dressed.has(path)) out.push(el("div", { className: "sect" }, colourRow(item)));
    if (!m.watertight) out.push(warn("The surface has holes or overlaps, so walls or infill may be missing. Check the toolpaths after slicing."));
    // As in Blender: joined fields with the axis inside, which are dragged sideways or typed in.
    const part = (name: string, reset: Child, ...fields: Child[]) => el("div", { className: "move" }, el("div", { className: "line" }, el("span", { className: "grow", textContent: name }), reset), el("div", { className: "joined" }, ...fields));
    const back = (label: string, i: IconName, on: boolean, id: string, act: () => void) => small(label, i, act, { id, disabled: !on });
    const each = own.map((x) => all.indexOf(x)), set = <T,>(list: T[], i: number, v: T) => list.map((x, k) => k === i ? v : x);
    out.push(el("div", { className: "sect moves" },
      part("Position", back("Centre", "target", at.some((v) => Math.abs(v) > 0.05) && (standing.length > 1 || placed()), "move-centre", () => place(() => { pin(); s.at = [0, 0]; })),
        ...["X", "Y"].map((a, i) => scrub(a, `Position ${a} (mm)`, +short1(at[i]), "mm", [-2000, 2000], (v) => view.preview(item, [spot], { at: set(whereIs(), i, v) }), (v) => place(() => { pin(); s.at = set(whereIs(), i, v); })))),
      part("Rotation", back("Reset rotation", "reset", s.rotate.some(Boolean), "move-upright", () => turn((s) => { s.rotate = [0, 0, 0]; })),
        ...["X", "Y", "Z"].map((a, i) => el("div", { className: "pair" }, scrub(a, `Rotate ${a} (°)`, s.rotate[i], "°", [-360, 360], (v) => view.preview(item, each, { rotate: set(s.rotate, i, v) }), (v) => turn((s) => { s.rotate = set(s.rotate, i, v); })),
          button("90°", "turn", () => turn((s) => { s.rotate = set(s.rotate, i, (s.rotate[i] + 90) % 360); }), { id: `turn-${a}`, "aria-label": `90° ${a}`, title: `Turn 90° around ${a}` })))),
      s.rotate.some(Boolean) && String(s.rotate) === String(lieOf(path)) && note("Turned onto a side that prints well. Reset rotation puts it back as in its file."),
      part("Scale", back("Reset scale", "reset", s.scale !== 100, "move-full", () => turn((s) => { s.scale = 100; })), scrub("", "Scale (%)", s.scale, "%", [0.1, 100_000], (v) => view.preview(item, each, { scale: Math.max(1, v) / 100 }), (v) => turn((s) => { s.scale = v; }), 100)),
      part("Copies", false, stepper("copies", all.length, LIMIT(item), (v) => count(item, v))), roll, inlay));
    if (resin && all.length > 1) out.push(note("More copies hardly add time. Only height does."));
    if (resin) out.push(el("h3", { textContent: "Lean back" }), poses("Lean back", [0, 15, 30, 45].map((a) => ({ name: a ? `${a}°` : "Upright", picture: leaning(a), on: s.rotate[0] === a && !s.rotate[1], pick: () => turn((s) => { s.rotate = [a, 0, s.rotate[2]]; }) }))),
      note("Figures print best at about 15°, blocky parts at 45°. For a part with one flat side, use the Flat on Plate preset."));
    else out.push(el("h3", { textContent: "Side on the plate" }), poses("Side on the plate", ([["keep", "As shown", "box"], ["auto", "Slicer chooses", "wand"]] as [string, string, IconName][]).map(([v, name, i]) => ({ name, picture: el("i", { className: "pose" }, icon(i, 20)), on: orient === v, pick: () => edit(() => { orient = v; if (v === "auto") for (const x of [spots, ...extras.map((e) => e.spots)].flat()) delete x.at; }) }))),
      note(orient === "auto" ? "It turns the part and arranges the plate when you slice, so the result can differ from the view." : "Parts split most easily between layers. Turn yours so the load runs along them, not across."));
  }
  out.push(el("div", { className: "head" }, el("h3", { textContent: "On this plate" }), el("span", { className: "line" }, placed() && standing.length > 1 && button("Arrange", "grid", tidyUp, { className: "bare", title: "Space everything out again" }), past.length > 0 && button("Undo", "undo", undo, { className: "bare", title: "Undo (Ctrl+Z)" }))));
  out.push(el("div", { className: "sect list", style: "margin:0" }, ...[model, ...extras.map((e) => e.model)].map((path, k) => { const n = spotsOf(k).length, name = fileName(path), e = extras[k - 1]; return el("div", { className: `file entry${k === item ? " on" : ""}` },
    el("button", { id: `entry-${k}`, className: "bare grow", "aria-pressed": String(k === item), onclick: () => select(k, 0) }, dot(e ? colourOfAdded(e) : rolls[0].color), el("span", { className: "name", textContent: name, title: name }), (n > 1 || e?.attached) && el("span", { className: "quiet", textContent: e?.attached ? "inlaid" : `× ${n}` })),
    small(`Remove ${name}`, "trash", () => remove(k, undefined))); })));
  if (extras.some((e) => { const t = tintOf(e); return t && t.color !== rolls[e.filament - 1]?.color; })) out.push(note(resin ? "A plate prints in one resin. To get these colours, print each on a plate of its own." : `Parts on the same filament print in its one colour. To get these colours, ${state!.slots > 1 ? "give each part its own filament, or print it" : "print each"} on a plate of its own.`));
  out.push(button("Add a model", "plus", addModel, { className: "wide", style: "margin-top:8px" }));
  return out;
}

/** How alike two filaments' names are, so another brand starts at the same kind. */
const likeness = (a: string, b: string) => { const w = (x: string) => x.replace(/ ?@.*$/, "").toUpperCase().split(/[ -]+/), y = w(b); return w(a).reduce((n, t) => n + (y.includes(t) ? /^(PLA|PETG|ABS|ASA|TPU|PC|PA\d*|PVA)$/.test(t) ? 10 : 1 : -0.1), 0); };
const keepRolls = () => { const was = structuredClone({ rolls, spare, active, overrides, bodyFilaments, bands, paint, by: extras.map((e) => e.filament) }); return () => { ({ rolls, spare, active, overrides, bodyFilaments, bands, paint } = was); extras.forEach((e, k) => { e.filament = was.by[k] ?? e.filament; }); }; };
const removeRoll = (i: number) => pickPreset({}, () => {
  const back = keepRolls(), wrong = [...mistyped];
  rolls.splice(i, 1); parted = undefined;
  // What was typed wrong for it goes too, and what was for later ones moves up.
  mistyped.clear();
  for (const [k, w] of wrong) if (!byRoll(k)) mistyped.set(k, w); else if (w.roll !== i) { const roll = w.roll > i ? w.roll - 1 : w.roll; mistyped.set(k.replace(/^\d+/, String(roll)), { ...w, roll }); }
  for (const k of ["support_filament", "support_interface_filament"]) if (+overrides[k] === i + 1) delete overrides[k]; else if (+overrides[k] > i + 1) overrides[k] = String(+overrides[k] - 1);
  const shift = (n: number) => n === i + 1 ? 1 : n > i + 1 ? n - 1 : n;
  bodyFilaments = bodyFilaments.map(shift); bands = bands.map((b) => ({ ...b, filament: shift(b.filament) })); for (const e of extras) e.filament = shift(e.filament);
  if (rolls.length === 1) { paint = "one"; bands = []; bodyFilaments = []; }
  active = Math.min(active, rolls.length - 1);
  spare = []; return back;
});
const isPainted = () => /\.3mf$/i.test(model ?? ""), tenth = (v: number) => Math.round(v * 10) / 10;
/** Starts every way of colouring with both filaments in use, so there is something to see and change. */
function setPaint(to: Paint) {
  paint = to;
  if (to === "body" && mesh && !bodyFilaments.some((n) => n > 1)) bodyFilaments = mesh.counts.map((_, i) => i === 1 ? 2 : 1);
  if (to === "height" && !bands.length) bands = [{ from: Math.max(0.2, tenth(size[2] / 2)), filament: 2 }];
}
const addRoll = (to?: Paint) => pickPreset({}, () => {
  const back = keepRolls();
  rolls.push({ preset: rolls[0].preset ?? state!.filament, color: COLORS[rolls.length % COLORS.length], overrides: {} });
  active = rolls.length - 1; spare = [];
  if (to) setPaint(to); else if (paint === "one" && mesh && !isPainted() && !extras.some((e) => !e.attached)) setPaint(mesh.counts.length > 1 ? "body" : "height");
  return back;
});
/** One spool: its brand, product and colour. */
function spoolFields(i: number, what = "filament", numbered = ` of ${what} ${i + 1}`): HTMLElement[] {
  const s = state!, r = rolls[i], preset = r.preset ?? s.filament, maker = s.makers.find((m) => m.filaments.includes(preset)), all = coloursFor(preset), sold = range.get(preset)?.length ?? 0;
  const take = (v: string) => { pickPreset({}, () => { const was = r.preset; r.preset = v; active = i; return () => { r.preset = was; }; }); }, listedAs = maker?.filaments ?? [preset], at = all.findIndex((c) => c[1] === r.color && (!r.name || c[0] === r.name));
  return [field("Brand", choice(s.makers.map((m): Option => [m.name, m.name]), maker?.name ?? "", (v) => take(s.makers.find((m) => m.name === v)!.filaments.reduce((a, b) => likeness(b, preset) > likeness(a, preset) ? b : a)), { "aria-label": `Brand${numbered}` })),
    field(cap(what), choice(what === "resin" ? listedAs.map((f): Option => [f, maker && f.startsWith(`${maker.name} `) ? f.slice(maker.name.length + 1) : f]) : listedAs.map(short(listedAs)), preset, take, { "aria-label": what === "resin" ? "Resin" : `Filament ${i + 1}` })),
    field(sold && what !== "resin" ? `Colour, ${sold} sold` : "Colour", choice([...(at >= 0 ? [] : [[r.color, `Other, ${r.color}`, [r.color]] as Option]), ...all.map((c, k): Option => [String(k), c[0], c.slice(1)])], String(at), (v) => {
      [r.name, r.color] = all[+v]; r.checked = preset;
      // Everything printed in it is that colour now.
      const mine = extras.filter((e) => e.filament === i + 1 && !e.attached);
      if (!i) ownColour = undefined;
      for (const e of mine) asSpool.delete(e.model);
      keepColour([...(!i && model && paint === "one" ? [model] : []), ...mine.map((e) => e.model)], { name: r.name, color: r.color });
      recolor(); touch(); render();
    }, { "aria-label": `Colour${numbered}` })),
    ...(what === "resin" ? [] : s.rolls[i]?.roughly && s.rolls[i].preset === preset ? [el("span", { className: "quiet hint", textContent: "Colours are read from the maker's pictures, so they are approximate." })]
      : !sold && range.has(preset) ? [el("span", { className: "quiet hint", textContent: maker?.name === "Generic" ? "A generic filament has no colour list. Pick the closest to your spool." : "No colour list for this filament yet. Pick the closest to your spool." })] : [])];
}
/** Three blocks showing how the filaments share the part. */
function coloured(how: Paint) {
  const a = rolls[0].color, b = rolls[1]?.color ?? "transparent", box = (x: number, y: number, w: number, h: number, c: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" style="fill:${c}"/>`;
  return drawn(how === "one" ? box(12, 5, 24, 24, a) : how === "body" ? box(6, 5, 17, 24, a) + box(27, 13, 15, 16, b) : box(12, 5, 24, 12, b) + box(12, 17, 24, 12, a));
}
function filamentTab(): HTMLElement[] {
  const s = state!, one = rolls.length < 2, out: HTMLElement[] = [el("h2", { textContent: "Filament" })];
  if (s.clash) out.push(warn(s.clash));
  rolls.forEach((r, i) => {
    const used = job && !stale ? job.filaments[i] : undefined, on = i === active, name = [product(r.preset ?? s.filament), r.name].filter(Boolean).join(", ");
    const head = [el("i", { className: "spool", style: `background:${r.color}` }), el("span", { className: "grow" }, el("strong", { textContent: `Filament ${i + 1}` }), el("span", { className: "name quiet", textContent: name, title: name })), used && used.grams > 0 && el("span", { className: "quiet used", textContent: `${used.grams} g`, title: used.wasteGrams ? `${used.wasteGrams} g of it is purged` : "" })];
    out.push(el("div", { className: `sect roll${on && !one ? " on" : ""}` }, el("div", { className: "file" }, one ? el("div", { className: "bare grow" }, ...head) : el("button", { id: `roll-${i}`, className: "bare grow", "aria-expanded": String(on), onclick: () => activate(i) }, ...head, icon("down")),
      !one && small(`Remove filament ${i + 1}`, "trash", () => removeRoll(i), { className: "icon bare" })), on && el("div", { className: "form" }, ...spoolFields(i))));
  });
  if (s.slots === 1) return [...out, note(`${s.printer} has one nozzle and no filament changer, so each print uses one filament. To combine colours, pick ${s.printer.startsWith("Prusa") ? "a preset with an MMU3 or several tools" : "a printer that has a filament changer"}, or print each colour as its own part and join them.`)];
  out.push(button("Add a filament", "plus", () => addRoll(), { className: "wide", style: "margin-top:8px", disabled: rolls.length >= s.slots, title: rolls.length >= s.slots ? `This printer takes up to ${s.slots}` : "" }));

  const n = mesh?.counts.length ?? 0, painted = isPainted(), go = (to: Paint) => { if (to === paint) return; if (to !== "one" && rolls.length < 2) return addRoll(to); setPaint(to); recolor(); change(); };
  const which = (now: number, pick: (v: number) => void, label: string) => choice(rolls.map((x, k): Option => [String(k + 1), `Filament ${k + 1}`, [x.color]]), String(now), (v) => pick(+v), { "aria-label": label });
  out.push(el("h3", { textContent: "Colours on the part" }), poses("Colours on the part", [
    { name: painted ? "As painted" : "One colour", picture: coloured("one"), on: paint === "one", pick: () => go("one") },
    { name: "By solid", picture: coloured("body"), on: paint === "body", pick: () => go("body"), no: n < 2 && paint !== "body" && "This model is one solid" },
    { name: "By height", picture: coloured("height"), on: paint === "height", pick: () => go("height"), no: !mesh && "Open a model first" }]));
  if (paint === "one") out.push(note(painted ? "Colours painted onto this 3MF in a slicer are kept. Filament numbers match the ones in the file." : one ? n > 1 ? "Choose another way to add a second filament." : "By height adds a second filament. This model is one solid, so it can't be coloured by solid." : "The whole part uses filament 1. The others are for models you add in the Part section."));
  if (paint === "body") {
    if (n < 2) out.push(note("This model is one solid. Colour it by height, or add an inlay in the Part section and mark it as belonging in the main part."));
    else out.push(el("div", { className: "sect fitted" }, ...Array.from({ length: n }, (_, i) => row(`Solid ${i + 1}`, which(bodyFilaments[i] ?? 1, (v) => setBody(i, v), `Filament for solid ${i + 1}`)))),
      note(`Clicking a solid in the view gives it filament ${active + 1}. Solids that share layers swap filament on each one, which purges a lot.`));
  }
  if (paint === "height") {
    const z = shown === "paths" && layers.length ? layers[nth - 1].z : undefined, at = z && z < size[2] && !bands.some((b) => Math.abs(b.from - z) < 0.05) ? z : undefined;
    out.push(el("div", { className: "sect bands" }, el("div", { className: "row" }, el("span", { textContent: "From the plate" }), el("span", { className: "line fixed" }, dot(rolls[0].color), "Filament 1")),
      ...bands.map((b, i) => el("div", { className: "row" }, el("span", { className: "line" }, "From", unit("mm", number(b.from, (v) => { b.from = clamp(v, 0.1, 5000, b.from); bands.sort((x, y) => x.from - y.from); recolor(); change(); }, { min: 0.1, "aria-label": `Height of change ${i + 1} in mm` }))),
        which(b.filament, (v) => { b.filament = v; recolor(); change(); }, `Filament of change ${i + 1}`), small(`Remove change ${i + 1}`, "trash", () => { bands.splice(i, 1); recolor(); change(); }, { className: "icon bare" })))),
      button(at ? `Change at ${at.toFixed(1)} mm, the layer shown` : "Add a change", "plus", () => {
        const last = bands.at(-1)?.from ?? 0;
        bands.push({ from: Math.max(0.2, tenth(at ?? last + (Math.max(size[2], 1) - last) / 2)), filament: Math.min(rolls.length, (bands.at(-1)?.filament ?? 1) % rolls.length + 1) });
        bands.sort((x, y) => x.from - y.from); recolor(); change();
      }, { className: "wide", style: "margin-top:8px", disabled: bands.length >= 40 }));
  }

  const use = (key: string, label: string, hint: string) => row(label, choice([["0", "Same as part"], ...rolls.map((x, i): Option => [String(i + 1), `Filament ${i + 1}`, [x.color]])], changed("process")[key] ?? s.rolls[0].values[key] ?? "0", (v) => { if (v === (s.rolls[0].values[key] ?? "0")) delete overrides[key]; else overrides[key] = v; change(); }, { "aria-label": label, disabled: one, title: one ? "Add a filament to choose another" : "" }), hint);
  out.push(el("h3", { textContent: "Supports" }), el("div", { className: "sect" }, use("support_filament", "Supports", "The whole support"), use("support_interface_filament", "Where they touch", "The top layers only")),
    note(one ? "With a second filament made for supports, they come off cleanly." : "A filament made for supports, used only where they touch, comes off cleanly and purges little."));
  return out;
}
function setBody(i: number, n: number) {
  bodyFilaments = Array.from({ length: mesh!.counts.length }, (_, k) => k === i ? n : bodyFilaments[k] ?? 1);
  recolor(); change();
}

const rollPicker = () => rolls.length > 1 ? [el("div", { className: "chips", role: "group", "aria-label": "Filament to edit" }, ...rolls.map((r, i) => el("button", { "aria-pressed": String(i === active), onclick: () => activate(i) }, dot(r.color), `Filament ${i + 1}`)))] : [];
/** A nozzle over the line it lays. The opening and the line grow with its size. */
const nozzleOf = (mm: number) => { const w = 3 + mm * 13; return drawn(`<path class="shape" d="M14 3H34V11L${24 + w / 2} 21H${24 - w / 2}L14 11Z"/><path class="laid" style="stroke-width:${2 + mm * 6}" d="M${24 - w / 2} 28H43"/>`); };
const melting = (strands: number) => drawn(`<path class="shape" d="M13 3H35V13L28 22H20L13 13Z"/>${Array.from({ length: strands }, (_, i) => { const x = 24 + (i - (strands - 1) / 2) * 5; return `<path d="M${x} 6V17"/>`; }).join("")}<path class="laid" style="stroke-width:${strands > 1 ? 5 : 3}" d="M24 28H43"/>`);
function nozzleTab(): HTMLElement[] {
  const s = state!, t = s.tabs.find((x) => x.title === "Nozzle")!, mine = s.rolls[active], [low, high] = mine.range, at = (k: string) => changed("filament")[k] ?? mine.values[k];
  const out: HTMLElement[] = [el("h2", { textContent: "Nozzle" })], size = s.nozzles.find((n) => n.preset === s.printer)?.size ?? 0.4;
  const f = s.fitted, now = tip(), fit = (x: { material?: Material; highFlow?: boolean }) => { tips.set(bareName(s.printer), { ...tips.get(bareName(s.printer)), ...x }); touch(); render(); };
  out.push(el("h3", { textContent: "Size" }), poses("Nozzle size", s.nozzles.length > 1 ? s.nozzles.map((n) => ({ name: `${n.size} mm`, picture: nozzleOf(n.size), on: n.preset === s.printer, pick: () => { if (n.preset !== s.printer) pickPreset({ printer: n.preset }); } })) : [{ name: `${size} mm`, picture: nozzleOf(size), on: true, pick: () => {} }]),
    note(s.nozzles.length < 2 ? "The only size with settings for this printer." : `${size < 0.4 ? "Finest detail, and the slowest." : size === 0.4 ? "Suits almost everything." : "Faster and stronger, with coarser detail."} Choose the size that is fitted.`));
  if (f.highFlow || f.twin) {
    const fast = / HF ?\d/.test(s.printer) ? s.printer : f.twin, on = f.highFlow ? now.highFlow : fast === s.printer;
    const flow = (high: boolean) => { if (high === on) return; if (f.highFlow) { tips.set(bareName(s.printer), { ...tips.get(bareName(s.printer)), highFlow: high }); pickPreset(); } else pickPreset({ printer: f.twin! }); };
    out.push(el("h3", { textContent: "Flow" }), poses("Flow", [{ name: "Standard", picture: melting(1), on: !on, pick: () => flow(false) }, { name: "High flow", picture: melting(3), on, pick: () => flow(true) }]), note("High flow melts more at once, so it prints faster. Choose the kind that is fitted."));
  }
  out.push(el("div", { className: "sect fitted" }, row("Made of", choice((Object.keys(MATERIALS) as Material[]).map((k): Option => [k, MATERIALS[k]]), now.material, (v) => fit({ material: v as Material }), { "aria-label": "Nozzle material" }), now.material === f.material ? "As shipped" : `Shipped with ${MATERIALS[f.material].toLowerCase()}`),
    f.sides && row(rolls.length > 1 ? `Print filament ${active + 1} with` : "Print with", choice([["", "Whichever suits"], ["1", `${f.sides[0]} nozzle`], ["2", `${f.sides[1]} nozzle`]], String(rolls[active].nozzle ?? ""), (v) => { rolls[active].nozzle = v ? +v : undefined; touch(); render(); }))));
  s.rolls.forEach((x, i) => {
    const what = rolls.length > 1 ? `Filament ${i + 1}` : "This filament", hot = Math.max(...["nozzle_temperature", "nozzle_temperature_initial_layer"].map((k) => +(changed("filament", i)[k] ?? x.values[k]) || 0));
    if (x.hardened && !isHard(now.material)) out.push(warn(`${what} is abrasive and soon wears out ${MATERIALS[now.material].toLowerCase()}. Fit a hardened nozzle.`));
    if (now.highFlow ? x.clogsFast : x.clogs) out.push(warn(`${what} can clog this nozzle. ${now.highFlow && !x.clogs ? "Use a standard flow one." : `Use ${size < 0.4 ? "0.4 mm or bigger" : "a bigger one"}.`}`));
    if (f.maxTemp && hot > f.maxTemp) out.push(warn(`${what} prints at ${hot} °C, ${f.unconfirmed ? "and how hot this printer's nozzle gets is not confirmed. Check its manual first." : `but this printer's nozzle only reaches ${f.maxTemp} °C. Choose another filament.`}`));
  });
  const picker = rollPicker();
  if (picker.length) out.push(el("h3", { textContent: "Settings for" }));
  out.push(...picker, ...groups(t));
  if (low && high) {
    const now = [t.groups[0].fields[0], t.groups[0].fields[1]].map((f) => +at(f.key));
    out.splice(out.findIndex((e) => e.dataset.group === "Flow"), 0, now.some((v) => v < low || v > high) ? warn(`The filament's maker gives ${low} to ${high} °C. A temperature you type has to stay within that.`) : note(`The filament's maker gives ${low} to ${high} °C.${state!.rolls[active]?.dry ? ` Dry a damp spool at ${state!.rolls[active].dry}.` : ""}`));
  }
  const live = s.printers.filter((p) => p.connection !== "bambu-connect");
  if (live.length) out.push(el("h3", { textContent: "Heat now" }));
  for (const p of live) {
    if (p.connection !== "bambu-lan") { out.push(note(`${p.id}: ${LINKS[p.connection]} can't set temperatures from here. Use the printer's own screen.`)); continue; }
    const nozzle = el("input", { type: "number", min: "0", max: String(f.maxTemp ?? 300), value: at("nozzle_temperature") }), plate = el("input", { type: "number", min: "0", max: "100", placeholder: "leave" });
    const send = (n?: number, b?: number) => work("Sending…", async () => { say((await call<{ message: string }>("panel_heat", { id: p.id, ...(n === undefined ? {} : { nozzle: n }), ...(b === undefined ? {} : { bed: b }) })).message); });
    out.push(el("div", { className: "sect heat" }, el("div", { className: "form" }, el("strong", { textContent: p.id }), el("div", { className: "two" }, field("Nozzle (°C)", nozzle), field("Plate (°C)", plate)), el("div", { className: "two" },
      button("Heat…", "flame", () => { const n = nozzle.value === "" ? undefined : +nozzle.value, b = plate.value === "" ? undefined : +plate.value; ask(`Heat ${p.id}?`, [[n === undefined ? "" : `Nozzle to ${n} °C.`, b === undefined ? "" : `Plate to ${b} °C.`, "It stays hot until you turn it off."].join(" ")], ["Someone is with the printer"], "Heat", "flame", () => send(n, b)); }),
      button("Turn heat off", "stop", () => send(0, 0))))));
  }
  return out;
}

// Resin printers
const micron = (v: number) => `${+v.toFixed(1)} µm`;
/** Layers drawn as thick as they are against each other. */
const slab = (mm: number, most: number) => { const h = Math.max(2.4, mm / most * 9), n = Math.floor(30 / h); return drawn(Array.from({ length: n }, (_, i) => `<rect x="${(9 + Math.abs(i - n / 2) / n * 7).toFixed(1)}" y="${(32 - (i + 1) * h).toFixed(1)}" width="${(30 - Math.abs(i - n / 2) / n * 14).toFixed(1)}" height="${(h - .8).toFixed(1)}" rx=".8"/>`).join("")); };
function screenTab(): HTMLElement[] {
  const s = state!, x = s.screen!, most = Math.max(...s.processes.map(parseFloat)), least = Math.min(...s.processes.map(parseFloat)), pixel = x.pixel[0] === x.pixel[1] ? micron(x.pixel[0]) : `${+x.pixel[0].toFixed(1)} × ${micron(x.pixel[1])}`;
  const fact = (name: string, value: string, about: string) => el("div", {}, el("dt", {}, name, el("span", { className: "quiet", textContent: about })), el("dd", { textContent: value }));
  return [el("h2", { textContent: "Screen" }), el("h3", { textContent: "Layer height" }),
    poses("Layer height", s.processes.map((p) => ({ name: p, sub: s.processes.length < 2 ? undefined : parseFloat(p) === most ? "Fastest" : parseFloat(p) === least ? "Finest" : "Balanced", picture: slab(parseFloat(p), Math.max(most, .1)), on: p === s.process, pick: () => pickPreset({ process: p }) }))), note(s.processes.length > 1 ? "Thin layers show finer detail and take longer. Only heights this resin has exposure times for are offered." : "The only height this resin has exposure times for. Another resin may have more."),
    el("h3", { textContent: "This printer" }), el("div", { className: "sect" }, el("div", { className: "file pad" }, el("i", { className: "tile" }, icon("printer", 20)), el("div", { className: "grow" }, el("strong", { textContent: s.printer }), el("span", { className: "quiet", textContent: `Prints .${x.format} files` }))),
      el("dl", { className: "facts" }, fact("Largest print", `${x.size.map((n) => Math.round(n)).join(" × ")} mm`, "Wide, deep and tall"), fact("Resolution", x.pixels.join(" × "), `${+(x.pixels[0] * x.pixels[1] / 1e6).toFixed(1)} million pixels`), fact("Pixel size", pixel, "The finest detail"), fact("Peel", x.tilt ? "Tilting vat" : "Lifting plate", x.tilt ? "No lift to set" : "Lift is set below"))),
    ...groups(s.tabs.find((t) => t.title === "Screen")!)];
}
function resinTab(): HTMLElement[] {
  const s = state!, r = rolls[0], x = s.rolls[0], info = x.resin!, name = [product(x.preset), r.name].filter(Boolean).join(", ");
  const at = changed("filament"), [low, high] = x.range, now = +(at.exposure_time ?? x.values.exposure_time);
  const site = info.source ? new URL(info.source).hostname.replace(/^www\./, "") : "", span = low === high ? `${low} s` : `${low} to ${high} s`;
  return [el("h2", { textContent: "Resin" }), el("div", { className: "sect roll" }, el("div", { className: "file" }, el("div", { className: "bare grow" }, el("i", { className: "spool", style: `background:${r.color}` }), el("span", { className: "grow" }, el("strong", { textContent: `${x.type} resin` }), el("span", { className: "name quiet", textContent: name, title: name })))), el("div", { className: "form" }, ...spoolFields(0, "resin", " of the resin"))),
    info.quality === "guess" ? warn("These times are the usual ones for this printer, not for your resin. Check the bottle, then print the Exposure Test preset first.") : now < low || now > high ? warn(`${info.quality === "maker" ? "The maker gives" : "The published time is"} ${span} for ${s.process} layers here.`) : el("p", { className: "note" }, `${span} a layer at ${s.process}, ${info.quality === "maker" ? "from the maker" : info.quality === "profile" ? "from the slicer's own profile" : "from a third party"}: `, el("a", { href: info.source, target: "_blank", rel: "noreferrer", textContent: site }), low === high ? "." : ". Start in the middle."),
    ...(info.hollowOnly ? [warn("These times are for hollow models only, with walls over 2 mm.")] : []), ...groups(s.tabs.find((t) => t.title === "Exposure")!),
    el("h3", { textContent: "After printing" }), el("table", {}, ...[["Wash", info.wash], ["Cure", `${info.cure} under UV light, once dry`]].map(([a, b]) => el("tr", {}, el("td", { textContent: a }), el("td", { textContent: b })))), note(`${info.note ? `${info.note} ` : ""}Wear gloves, and use the times on the bottle where they differ.`)];
}

// Presets: ready-made looks on top of the maker's own settings
let worn: string[] = [], looksTab: "Results" | "Add on top" | "Unavailable" = "Results";
/** What the presets that are on change: one set for the part, and one for each filament. What was changed by hand is kept apart and goes on top. */
let dress: { process: Record<string, string>; filament: Record<string, string>[] } = { process: {}, filament: [] };
const changed = (kind: Tab["kind"], i = active): Record<string, string> => kind === "filament" ? { ...dress.filament[i], ...rolls[i].overrides } : { ...dress.process, ...overrides };
const wearing = (...on: Look[]) => ({ process: layered(state!.rolls[0].values, on.map((l) => l.process), state!.layer, overrides.layer_height), filament: state!.rolls.map((x, i) => layered(x.values, on.map((l) => l.filament[i] ?? {}))) });
/** Why a preset can't be used, for a reason only the panel knows. */
const barred = (l: Look) => l.no ?? (l.id === "vase" && (spots.length > 1 || extras.length > 0 || rolls.length > 1) ? "Prints one copy of one model in one filament" : undefined);
/** Works the presets out again. Returns the ones that had to come off. */
function refit(): string {
  // A resin preset is made for one layer height, so it can't stay on at another.
  const off = (l: Look) => barred(l) ?? (state!.tech === "resin" && l.at ? `It prints in ${l.at} layers` : l.id === "vase" && overrides.enable_support === "1" ? "Prints without supports" : undefined), on = state!.looks.filter((l) => worn.includes(l.id)), stay = on.filter((l) => !off(l));
  worn = stay.map((l) => l.id);
  dress = wearing(...stay.sort((a, b) => +a.extra - +b.extra));
  fitted = state!.tech === "resin" ? fit({ ...state!.rolls[0].values, ...dress.process, ...dress.filament[0] }, { ...overrides, ...rolls[0].overrides }, state!.screen!.holds) : undefined;
  Object.assign(dress.process, fitted?.set);
  return on.filter((l) => off(l)).map((l) => l.name).join(" and ");
}
/** What resin settings need from each other: values that moved along, and a line under those it concerns. */
let fitted: Fitted | undefined;
const CLASH: Record<string, string[]> = { "fuzzy-grip": ["exact-fit", "silk-shine"], "silk-shine": ["fuzzy-grip"], "exact-fit": ["fuzzy-grip"] };
/** The process a preset took the place of. It comes back when the preset goes. */
let lent: { from: string; to: string } | undefined;
async function giveBack() { const x = lent; lent = undefined; if (x && state!.process === x.to && state!.processes.includes(x.from)) await pickPreset({ process: x.from }); }
async function toggleLook(l: Look) {
  const extraOf = (id: string) => !!state!.looks.find((x) => x.id === id)?.extra;
  if (l.at && !worn.includes(l.id)) {
    const from = lent && state!.process === lent.to ? lent.from : state!.process;
    if (!l.extra) worn = worn.filter(extraOf);
    await pickPreset({ process: l.at }); lent = { from, to: l.at }; l = state!.looks.find((x) => x.id === l.id)!; if (l.at) return; }
  const all = state!.looks.filter((w) => worn.includes(w.id) && w.id !== l.id), on = worn.includes(l.id);
  worn = on ? all.map((w) => w.id) : [...(l.alone ? [] : all.filter((w) => !w.alone && !CLASH[l.id]?.includes(w.id) && (l.extra || w.extra))).map((w) => w.id), l.id];
  const held = !on && l.id === "vase" && overrides.enable_support === "1"; if (held) delete overrides.enable_support;
  change();
  if (held) say("Supports are off. Vase prints without them.");
  if (on && !l.extra) await giveBack();
}
/** Makes the change a preset asks for, then puts it on. */
async function adapt(l: Look) {
  if (!l.no) { past.push(snapshot()); spots = [main()]; extras = []; pick = { item: 0, spot: 0 }; if (rolls.length > 1) { rolls = [rolls[0]]; spare = []; active = 0; paint = "one"; bands = []; bodyFilaments = []; delete overrides.support_filament; delete overrides.support_interface_filament; await pickPreset(); } recolor(); return toggleLook(state!.looks.find((x) => x.id === l.id)!); }
  const { slots, nozzle, filament } = l.fix!;
  if (filament) for (const i of slots) rolls[i].preset = filament;
  await pickPreset(nozzle ? { printer: nozzle.preset } : {});
  const now = state!.looks.find((x) => x.id === l.id);
  if (!now || now.no) return;
  looksTab = now.extra ? "Add on top" : "Results";
  toggleLook(now);
  say(`${l.name} is on. ${[filament && `Load ${product(rolls[slots[0]].preset!)}`, nozzle && `fit the ${nozzle.size} mm nozzle`].filter(Boolean).join(" and ").replace(/^f/, "F")} before you print.`);
}
/** A slice through a wall as this look prints it: layer height, number of walls and infill, all to scale with each other. */
function swatch(l?: Look): SVGElement {
  if (state!.tech === "resin") return drip(l);
  const mine = l && !l.no ? wearing(l).process : {}, at = (k: string) => mine[k] ?? state!.rolls[0].values[k] ?? "", W = 76, H = 60, ns = "http://www.w3.org/2000/svg";
  const make = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e; };
  const svg = make("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, "aria-hidden": "true", class: "swatch" });
  const layer = Math.max(1.4, (+at("layer_height") || 0.2) * 17), walls = Math.min(7, +at("wall_loops") || 1), fill = +at("sparse_infill_density") || 0, pattern = at("sparse_infill_pattern"), rough = at("fuzzy_skin") === "external", tops = Math.min(9, +at("top_shell_layers") || 0);
  const wall = 3.1, inner = 8 + walls * wall, top = H - 4 - Math.floor((H - 8) / layer) * layer;
  if (fill >= 100) svg.append(make("rect", { x: inner, y: top, width: W - inner, height: H - 4 - top, class: "solid" }));
  else if (fill > 0) {
    const gap = Math.max(6, 150 / fill), y0 = top + tops * layer, y1 = H - 4 - layer * 3; let d = "";
    if (pattern === "lightning") d = `M${inner} ${y0 + 9}L${W} ${y0 + 1}M${inner + 15} ${y0 + 6}L${inner + 9} ${y0 + 20}M${inner + 26} ${y0 + 4}L${inner + 34} ${y0 + 17}`;
    else for (let x = inner - H; x < W + H; x += gap * 1.6) d += pattern === "gyroid" ? `M${x + H / 2} ${y0}q${gap / 1.6} ${(y1 - y0) / 6} 0 ${(y1 - y0) / 3}t0 ${(y1 - y0) / 3}t0 ${(y1 - y0) / 3}` : `M${x} ${y0}l${y1 - y0} ${y1 - y0}M${x + H} ${y0}l${y0 - y1} ${y1 - y0}`;
    const clip = make("clipPath", { id: `c-${l?.id ?? "none"}` }); clip.append(make("rect", { x: inner, y: y0, width: W - inner, height: Math.max(0, y1 - y0) }));
    svg.append(clip, make("path", { d, class: "fill", "clip-path": `url(#c-${l?.id ?? "none"})` }));
  }
  for (let y = H - 4, i = 0; y - layer >= top - 0.01; y -= layer, i++) {
    const solid = i < 3 || y - layer < top + tops * layer - 0.5, off = rough ? [0, 2.2, 0.7, 3, 1.4][i % 5] : 0;
    if (solid) svg.append(make("rect", { x: inner, y: y - layer + 0.35, width: W - inner, height: layer - 0.7, class: "solid" }));
    for (let w = 0; w < walls; w++) svg.append(make("rect", { x: 8 + w * wall + (w ? 0 : off), y: y - layer + 0.35, width: wall - 0.5 - (w ? 0 : off * 0.5), height: layer - 0.7, rx: Math.min(1.2, layer / 3), class: w ? "wall" : "outer" }));
  }
  return svg;
}
/** The same for resin: how fine the layers are, what holds the part up, and whether it is hollow. */
function drip(l?: Look): SVGElement {
  const mine = l ? layered(state!.rolls[0].values, [l.process], state!.layer) : {}, at = (k: string) => mine[k] ?? state!.rolls[0].values[k] ?? "", W = 76, H = 60, ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"), add = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); svg.append(e); };
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${W} ${H}`, width: W, height: H, "aria-hidden": "true", class: "swatch" })) svg.setAttribute(k, String(v));
  const held = at("supports_enable") === "1", pad = at("pad_enable") === "1", hollow = at("hollowing_enable") === "1", layer = Math.max(1.6, (parseFloat(l?.at ?? "") || +at("layer_height")) * 56), foot = H - 4 - (pad ? 4 : 0), low = held ? foot - 15 : foot, shell = 3 + (+at("hollowing_min_thickness") || 2) * 1.6;
  const half = (y: number) => 23 * Math.sqrt(Math.max(0.1, 1 - ((y - 26) / 24) ** 2)); // a rounded figure
  if (pad) add("rect", { x: 8, y: foot, width: W - 16, height: 4, rx: 1, class: "outer" });
  if (held) for (const x of [24, 38, 52]) { const post = Math.max(1.2, (+at("support_pillar_diameter") || 1) * 2.6), tip = Math.max(0.6, (+at("support_head_front_diameter") || 0.4) * 2.6); add("path", { d: `M${x - post / 2} ${foot}V${low + 4}L${x - tip / 2} ${low - 2}h${tip}L${x + post / 2} ${low + 4}V${foot}z`, class: "wall" }); }
  for (let y = low; y - layer > 3; y -= layer) {
    const w = held ? half(y - layer / 2) : 25, gap = layer > 2.2 ? 0.7 : 0.45, inner = hollow && y < low - shell && y - layer > 3 + shell ? w - shell : 0;
    if (inner > 2) for (const x of [38 - w, 38 + inner]) add("rect", { x, y: y - layer, width: w - inner, height: layer - gap, class: "solid" }); else add("rect", { x: 38 - w, y: y - layer, width: w * 2, height: layer - gap, class: "solid" });
  }
  return svg;
}
function presetsTab(): HTMLElement[] {
  const s = state!, fields = new Map(s.tabs.flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => [f.key, { ...f, group: g.title }] as const))));
  const shownAs = (f: Field | undefined, v: string) => f?.type === "bool" ? (v === "1" ? "on" : "off") : f?.type === "enum" && v ? word(v) : v === "" ? "not set" : `${v}${f?.unit && f.type !== "text" ? (f.unit === "%" ? "%" : ` ${f.unit}`) : ""}`;
  const tick = (on: boolean) => on && el("span", { className: "tick" }, icon("check", 14));
  const card = (l: Look) => {
    const no = barred(l), on = worn.includes(l.id), mine = no ? undefined : wearing(l), changes = mine ? Object.entries({ ...(l.at ? { layer_height: parseFloat(l.at) + "" } : {}), ...mine.process, ...mine.filament[active] }) : [];
    const to = l.fix ? [l.fix.filament && product(l.fix.filament), l.fix.nozzle && `${l.fix.nozzle.size} mm nozzle`].filter(Boolean).join(" and ") : "";
    return el("div", { className: `look${on ? " on" : ""}` },
      el("button", { id: `look-${l.id}`, "aria-pressed": String(on), disabled: !!no, onclick: () => toggleLook(l) }, swatch(l) as unknown as Node, el("span", {}, el("strong", { textContent: l.name }), l.goodFor, s.tech === "resin" && l.at && !no ? el("span", { className: "quiet hint", textContent: `Changes the layers to ${l.at}` }) : false), tick(on)),
      no && el("div", { className: "why fix" }, el("p", { textContent: `${no}.` }), l.no ? to ? button(`Switch ${rolls.length > 1 && l.fix!.filament ? `filament ${l.fix!.slots.map((i) => i + 1).join(" and ")} ` : ""}to ${to}`, l.fix!.filament ? s.tech === "resin" ? "drop" : "palette" : "thermometer", () => adapt(l)) : el("p", { textContent: "Nothing this printer takes will do. Pick another printer." }) : button("Print just one, in filament 1", "box", () => adapt(l))),
      on && el("div", { className: "why" }, el("p", { textContent: `${l.tradeOff}. Not for ${l.avoid[0].toLowerCase()}${l.avoid.slice(1)}.` }), l.note && !l.no && warn(l.note),
        changes.length ? el("details", {}, el("summary", { textContent: `What it changes (${changes.length})` }), ...changes.map(([k, v]) => { const f = fields.get(k); return el("div", { className: "line", title: k }, el("span", { className: "grow", textContent: f ? `${f.label}, ${f.group.toLowerCase()}` : k }), el("span", { className: "quiet", textContent: `${shownAs(f, s.rolls[active].values[k] ?? "")} → ${shownAs(f, v)}` })); })) : note("This printer's own settings already do this.")));
  };
  const extra = (id: string) => !!s.looks.find((l) => l.id === id)?.extra, main = worn.every(extra), added = worn.filter(extra).length;
  const kinds = { "Results": s.looks.filter((l) => !barred(l) && !l.extra), "Add on top": s.looks.filter((l) => !barred(l) && l.extra), "Unavailable": s.looks.filter((l) => barred(l)) };
  if (!kinds[looksTab].length) looksTab = "Results";
  const names = (Object.keys(kinds) as (keyof typeof kinds)[]).filter((k) => kinds[k].length);
  const about = { "Results": `Pick the result you want. The numbers are worked out for your printer and ${s.tech === "resin" ? "resin" : "filament"}.`, "Add on top": "These go on top of the result you picked. Use more than one if you like.", "Unavailable": s.tech === "resin" ? "These need another resin. Switch, and the preset goes on." : "These need something else fitted or loaded. Switch, and the preset goes on." };
  const original = () => el("div", { className: `look${main ? " on" : ""}` }, el("button", { id: "look-none", "aria-pressed": String(main), onclick: () => { worn = worn.filter(extra); change(); void giveBack(); } }, swatch() as unknown as Node, el("span", {}, el("strong", { textContent: "Original" }), "The maker's own settings"), tick(main)));
  return [el("h2", { textContent: "Presets" }),
    el("div", { className: "seg", role: "tablist", "aria-label": "Kinds of preset" }, ...names.map((k) => el("button", { id: `looks-${k.replaceAll(" ", "-")}`, role: "tab", textContent: k === "Add on top" && added ? `${k} (${added})` : k, "aria-selected": String(k === looksTab), onclick: () => { looksTab = k; render(); $("body").scrollTop = 0; } }))),
    note(about[looksTab]), el("div", { className: "looks" }, looksTab === "Results" && original(), ...kinds[looksTab].map(card))];
}

/** OrcaSlicer's own words for a choice, made readable. */
const WORDS: Record<string, string> = {
  "normal(auto)": "Normal, automatic", "tree(auto)": "Tree, automatic", "normal(manual)": "Normal, painted only", "tree(manual)": "Tree, painted only", "no ironing": "Off", "auto_brim": "Automatic", "no_brim": "None", "outer_only": "Outside only", "inner_only": "Inside only", "outer_and_inner": "Outside and inside",
  "inner wall/outer wall": "Inner, then outer", "outer wall/inner wall": "Outer, then inner", "inner-outer-inner wall": "Inner, outer, inner", "none": "None", "disabled_fuzzy": "Off", "allwalls": "All walls", "monotonicline": "Monotonic line", "alignedrectilinear": "Aligned rectilinear", "adaptivecubic": "Adaptive cubic", "3dhoneycomb": "3D honeycomb", "tri-hexagon": "Tri-hexagon",
  "quartercubic": "Quarter cubic", "supportcubic": "Support cubic", "zigzag": "Zig zag", "tpmsd": "TPMS-D", "hilbertcurve": "Hilbert curve", "archimedeanchords": "Archimedean chords", "octagramspiral": "Octagram spiral", "spiralinset": "Spiral inset", "topbottom": "Top and bottom", "ensure_all": "Everywhere", "ensure_moderate": "Moderate", "ensure_critical_only": "Critical places only", "even_odd": "Even-odd",
};
const word = (v: string) => WORDS[v] ?? v.replaceAll("_", " ").replace(/^[a-z]/, (c) => c.toUpperCase());
/** Sections the person opened or closed. Those with only uncommon settings start closed. */
const folded = new Map<string, boolean>();
/** Values typed that a setting doesn't take. They stay in their fields to be put right, and aren't used. */
/** Whether a value typed wrong is one filament's own. */
const byRoll = (slot: string) => /^\d+ /.test(slot);
const mistyped = new Map<string, { typed: string; id: string; section: Section; tab: string; roll: number }>();
/** Settings whose uncommon choices are on show too. */
const wide = new Set<string>();
/** What a setting was searched for by, to mark in its name. */
let hit = "";
function settingRow(f: Field, kind: Tab["kind"]): HTMLElement {
  const mine = kind === "filament" ? rolls[active].overrides : overrides, preset = (kind === "filament" ? dress.filament[active] : dress.process)?.[f.key], base = preset ?? state!.rolls[active].values[f.key] ?? "", now = f.key === "support_strength" ? fitted?.strength ?? "own" : mine[f.key] ?? base, id = `f-${f.key}`, slot = kind === "filament" ? `${active} ${id}` : id;
  const row = el("div", { className: `row${f.type === "bool" ? " switch" : ""}${f.key in mine ? " changed" : preset !== undefined ? " worn" : ""}`, title: fitted?.set[f.key] ? "Follows from another setting" : preset !== undefined ? "Set by a preset" : "" });
  const at = (k: string) => kind === "filament" ? changed(kind)[k] ?? state!.rolls[active].values[k] : valueOf(k), off = f.key.startsWith("fuzzy_") && isPainted() ? undefined : unmet(f, at);
  const set = (v: string) => {
    if (v === base || v === "") delete mine[f.key]; else mine[f.key] = v;
    if (f.key === "support_type" && !styleFits(overrides.support_style ?? "", v || base)) delete overrides.support_style;
    // Picking a strength is picking its sizes, whatever was typed before.
    if (f.key === "support_strength") { for (const k of [...SIZED, f.key]) delete overrides[k]; refit(); if (fitted?.strength !== v) mine[f.key] = v; }
    if (fitted) refit();
    // Nothing about supports shows while they are off, so changing one turns them on.
    if (kind === "process" && /^(support_|tree_support)/.test(f.key) && f.key in mine && !supported()) { overrides[SUPPORTS[state!.tech]] = "1"; change(); return say("Supports are on now."); }
    if (f.key === "enable_support" && worn.includes("vase")) return change();
    row.classList.toggle("changed", f.key in mine); if (kind === "process" && WITHIN.test(f.key) && mesh && state!.tech === "filament" && !slicing && shown !== "inside") mode("inside"); touch();
    // What depends on it is shown again, once the cursor is where it is going.
    if (fitted || f.key === "support_type" || state!.tabs.some((t) => t.groups.some((g) => g.fields.some((x) => x.needs?.some((n) => n.key === f.key))))) window.setTimeout(render);
  };
  const faulty = (i: HTMLInputElement) => i.validity.badInput || !!i.value.trim() && !!misfit(f, i.value);
  const complain = (i: HTMLInputElement) => { const used = mine[f.key] ?? base; amiss(i, `${f.label} must be ${misfit(f, i.value) ?? "a number"}.${used ? ` Still using ${used}.` : ""}`); };
  const input = f.type === "bool" ? el("input", { id, type: "checkbox", checked: now === "1", disabled: !!off, onchange: (e: Event) => set((e.target as HTMLInputElement).checked ? "1" : "0") })
    : f.type === "enum" ? choice((now ? f.options!.includes(now) ? f.options! : [now, ...f.options!] : ["", ...f.options!]).filter((o) => o === now || (!/\(manual\)/.test(o) || isPainted()) && (f.key !== "support_style" || styleFits(o, valueOf("support_type")))).map((o) => [o, o ? word(o) : "Automatic"]), now, set, { id, disabled: !!off })
    : el("input", { id, type: f.type === "text" ? "text" : "number", step: f.whole ? 1 : "any", min: f.type === "text" ? "" : f.min ?? "", max: f.type === "text" ? "" : f.max ?? "", value: f.type === "percent" ? now.replace(/\s*%$/, "") : now, placeholder: "Auto", disabled: !!off, onchange: (e: Event) => { const i = e.target as HTMLInputElement; if (faulty(i)) { mistyped.set(slot, { typed: i.value, id, section, tab: state!.tabs.find((t) => t.groups.some((g) => g.fields.some((x) => x.key === f.key)))?.title ?? settingsTab, roll: active }); return complain(i); } mistyped.delete(slot); set(i.value); } });
  row.append(el("label", { htmlFor: id, title: f.key }, ...(hit ? marked(f.label, hit) : [f.label]), f.unit ? el("span", { className: "unseen", textContent: ` ${f.unit}` }) : "", off || fitted?.say[f.key] || f.hint ? el("span", { className: "quiet hint", textContent: off?.say ?? fitted?.say[f.key] ?? f.hint! }) : ""), f.unit && f.type !== "bool" ? el("span", { className: "with" }, input, el("span", { className: "u", "aria-hidden": "true", textContent: f.unit.replace(" or ", " / ") })) : input,
    small(`Reset ${f.label}`, "reset", () => { mistyped.delete(slot); delete mine[f.key]; change(); }, { className: "undo" }));
  // What is easier to choose by eye gets a picture for every choice.
  const drawings = f.type === "enum" ? PICTURES[f.key] : undefined;
  if (drawings) {
    const usual = Object.keys(GOOD_FOR), many = f.key === "sparse_infill_pattern", open = wide.has(f.key), list = f.options!.filter((o) => drawings[o] && (!/\(manual\)/.test(o) || isPainted() || o === now) && (!many || open || usual.includes(o) || o === now));
    const tiles = poses(f.label, list.map((o) => ({ name: word(o), picture: drawn(drawings[o]), on: o === now, no: off?.say, sub: many ? GOOD_FOR[o] : undefined, pick: () => { set(o); render(); } })), many ? 3 : list.length === 2 ? 2 : 3);
    [...tiles.children].forEach((b, i) => { b.id = `${id}-${list[i]}`; }); input.remove(); row.classList.add("drawn"); row.append(tiles);
    if (many) row.append(button(open ? "Fewer patterns" : `All ${f.options!.length} patterns`, open ? "minus" : "plus", () => { if (open) wide.delete(f.key); else wide.add(f.key); render(); }, { className: "small" }));
    if (many && !canDraw(now)) row.append(note("How this pattern runs depends on the shape, so it shows in the toolpaths after slicing."));
    if (f.key === "support_strength" && !off && mesh) row.append(advice());
  } else if (f.key === "sparse_infill_density") {
    const r = el("input", { type: "range", min: 0, max: 100, step: 1, value: parseFloat(now) || 0, "aria-label": f.label, oninput: () => { (input as HTMLInputElement).value = r.value; set(r.value); } }) as HTMLInputElement;
    r.className = "wide"; row.classList.add("slid"); row.append(r); input.addEventListener("input", () => { r.value = (input as HTMLInputElement).value; });
  }
  if (mistyped.has(slot) && input instanceof HTMLInputElement) { input.value = mistyped.get(slot)!.typed; if (!faulty(input)) { mistyped.delete(slot); input.value = now; } else complain(input); }
  else if (!off && fitted?.wrong[f.key] && input instanceof HTMLInputElement) window.queueMicrotask(() => amiss(input, `${fitted!.wrong[f.key]}.`));
  return row;
}
/** What usually holds a part this heavy. */
function advice() {
  const grams = mesh!.volume / 1000 * (main().scale / 100) ** 3 * 1.1, best = strengthFor(grams), hollow = valueOf("hollowing_enable") === "1";
  return note(`About ${grams < 10 ? grams.toFixed(1) : Math.round(grams)} g of resin${hollow ? " before hollowing" : ""}. As a rule of thumb, ${word(best).toLowerCase()} supports suit that${best === "heavy" ? "" : ", and larger flat undersides need the next size up"}.`);
}
/** The sections of a tab. While searching, everything found is in the open. */
/** The switch the rest of its group depends on goes first. */
const leads = (f: Field) => /^(enable_support|supports_enable|pad_enable|hollowing_enable|drain_holes)$/.test(f.key);
const groups = (t: Tab, wanted?: (f: Field) => boolean) => t.groups.flatMap((g) => {
  const mine = changed(t.kind), id = `${t.title}/${g.title}`, all = g.fields.filter((f) => (!f.plate || f.plate === bed) && (!wanted || wanted(f)));
  if (!all.length) return [];
  const altered = all.filter((f) => f.key in mine).length;
  const box = el("details", { className: "sect", open: !!wanted || (folded.get(id) ?? (altered > 0 || all.some((f) => !f.more))) }, el("summary", {}, el("h3", { textContent: g.title }), altered > 0 && el("span", { className: "changes", textContent: `${altered} changed` }), icon("down")),
    ...[...all.filter(leads), ...all.filter((x) => x.type !== "bool"), ...all.filter((x) => x.type === "bool" && !leads(x))].map((x) => settingRow(x, t.kind)),
    !wanted && all.some((f) => /^(enable_support|supports_enable)$/.test(f.key)) && note("Red areas need holding up. Supports appear on the model as you change these."));
  box.dataset.group = g.title;
  if (!wanted) box.ontoggle = () => folded.set(id, box.open);
  return [box as HTMLElement];
});

function settingsPane(): HTMLElement[] {
  const s = state!, tabs = s.tabs.filter((t) => !APART.includes(t.title)), list = el("div");
  const find = el("input", { id: "find", type: "search", placeholder: "Find a setting", "aria-label": "Find a setting", value: query, oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; fill(); } });
  const fill = () => {
    const q = query.trim().toLowerCase();
    if (q) {
      hit = q; const hits = s.tabs.flatMap((t) => groups(t, (f) => f.label.toLowerCase().includes(q) || f.key.replaceAll("_", " ").includes(q.replaceAll("_", " "))));
      hit = "";
      return list.replaceChildren(...(hits.length ? hits : [note(s.tech === "resin" ? "Nothing by that name here." : "Nothing by that name here. Most other OrcaSlicer settings can be added below by their own name."), ...other()]));
    }
    const count = (x: Tab) => { const m = changed(x.kind); return x.groups.reduce((a, g) => a + g.fields.filter((f) => f.key in m).length, 0); };
    const total = tabs.reduce((a, x) => a + count(x), 0);
    if (settingsTab === "Changed" ? !total : !tabs.some((x) => x.title === settingsTab)) settingsTab = tabs[0].title;
    const t = tabs.find((x) => x.title === settingsTab), pick = (name: string, label: string) => el("button", { role: "tab", textContent: label, "aria-selected": String(name === settingsTab), onclick: () => { settingsTab = name; fill(); } });
    list.replaceChildren(el("div", { className: "seg", role: "tablist", "aria-label": "Kinds of setting" }, ...tabs.map((x) => pick(x.title, x.title)), total > 0 && pick("Changed", `Changed (${total})`)), ...(t?.kind === "filament" || !t && rolls.length > 1 ? rollPicker() : []),
      ...(t && s.tech === "resin" ? groups(t).concat(elsewhere()) : t ? groups(t) : tabs.flatMap((x) => { const m = changed(x.kind); return groups(x, (f) => f.key in m); })), ...other());
    if (s.tech === "resin") lively(); // supports are drawn on the model while their settings are open
  };
  fill();
  const n = Object.keys(changed("process")).length + rolls.reduce((a, _, i) => a + Object.keys(changed("filament", i)).length, 0);
  return [el("div", { className: "line" }, el("h2", { className: "grow", textContent: "Settings" }), n > 0 && button(`Undo ${n} change${n > 1 ? "s" : ""}`, "reset", () => { mistyped.clear(); overrides = {}; worn = []; for (const r of rolls) r.overrides = {}; change(); })), el("div", { className: "find" }, icon("search"), find), list];
}
const elsewhere = () => el("div", { className: "line", style: "margin-top:10px" }, button("Exposure", "drop", () => go("Filament"), { className: "small" }), button(state!.screen!.tilt ? "Waits and edges" : "Lifts, waits and edges", "layers", () => go("Nozzle"), { className: "small" }));
/** One that has a field goes there, so it isn't set out of sight. */
function addSetting(key: string, value: string) {
  if (!key || !value) return;
  const t = state!.tabs.find((x) => x.groups.some((g) => g.fields.some((f) => f.key === key))), f = t?.groups.flatMap((g) => g.fields).find((x) => x.key === key), v = f?.type === "percent" ? value.replace(/\s*%$/, "") : value;
  const bad = f && (f.type === "enum" ? !f.options!.includes(v) && `one of ${f.options!.join(", ")}` : f.type === "bool" ? !/^[01]$/.test(v) && "1 or 0" : misfit(f, v));
  if (bad) return say(`${key} should be ${bad}.`, "bad");
  (t?.kind === "filament" ? rolls[active].overrides : overrides)[key] = v;
  change();
  if (f) say(`${key} is set. It is on the ${t!.title} tab.`);
}
/** Settings the panel has no field for, by their OrcaSlicer name. */
function other(): HTMLElement[] {
  if (state!.tech === "resin") return [];
  const known = new Set(["support_filament", "support_interface_filament", ...state!.tabs.flatMap((x) => x.groups.flatMap((g) => g.fields.map((f) => f.key)))]);
  const key = el("input", { placeholder: "setting_name", "aria-label": "Setting name" }), value = el("input", { placeholder: "value", "aria-label": "Setting value" });
  const mine = Object.keys(overrides).filter((k) => !known.has(k));
  const box = el("details", { className: "sect", open: folded.get("other") ?? (mine.length > 0 || !!query.trim()) }, el("summary", {}, el("h3", { textContent: "Another OrcaSlicer setting" }), mine.length > 0 && el("span", { className: "changes", textContent: `${mine.length} changed` }), icon("down")),
    ...mine.map((k) => el("div", { className: "row changed" }, el("label", { textContent: k, style: "overflow-wrap:anywhere" }), el("span", { textContent: overrides[k] }), small(`Reset ${k}`, "reset", () => { delete overrides[k]; change(); }, { className: "undo" }))),
    el("div", { className: "stack" }, el("div", { className: "two" }, key, value), button("Add setting", "plus", () => addSetting(key.value.trim(), value.value.trim()))));
  box.ontoggle = () => folded.set("other", box.open);
  return [box];
}

// Cutting a big part into pieces
/** The same part cut each way: to fit, evenly, or at places given. */
function sawn(way: "auto" | "grid" | "exact") {
  const s = el("i", { className: "pose" }), box = (x: number, y: number, w: number, h: number) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5"/>`;
  s.innerHTML = `<svg viewBox="0 0 48 34" width="48" height="34" aria-hidden="true">${way === "auto" ? box(6, 7, 21, 20) + box(31, 7, 11, 20) : way === "grid" ? [0, 1, 2].map((i) => box(5 + i * 13.5, 7, 11, 20)).join("") : box(6, 7, 36, 20) + '<path class="saw" d="M19 2V32M33 2V32"/>'}</svg>`;
  return s;
}
/** Two halves seen from the side, with what joins them. */
const JOINED: Record<Kind, string> = (() => {
  const half = (d: string) => `<path class="shape" d="${d}"/>`, flat = half("M4 5H20V29H4z") + half("M28 5H44V29H28z"), shut = half("M4 5H22.7V29H4z") + half("M25.3 5H44V29H25.3z"), loose = (d: string) => `<path class="pin" d="${d}"/>`, pin = (x: number, y: number, w: number, h = 4) => `<rect class="pin" x="${x}" y="${y}" width="${w}" height="${h}" rx="1"/>`;
  return {
    dowels: flat + pin(15, 10, 18) + pin(15, 20, 18),
    deep: flat + pin(7, 9.5, 34, 5) + pin(7, 19.5, 34, 5),
    pegs: half("M4 5H18V9.5H24V14.5H18V19.5H24V24.5H18V29H4z") + half("M26 5H44V29H26V24.5H32V19.5H26V14.5H32V9.5H26z"),
    key: flat + pin(9, 14.5, 30, 5),
    dovetail: shut + loose("M12 9L24 14.5L36 9V25L24 19.5L12 25z"),
    snap: flat + loose("M15 14H33V11L39.5 15.3V16.3H31V17.7H39.5V18.7L33 23V20H15V23L8.5 18.7V17.7H17V16.3H8.5V15.3L15 11z"),
    bolts: shut + `<g transform="rotate(27 24 17)">${pin(7, 15.2, 32, 3.6) + pin(6, 11.5, 4, 11) + pin(32, 11.5, 5, 11)}</g>`,
    none: half("M6 5H22.5V29H6z") + half("M25.5 5H42V29H25.5z"),
  };
})();
const joinedBy = (kind: Kind) => drawn(JOINED[kind]);
/** What the server thinks of this part, for the model, printer, size and turn it was asked about. */
let advised: { key: string; connector?: Connector; why?: string; /** it couldn't say */ lost?: boolean } | undefined;
function weigh() {
  const key = JSON.stringify([model, state!.printer, main().scale, main().rotate]);
  if (advised?.key === key) return;
  const mine: typeof advised = advised = { key };
  call<{ connector: Connector; why: string }>("panel_cut_suggest", { model, printer: state!.printer, scale: main().scale / 100, rotate: main().rotate })
    .then((r) => Object.assign(mine, r), () => { mine.lost = true; })
    .then(() => { if (advised !== mine) return; const was = document.getElementById("joinery"), id = was?.contains(document.activeElement) ? document.activeElement!.id : ""; was?.replaceWith(joinery()); if (id) $(id)?.focus(); });
}
/** How the pieces join: a picture of each way, with the best one for this part first. */
function joinery() {
  const a = advised, best = a?.connector, like: Kind = !best ? "dowels" : best === "auto" ? "key" : best, now = JOINTS.find((j) => j.id === how.connector)!;
  const pick = (v: typeof how.connector) => () => { how.connector = v; render(); };
  const cards = poses("Joints", [
    { name: "Best for this part", picture: joinedBy(like), on: how.connector === "auto", pick: pick("auto"), sub: a?.connector || a?.lost ? !best || best === "auto" ? "Picks for each joint" : `Mostly ${jointName(like).toLowerCase()}` : "Checking the part…", look: "best" },
    ...JOINTS.flatMap((j) => j.id === "auto" ? [] : [{ name: j.name, picture: joinedBy(j.id), on: how.connector === j.id, pick: pick(j.id), sub: IN_SHORT[j.id] }]),
  ], 3);
  const why = how.connector === "auto" ? a?.why ?? now.about : `${now.about} Good for: ${now.best[0].toLowerCase()}${now.best.slice(1)}.`;
  const flip = el("label", { className: "row switch", htmlFor: "c-num" }, el("span", {}, "Matching numbers", el("span", { className: "quiet hint", textContent: "Shows which faces join" })), el("input", { id: "c-num", type: "checkbox", checked: how.numbers, onchange: (e: Event) => { how.numbers = (e.target as HTMLInputElement).checked; } }));
  const fine = el("details", { className: "sect", open: folded.get("joints") ?? false }, el("summary", {}, el("h3", { textContent: "Fine tuning" }), icon("down")),
    how.connector !== "none" && row(how.connector === "bolts" ? "Screw size" : "Joint size", choice([["", "To suit"], ...["2", "3", "4", "5", "6", "8", "10", "12"].map((d): [string, string] => [d, `${d} mm`])], how.dowel, (v) => { how.dowel = v; }, { id: "c-size", "aria-label": "Joint size" })),
    how.connector !== "none" && row("Gap around joints", unit("mm", number(how.clearance, (v) => { how.clearance = clamp(v, 0, 1, 0.15); render(); }, { id: "c-gap", min: 0, max: 1, "aria-label": "Gap around joints mm" })), "More if they fit too tight"), flip);
  fine.ontoggle = () => folded.set("joints", fine.open);
  return el("div", { id: "joinery" }, cards, why && el("p", { className: "note", role: "status", textContent: why }), fine);
}

// While the server cuts
/** A cut that is running, and what the server last said of it. */
let cutting: { began: number; part?: number; step: string } | undefined;
/** The stretch of the work in which the cuts themselves are made, as src/split.ts reports it. Before it the server looks for places, after it it writes files. */
const CUTS = [0.2, 0.75];
/** The parts of the work, and where each ends. */
const LEGS: [string, number][] = [["Plan", CUTS[0]], ["Cut", CUTS[1]], ["Save", 1]];
const percent = () => cutting?.part === undefined ? "" : `${Math.floor(cutting.part * 100 + 1e-6)}%`;
/** Where the cuts will be, near enough to show: the server moves its own a little, to where the joints are better. */
function places(): number[][] {
  if (how.way === "exact") return how.exact.map((t) => t.split(/[,;\s]+/).filter(Boolean).map(Number));
  let grid = how.grid;
  if (how.way === "auto") {
    const need = [...state!.room].sort((a, b) => a - b), most = size.map((s) => Math.min(25, Math.ceil(s / need[0]) + 1));
    let best = Infinity;
    for (let i = 1; i <= most[0]; i++) for (let j = 1; j <= most[1]; j++) for (let k = 1; k <= most[2]; k++) {
      if (![size[0] / i, size[1] / j, size[2] / k].sort((a, b) => a - b).every((d, q) => d <= need[q] + 1e-6)) continue;
      const cost = i * j * k * 1e9 + (i - 1) * size[1] * size[2] + (j - 1) * size[0] * size[2] + (k - 1) * size[0] * size[1];
      if (cost < best) { best = cost; grid = [i, j, k]; }
    }
  }
  return grid.map((n, a) => Array.from({ length: n - 1 }, (_, i) => size[a] / n * (i + 1)));
}
function startCutting() {
  cutting = { began: Date.now(), step: "Reading the part" };
  if (shown !== "model") mode("model");
  view.sawing(places(), pick.item ? 0 : pick.spot, css("--accent"));
  $("going").replaceChildren(el("i", { className: "tile" }, icon("clock", 20), icon("scissors", 20)), el("div", { className: "grow" }, el("span", { id: "going-step", role: "status" }), el("span", { id: "going-next", className: "quiet" })), el("div", { className: "count" }, el("strong", { id: "going-part" }), clock(cutting.began)),
    el("progress", { id: "going-bar", max: 1, "aria-label": "Cutting" }), el("div", { className: "legs", "aria-hidden": "true" }, ...LEGS.map(([name]) => el("span", {}, el("i"), el("b", { textContent: name })))));
  $("going").hidden = false; $("info").hidden = true;
  say(""); hold(); fits(); buttons(); showCutting(); render();
}
function showCutting() {
  if (!cutting) return;
  const { part, step } = cutting, bar = $<HTMLProgressElement>("going-bar"), go = document.getElementById("cut-go");
  // In the queue nothing of this cut has been done yet, so there is no share of it to show.
  const queued = !part && /^Waiting/.test(step), title = queued ? "Waiting in line" : step, now = LEGS.findIndex(([, end]) => (part ?? 0) < end);
  $("going").classList.toggle("queued", queued);
  $("going-part").textContent = percent(); $("going-part").hidden = queued || part === undefined;
  if ($("going-step").textContent !== title) $("going-step").textContent = title;
  $("going-next").textContent = queued ? "Starts when the job before it is done" : now < 0 ? "Done" : `Step ${now + 1} of ${LEGS.length}`;
  $("going").querySelectorAll<HTMLElement>(".legs span").forEach((s, i) => { const from = LEGS[i - 1]?.[1] ?? 0; s.classList.toggle("on", !queued && i === now); s.style.setProperty("--at", `${Math.max(0, Math.min(1, ((part ?? 0) - from) / (LEGS[i][1] - from))) * 100}%`); });
  if (part === undefined) bar.removeAttribute("value"); else { bar.value = part; view.sawn(Math.max(0, Math.min(1, (part - CUTS[0]) / (CUTS[1] - CUTS[0])))); }
  if (go) { go.lastChild!.textContent = queued ? "Waiting in line" : part === undefined ? "Cutting…" : `Cutting, ${percent()}`; go.style.setProperty("--at", percent() || "0%"); }
}
function stopCutting() {
  if (!cutting) return;
  cutting = undefined; $("going").hidden = true; $("info").hidden = false;
  view.sawing(); hold(); fits(); buttons(); if (section === "Cut") render();
}
/** Waits for a cut and shows how far it is. What it shows only ever comes from the server. */
async function followCut(id: string) {
  startCutting();
  try {
    for (;;) {
      const asked = Date.now(), { cut: c, progress: p } = await call<{ cut: Cut | null; progress?: { part: number; step: string } }>("panel_cut_wait", { id });
      if (p && cutting) { cutting.part = Math.max(cutting.part ?? 0, Math.min(1, p.part)); cutting.step = p.step || cutting.step; }
      if (!c) { showCutting(); await pause(Math.max(0, 250 - (Date.now() - asked))); continue; }
      if (cutting) { cutting.part = 1; cutting.step = "Opening the pieces"; showCutting(); }
      const [list] = await Promise.all([piecesOf(c), pause(calm() ? 0 : 700)]); // the last blade gets to finish
      stopCutting();
      return showPieces(c, list);
    }
  } finally { stopCutting(); }
}
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const cutKey = (p?: Piece, extra?: number) => p ? `p${p.id}` : `d${extra}`;
/** Whatever a tab is for stays in sight under it. */
const deck = (...all: HTMLElement[]) => el("div", { className: "deck" }, all.length > 1 ? el("div", { className: "two" }, ...all) : all[0]);
function cutTab(): HTMLElement[] {
  const s = state!, out: HTMLElement[] = [el("h2", { textContent: "Cut into pieces" })];
  if (!mesh) return [...out, note("Open a model first.")];
  if (cut) return cutResult(cut);
  const aside = otherSide();
  if (aside) out.push(note("This part fits this printer on another side, so it doesn't need cutting."), el("div", { className: "stack" }, layDown(aside, "wide")));
  else out.push(note(tooBig() ? `This part is ${mm(size, 0)} mm. ${s.printer} can take pieces up to ${mm(s.room, 0)} mm.` : "This part already fits. Cutting it can still save supports."));
  const way = (v: typeof how.way, name: string) => ({ name, picture: sawn(v), on: how.way === v, pick: () => { how.way = v; render(); } });
  out.push(el("h3", { textContent: "Where to cut" }), poses("How to cut", [way("auto", "Fit the printer"), way("grid", "Equal pieces"), way("exact", "Exact places")]));
  const axes = ["X", "Y", "Z"];
  if (how.way === "auto") out.push(note("As few pieces as fit, cut where the joints are small but still hold."));
  if (how.way === "grid") { const all = how.grid.reduce((a, n) => a * n, 1); out.push(el("div", { className: "sect", style: "margin-top:8px" }, ...axes.map((a, i) => row(`Along ${a}`, stepper(`grid-${a}`, how.grid[i], 25, (v) => { how.grid[i] = v; render(); }, `Along ${a}`, `piece along ${a}`), `${(size[i] / how.grid[i]).toFixed(1)} mm each`))), note(all > 1 ? `Up to ${all} pieces.` : "Choose 2 or more along at least one side.")); }
  if (how.way === "exact") out.push(el("div", { className: "sect", style: "margin-top:8px" }, ...axes.map((a, i) => row(`Along ${a}`, unit("mm", el("input", { value: how.exact[i], placeholder: (size[i] / 2).toFixed(0), "aria-label": `Cuts along ${a} in mm`, onchange: (e: Event) => { how.exact[i] = (e.target as HTMLInputElement).value; } })), `0 to ${size[i].toFixed(0)}`))), note("Measured from the part's lowest corner. For several cuts, put commas between."));
  weigh();
  out.push(el("h3", { textContent: "How the pieces join" }), joinery());
  out.push(deck(button(!cutting ? "Cut into pieces" : cutting.part === undefined ? "Cutting…" : `Cutting, ${percent()}`, "scissors", doCut, { id: "cut-go", className: `main wide${cutting ? " going" : ""}`, style: `--at:${percent() || "0%"}`, disabled: !!busy, "data-idle": "" })));
  return out;
}
const doCut = () => work("Cutting…", async () => {
  const args: Record<string, unknown> = { model, printer: state!.printer, scale: main().scale / 100, rotate: main().rotate, connector: how.connector, clearance: how.clearance, numbers: how.numbers };
  if (how.connector !== "none" && how.dowel) args.size = +how.dowel;
  if (how.way === "grid") args.grid = how.grid;
  if (how.way === "exact") {
    const at = how.exact.map((t) => t.split(/[,;\s]+/).filter(Boolean).map(Number));
    if (at.flat().some((n) => !Number.isFinite(n))) throw new Error("Cut places must be numbers, such as 120, 240.");
    if (!at.flat().length) throw new Error("Give at least one place to cut.");
    args.cuts = { x: at[0], y: at[1], z: at[2] };
  }
  const { id } = await call<{ id: string }>("panel_cut", args);
  await followCut(id);
  await app.updateModelContext({ content: [{ type: "text", text: `The person cut ${cut!.model} in the panel: cut ${cut!.id}, ${cut!.pieces.length} pieces for ${cut!.printer}, ${cut!.joints.length} joints. Files are in ${cut!.guide.replace(/ASSEMBLY.md$/, "")}` }] }).catch(() => {});
});
async function piecesOf(c: Cut) {
  const list: PieceMesh[] = [];
  for (const p of c.pieces) {
    const chunks: Uint16Array[] = [];
    let min: number[] = [], span: number[] = [];
    for (let from: number | null = 0; from !== null;) { const r: { min: number[]; size: number[]; data: string; next: number | null } = await call("panel_piece", { id: c.id, piece: p.id, from }); chunks.push(new Uint16Array(bytes(r.data).buffer)); min = r.min; span = r.size; from = r.next; }
    list.push({ id: p.id, chunks, min, size: span, color: PIECE_COLORS[(p.id - 1) % PIECE_COLORS.length] });
  }
  return list;
}
/** What the pieces were cut from. */
const cutPlate = (s: Spot) => JSON.stringify([model, s.scale, s.rotate]);
function showPieces(c: Cut, list: PieceMesh[]) {
  cut = c; chosen = undefined; cutJobs = new Map(); cutFrom = cutPlate(main());
  view.setPieces(list);
  section = "Cut";
  modes(); mode("pieces"); render(); view.look("iso"); $("body").scrollTop = 0;
  sweep((t) => view.explode(t * +$<HTMLInputElement>("a-range").value / 100), 550);
}

/** What has to be printed or bought besides the pieces. */
const extrasOf = (c: Cut): { name: string; file?: string; count: number; note?: string }[] => [...c.dowels.map((d) => ({ name: `Pins, ${d.diameter} × ${d.length} mm`, file: d.file, count: d.count })), ...c.extras ?? []];
/** Says a warning that comes up for several joints once, with the joints it is about. */
function gathered(all: string[]) {
  const by = new Map<string, { text: string; joints: string[]; times: number }>();
  for (const w of all) {
    const m = /^Joint (\d+) (.*)$/s.exec(w), key = m ? m[2] : w.replace(/[\d.]+/g, "#"), had = by.get(key);
    if (had) { had.times++; if (m) had.joints.push(m[1]); } else by.set(key, { text: m ? m[2] : w, joints: m ? [m[1]] : [], times: 1 });
  }
  return [...by.values()].map(({ text, joints, times }) => joints.length ? { title: `${joints.length > 1 ? "Joints" : "Joint"} ${listing(joints)}`, text: cap(text) } : { title: times > 1 ? `${times} times` : "", text });
}
const listing = (all: string[]) => all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
const fold = (id: string, title: string, inside: Child[], look = "", open = false) => {
  const box = el("details", { className: `sect${look}`, open: folded.get(id) ?? open }, el("summary", {}, look && icon("alert"), el("h3", { textContent: title }), icon("down")), ...inside);
  box.ontoggle = () => folded.set(id, box.open);
  return box;
};
function cutResult(c: Cut): HTMLElement[] {
  const extras = extrasOf(c), done = [...cutJobs.values()], ready = done.flatMap((j) => j.result ? [j.result] : []), total = c.pieces.length + extras.filter((x) => x.file).length, joints = c.joints;
  const wished = JSON.stringify(pieceWish()), old = (k: string) => { const j = cutJobs.get(k); return !!j?.result && (j.asked !== wished || c.printer !== state!.printer); };
  const state_ = (k: string) => { const j = cutJobs.get(k); return !j ? false : j.error || old(k) ? icon("alert", 15) : j.result ? icon("check", 15) : icon("loader", 15); };
  const said_ = (k: string) => { const j = cutJobs.get(k); return !j ? "" : j.error ? "Failed to slice" : j.result ? `${old(k) ? "Changed since slicing" : "Sliced"}: ${time(j.result.seconds)}, ${j.result.grams} g` : "Slicing"; };
  const n = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  // In short
  const kinds = [...new Set(joints.map((j) => j.kind ?? (j.dowels ? "dowels" : "none")))], held = joints.every((j) => j.hold) && joints.length > 0, weak = joints.filter((j) => j.hold === "weak").length, strong = joints.filter((j) => j.hold === "strong").length, tall = c.pieces.filter((p) => p.supports).length;
  const tile = (what: string, value: string, more: string, look = "") => el("div", { className: look }, el("dt", { textContent: what }), el("dd", { textContent: value }), el("dd", { className: "quiet", textContent: more }));
  const out: HTMLElement[] = [el("h2", { textContent: "Cut into pieces" }), el("dl", { className: "sizes short" },
    tile("Pieces", String(c.pieces.length), tall ? `${tall} supported` : "No supports"),
    tile("Joints", String(joints.length), kinds.length === 1 ? jointName(kinds[0]) : "Mixed"),
    held ? tile("Hold", weak ? `${weak} weak` : strong === joints.length ? "Strong" : strong ? "Good" : "Fair", weak ? `${joints.length - weak} hold` : strong === joints.length || !strong ? "All joints" : `${strong} of ${joints.length} strong`, weak ? "over" : "") : tile("Extras", String(extras.reduce((a, x) => a + x.count, 0)), "To print"))];
  const better = c.suggestion?.connector;
  if (weak && better && better !== "auto" && !kinds.includes(better)) out.push(note(`${jointName(better)} may hold better. ${c.suggestion.why}`));
  const wary = gathered(c.warnings);
  if (!spots.some((s) => cutPlate(s) === cutFrom)) out.push(note("The model was turned, scaled or replaced since it was cut. Cut it again for pieces that match."));
  if (c.printer !== state!.printer) out.push(note(`These pieces were cut for the ${c.printer}. Choose that printer, or cut the model again.`));
  else if ([...cutJobs.keys()].some(old)) out.push(note("Settings have changed since these were sliced. Slice them again."));
  if (wary.length) out.push(fold(`wary-${c.id}`, n(wary.length, "thing") + " to watch", wary.map((w) => el("p", { className: "note" }, w.title && el("strong", { textContent: `${w.title}: ` }), w.text)), " wary"));
  if (ready.length >= total && ready.length === cutJobs.size) out.push(el("table", { style: "margin-top:10px" }, ...([["Print time", time(ready.reduce((a, j) => a + j.seconds, 0))], [state!.tech === "resin" ? "Resin" : "Filament", `${ready.reduce((a, j) => a + j.grams, 0).toFixed(1)} g`], ["Your cost", money(ready.reduce((a, j) => a + j.cost.total, 0), ready[0].cost.currency)], ["Quote", money(ready.reduce((a, j) => a + j.cost.quote, 0), ready[0].cost.currency)]] as const).map(([a, b]) => el("tr", {}, el("td", { textContent: a }), el("td", {}, el("strong", { textContent: b }))))));
  // The pieces, a line each
  const list = el("div", { className: "sect list pieces", id: "pieces" }), after = (k: string) => { const j = cutJobs.get(k); return [j?.error && el("p", { className: "wrong" }, icon("alert", 14), el("span", { textContent: j.error })), j?.result && el("span", { className: "quiet", textContent: said_(k) }),
    j?.result && el("div", { className: "two" }, button("Open", "route", () => work("Loading toolpaths…", () => openJob(j.result!)), { "data-idle": "", disabled: !!busy }), button("Download", "download", () => download(j.result!.id), { "data-idle": "", disabled: !!busy }))]; };
  for (const p of c.pieces) {
    const on = chosen === p.id, k = cutKey(p), ties = joints.filter((j) => j.pieces.includes(p.id));
    list.append(el("div", { className: `item entry${on ? " on" : ""}`, id: `piece-${p.id}` },
      el("button", { className: "bare grow wide", id: `piece-${p.id}-go`, "aria-expanded": String(on), onclick: () => choosePiece(p.id) }, dot(PIECE_COLORS[(p.id - 1) % PIECE_COLORS.length]), el("span", { className: "name", textContent: `Piece ${p.id}` }), el("span", { className: "quiet span", textContent: mm(p.size, 0) }),
        p.supports && el("i", { title: "Needs support" }, icon("support", 15)), p.brim && el("i", { title: "Print it with a brim" }, icon("brim", 15)), state_(k) && el("i", { title: said_(k), className: `is-${cutJobs.get(k)!.error ? "bad" : cutJobs.get(k)!.result ? "good" : "busy"}` }, state_(k)), icon("down")),
      on && el("div", { className: "stack more" }, el("span", { className: "quiet", textContent: p.advice.join(" ") }),
        ties.length > 0 && el("dl", {}, ...ties.map((j) => { const to = j.pieces.filter((x) => x !== p.id); return el("div", {}, el("dt", {}, `Joint ${j.id}`, to.length > 0 && ` to piece ${listing(to.map(String))}`, j.hold === "weak" && j.why && el("span", { className: "quiet hint", textContent: j.why })), el("dd", { className: j.hold === "weak" ? "weak" : "", textContent: j.hold ? cap(j.hold) : j.dowels ? n(j.dowels, "dowel") : "Glue only" })); })),
        ...after(k), (!cutJobs.get(k)?.result || old(k)) && button("Slice this one", "layers", () => slicePieces(p.id), { id: "slice-one", disabled: !!busy, "data-idle": "" }))));
  }
  out.push(el("div", { className: "head" }, el("h3", { textContent: "Pieces" }), (tall > 0 || c.pieces.some((p) => p.brim)) && el("span", { className: "line key" }, tall > 0 && el("span", { className: "badge" }, icon("support", 14), "Support"), c.pieces.some((p) => p.brim) && el("span", { className: "badge" }, icon("brim", 14), "Brim"))), list);
  if (extras.length) {
    let file = 0;
    const files = extras.filter((x) => x.file).length;
    // Many pins take more than one plate, and each plate is a job of its own.
    const later = [...cutJobs].filter(([k]) => k[0] === "d" && +k.slice(1) >= files);
    out.push(el("h3", { textContent: "Also needed" }), el("div", { className: "sect list", style: "margin:0" }, ...extras.map((x) => { const k = x.file ? cutKey(undefined, file++) : "", j = cutJobs.get(k); return el("div", { className: "item extra" }, el("div", { className: "line" }, el("strong", { textContent: `${x.count} ×` }), el("span", { className: "grow", textContent: x.name }), j && el("i", { title: said_(k), className: `is-${j.error ? "bad" : j.result ? "good" : "busy"}` }, state_(k))), x.note && el("span", { className: "quiet", textContent: x.note }), ...after(k)); }), ...later.map(([k, j]) => el("div", { className: "item extra" }, el("div", { className: "line" }, el("span", { className: "grow", textContent: j.label }), el("i", { title: said_(k), className: `is-${j.error ? "bad" : j.result ? "good" : "busy"}` }, state_(k))), ...after(k)))));
  }
  if (c.steps?.length) out.push(fold("steps", "Putting it together", [el("ol", { className: "steps" }, ...c.steps.map((t) => el("li", { textContent: t })))]));
  if (!state!.hosted) out.push(fold("files", "Files", [note("One STL for each piece, already turned the way it prints best, and ASSEMBLY.md with the order to join them:"), el("p", { className: "note", style: "overflow-wrap:anywhere", textContent: c.guide.replace(/[\\/]ASSEMBLY.md$/, "") })]));
  out.push(deck(button("Cut differently", "scissors", () => { closeCut(); render(); }, { disabled: !!busy, "data-idle": "" }), button(done.length > 1 ? "Slice all again" : "Slice all pieces", "layers", () => slicePieces(), { id: "slice-all", className: "main", disabled: !!busy, "data-idle": "" })));
  return out;
}
/** From the list or from the plate: a second time lets go of it. */
function choosePiece(id: number) {
  chosen = chosen === id ? undefined : id;
  if (shown !== "pieces") mode("pieces");
  view.focus(chosen);
  if (section !== "Cut") go("Cut"); else render();
  if (chosen) $(`piece-${chosen}`).scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
}
function closeCut() { cut = undefined; view.clearPieces(); if (shown === "pieces") mode(mesh ? "model" : "paths"); modes(); }
/** What every piece is asked for, from what is set now. */
const pieceWish = () => ({ process: state!.process, filament: rolls[0].preset, ...(state!.tech === "resin" ? {} : { bed_type: bed, nozzle_material: tip().material, ...(tip().highFlow ? { high_flow: true } : {}) }), overrides: { ...changed("process"), ...changed("filament", 0) } });
// Putting an object together
/** The object of the open parts while it is put together or taken apart, how far it is, and which way it goes: 1 together, -1 apart, 0 held. */
let joint: { a: Assembly; at: number; way: 1 | -1 | 0; /** as it was last left */ whole: boolean; frame: number } | undefined;
const stem = (path: string) => path.replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
const joinable = () => batch && mesh && !cut ? stepsFor(batch.parts.map((p) => stem(p.path))) : undefined;
/** Every part as it lies: on this plate, and on the others beside it. */
function lyingParts(): Lying[] {
  const b = batch!, [w, d] = state!.room, one = (path: string) => { const m = meshes.get(path)!; return { file: stem(path), min: m.min, size: m.size }; };
  const here = standing.filter((s) => !items[s.item].solids[1]).map((s) => { const at = spotsOf(s.item)[s.spot]; return { path: pathOf(s.item), item: { solids: items[s.item].solids, spots: [{ rotate: at.rotate, scale: at.scale / 100, at: s.at }] } }; });
  const beside = [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, -1], [1, -1], [-1, -1]], others = b.plates.flatMap((l, i) => i === b.at ? [] : [l]).flatMap((l, k) => {
    const all = l.flatMap((x) => Array.from({ length: x.n }, () => x.path)), sizes = all.map((p) => view.measure([{ path: p, offset: [0, 0, 0] }], lieOf(p), 1).size), found = rows(sizes.map((s, i) => ({ i, w: s[0], d: s[1] })), w, d, GAP) ?? sizes.map((_, i) => ({ i, x: 0, y: 0 })), [x, y] = beside[k % 8], out = 1 + Math.floor(k / 8);
    return found.map((f) => { const path = all[f.i], c = coloursIn(path), look = dressed.get(path), own = c[0] || rolls[0].color, m = meshes.get(path)!;
      return { path, item: { solids: [{ path, offset: [0, 0, 0], colors: m.counts.map((_, i) => c.length > 1 && look?.solids ? c[look.solids[i]] ?? own : own), bands: c.length > 1 && look?.from ? [{ from: 0, color: own }, ...look.from.map((from, i) => ({ from, color: c[i + 1] }))] : [] }], spots: [{ rotate: lieOf(path), scale: 1, at: [f.x + x * out * (w + 40), f.y + y * out * (d + 40)] }] } }; });
  });
  const all = [...here.map((x) => ({ ...x, here: true })), ...others.map((x) => ({ ...x, here: false }))], groups = view.likeness(all.map((x) => x.item));
  return all.map((x, i) => ({ ...one(x.path), group: groups[i], here: x.here }));
}
function joinButton() {
  const on = !!state && !slicing && !cutting && !coming && !!joinable(), whole = !!joint && (joint.way ? joint.way > 0 : joint.whole);
  $("join").hidden = !on; $("built").hidden = !joint;
  if (on) $("join").replaceChildren(el("button", { id: "join-go", title: whole ? "Take it apart and lay the parts back on the plate" : "Watch the parts go together", onclick: () => join(whole ? -1 : 1) }, solid(whole ? "apart" : "together"), whole ? "Take apart" : "Assemble"));
}
function putAway() { if (!joint) return; cancelAnimationFrame(joint.frame); const { a } = joint; joint = undefined; if (view.visited(a.group)) view.visit(); a.gone(); view.forget(a.group); joinButton(); added(); }
/** Puts the object together, or takes it apart. Pressed again on the way, it turns round. */
function join(way: 1 | -1) {
  const steps = joinable(); if (!steps) return;
  if (shown !== "model") mode("model");
  if (sim.leave()) render();
  if (!joint) { const a = new Assembly(lyingParts(), steps, view.middle); joint = { a, at: a.start, way, whole: false, frame: 0 }; held = false; hold(); view.additions(false); view.overhangs(undefined); }
  else if (joint.way && joint.way !== way) joint.a.turnRound();
  const j = joint, { a } = j; cancelAnimationFrame(j.frame); j.way = way; joinButton();
  view.visit(a.group, a.all);
  let last = performance.now();
  const step = (now: number) => {
    if (joint !== j) return;
    if (!view.visited(a.group)) return putAway(); // something else is shown now
    j.at = calm() ? way > 0 ? a.total : 0 : Math.min(a.total, Math.max(0, j.at + way * Math.min(0.05, (now - last) / 1000) * (way < 0 ? 1.25 : 1))); last = now;
    a.show(j.at, way < 0); built(); view.draw();
    if (way > 0 ? j.at < a.total : j.at > 0) { j.frame = requestAnimationFrame(step); return; }
    j.way = 0; j.whole = way > 0;
    if (way > 0) { view.visit(a.group, a.done); joinButton(); } else { putAway(); hold(); }
  };
  j.frame = requestAnimationFrame(step);
}
const built = () => { if (joint) $<HTMLInputElement>("b-range").value = String(Math.round((joint.at - joint.a.start) / (joint.a.total - joint.a.start) * 1000)); };

/** Slices one piece, or all of them and what holds them together. */
const slicePieces = (only?: number) => work(only ? `Slicing piece ${only}…` : "Slicing every piece…", async (progress) => {
  const c = cut!, wanted = pieceWish(), asked = JSON.stringify(wanted);
  if (c.printer !== state!.printer) throw new Error(`These pieces were cut for the ${c.printer}. Choose that printer, or cut the model again.`);
  const { jobs } = await call<{ jobs: { label: string; piece?: number; id: string }[] }>("panel_slice_pieces", { id: c.id, ...(only ? { pieces: [only] } : {}), ...wanted });
  let extra = 0;
  const keys = jobs.map((j) => j.piece ? `p${j.piece}` : `d${extra++}`);
  if (!only) cutJobs = new Map();
  jobs.forEach((j, i) => cutJobs.set(keys[i], { id: j.id, label: j.label, asked }));
  if (section === "Cut") render();
  let n = 0;
  for (const [i, j] of jobs.entries()) {
    if (jobs.length > 1) progress(`Slicing ${j.label.toLowerCase()} (${++n} of ${jobs.length})…`);
    const entry = cutJobs.get(keys[i])!;
    try { entry.result = await finish(j.id); } catch (e) { entry.error = (e as Error).message; }
    if (cut !== c) return;
    if (section === "Cut") render();
  }
  const failed = keys.map((k) => cutJobs.get(k)!).filter((j) => j.error);
  if (failed.length && !only) throw new Error(`${failed.length} of ${jobs.length} didn't slice. ${failed[0].error}`);
});

function costTab(): HTMLElement[] {
  const c = state!.costs, out: HTMLElement[] = [el("h2", { textContent: "Cost and quote" })], preset = rolls[active].preset ?? state!.filament, npr = inRupees(), usd = c.currency === "USD";
  const n = (v: number) => money(v, job!.cost.currency, "sum");
  if (job && !stale) {
    const k = job.cost;
    const rows: [string, number][] = k.lines ?? [["Filament", k.material], ["Electricity", k.electricity], ["Machine time", k.machine], ["Failed prints", k.failures], ["Labour", k.labour]];
    const most = Math.max(...rows.map(([, b]) => b), 1e-9), total = k.total || 1, share = (v: number) => { const p = v / total * 100; return p > 0 && p < 1 ? "under 1%" : `${Math.round(p)}%`; };
    const sum = (name: string, v: number, about: string, on = false) => el("div", { className: on ? "on" : "" }, el("span", { className: "quiet", textContent: name }), el("strong", { textContent: n(v) }), el("span", { className: "quiet", textContent: about }));
    out.push(el("div", { className: "line" }, el("h3", { className: "grow", textContent: "This print" }), small("How the price is worked out", "info", formulaDialog)),
      el("div", { className: "sect" }, el("div", { className: "sums" }, sum("Your cost", k.total, "Before profit"), sum("Quote", k.quote, job.copies > 1 ? `${n(k.quotePerPart)} per part` : `${n(k.quote - k.total)} profit`, true)),
        el("dl", { className: "shares" }, ...rows.filter(([, b]) => b > 0).map(([a, b]) => el("div", {}, el("dt", {}, el("span", { textContent: a }), el("span", { className: "quiet", textContent: share(b) })), el("dd", { textContent: n(b) }), el("i", { className: "gauge", style: `--at:${b / most * 100}%` }))))),
      note(k.assumptions.join(". ").replace(/([\d.]+) USD/g, (_, v) => money(+v, "USD", "unit")) + "."));
  } else out.push(el("div", { className: "sect" }, el("div", { className: "file pad" }, el("i", { className: "tile" }, icon("coins", 20)), el("div", { className: "grow" }, el("strong", { textContent: job ? "The part has changed" : "Not sliced yet" }), el("span", { className: "quiet", textContent: job ? "Slice again to see its cost and quote." : "Slice the part to see its cost and quote." })))));
  // Prices are typed in the currency on show. One that wasn't touched is saved exactly as it was.
  const shownAs = (v: number) => String(npr ? Math.round(v * perDollar() * 100) / 100 : Math.round(v * 1e4) / 1e4);
  const typed = (i: HTMLInputElement, was: number | undefined) => was !== undefined && i.value === shownAs(was) ? undefined : +i.value || 0;
  // Every filament in the print has its own price. One typed for a product counts on every printer.
  const price0 = (preset: string) => c.filamentPerKg[preset] ?? Object.entries(c.filamentPerKg).find(([k]) => product(k) === product(preset))?.[1];
  const kilos = [...new Map(state!.rolls.map((r) => [product(r.preset), r])).values()].map((r) => ({ preset: r.preset, was: price0(r.preset), from: r.price.from, own: r.price.own, input: el("input", { type: "number", min: "0", step: "any", value: price0(r.preset) === undefined ? "" : shownAs(price0(r.preset)!), placeholder: String(+(+shownAs(r.price.perKg)).toFixed(+shownAs(r.price.perKg) < 100 ? 2 : 0)) }) }));
  const own = el("input", { type: "number", min: "0", max: "100000", step: "any", value: c.nprPerUsd ? String(c.nprPerUsd) : "", placeholder: rate ? String(rate.nprPerUsd) : "" });
  const resin = state!.tech === "resin", PRICES = ["electricityPerKwh", "machinePerHour", "labourPerHour", "alcoholPerLitre", "disposablesPerPrint", "filmPrice", "screenPrice", "resinMachinePerHour", "minimumQuote"];
  const currency = el("input", { value: c.currency, maxLength: 8 });
  const fields: [keyof CostConfig, string][] = [["electricityPerKwh", "Electricity per kWh"], ...(resin ? [["resinWatts", "Average power (W)"], ["resinMachinePerHour", "Machine per hour"], ["alcoholPerLitre", "Alcohol per litre"], ["disposablesPerPrint", "Gloves and towels"], ["filmPrice", "Release film"], ["screenPrice", "New screen"]] : [["averageWatts", "Average power (W)"], ["machinePerHour", "Machine per hour"]]) as [keyof CostConfig, string][], ["labourPerHour", "Labour per hour"], ["labourMinutes", "Labour minutes per job"], ["wastePercent", "Wasted material (%)"], ["failurePercent", "Failed prints (%)"], ["markupPercent", "Profit on quotes (%)"], ["minimumQuote", "Lowest quote"]];
  const MOST: Partial<Record<keyof CostConfig, string>> = { averageWatts: "5000", resinWatts: "5000", failurePercent: "90", wastePercent: "300" };
  const inputs = fields.map(([k]) => el("input", { type: "number", min: "0", max: MOST[k] ?? "", step: "any", value: c[k] === undefined ? "" : PRICES.includes(k) ? shownAs(c[k] as number) : String(c[k]), placeholder: k in (state!.usual ?? {}) ? PRICES.includes(k) ? shownAs(state!.usual![k]!) : String(state!.usual![k]) : "" }));
  const coin = npr ? "NRs" : usd ? "$" : c.currency, title = (k: keyof CostConfig) => fields.find(([f]) => f === k)![1];
  // Each field says what it is for screen readers in full; on show, its unit sits inside it.
  const put = (label: string, input: HTMLInputElement, u: string, hint?: string, name = label) => { input.setAttribute("aria-label", name); const box = unit(u, input); box.style.setProperty("--room", `${14 + u.length * 8}px`); return row(label, box, hint); };
  const price = (k: keyof CostConfig, label: string, u = coin, hint?: string) => fields.some(([f]) => f === k) && put(label, inputs[fields.findIndex(([f]) => f === k)], u, hint, title(k));
  const card = (name: string, ...rows: (HTMLElement | false)[]) => { const id = `cost-${name}`, box = el("details", { className: "sect fitted prices", open: folded.get(id) ?? true }, el("summary", {}, el("h3", { textContent: name }), icon("down")), ...rows); box.ontoggle = () => folded.set(id, box.open); return box; };
  currency.setAttribute("aria-label", "Currency");
  out.push(el("h3", { textContent: npr ? "Your prices, in NRs" : usd ? "Your prices, in USD" : "Your prices" }),
    card(resin ? "Resin and washing" : "Filament", ...kilos.map((k) => put(product(k.preset), k.input, `${coin}/kg`, k.was !== undefined ? "Your price" : k.from === "maker" ? "Maker's price" : k.from === "shop" ? "Shop price" : k.own ? "Slicer's figure" : "Usual for its kind", `${product(k.preset)}, per kg`)), price("wastePercent", "Wastage", "%", resin ? "Vat, plate and wash" : "Spool ends, trimmings"), price("alcoholPerLitre", "Alcohol", coin, "Per litre"), price("disposablesPerPrint", "Gloves and towels", coin, "Per print")),
    card("Machine and power", price("electricityPerKwh", "Electricity", coin, "Per kWh"), price("averageWatts", "Average power", "W", c.averageWatts === undefined ? "For this printer" : "Yours, for every printer"), price("resinWatts", "Average power", "W"), price("machinePerHour", "Machine wear", coin, "Per hour of printing"), price("resinMachinePerHour", "Machine wear", coin, "Per hour of printing"), price("filmPrice", "Release film", coin, "For a new one"), price("screenPrice", "New screen", coin, "When this one wears out")),
    card("Your time", price("labourPerHour", "Your rate", coin, "Per hour"), price("labourMinutes", "Time per job", "min", "Setup and cleanup")),
    card("Safety and profit", price("failurePercent", "Failed prints", "%", c.failurePercent === undefined ? `Usual for ${state!.rolls[0].type}` : "Of every 100 prints"), price("markupPercent", "Profit", "%", `${Math.round(c.markupPercent / (100 + c.markupPercent) * 100)}% of the price you ask`), price("minimumQuote", "Lowest price", coin, "For small jobs")),
    card("Currency", npr ? put("Rate", own, "NRs", c.nprPerUsd ? "Yours. Clear for the latest" : `${rate!.source}, ${rate!.date}`, "NRs per dollar") : row("Currency", currency, "As a code, such as USD")),
    el("div", { className: "stack" },
    button("Save prices", "check", () => sound([...kilos.map((k) => k.input), own, ...inputs]) && work("Saving…", async () => {
      const a: Record<string, unknown> = { currency: npr ? "NPR" : currency.value.trim() || "USD", ...Object.fromEntries(fields.map(([k], i) => [k, inputs[i].value === "" ? null : PRICES.includes(k) ? typed(inputs[i], c[k] as number) : +inputs[i].value || 0])) };
      if (npr) a.nprPerUsd = +own.value || 0;
      a.filamentPerKg = Object.fromEntries(kilos.flatMap((k) => [...Object.keys(c.filamentPerKg).filter((p) => product(p) === product(k.preset) && (k.input.value === "" || typed(k.input, k.was) !== undefined)).map((p) => [p, null]), ...(k.input.value === "" || typed(k.input, k.was) === undefined ? [] : [[k.preset, typed(k.input, k.was)]])]));
      state!.costs = (await call<{ costs: CostConfig }>("panel_costs", a)).costs;
      change();
      say(job ? "Saved. Slice again to update the cost." : "Saved.");
    }), { className: "main wide" })));
  return out;
}

const LINKS: Record<Way, string> = { prusalink: "PrusaLink", "bambu-connect": "Bambu Connect app", "bambu-lan": "LAN Developer Mode (experimental)", moonraker: "Moonraker", octoprint: "OctoPrint", sdcp: "Resin printer network (SDCP)" };
const cap = (a: string) => a[0].toUpperCase() + a.slice(1);
const slotName = (n: Loaded["slot"]) => n === "external" ? "External spool" : n >= 128 ? `AMS HT ${n - 127}` : `AMS ${"ABCD"[n >> 2]}, slot ${n % 4 + 1}`;
/** Resin printers need two more programs, and aren't listed until both are there. */
const resinSetup = (): HTMLElement[] => state!.resinReady ? [] : [el("h3", { textContent: "Resin printers" }), el("div", { className: "sect", style: "margin:0" },
  ...([["PrusaSlicer", "Slices for resin", "https://www.prusa3d.com/prusaslicer/"], ["UVtools", "Writes the printer's own file", "https://github.com/sn4k3/UVtools/releases"]] as const).map(([name, does, url]) => el("div", { className: "file pad" }, el("span", { className: "grow" }, el("strong", { textContent: name }), el("span", { className: "quiet", textContent: does })), button("Get", "download", () => void app.openLink({ url }).then((r) => { if (r.isError) throw 0; }).catch(() => say(`Get ${name} from ${url}`)), { "aria-label": `Get ${name}` })))),
  note("Both are free. Anycubic, Elegoo, Creality and others then appear in the lists above."),
  button("Check again", "reset", async () => { await pickPreset(); say(state!.resinReady ? "Resin printers are ready. Pick one above." : "Not found yet. Finish both installs, then check again."); }, { className: "wide" })];
function printersTab(): HTMLElement[] {
  return [...reachable(), ...resinSetup(), ...(state!.hosted || state!.printers.length ? [] : [printerLog()])];
}
const steps = (...all: string[]) => el("ol", { className: "steps" }, ...all.map((t) => el("li", { textContent: t })));
/** Where each way of sending finds what it asks for. Bambu Lab: wiki.bambulab.com, "Enable Developer Mode". Prusa: help.prusa3d.com, "Network connection". */
const FIND = {
  prusalink: ["On the printer, open Settings, Network, PrusaLink.", "Copy the address, user name and password from there."],
  "bambu-lan": ["On the printer, open the network settings and turn on LAN Only Mode.", "Scroll down in the same menu and turn on Developer Mode.", "Copy the address and access code from there, and the serial number from the printer's device information."],
  moonraker: ["Your printer needs Klipper with Moonraker. On a Kobra 3 or S1 that means the community add-on Rinkhals. Anycubic's own firmware only talks to Anycubic's apps.", "Copy the address you use for Mainsail or Fluidd."],
  octoprint: ["In OctoPrint, open Settings, Application Keys, and make a key for SliceBridge.", "Copy the key, and the address you open OctoPrint with."],
  sdcp: ["Connect the printer to the same Wi-Fi as this computer.", "Find its address on the printer's network screen."],
};
/** "Bambu Lab P1S 0.4 nozzle" as its owner would call it. */
const nickname = (preset: string) => preset.replace(/ ?\d\.\d+ nozzle.*$/, "").replace(/^(Bambu Lab|Original Prusa|Prusa) /, "");
function reachable(): HTMLElement[] {
  const s = state!, out: HTMLElement[] = [el("h2", { textContent: "Printers" })];
  for (const p of s.printers) {
    const live = el("div", { className: "live" }), byApp = p.connection === "bambu-connect";
    const show = () => work(`Asking ${p.id}…`, async () => {
      const t = (await call<{ status: Status }>("panel_status", { id: p.id })).status;
      const deg = (a?: number, b?: number) => a === undefined ? "–" : `${Math.round(a)}${b ? ` of ${Math.round(b)}` : ""} °C`;
      live.replaceChildren(el("strong", { textContent: [cap(t.state), t.secondsLeft && !t.ready ? `${time(t.secondsLeft)} left` : ""].filter(Boolean).join(", ") }), ...(t.problem ? [warn(t.problem)] : []), ...(t.progress !== undefined && !t.ready ? [el("progress", { max: 100, value: t.progress, "aria-label": "Progress" })] : []),
        ...(t.layers && !t.ready ? [el("span", { className: "quiet", textContent: `Layer ${t.layer} of ${t.layers}` })] : []), ...(t.nozzle === undefined ? [] : [el("span", { className: "quiet", textContent: `Nozzle ${deg(t.nozzle, t.nozzleTarget)}, plate ${deg(t.bed, t.bedTarget)}${t.nozzleDiameter ? `, ${t.nozzleDiameter} mm nozzle` : ""}` })]),
        ...(t.loaded ?? []).filter((x) => x.material).map((x) => el("span", { className: "line quiet" }, dot(x.color ?? "transparent"), `${slotName(x.slot)}: ${x.material}`)));
    });
    const control = (action: string) => ask(`${cap(action)} the print on ${p.id}?`, action === "stop" ? ["A stopped print can't be continued."] : action === "resume" ? ["The printer will start moving."] : [], [], cap(action), action === "pause" ? "pause" : action === "stop" ? "stop" : "play", () => work("Sending…", async () => { say((await call<{ message: string }>("panel_control", { id: p.id, action })).message); }));
    out.push(el("div", { className: "sect" }, el("div", { className: "file pad" }, el("i", { className: "tile" }, icon("printer", 20)), el("div", { className: "grow" }, el("strong", { className: "name", style: "display:block", textContent: p.id, title: p.id }), el("span", { className: "quiet", textContent: p.preset.replace(/^Original /, "") })),
        small(`Remove ${p.id}`, "trash", () => ask(`Remove ${p.id}?`, ["Its saved password or access code is deleted."], [], "Remove", "trash", () => work("Removing…", async () => { s.printers = (await call<{ printers: Printer[] }>("panel_remove_printer", { id: p.id })).printers; render(); })))),
      el("span", { className: "quiet via", textContent: byApp ? "Prints open in the Bambu Connect app" : `${LINKS[p.connection]}, ${p.host}` }), live,
      !byApp && el("div", { className: "controls" }, button("Status", "info", show), button("Pause", "pause", () => control("pause")), button("Resume", "play", () => control("resume")), button("Stop", "stop", () => control("stop")))));
  }
  if (!s.printers.length) out.push(note("None yet. Add yours to send prints from here."));
  if (s.printers.length) out.push(printerLog(), el("h3", { textContent: "More printers" }));
  return [...out, ...finding(), ...(s.ways.length ? [adding()] : onStick())];
}
/** For printers that take their file on a stick. */
function onStick(): HTMLElement[] {
  const s = state!;
  return [el("h3", { textContent: `Printing on ${nickname(s.printer)}` }), steps("Slice the part.", s.screen ? `Press Download to save the .${s.screen.format} file.` : "Press Download to save the file.", "Copy it to the printer's USB stick or memory card.", "Start the print on the printer."),
    note(`This model can't be sent to over Wi-Fi from here. ${s.tech === "resin" ? "Elegoo resin printers that take .goo or .ctb files can." : ""}`)];
}
type Near = Found & { preset?: string; added?: string };
let near: Near[] | undefined, sendBy: Way | undefined, picked: Near | undefined;
const kind = (f: Near) => f.model ?? { "bambu-lan": "Bambu Lab printer", "bambu-connect": "Bambu Lab printer", sdcp: "Resin printer", prusalink: "Prusa printer", octoprint: "OctoPrint", moonraker: "Klipper printer" }[f.connection];
function finding(): HTMLElement[] {
  const s = state!, look = button(near ? "Look again" : "Find printers on my Wi-Fi", "wifi", () => work("Looking for printers, about 7 seconds…", async () => { near = (await call<{ found: Near[] }>("panel_find", {})).found; render(); }), { className: near?.length ? "wide" : "main wide" });
  look.dataset.idle = "";
  const use = async (f: Near) => {
    if (f.preset ? bare(f.preset) !== bare(s.printer) : !s.ways.includes(f.connection)) {
      if (!f.preset) return say(`Pick the model of ${f.name} in the bar above, then press Set up again.`);
      await pickPreset({ printer: f.preset });
    }
    picked = f; sendBy = f.connection; folded.set("add-printer", true); render();
    $("add-printer").scrollIntoView({ block: "nearest" });
    $("add-printer").querySelector<HTMLInputElement>("input[type=password]")?.focus();
  };
  return [el("div", { className: "stack" }, look), ...(near?.length ? [el("div", { className: "sect" }, ...near.map((f) => el("div", { className: "file pad" }, el("i", { className: "tile" }, icon("printer", 20)), el("div", { className: "grow" }, el("strong", { className: "name", style: "display:block", textContent: f.name, title: f.name }), el("span", { className: "quiet", textContent: `${kind(f)}, ${f.host}` })),
    f.added || s.printers.some((p) => p.serial ? p.serial === f.serial : p.host === f.host) ? el("span", { className: "line quiet" }, icon("check"), "Added") : button("Set up", "plus", () => void use(f), { "aria-label": `Set up ${f.name}` }))))] : near ? [note("No printer answered. Check that it is on, on the same Wi-Fi as this computer, and that no firewall blocks this app. You can also type its address below.")] : [])];
}
const WAYS: Record<Way, [IconName, string, string]> = {
  "bambu-connect": ["open", "Bambu Connect", "Opens prints in Bambu's app on this computer. Nothing to set up."],
  "bambu-lan": ["wifi", "Direct, experimental", "Sends, starts and watches prints from here. Needs Developer Mode."],
  prusalink: ["wifi", "PrusaLink", "Built into the printer. Sends, starts and watches prints from here."],
  octoprint: ["route", "OctoPrint", "For a printer with OctoPrint on a computer beside it."],
  moonraker: ["wifi", "Klipper", "For a printer with Moonraker, Mainsail or Fluidd."],
  sdcp: ["wifi", "Over Wi-Fi", "Sends, starts and watches prints from here."],
};
/** What is typed for a new printer, as a slice that finishes meanwhile draws the tab again. */
let typing = { of: "", values: new Map<string, string>() };
/** Asks only for what the picked way of sending needs. */
function adding(): HTMLElement {
  const s = state!, by = sendBy && s.ways.includes(sendBy) ? sendBy : s.ways[0], local = by !== "bambu-connect", f = picked?.connection === by && (!picked.preset || bare(picked.preset) === bare(s.printer)) ? picked : undefined;
  const base = (f?.name ?? nickname(s.printer)).replace(/[^\w -]+/g, " ").trim().slice(0, 36);
  let name = base;
  for (let n = 2; s.printers.some((p) => p.id === name); n++) name = `${base} ${n}`;
  const text = (label: string, props: Record<string, unknown> = {}) => el("input", { autocomplete: "off", spellcheck: false, "aria-label": label, ...props });
  const secretName = { prusalink: "PrusaLink password", "bambu-lan": "Access code", octoprint: "API key", moonraker: "API key", sdcp: "", "bambu-connect": "" }[by];
  const id = text("Name", { value: name, maxLength: 40 }), host = text("Address", { placeholder: "192.168.1.20", value: f?.host ?? "" }), user = text("User name", { value: "maker" }), secret = text(secretName, { type: "password" }), serial = text("Serial number", { value: by === "bambu-lan" ? f?.serial ?? "" : "" }), watts = el("input", { type: "number", min: "0", placeholder: String(Math.round(s.usual?.averageWatts ?? s.costs.averageWatts ?? 0)), "aria-label": "Average power (W)" });
  const of = [s.printer, by, f?.host].join();
  if (typing.of !== of) typing = { of, values: new Map() };
  for (const i of [id, host, user, secret, serial, watts]) { const k = i.getAttribute("aria-label")!; i.id = `new-${k.toLowerCase().replace(/\W+/g, "-")}`; i.value = typing.values.get(k) ?? i.value; i.oninput = () => typing.values.set(k, i.value); }
  const way = (v: Way) => el("div", { className: `look${by === v ? " on" : ""}` }, el("button", { id: `by-${v}`, "aria-pressed": String(by === v), onclick: () => { sendBy = v; render(); } }, el("i", { className: "tile" }, icon(WAYS[v][0], 20)), el("span", {}, el("strong", { textContent: WAYS[v][1] }), WAYS[v][2]), by === v && el("span", { className: "tick" }, icon("check", 14))));
  const fields = local ? [row("Address", host), by === "prusalink" && row("User name", user), secretName && row(by === "prusalink" ? "Password" : secretName, secret, by === "moonraker" ? "Only if yours asks for one" : undefined), by === "bambu-lan" && row("Serial number", serial)].filter((x) => !!x) as HTMLElement[] : [];
  const box = el("details", { id: "add-printer", className: "sect", open: folded.get("add-printer") ?? !s.printers.length }, el("summary", {}, el("h3", { textContent: s.printers.length ? "Add another printer" : "Add a printer" }), icon("down")), el("div", { className: "form" },
    el("div", { className: "file" }, el("i", { className: "tile" }, icon("printer", 20)), el("div", { className: "grow" }, el("strong", { textContent: s.printer.replace(/^Original /, "") }), el("span", { className: "quiet", textContent: "Not yours? Pick it in the bar above." }))),
    s.brandNews && note(s.brandNews),
    s.ways.length > 1 && el("div", { className: "looks", style: "margin:0", role: "group", "aria-label": "Connection" }, ...s.ways.map(way)),
    // A resin printer that was found needs nothing more.
    local && !(f && by === "sdcp") && el("div", {}, el("strong", { textContent: by === "octoprint" ? "In OctoPrint" : "On the printer" }), steps(...(by === "moonraker" && s.wayNote ? ["Your printer needs Klipper with Moonraker.", s.wayNote] : FIND[by]))),
    by === "bambu-lan" && warn("Developer Mode turns off Bambu's cloud and lets anyone on your network with the access code control the printer. Bambu Lab doesn't support it."),
    by === "sdcp" && note("These printers have no password, so anyone on your Wi-Fi can use them."),
    el("div", { className: "fields" }, row("Name", id), ...fields, row("Average power", unit("W", watts), "Optional, for the cost")),
    button("Add printer", "plus", () => work(local ? "Connecting to the printer…" : "Adding the printer…", async () => {
      const at = host.value.trim();
      s.printers = (await call<{ printers: Printer[] }>("panel_save_printer", { id: id.value.trim(), preset: s.printer, connection: by, ...(local ? { host: at, ...(secret.value ? { secret: secret.value } : {}) } : {}), ...(by === "prusalink" ? { username: user.value.trim() } : {}), ...(by === "bambu-lan" ? { serial: serial.value.trim() } : by === "sdcp" && f?.host === at ? { serial: f.serial } : {}), ...(watts.value ? { averageWatts: +watts.value } : {}) })).printers;
      if (f && f.host === at) f.added = id.value.trim();
      picked = undefined; typing.values.clear(); folded.delete("add-printer"); render();
      say(`${id.value.trim()} is added.`);
    }), { className: "main wide" })));
  box.ontoggle = () => folded.set("add-printer", box.open);
  return box;
}

// Everything done on the printers, newest first
let entries: Entry[] = [], logTimer: ReturnType<typeof setInterval> | undefined;
function printerLog(): HTMLElement {
  const list = el("div", { className: "log", tabIndex: 0, role: "log", "aria-label": "Printer log", "aria-live": "off" }), tools = el("div", { className: "controls three" }), clock = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }), day = (d: Date) => d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  const words = () => entries.map((e) => `${e.at}  ${e.ok ? "OK    " : "ERROR "}  ${e.printer}  ${e.what}${e.detail ? `: ${e.detail}` : ""}${e.ms === undefined ? "" : ` (${(e.ms / 1000).toFixed(1)} s)`}`).join("\n");
  const show = () => {
    let was = "";
    list.replaceChildren(...entries.length ? entries.toReversed().flatMap((e) => {
      const d = new Date(e.at), head = day(d) === was ? [] : [el("h4", { textContent: was = day(d) })];
      return [...head, el("div", { className: `entry-log${e.ok ? "" : " bad"}` }, icon(e.ok ? "check" : "alert"), el("div", { className: "grow" }, el("div", { className: "line" }, el("strong", { className: "grow", textContent: e.what }), el("time", { dateTime: e.at, textContent: clock(d) })), el("span", { className: "quiet", textContent: [e.printer, e.ms !== undefined && e.ms > 1000 ? `${(e.ms / 1000).toFixed(1)} s` : ""].filter(Boolean).join(", ") }), e.detail && el("span", { className: "quiet detail", textContent: e.detail })))];
    }) : [note("Nothing yet. Everything sent to a printer, and what it answers, is written here.")]);
    tools.hidden = !entries.length;
  };
  const load = () => call<{ log: Entry[] }>("panel_log", {}).then(({ log }) => { if (log.length !== entries.length || log.at(-1)?.at !== entries.at(-1)?.at) { entries = log; show(); } }).catch(() => {});
  tools.append(button("Copy", "copy", () => void navigator.clipboard.writeText(words()).then(() => say("Copied."), () => say("This app doesn't allow copying. Use Save.", "bad"))), button("Save", "download", () => save(new Blob([words()], { type: "text/plain" }), "printer-log.txt")),
    button("Clear", "trash", () => ask("Clear the printer log?", ["Every line is deleted from this computer. This can't be undone."], [], "Clear", "trash", () => work("Clearing…", async () => { entries = (await call<{ log: Entry[] }>("panel_log", { clear: true })).log; show(); }))));
  show(); void load();
  clearInterval(logTimer);
  logTimer = setInterval(() => { if (!list.isConnected) return clearInterval(logTimer); if (!document.hidden) void load(); }, 4000);
  return el("div", {}, el("h3", { textContent: "Printer log" }), el("div", { className: "sect" }, list, tools));
}

/** A dialog whose action stays off until every box is ticked. */
function ask(title: string, lines: (string | HTMLElement)[], checks: string[], action: string, i: IconName, go: () => void, ready: () => boolean = () => true) {
  const d = $<HTMLDialogElement>("ask");
  const ok = button(action, i, () => { d.close(); go(); }, { className: "main" });
  const boxes = checks.map(() => el("input", { type: "checkbox", onchange: () => update() }));
  const update = () => { ok.disabled = !boxes.every((b) => b.checked) || !ready(); };
  d.replaceChildren(el("h2", { textContent: title }), ...lines.map((l) => typeof l === "string" ? note(l) : l), ...checks.map((c, k) => el("label", { className: "check" }, boxes[k], c)), el("div", { className: "end" }, el("button", { textContent: "Cancel", onclick: () => d.close() }), ok));
  update();
  d.showModal();
  return update;
}

function save(what: Blob, name: string) {
  const url = URL.createObjectURL(what), a = el("a", { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
const download = (id = job!.id) => work("Preparing the file…", async () => {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let name = "", from: number | null = 0;
  while (from !== null) { const r: { name: string; data: string; next: number | null } = await call("panel_file", { job_id: id, from }); name = r.name; parts.push(bytes(r.data)); from = r.next; }
  save(new Blob(parts), name);
});

/** How the cost and the quote were worked out, with this print's own numbers. */
function formulaDialog() {
  const k = job!.cost, u = k.used, m = (v: number) => money(v, k.currency, "sum"), each = (v: number) => money(v, k.currency, "unit"), hours = `${u.hours.toFixed(2)} h`, w = u.resin;
  const line = Object.fromEntries(k.lines ?? []), gone = "Washing and gloves" in line, making = u.making ?? (k.lines ? k.lines.slice(0, -2).reduce((a, [, v]) => a + v, 0) : k.material + k.electricity + k.machine), whole = (n: number) => n.toLocaleString("en-US");
  const rows: [string, string, number, boolean?][] = [
    ...u.filaments.map((f): [string, string, number] => [u.filaments.length > 1 ? product(f.preset) : gone ? "Resin" : "Filament", `${f.grams.toFixed(1)} g × ${each(f.perKg)} per kg`, f.grams / 1000 * f.perKg]),
    ...(k.waste === undefined ? [] : [["Wastage", `${u.wasteGrams!.toFixed(1)} g more, ${u.wastePercent}% of the print: ${gone ? "left in the vat, on the plate and in the wash" : "spool ends, loading and trimmings"}`, k.waste] as [string, string, number]]),
    ...(gone ? [["Washing and gloves", w ? `${Math.round(w.alcohol)} ml of alcohol × ${each(w.perLitre)} per litre, and ${m(w.disposables)} for gloves and towels` : "Alcohol lost in washing, gloves, towel and filter", line["Washing and gloves"]] as [string, string, number]] : []),
    ["Electricity", `${u.watts} W × ${hours} × ${each(u.electricityPerKwh)} per kWh${w ? ", and the curing lamp" : ""}`, k.electricity],
    ...(gone ? [["Film and screen", w ? `${whole(w.layers)} of the ${whole(w.filmLayers)} layers a ${m(w.film)} film lasts, ${hours} of the ${whole(w.screenHours)} h a ${m(w.screen)} screen does` : "Each layer wears the film, each hour the screen", line["Film and screen"]] as [string, string, number]] : []),
    ["Machine wear and upkeep", `${hours}${gone && !w ? " of the printer's life" : ` × ${each(u.machinePerHour)} per hour`}`, gone ? line["Machine wear"] : k.machine],
    ["Failed prints", k.waste === undefined ? `${m(making)} ÷ (1 − ${u.failurePercent}%) − ${m(making)}` : `About ${u.failurePercent} in 100 prints fail, so ${u.failurePercent}% of the ${m(making)} above`, k.failures],
    ...(k.labour ? [["Labour", `${u.labourMinutes} min × ${each(u.labourPerHour)} per hour`, k.labour] as [string, string, number]] : []),
    ["Your cost", "Everything above", k.total, true],
    ["Profit", u.minimum ? "What your lowest price leaves" : `${u.markupPercent}% of your cost, ${Math.round((k.quote - k.total) / (k.quote || 1) * 100)}% of the quote`, k.quote - k.total],
    ["Quote", u.minimum ? "Your lowest price" : "What to sell it for", k.quote, true],
  ];
  const d = $<HTMLDialogElement>("ask");
  d.replaceChildren(el("h2", { textContent: "How the price is worked out" }),
    el("table", { className: "formula" }, ...rows.map(([a, how, v, sum]) => el("tr", { className: sum ? "sum" : "" }, el("td", {}, a, el("span", { className: "note", textContent: how })), el("td", { textContent: m(v) })))),
    note("Prices start as estimates. Set your own in the Cost tab."),
    el("div", { className: "end" }, el("button", { textContent: "Change prices", onclick: () => { d.close(); go("Cost"); } }), el("button", { className: "main", textContent: "Done", onclick: () => d.close() })));
  d.showModal();
}

const bare = (preset: string) => preset.replace(/\d\.\d+(?= nozzle)/, "");
function printDialog() {
  const j = job!, mine = state!.printers.filter((p) => bare(p.preset) === bare(j.printer));
  if (!mine.length) { go("Printers"); return say(`Add your ${j.printer} here first.`); }
  const slots = el("div", { className: "stack" }), connectApp = mine.every((p) => p.connection === "bambu-connect"), several = j.filaments.filter((f) => f.grams).length > 1, resin = state!.tech === "resin";
  let picked: (number | null)[] | undefined, known = true, turn = 0;
  const printer = () => mine.find((p) => p.id === which.value)!;
  const which = choice(mine.map((p) => [p.id, p.id]), mine[0].id, () => { match(); });
  const upload = button("Upload only", "upload", () => { $<HTMLDialogElement>("ask").close(); work("Uploading…", async () => say((await call<{ message: string }>("panel_send", { job_id: j.id, printer_id: which.value })).message)); }, { hidden: connectApp });
  const update = ask(connectApp ? "Open in Bambu Connect" : "Start this print?", [field("Printer", which), slots, `${time(j.seconds)}, ${j.grams} g of ${j.filaments.length > 1 ? `${j.filaments.length} filaments` : j.filament}. ${j.nozzle} mm ${j.highFlow ? "high flow " : ""}nozzle, ${j.bedType} at ${j.bedTemperature} °C.`, ...j.warnings.map(warn)].map((x) => resin && typeof x === "string" ? `${time(j.seconds)}, ${j.grams} g of ${j.filament}.` : x),
    connectApp ? [] : resin ? ["The build plate is clean and locked in place", "The vat holds enough of this resin", "The lid is on"] : ["The plate is clear, clean and the right type", several ? "These filaments are loaded" : "This filament is loaded"], connectApp ? "Open" : "Start print", connectApp ? "open" : "play",
    () => work("Sending to the printer…", async () => say((await call<{ message: string }>("panel_print", { job_id: j.id, printer_id: which.value, ...(picked ? { ams_slots: picked } : {}) })).message)), () => known);
  $("ask").querySelector(".end")!.prepend(upload);
  const match = async () => {
    const mineNow = ++turn;
    picked = undefined; known = true; slots.replaceChildren();
    if (printer().connection !== "bambu-lan") { if (several) slots.append(note(`Load them in this order: ${j.filaments.map((f, i) => `${i + 1}, ${f.preset} (${f.color})`).join("; ")}.`)); return update(); }
    known = false; update();
    slots.append(el("span", { className: "line quiet" }, icon("loader"), "Asking the printer what is loaded…"));
    let r: { matches: Match[]; loaded: Loaded[] | null };
    try { r = await call("panel_match", { job_id: j.id, printer_id: which.value }); } catch (e) { if (mineNow === turn) slots.replaceChildren(warn((e as Error).message)); return; }
    if (mineNow !== turn) return;
    const loaded = (r.loaded ?? []).filter((x) => x.material), now = new Map(r.matches.map((m) => [m.filament, m.slot]));
    const settle = () => {
      const all = [...now.values()];
      known = all.every((v) => v !== null) && (!several || all.every((v) => typeof v === "number"));
      picked = all.some((v) => typeof v === "number") ? j.filaments.map((_, i) => { const v = now.get(i + 1); return typeof v === "number" ? v : null; }) : undefined;
      update();
    };
    const usable = loaded.length ? loaded : [{ slot: "external", material: "" } as Loaded];
    slots.replaceChildren(...r.matches.flatMap((m) => [el("div", { className: "line" }, dot(m.color), el("span", { className: "grow", textContent: m.preset }), el("div", { style: "width:180px" }, choice([...(m.slot === null ? [["", "Choose a slot"] as [string, string]] : []), ...usable.map((x): [string, string] => [String(x.slot), `${slotName(x.slot)}${x.material ? `: ${x.material}` : ""}`])], String(m.slot ?? ""), (v) => { now.set(m.filament, v === "" ? null : v === "external" ? "external" : +v); settle(); }, { "aria-label": `Slot for filament ${m.filament}` }))), ...(m.note ? [note(`${m.note}.`)] : [])]));
    settle();
  };
  match();
}

// Model and toolpaths
function reset() {
  asSpool.clear();
  spots = [fresh()]; pick = { item: 0, spot: 0 }; held = false; past.length = 0; orient = "keep"; bodyFilaments = []; bands = []; extras = [];
  paint = rolls.length > 1 ? paint : "one";
}
type Part = Mesh & { dress?: Dress; lie?: { rotate: number[] }; volume: number; data: string; next: number | null };
/** Undefined if `on` says it is no longer wanted. */
async function fetchMesh(path: string, on = () => true, preview = false) {
  const chunks: Uint16Array[] = [];
  let r: Part | undefined, from: number | null = 0, dress: Dress | undefined, lie: Part["lie"];
  while (from !== null) {
    r = await call<Part>("panel_mesh", { model: path, from, preview });
    if (!on()) return;
    dress ??= r.dress; lie ??= r.lie;
    chunks.push(new Uint16Array(bytes(r.data).buffer));
    from = r.next;
  }
  return { chunks, r: r!, dress, lie: lie?.rotate };
}

// In a page of its own, the panel has a home with every model. In a chat, the chat is home.
async function models(tool: string, args: Record<string, unknown>) {
  const list = (await call<{ models: Asset[] }>(tool, args)).models;
  called.clear();
  recoloured.clear();
  for (const a of list) { if (a.recoloured) recoloured.add(a.path); called.set(a.path, a.name); const whole = a.set?.whole; if (whole) wholes.set(a.path, whole); }
  if (model) { if (mesh) told(); render(); }
  return list;
}
/** An object being printed: its parts, shared out over plates. What was done on a plate is kept while another is open. */
type Batch = { name: string; parts: Asset[]; /** printed one after the other, each on plates of its own */ sections?: SetPart[]; /** the sections are kept apart */ bySection: boolean; /** the section on each plate */ of: number[]; plates: { path: string; n: number }[][]; at: number; apart: boolean; /** the printer it was shared out for */ made: string; kept: Map<number, { plate: string; rolls: Roll[]; job?: SliceResult; made: string; on: string }> };
let batch: Batch | undefined;
const shape = () => JSON.stringify([state!.tech, state!.room, state!.slots]);
/** The colours a part prints in on this printer. */
const coloursIn = (path: string) => { const d = dressed.get(path); return d && state!.tech === "filament" && d.looks.length <= state!.slots ? d.looks.map((l) => l.color) : [wished.get(path)?.color ?? ""]; };
/** Room for the purge tower, where colours change. */
const TOWER = 45;
function share() {
  const b = batch!, runs = b.bySection && b.sections ? b.sections.map((s) => s.parts) : [b.parts];
  const sizes = new Map(b.parts.map((p) => [p.path, view.measure([{ path: p.path, offset: [0, 0, 0] }], lieOf(p.path), 1).size]));
  const shared = runs.map((parts) => {
    const all = parts.flatMap((p) => Array.from({ length: p.copies ?? 1 }, () => p.path)), things = all.map((path): Thing => ({ size: sizes.get(path)!, colours: coloursIn(path), alone: coloursIn(path).length > 1 }));
    return plan(things, { room: state!.room, slots: state!.slots, apart: b.apart, gap: GAP, tower: state!.tech === "resin" ? 0 : TOWER }).map((l) => { const n = new Map<string, number>(); for (const i of l) n.set(all[i], (n.get(all[i]) ?? 0) + 1); return [...n].map(([path, n]) => ({ path, n })); });
  });
  b.plates = shared.flat(); b.of = shared.flatMap((l, i) => l.map(() => i));
  b.made = shape(); b.at = -1; b.kept.clear();
}
async function showPlate(i: number) {
  const b = batch!, was = b.kept.get(i);
  if (b.at >= 0 && model) b.kept.set(b.at, { plate: snapshot(), rolls: structuredClone(rolls), job: stale ? undefined : job, made: live.made, on: live.plate });
  b.at = i; reset(); ownRolls(); model = undefined;
  // The part with several colours leads, as only the main model can have them.
  const list = [...b.plates[i]].sort((x, y) => coloursIn(y.path).length - coloursIn(x.path).length), old = was && JSON.parse(was.plate) as Plate;
  if (old?.model) { ({ spots, extras, orient, pick } = old); }
  else { spots = Array.from({ length: list[0].n }, () => fresh(list[0].path)); extras = list.slice(1).map((x) => ({ model: x.path, filament: 1, spots: Array.from({ length: x.n }, () => fresh(x.path)) })); }
  await openModel(old?.model ?? list[0].path);
  if (!old?.model || !was) return;
  // The same colours were given out again; what the person changed about them comes on top.
  if (was.rolls.length === rolls.length) { rolls = was.rolls; ({ paint, bands, bodyFilaments } = old); extras.forEach((e, k) => { e.filament = old.extras[k].filament; }); }
  recolor(); render();
  if (was.job) { await openJob(was.job, was.on); live.made = was.made; }
  touch();
}
/** Models that come with the tool start with the settings they were made for. */
function readyMade(a: Asset, tell = true): string | undefined {
  const word = (t: string) => { if (tell) say(t); return t; };
  const t = a.tips; if (!t || !state) return;
  if (t.kind !== state.tech) return word(t.kind === "resin" ? "This model is made for resin printing. Choose a resin printer, or turn on supports to print it here." : "This model is made for filament. Choose a filament printer.");
  const of = t.material && !rolls.some((r) => r.preset?.toUpperCase().includes(t.material!.toUpperCase())) ? ` It is best in ${t.material}.` : "";
  if (Object.keys(t.settings).length) { overrides = { ...t.settings }; change(); return word(`Set to the settings this model was made for.${of}`); } else if (of) return word(of.trim());
}
const library = home($("home"), {
  list: () => models("panel_library", {}), rename: (path, name) => models("panel_rename", { path, name }), remove: (path, undo) => models("panel_delete", { path, undo }), place: (paths, category, folder) => models("panel_place", { paths, category, folder }),
  shape: async (path) => { const { chunks, r } = (await fetchMesh(path, undefined, true))!; return { chunks, size: r.size, counts: r.counts }; },
  add: (file, progress) => upload(file, progress), choose: () => pickFile(openUpload),
  unpack: View3D.unpack, color: () => css("--accent"),
  choice: (names, now, run, label) => choice(names, now, run, { "aria-label": label }),
  together: (parts, name, sections, picture) => {
    picturedAt = picture?.getBoundingClientRect(); library.hide(); reset(); ownRolls(); batch = undefined;
    arrive(name, picture, () => work("Loading the parts…", async () => {
      let n = 0; for (const p of parts) { coming?.part(n++, parts.length); if (!meshes.has(p.path)) await learn(p.path); }
      batch = { name, parts, sections, bySection: !!sections, of: [], plates: [], at: -1, apart: false, made: "", kept: new Map() };
      share(); await showPlate(0);
      say(readyMade(parts[0], false) ?? "");
    }));
  },
  about: (a) => a.last ? `${time(a.last.seconds)}, sells for ${money(a.last.quote, state?.costs.currency ?? "USD")}` : "Not sliced yet",
  open: (path, a, picture) => {
    picturedAt = picture.getBoundingClientRect(); library.hide();
    if (path !== model) arrive(fileName(path), picture, () => work("Loading the model…", async () => { await openModel(path, true); readyMade(a); }));
  },
});
const goHome = () => { stopPlaying(); library.show().catch((e) => { library.hide(); say((e as Error).message, "bad"); }); };

/** Reads a model's shape, so it can be shown. */
async function learn(path: string, on = () => true) {
  const got = await fetchMesh(path, on);
  if (!got) return false;
  const { min, size, volume, counts, triangles, watertight, simplified } = got.r;
  measured.clear();
  clothe(path, got.dress, size[2]);
  if (got.lie) lies.set(path, got.lie); else lies.delete(path);
  meshes.set(path, { min, size, volume, counts, triangles, watertight, simplified });
  view.addShape(path, got.chunks, size, counts);
  return true;
}
/** `anew` starts a new plate with it, once it has been read. One that is `sliced` keeps the colours it was sliced in. */
async function openModel(path: string, anew = false, sliced = false, cutAsIs = false) {
  const turn = ++modelLoad, here = () => turn === modelLoad;
  if (!await learn(path, here)) return;
  if (anew) { batch = undefined; reset(); ownRolls(); model = undefined; } // the same name may hold a new shape
  if (!sliced && !cutAsIs && !model) for (const s of spots) if (!s.rotate.some(Boolean)) s.rotate = [...lieOf(path)];
  for (const e of extras) if (!meshes.has(e.model) && !await learn(e.model, here)) return;
  const next = !!model && model !== path;
  if (model !== path) { job = undefined; stale = false; layers = []; view.clearPaths(); closeCut(); }
  model = path; mesh = meshes.get(path);
  if (sliced) { wished.delete(path); for (const e of extras) asSpool.add(e.model); } else await fillRolls();
  if (turn !== modelLoad) return;
  $("drop").hidden = true;
  { const inUse = new Set([path, ...extras.map((e) => e.model), ...batch?.parts.map((p) => p.path) ?? []]); view.keepShapes(inUse); for (const k of meshes.keys()) if (!inUse.has(k)) meshes.delete(k); }
  modes(); mode("model"); recolor(); view.look("iso"); stats(); render(); buttons();
  const on = state?.looks.filter((l) => worn.includes(l.id)).map((l) => l.name) ?? [];
  if (next && on.length) say(`${on.join(" and ")} ${on.length > 1 ? "are" : "is"} still on from the last model.`);
}

// Supports and the rest, kept up to date while settings change
type Wish = ReturnType<typeof wish>;
/** The same for the same settings, whatever order they were made in. */
const keyOf = (w: Wish) => JSON.stringify(w, (_, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
const live: { wait: number; job?: Promise<SliceResult>; wish: string; /** the plate the job on show was sliced from */ plate: string; made: string; slowFor?: string; /** what it last said went wrong */ fault?: string } = { wait: 0, wish: "", plate: "", made: "" };
const plateNow = () => JSON.stringify([model, orient, state?.printer, spots, extras]);
const valueOf = (k: string) => changed("process")[k] ?? state!.rolls[0].values[k] ?? "";
const SUPPORTS = { filament: "enable_support", resin: "supports_enable" };
const supported = () => valueOf(SUPPORTS[state!.tech]) === "1";
/** Whether these settings put anything around the part. */
const adds = () => supported() || (state!.tech === "resin" ? valueOf("pad_enable") === "1" : +valueOf("raft_layers") > 0 || /only|outer_and|ears/.test(valueOf("brim_type")) || +(changed("process").skirt_loops ?? 0) > 0);
/** What the Play tab tests: the selected object, printed with the settings as they are now. */
const sim = new Play({ el, button, note, row, unit, number, amiss, icon, choice, poses, drawn, deck, css, view, keep: async (a) => { state!.bars = (await call<{ bars: State["bars"] }>("panel_bar", a)).bars; }, dock: $("dock"), render: () => render(), say: (t, look) => say(t, look as "bad"), model: () => { if (shown !== "model") mode("model"); }, back: () => added(),
  now: () => {
    const at = mesh && standing.find((x) => x.item === pick.item && x.spot === pick.spot) || standing[0]; if (!state || !mesh || !at) return;
    const resin = state.tech === "resin", height = +valueOf("layer_height") || 0.2, nozzle = state.nozzles.find((n) => n.preset === state!.printer)?.size ?? 0.4, wide = (k: string) => { const v = valueOf(k); return v.endsWith("%") ? nozzle * parseFloat(v) / 100 : +v || nozzle * 1.05; };
    const skin = +valueOf("bottom_shell_layers") * height, top = Math.max(+valueOf("top_shell_layers") * height, +valueOf("top_shell_thickness") || 0), roll = state.rolls[at.item ? extras[at.item - 1].filament - 1 : 0] ?? state.rolls[0], s = spotsOf(at.item)[at.spot];
    return { item: at.item, spot: at.spot, type: roll.type, resin, filament: product(roll.preset), bar: state.bars[product(roll.preset).trim()], mark: JSON.stringify([items[at.item].solids.map((x) => [x.path, x.offset]), s.rotate, s.scale, cut?.id]),
      inner: resin ? { wall: 0, skin: 0, fill: 1 } : { wall: wide("outer_wall_line_width") + Math.max(0, +valueOf("wall_loops") - 1) * wide("inner_wall_line_width"), skin, top, fill: Math.min(1, (parseFloat(valueOf("sparse_infill_density")) || 0) / 100) } };
  },
  together: async () => {
    if (pick.item || cut?.pieces.length === 1) return;
    if (cut) {
      const list = await piecesOf(cut), low = [0, 1, 2].map((k) => Math.min(...list.map((p) => p.min[k]))), high = [0, 1, 2].map((k) => Math.max(...list.map((p) => p.min[k] + p.size[k])));
      const by = [-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -low[2]], parts = list.map((p) => { const g = View3D.unpack(p.chunks, p.size).getAttribute("position").array as Float32Array; for (let i = 0; i < g.length; i++) g[i] += p.min[i % 3] + by[i % 3]; return g; });
      return { points: joined(parts), counts: parts.map((p) => p.length / 9), colors: list.map((p) => p.color), what: "pieces" };
    }
    if (!wholes.size) await models("panel_library", {}).catch(() => {});
    const whole = model && wholes.get(model); if (!whole) return;
    const { chunks, r } = (await fetchMesh(whole))!, g = View3D.unpack(chunks, r.size).getAttribute("position").array as Float32Array;
    for (let i = 0; i < g.length; i++) g[i] -= i % 3 < 2 ? r.size[i % 3] / 2 : 0;
    return { points: g, counts: r.counts, colors: [rolls[0].color], what: "whole" };
  } });
const joined = (all: Float32Array[]) => { const out = new Float32Array(all.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of all) { out.set(a, o); o += a.length; } return out; };
/** Shows what the slicer adds, and what needs holding up, on the model itself. */
function added() {
  if (!state) return;
  const on = shown === "model" && !!mesh && !slicing;
  view.additions(on && !!job && live.plate === plateNow() && adds());
  // On a resin printer nothing under an area is just as bad with supports off, and no setting says from which angle.
  view.overhangs(on && state.tech === "resin" ? 45 : on && supported() && !/manual/.test(valueOf("support_type")) ? +valueOf("support_threshold_angle") || 30 : undefined);
}
const watching = () => !cutting && !!model && !!mesh && !!state && $("fit").hidden && live.slowFor !== model && (shown === "paths" || shown === "model" && adds() && orient !== "auto" && (state.tech === "filament" || !!job || Object.keys(changed("process")).length > 0 || section === "Settings" && /^(Supports|Pad)$/.test(settingsTab)));
function lively(soon = 700) {
  clearTimeout(live.wait); added();
  if (watching()) live.wait = window.setTimeout(relive, soon);
}
/** Slices quietly. The result is a slice like any other, so it is ready to print too. */
async function relive() {
  if (!watching() || live.job) return;
  if (busy || slicing) return lively();
  const w = wish(), key = keyOf(w), of = model, began = Date.now();
  if (job && key === live.made) { stale = false; stats(); buttons(); if (section === "Cost") render(); return; }
  live.wish = key; live.job = sliceFor(w); buttons();
  let gone = "";
  const fault = live.fault;
  try { const j = await live.job; if (!slicing && model === of && key === keyOf(wish())) { live.made = key; await openJob(j, plateNow()); if (fault && said() === fault) say(""); live.fault = undefined; } }
  catch (e) { gone = (e as Error).message; }
  live.job = undefined;
  const same = model === of && key === keyOf(wish());
  if (Date.now() - began > 60_000 && model === of) { live.slowFor = model; say("This one takes a while to slice, so supports are updated when you press Slice."); }
  else if (gone && same && !slicing) say(live.fault = gone, "bad");
  buttons(); if (!same) lively(50);
}

/** Opens a sliced job. Given the plate it was made from, it takes the place of the last one without moving the view. */
async function openJob(j: SliceResult, plate = "") {
  const quiet = !!plate && live.job !== undefined && !slicing, at = nth / (layers.length || 1);
  job = j; stale = false; live.plate = plate;
  if (!plate) live.made = ""; // made elsewhere, so not known to match what is set here
  stats(); buttons();
  const chunks: Uint8Array[] = [], all: LayerInfo[] = [];
  for (let from: number | null = 0; from !== null;) {
    const r: { layers: LayerInfo[]; data: string; columns?: boolean; next: number | null } = await call("panel_toolpaths", { job_id: j.id, from });
    if (job?.id !== j.id) return;
    all.push(...r.layers); chunks.push(r.columns ? lines(bytes(r.data)) : bytes(r.data)); from = r.next;
  }
  layers = all;
  view.setPaths(chunks, layers, j.filaments.map((f) => f.color));
  nth = Math.min(nth, layers.length);
  byFilament = j.filaments.filter((f) => f.grams).length > 1;
  const used = new Set<number>();
  for (const c of chunks) for (let o = 10; o < c.length; o += 12) used.add(c[o]);
  $("extra").replaceChildren(el("button", { onclick: () => { byFilament = !byFilament; legend(j, used); }, id: "by-filament" }, solid("filaments"), "By filament"));
  legend(j, used);
  if (quiet) { nth = Math.max(1, Math.round((at || 1) * layers.length)); modes(); mode(shown); if (["Cost", "Printers"].includes(section)) render(); }
  else { modes(); mode("paths"); view.look("iso"); render(); play(1100); }
  if (j.warnings.length) say(j.warnings.join("\n"));
}
/** Trapped resin and loose spots are looked for after the result is on show, as that takes about as long as slicing. */
async function inspect(j: Resined) {
  if (!j.resin || j.resin.checked) return;
  say("Sliced. Checking for trapped resin and loose spots…");
  const { warnings } = await call<{ warnings: string[] }>("panel_check", { job_id: j.id }).catch((e: Error) => ({ warnings: [...j.warnings, `The check for trapped resin didn't finish. ${e.message}`] }));
  if (job?.id !== j.id) return;
  j.warnings = warnings; j.resin.checked = true;
  if (!busy && !stale) say(warnings.join("\n") || "Checked: no trapped resin or loose spots found.");
}
const RESIN_NAMES: Record<string, string> = { "Outer wall": "Part, sides", "Top surface": "Part, top", "Support": "Supports and pad" };
function legend(j: SliceResult, used: Set<number>) {
  view.byFilament(byFilament);
  $("by-filament").setAttribute("aria-pressed", String(byFilament));
  const seconds = new Map(j.features.map((f) => [f.name, f.seconds]));
  $("legend").replaceChildren(...(byFilament ? j.filaments.map((f) => el("span", { className: "line", style: "padding:3px 8px" }, dot(f.color), f.preset, el("em", { textContent: `${f.grams} g` })))
    : [...used].sort((a, b) => a - b).map((i) => {
      view.showFeature(i, true);
      const b: HTMLButtonElement = el("button", { "aria-pressed": "true", title: "Show or hide", onclick: () => { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); view.showFeature(i, on); } },
        dot(FEATURE_COLORS[i]), (j as Resined).resin ? RESIN_NAMES[FEATURE_NAMES[i]] ?? FEATURE_NAMES[i] : FEATURE_NAMES[i], el("em", { textContent: seconds.has(FEATURE_NAMES[i]) ? time(seconds.get(FEATURE_NAMES[i])!) : "" }));
      return b;
    })));
}
function layer(n: number) {
  if (shown === "inside") { const { layer: high, all } = cutAcross(); openAt = n / all; slide(n, all, n * high); return view.inside(n * high, insideLook()); }
  nth = n; view.showLayers(n); slide(n, layers.length, layers[n - 1]?.z ?? 0);
}
/** The layer on show in the toolpaths, and how far up the part is cut open, from 0 to 1. */
let nth = 1, openAt = 0.5;
/** Puts the slider and its label at a layer. */
function slide(n: number, all: number, z: number) {
  const r = $<HTMLInputElement>("l-range"); r.max = String(all); r.value = String(n);
  $("layers").style.setProperty("--at", String(all > 1 ? (n - 1) / (all - 1) : 1));
  $("l-now").replaceChildren(el("strong", { textContent: String(n) }), el("span", { textContent: `${z.toFixed(z < 100 ? 2 : 1)} mm` }));
  $("l-all").textContent = String(all); r.setAttribute("aria-valuetext", `Layer ${n} of ${all}, ${z.toFixed(2)} mm`);
}
const cutAcross = () => { const high = +valueOf("layer_height") || 0.2, tall = view.tall(); return { layer: high, all: Math.max(1, Math.ceil(tall / high - 0.01)) }; };
/** What the settings put inside a part. */
function insideLook() {
  const nozzle = state!.nozzles.find((n) => n.preset === state!.printer)?.size || 0.4, wide = (k: string) => { const v = valueOf(k), base = valueOf("line_width"), mm = (x: string) => x.endsWith("%") ? parseFloat(x) / 100 * nozzle : +x || 0; return mm(v) || mm(base) || nozzle * 1.125; }, high = +valueOf("layer_height") || 0.2;
  const shell = (n: string, mm: string) => +valueOf(n) > 0 ? Math.max(+valueOf(n) * high, +valueOf(mm) || 0) : 0;
  return { pattern: valueOf("sparse_infill_pattern"), density: parseFloat(valueOf("sparse_infill_density")) / 100 || 0, angle: +(valueOf("infill_direction") || 45), walls: Math.round(+valueOf("wall_loops") || 0), outer: wide("outer_wall_line_width"), inner: wide("inner_wall_line_width"), fill: wide("sparse_infill_line_width"), top: shell("top_shell_layers", "top_shell_thickness"), bottom: shell("bottom_shell_layers", "bottom_shell_thickness"), layer: high };
}
function openUp() { const { all } = cutAcross(); layer(Math.min(all, Math.max(1, Math.round(openAt * all)))); }
/** Settings that can be seen by cutting the part open. */
const WITHIN = /^(sparse_infill_|infill_direction|wall_loops|(top|bottom)_shell_|(outer_wall|inner_wall|sparse_infill|)_?line_width|layer_height$)/;
/** Runs from 0 to 1. With reduced motion it goes straight to the end. */
function sweep(show: (t: number) => void, ms: number, done?: () => void) {
  stopPlaying();
  if (calm()) { show(1); done?.(); return; }
  const began = performance.now();
  const step = (now: number) => { const t = Math.max(0, Math.min(1, (now - began) / ms)); show(t); if (t < 1) playing = requestAnimationFrame(step); else { playing = 0; done?.(); } };
  playing = requestAnimationFrame(step);
}
const playButton = (on: boolean) => { const b = $("l-play"); b.replaceChildren(icon(on ? "pause" : "play")); b.title = on ? "Pause" : shown === "inside" ? "Go through it" : "Watch it print"; b.setAttribute("aria-label", b.title); };
/** Shows the part being built up, from the layer given. */
function play(ms: number, from = 0) { sweep((t) => layer(Math.max(1, Math.round((from + (1 - from) * t) * +$<HTMLInputElement>("l-range").max))), ms, () => playButton(false)); playButton(!!playing); }
function stopPlaying() { cancelAnimationFrame(playing); playing = 0; playButton(false); }

type Resined = SliceResult & { resin?: { ml: number; supportMl?: number; height: number; format: string; checked: boolean } };
function stats() {
  const j = job, items: [IconName, string, string][] = j ? [["clock", "Print time", time(j.seconds)], (j as Resined).resin ? ["drop", "Resin", `${(j as Resined).resin!.ml} ml, ${j.grams} g`] : ["weight", "Filament", `${j.grams} g, ${j.metres} m`], ...(j.wasteGrams ? [["recycle", "Purged", `${j.wasteGrams} g`] as [IconName, string, string]] : []), ["coins", "Your cost", money(j.cost.total, j.cost.currency)], ["tag", "Quote", money(j.cost.quote, j.cost.currency)]] : [];
  const change = j?.cost.currency === "USD" && el("div", { className: "money" }, el("dt", { textContent: inRupees() ? `1 USD = NRs ${amount(perDollar())}${rate && !state!.costs.nprPerUsd && Date.now() - Date.parse(rate.date) > 4 * 86400_000 ? `, from ${rate.date}` : ""}` : "Show in", title: rate && !state!.costs.nprPerUsd ? `${rate.source}, ${rate.date}` : "" }), el("dd", {}, moneyIn()));
  $("stats").className = stale ? "stale" : "";
  if (!j) return $("stats").replaceChildren(el("div", { style: "display:block" }, el("span", { className: "quiet", textContent: shown === "pieces" ? "Slice the pieces to see print time, material and cost" : model ? (slicing ? "Working out print time, material and cost" : "Not sliced yet. Slice it to see print time, material and cost") : coming ? "Opening the model" : "Open a model to start" })));
  $("stats").replaceChildren(...items.map(([i, a, b]) => el("div", {}, icon(i, 18), el("dt", { textContent: a }, a === "Quote" && small("How the price is worked out", "info", formulaDialog)), el("dd", { textContent: b }))), ...(change ? [change] : []));
}

/** Big models outlast one tool call, so keep asking. */
async function finish(id: string): Promise<SliceResult> {
  for (;;) { const { job: j } = await call<{ job: SliceResult | null }>("panel_job", { job_id: id }); if (j) return j; }
}

/** Goes to a value that was typed wrong, if there still is one. */
function wrongStill() {
  for (const [slot, w] of mistyped) {
    if ((!byRoll(slot) || w.roll < rolls.length) && sections().some(([n]) => n === w.section)) {
      settingsTab = w.tab; query = ""; if (byRoll(slot)) active = w.roll; go(w.section);
      const i = document.getElementById(w.id) as HTMLInputElement | null;
      if (i && !i.disabled && mistyped.has(slot)) { i.closest("details")?.setAttribute("open", ""); i.focus(); i.scrollIntoView({ block: "center" }); return true; }
    }
    mistyped.delete(slot);
  }
  return false;
}
const doSlice = () => {
  if (wrongStill()) return;
  const before = shown;
  slicing = true; sliceBegan = Date.now(); stats(); hold();
  if (!calm()) { mode("model"); view.slicing(true, getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()); }
  return sliceNow().finally(() => { slicing = false; stats(); view.slicing(false); hold(); if (shown === "model" && before === "paths" && layers.length) mode(before); buttons(); });
};
/** How the slicer hears of it: a number of copies while they are all alike and the plate arranges itself, or each one by itself. */
function standAs(all: Spot[]): { copies?: number; rotate: number[]; scale: number; places?: Place[] } {
  const [a] = all, alike = !a.at && all.every((s) => s.scale === a.scale && s.rotate.every((r, i) => r === a.rotate[i]));
  return { rotate: a.rotate, scale: a.scale / 100, ...(alike ? { copies: all.length } : { places: all.map((s) => ({ rotate: s.rotate, scale: s.scale / 100, ...(s.at ? { at: s.at } : {}) })) }) };
}
const slicer = () => `Slicing with ${state?.tech === "resin" ? "PrusaSlicer" : "OrcaSlicer"}…`;
/** Everything the slicer is asked for, from what is set now. */
function wish() {
  const s = state!, several = rolls.length > 1;
  return {
    model, printer: s.printer, process: s.process, ...(s.tech === "resin" ? {} : { bed_type: bed }), overrides: changed("process"), orient, ...standAs(spots),
    filaments: rolls.map((x, i) => ({ preset: x.preset ?? s.filament, color: x.color, overrides: changed("filament", i), ...(x.nozzle && s.fitted?.sides ? { nozzle: x.nozzle } : {}) })),
    ...(s.tech === "filament" ? { nozzle_material: tip().material, ...(tip().highFlow ? { high_flow: true } : {}) } : {}),
    ...(several && paint === "body" && (mesh!.counts.length > 1 || bodyFilaments.some((n) => n > 1)) ? { body_filaments: mesh!.counts.map((_, i) => bodyFilaments[i] ?? 1) } : {}),
    ...(several && paint === "height" && bands.length ? { color_bands: bands } : {}),
    ...(extras.length ? { extra_models: extras.map((e): Extra => ({ model: e.model, filament: e.filament, ...(e.attached ? { attached: true } : standAs(e.spots)) })) } : {}),
  };
}
async function sliceFor(w: Wish) { const r = await call<{ job?: SliceResult; job_id?: string }>("slice_model", w); return r.job ?? await finish(r.job_id!); }
const sliceNow = () => work(slicer(), async () => {
  clearTimeout(live.wait);
  const w = wish(), key = keyOf(w), plate = plateNow(), j = await (live.job && live.wish === key ? live.job : sliceFor(w));
  live.made = key; live.slowFor = undefined;
  await openJob(j, plate);
  if (key !== keyOf(wish())) touch(); // changed while it was slicing
  void inspect(j);
  // So Claude knows what the person did here.
  await app.updateModelContext({ content: [{ type: "text", text: `The person sliced ${j.model} in the panel: job ${j.id}, ${j.printer}, ${j.process}, ${j.filaments.map((f) => `${f.preset} ${f.color}${Object.keys(f.overrides).length ? ` ${JSON.stringify(f.overrides)}` : ""}`).join(" + ")}, ${j.bedType}, changes ${JSON.stringify(j.overrides)}, ${time(j.seconds)}, ${j.grams} g, cost ${j.cost.total} ${j.cost.currency}, quote ${j.cost.quote}. ${j.warnings.join("; ")}` }] }).catch(() => {});
});

/** Copies a file to the computer running SliceBridge and returns its path there. */
async function upload(file: File, progress: (t: string) => void): Promise<string> {
  if (!/\.(stl|3mf|obj|ste?p)$/i.test(file.name)) throw new Error("Use an STL, 3MF, OBJ or STEP file.");
  const chunk = 720_000;
  let path = "";
  for (let i = 0; i === 0 || i < file.size; i += chunk) {
    let s = "";
    const part = new Uint8Array(await file.slice(i, i + chunk).arrayBuffer());
    for (let k = 0; k < part.length; k += 8192) s += String.fromCharCode(...part.subarray(k, k + 8192));
    path = (await call<{ path: string }>("panel_upload", { name: file.name, data: btoa(s), first: i === 0, last: i + chunk >= file.size })).path;
    if (file.size > 4 * chunk) progress(`Reading ${file.name}, ${Math.min(100, Math.round((i + chunk) / file.size * 100))}%…`);
  }
  return path;
}
const openUpload = (file: File) => { library.hide(); return arrive(file.name, undefined, () => work(`Opening ${file.name}…`, async () => {
  const path = await upload(file, (t) => coming?.say(t));
  await openModel(path, true);
})); };
let onfile: (f: File) => void = openUpload;
const pickFile = (then: (f: File) => void) => { onfile = then; $("file").click(); };

$("brand").onchange = (e) => { const b = state!.brands.find((x) => x.name === (e.target as HTMLSelectElement).value)!; pickPreset({ printer: lastPrinter.get(b.name) ?? b.start }); };
$("printer").onchange = (e) => pickPreset({ printer: (e.target as HTMLSelectElement).value });
$("filament").onchange = (e) => { const v = (e.target as HTMLSelectElement).value, r = rolls[active]; pickPreset({}, () => { const was = r.preset; r.preset = v; return () => { r.preset = was; }; }); };
$("process").onchange = (e) => pickPreset({ process: (e.target as HTMLSelectElement).value });
$("bed").onchange = (e) => { bed = (e.target as HTMLSelectElement).value; touch(); };
$("slice").onclick = doSlice;
$("print").onclick = () => state && !sends() ? download() : printDialog();
$("l-range").oninput = () => { stopPlaying(); layer(+$<HTMLInputElement>("l-range").value); };
$("l-range").onchange = () => { if (section === "Filament") render(); };
$("l-play").onclick = () => { if (playing) return stopPlaying(); const r = $<HTMLInputElement>("l-range"), at = +r.value / +r.max, from = at >= 1 ? 0 : at; play(7000 * (1 - from), from); };
$("b-range").oninput = () => { if (!joint) return; const { a } = joint, part = +$<HTMLInputElement>("b-range").value / 1000; cancelAnimationFrame(joint.frame); joint.way = 0; joint.whole = part > 0.5; joint.at = a.start + part * (a.total - a.start); view.visit(a.group, a.all); a.show(joint.at, false); view.draw(); joinButton(); };
$("a-range").oninput = () => { stopPlaying(); view.explode(+$<HTMLInputElement>("a-range").value / 100); };
// The cube turns with the camera. A face looks from there, and dragging it turns the plate.
{
  const faces: [From, string, string][] = [["top", "Top", ""], ["front", "Front", "rotateX(-90deg)"], ["side", "Right", "rotateZ(-90deg) rotateX(-90deg)"], ["back", "Back", "rotateZ(180deg) rotateX(-90deg)"], ["left", "Left", "rotateZ(90deg) rotateX(-90deg)"], ["bottom", "Under", "rotateX(180deg)"]];
  const body = el("div", { className: "body" }, ...faces.map(([from, name, turn]) => el("button", { className: "face", "data-from": from, "aria-pressed": "false", textContent: name, onclick: () => view.look(from), style: `transform:${turn} translateZ(var(--half))` }))), cube = $("cube");
  cube.append(body);
  $("home-view").append(icon("fit")); $("home-view").onclick = () => view.look("iso");
  let grip: { x: number; y: number; moved: boolean; on?: From } | undefined;
  cube.onpointerdown = (e) => { if (e.button) return; grip = { x: e.clientX, y: e.clientY, moved: false, on: (e.target as HTMLElement).dataset.from as From | undefined }; cube.setPointerCapture(e.pointerId); };
  cube.onpointermove = (e) => { if (!grip) return; const x = e.clientX - grip.x, y = e.clientY - grip.y; if (!grip.moved && Math.hypot(x, y) < 4) return; Object.assign(grip, { x: e.clientX, y: e.clientY, moved: true }); cube.classList.add("held"); view.turn(x * 0.013, y * 0.013); };
  cube.onpointerup = () => { if (grip && !grip.moved && grip.on) view.look(grip.on); grip = undefined; cube.classList.remove("held"); };
  cube.onpointercancel = () => { grip = undefined; cube.classList.remove("held"); };
  view.turned = (m, from) => {
    // The page's y runs down and the plate's runs up, so both sides of the turn are flipped.
    body.style.transform = `matrix3d(${[m[0], -m[1], m[2], 0, -m[4], m[5], -m[6], 0, m[8], -m[9], m[10], 0, 0, 0, 0, 1].map((v) => v.toFixed(5)).join()})`;
    if (cube.dataset.from === (from ?? "")) return;
    cube.dataset.from = from ?? "";
    $("home-view").setAttribute("aria-pressed", String(from === "iso"));
    for (const b of body.querySelectorAll<HTMLElement>(".face")) b.setAttribute("aria-pressed", String(b.dataset.from === from));
  };
  view.draw();
}
searchable();
$("choose").prepend(icon("open"));
$("drop").prepend(icon("upload", 34));
$("choose").onclick = () => pickFile(openUpload);
$<HTMLInputElement>("file").onchange = (e) => { const i = e.target as HTMLInputElement; if (i.files?.[0]) onfile(i.files[0]); onfile = openUpload; i.value = ""; };
view.onpick = (kind, i, item, spot) => {
  if (kind === "piece") choosePiece(i);
  else if (kind === "nothing") { if (held) letGo(); }
  else if (!item && section === "Filament" && paint === "body" && rolls.length > 1 && mesh!.counts.length > 1) setBody(i, active + 1);
  else if (!slicing && !cutting) select(item, spot);
};
document.addEventListener("keydown", (e) => {
  const t = e.target as HTMLElement;
  if (!mesh && !past.length || busy || shown !== "model" || !$("home").hidden || $<HTMLDialogElement>("ask").open || t.closest("input:not([type=checkbox]):not([type=range]),select,textarea")) return;
  const key = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[key];
  if (ctrl && key === "z") undo();
  else if (!held || !mesh) return;
  else if (ctrl && key === "d") duplicate();
  else if (ctrl || e.altKey) return;
  else if (key === "delete" || key === "backspace") remove();
  else if (key === "escape") letGo();
  else if (key === "m" || key === "r" || key === "s") { tool = key === "m" ? "move" : key === "r" ? "rotate" : "scale"; hold(); }
  else if (by && !t.closest("[role=tab],[type=range]")) edit(() => { pin(); mine().at = mine().at!.map((v, i) => v + by[i] * (e.shiftKey ? 10 : 1)); byHand(); });
  else return;
  e.preventDefault();
});
const stage = $("stage");
$("home-button").replaceChildren(icon("home"), "Home");
$("home-button").onclick = goHome;
$("home-open").replaceChildren(icon("open"), "Open a model");
$("home-open").onclick = () => pickFile(openUpload);
stage.ondragover = (e) => { e.preventDefault(); stage.classList.add("over"); };
stage.ondragleave = (e) => { if (!stage.contains(e.relatedTarget as Node)) stage.classList.remove("over"); };
stage.ondrop = (e) => { e.preventDefault(); stage.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) openUpload(f); };

function expandButton(full: boolean) { $("expand").replaceChildren(icon(full ? "minimize" : "maximize"), full ? "Exit full screen" : "Full screen"); }
function context(c: ReturnType<App["getHostContext"]>) {
  if (!c) return;
  if (c.theme) { applyDocumentTheme(c.theme); if (state) view.setBed(state.bed.area, css("--grid"), css("--plate")); library.repaint(); }
  if (c.displayMode) { const full = c.displayMode === "fullscreen"; $("app").classList.toggle("full", full); expandButton(full); }
  if (c.availableDisplayModes) $("expand").hidden = !c.availableDisplayModes.includes("fullscreen");
}
$("expand").onclick = async () => { const r = await app.requestDisplayMode({ mode: app.getHostContext()?.displayMode === "fullscreen" ? "inline" : "fullscreen" }); context({ ...app.getHostContext(), displayMode: r.mode }); };
app.onhostcontextchanged = context;

const spotsFrom = (x: { places?: Place[]; copies?: number; rotate?: number[]; scale?: number }): Spot[] => (x.places ?? Array.from({ length: x.copies ?? 1 }, (): Place => ({}))).map((q) => ({ rotate: [...q.rotate ?? x.rotate ?? [0, 0, 0]], scale: Math.round((q.scale ?? x.scale ?? 1) * 1e4) / 100, ...(q.at ? { at: q.at } : {}) }));
/** Takes over the choices behind a job that Claude sliced, so the person carries on from it. */
function adopt(j: SliceResult, tabs: Tab[]) {
  const percent = new Set(tabs.flatMap((t) => t.groups.flatMap((g) => g.fields.filter((f) => f.type === "percent").map((f) => f.key))));
  const clean = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, percent.has(k) ? v.replace(/%$/, "") : v]));
  const filamentKeys = new Set(tabs.filter((t) => t.kind === "filament").flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => f.key))));
  const all = Object.entries(clean(j.overrides)), shared = all.filter(([k]) => filamentKeys.has(k));
  overrides = Object.fromEntries(all.filter(([k]) => !filamentKeys.has(k)));
  rolls = j.filaments.map((f) => ({ preset: f.preset, checked: f.preset, color: f.color, overrides: { ...Object.fromEntries(shared), ...clean(f.overrides) } }));
  if (j.nozzleMaterial) tips.set(bareName(j.printer), { material: j.nozzleMaterial, highFlow: j.highFlow });
  worn = []; spare = []; setAside = undefined;
  active = 0; bed = j.bedType; orient = j.orient; spots = spotsFrom(j); pick = { item: 0, spot: 0 }; held = false; past.length = 0;
  bodyFilaments = [...j.bodyFilaments]; bands = j.bands.map((b) => ({ ...b })); extras = j.extras.map((e) => ({ model: e.model, filament: e.filament ?? 1, attached: e.attached, spots: spotsFrom(e) }));
  // Claude may have given places to some objects only, which arranges them all.
  { const all = [spots, ...extras.filter((e) => !e.attached).map((e) => e.spots)].flat(); if (!all.every((s) => s.at)) for (const s of all) delete s.at; }
  paint = bands.length ? "height" : bodyFilaments.length ? "body" : "one";
}
/** Finds the presets behind a job's changes, so they show as on and can be taken off. */
function recognise() {
  const has = (o: Record<string, string>, want: Record<string, string>) => Object.entries(want).every(([k, v]) => o[k] === v);
  const fits = state!.looks.filter((l) => { if (barred(l)) return false; const w = wearing(l); return Object.keys(w.process).length > 0 && has(overrides, w.process) && w.filament.every((o, i) => has(rolls[i].overrides, o)); });
  const size = (l: Look) => Object.keys(wearing(l).process).length, main = fits.filter((l) => !l.extra).sort((a, b) => size(b) - size(a))[0];
  worn = [...(main ? [main] : []), ...(main?.alone ? [] : fits.filter((l) => l.extra))].map((l) => l.id);
  refit();
  const drop = (o: Record<string, string>, from: Record<string, string>) => { for (const [k, v] of Object.entries(from)) if (o[k] === v) delete o[k]; };
  drop(overrides, dress.process); rolls.forEach((r, i) => drop(r.overrides, dress.filament[i] ?? {}));
  render();
}
app.ontoolresult = (r) => {
  const s = r.structuredContent as { state: State; model: string | null; job?: SliceResult; job_id?: string; cut?: Cut; cut_id?: string; scale?: number; rotate?: number[] } | undefined;
  if (r.isError || !s) return say((r.content ?? []).map((c) => c.type === "text" ? c.text : "").join("\n") || "That didn't work", "bad");
  batch = undefined;
  if (s.job) adopt(s.job, s.state.tabs);
  if (s.cut_id) { spots = [{ scale: (s.scale ?? 1) * 100, rotate: s.rotate ?? [0, 0, 0] }]; section = "Cut"; }
  setState(s.state);
  if (s.job) recognise();
  if (app.getHostVersion()?.name === "slicebridge-local") { $("home-button").hidden = false; document.querySelector("header")!.classList.add("alone"); if (!s.model) goHome(); }
  if (s.state.costs.showIn === "NPR" && !s.state.costs.nprPerUsd) call<{ rate: Rate }>("panel_rate", {}).then((r) => { rate = r.rate; render(); stats(); library.reword(); }, () => {}); // dollars until the rate arrives
  $("drop").hidden = !!s.model || !!mesh;
  if (s.model) (s.job || s.job_id || s.cut_id ? (_: string, __: undefined, run: () => Promise<unknown>) => run() : arrive)(fileName(s.model), undefined, () => work(s.cut_id ? "Loading the model…" : s.job_id ? "Slicing with OrcaSlicer…" : "Loading the model…", async () => {
    await openModel(s.model!, false, !!(s.job || s.job_id), !!s.cut_id);
    if (s.cut_id) return s.cut ? showPieces(s.cut, await piecesOf(s.cut)) : followCut(s.cut_id);
    const j = s.job ?? (s.job_id ? await finish(s.job_id) : undefined);
    if (!j) return;
    if (!s.job) {
      adopt(j, s.state.tabs);
      setState((await call<{ state: State }>("panel_state", { printer: j.printer, process: j.process, filaments: j.filaments.map((f) => f.preset), high_flow: !!j.highFlow })).state);
      recognise(); arrange();
    }
    const now = keyOf(wish());
    await openJob(j);
    if (job === j) live.made = now;
  }));
};
expandButton(false); playButton(false); modes(); mode("model"); stats(); buttons();
app.connect().then(() => context(app.getHostContext()));
