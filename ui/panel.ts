import { App, applyDocumentTheme } from "@modelcontextprotocol/ext-apps";
import { icon, type IconName } from "./icons.ts";
import { calm, FEATURE_COLORS, FEATURE_NAMES, View3D, type LayerInfo, type PieceMesh } from "./view3d.ts";
import type { CostConfig } from "../src/config.ts";
import type { Extra, SliceResult } from "../src/orca.ts";
import type { Loaded, Match, Status } from "../src/printers.ts";
import type { Field, Tab } from "../src/settings.ts";
import type { Cut, Piece } from "../src/split.ts";

type Printer = { id: string; preset: string; connection: "prusalink" | "bambu-connect" | "bambu-lan"; host?: string; username?: string; serial?: string; averageWatts?: number; hasSecret: boolean };
type State = {
  engine: string; printer: string; process: string; filament: string; bedType: string; printerPresets: string[]; processes: string[]; filaments: string[];
  slots: number; nozzles: { size: number; preset: string }[]; room: number[]; materialRange: number[]; hardened: boolean;
  beds: { name: string; temperature: number }[]; values: Record<string, string>; tabs: Tab[]; bed: { area: number[][]; height: number }; costs: CostConfig; printers: Printer[];
};
type Roll = { preset?: string; color: string; overrides: Record<string, string> };
type Section = "Part" | "Colours" | "Nozzle" | "Settings" | "Cut" | "Cost" | "Printers";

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
const choice = (values: [string, string][], now: string, onchange: (v: string) => void, props: Record<string, unknown> = {}) => el("select", { ...props, onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value) }, ...values.map(([v, t]) => el("option", { value: v, textContent: t, selected: v === now })));
const chips = (label: string, values: [string, string][], now: string, pick: (v: string) => void) => el("div", { className: "chips", role: "group", "aria-label": label }, ...values.map(([v, t]) => el("button", { textContent: t, "aria-pressed": String(v === now), onclick: () => pick(v) })));
const clamp = (v: number, low: number, high: number, or: number) => Number.isFinite(v) ? Math.max(low, Math.min(high, v)) : or;

const COLORS = ["#2F8F96", "#F2F2F0", "#E4572E", "#1F2A30", "#F2B632", "#3C6FD1", "#8E5BC4", "#4CA64C", "#D64B8A", "#8A5A3B", "#9AA5AB", "#17B1C4", "#B7D334", "#7A1F2B", "#F59E8B", "#2B3A8C"];
const PIECE_COLORS = ["#2F8F96", "#E0A63A", "#6E7FC9", "#CF6A4C", "#5FA463", "#B56AA3"];
const app = new App({ name: "SliceBridge", version: "0.3.0" }, {}, { autoResize: true });
const view = new View3D($("stage"));
let state: State | undefined, job: SliceResult | undefined, model: string | undefined;
let overrides: Record<string, string> = {}, bed: string | undefined, copies = 1, orient = "keep", scale = 100, rotate = [0, 0, 0];
let rolls: Roll[] = [{ color: COLORS[0], overrides: {} }], active = 0, paint: "one" | "body" | "height" = "one", bodyFilaments: number[] = [], bands: { from: number; filament: number }[] = [], extras: Extra[] = [];
let mesh: { size: number[]; counts: number[]; triangles: number; watertight: boolean; simplified: boolean } | undefined, size = [0, 0, 0];
let cut: Cut | undefined, chosen: number | undefined, cutJobs = new Map<string, { id: string; result?: SliceResult; error?: string }>();
const how = { way: "auto" as "auto" | "grid" | "exact", grid: [1, 1, 1], exact: ["", "", ""], dowels: true, dowel: "", clearance: 0.15, numbers: true };
let section: Section = "Part", settingsTab = "Quality", query = "", stale = false, busy = 0, layers: LayerInfo[] = [], modelLoad = 0, shown: "model" | "pieces" | "paths" = "model", byFilament = false, playing = 0;

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const time = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : `${s} s`; };
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const fileName = (path: string) => path.split(/[\\/]/).pop()!;
const mm = (s: number[], digits = 1) => s.map((n) => n.toFixed(digits)).join(" × ");

function say(message: string, kind: "" | "bad" | "busy" = "") {
  const m = $("msg");
  m.hidden = !message;
  m.className = kind;
  m.replaceChildren(icon(kind === "bad" ? "alert" : kind === "busy" ? "loader" : "info"), el("span", { textContent: message }), small("Dismiss", "x", () => say("")));
}
const said = () => $("msg").querySelector("span")?.textContent;
async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await app.callServerTool({ name, arguments: args }, { timeout: 11 * 60_000 });
  if (r.isError) throw new Error((r.content ?? []).map((c) => c.type === "text" ? c.text : "").join("\n") || "That didn't work");
  return r.structuredContent as T;
}
async function work<T>(label: string, run: (progress: (text: string) => void) => Promise<T>): Promise<T | undefined> {
  busy++; buttons(); say(label, "busy");
  let text = label;
  try { const r = await run((t) => { if (said() === text) say(text = t, "busy"); }); if (said() === text) say(""); return r; }
  catch (e) { say((e as Error).message, "bad"); }
  finally { busy--; buttons(); }
}
function buttons() {
  const s = $<HTMLButtonElement>("slice"), p = $<HTMLButtonElement>("print");
  s.disabled = !!busy || !model || !state;
  s.hidden = shown === "pieces"; // pieces have a button of their own
  s.replaceChildren(icon(busy ? "loader" : "layers"), job && stale ? "Slice again" : "Slice");
  p.disabled = !!busy || !job || stale;
  p.replaceChildren(icon("printer"), "Print…");
  $("working").hidden = !busy;
  for (const b of document.querySelectorAll<HTMLButtonElement>("#body [data-idle]")) b.disabled = !!busy;
}
const touch = () => { if (job) stale = true; stats(); buttons(); rail(); };

function options(id: string, values: string[], current: string, label: (v: string) => string = (v) => v) {
  $<HTMLSelectElement>(id).replaceChildren(...values.map((v) => el("option", { value: v, textContent: label(v), selected: v === current })));
}
function setState(s: State) {
  const printerChanged = state?.printer !== s.printer;
  state = s;
  // Presets belong to a printer, so ones the new printer doesn't have fall back to its default.
  rolls = rolls.slice(0, s.slots);
  active = Math.min(active, rolls.length - 1);
  rolls[active].preset = s.filament;
  for (const r of rolls) if (r.preset && !s.filaments.includes(r.preset)) r.preset = s.filament;
  bodyFilaments = bodyFilaments.map((n) => Math.min(n, rolls.length));
  bands = bands.map((b) => ({ ...b, filament: Math.min(b.filament, rolls.length) }));
  for (const e of extras) e.filament = Math.min(e.filament ?? 1, rolls.length);
  if (!bed || !s.beds.some((b) => b.name === bed)) bed = s.beds.some((b) => b.name === s.bedType) ? s.bedType : s.beds[0]?.name;
  options("printer", s.printerPresets, s.printer);
  options("filament", s.filaments, s.filament);
  options("process", s.processes, s.process);
  options("bed", s.beds.map((b) => b.name), bed ?? "", (v) => `${v} (${s.beds.find((b) => b.name === v)!.temperature} °C)`);
  if (printerChanged) { view.setBed(s.bed.area, css("--grid"), css("--plate")); if (!model) view.look("iso", true); }
  recolor(); fits(); render(); buttons();
}
const pickPreset = (change: Partial<State>, quiet = false) => work("Loading presets…", async () => {
  setState((await call<{ state: State }>("panel_state", { printer: state!.printer, process: state!.process, filament: rolls[active].preset ?? state!.filament, ...change })).state);
  if (!quiet) touch();
});
const activate = (i: number) => { active = i; return pickPreset({ filament: rolls[i].preset ?? state!.filament }, true); };

// What the view shows
function recolor() {
  $("filament-label").replaceChildren(...(rolls.length > 1 ? [dot(rolls[active].color), `Filament ${active + 1}`] : ["Filament"]));
  if (!mesh) return;
  const at = (n: number) => rolls[n - 1]?.color ?? rolls[0].color;
  view.paint(mesh.counts.map((_, i) => paint === "body" ? at(bodyFilaments[i] ?? 1) : at(1)), paint === "height" && bands.length ? [{ from: 0, color: at(1) }, ...[...bands].sort((a, b) => a.from - b.from).map((b) => ({ from: b.from, color: at(b.filament) }))] : []);
}
function arrange() {
  if (!mesh) return;
  size = view.place(rotate, scale / 100);
  $("info").textContent = `${fileName(model!)}, ${mm(size)} mm${mesh.watertight ? "" : ", not watertight"}${mesh.simplified ? `. ${mesh.triangles.toLocaleString("en")} triangles, simplified here only: the slicer gets them all` : ""}`;
  fits();
}
/** Room the part may take, whichever way round it lies on the plate. */
function tooBig() {
  if (!state || !mesh) return false;
  const [w, d, h] = state.room, flat = (size[0] <= w + 10 && size[1] <= d + 10) || (size[1] <= w + 10 && size[0] <= d + 10);
  return !flat || size[2] > h + 2;
}
function fits() {
  const big = tooBig() && shown === "model";
  $("fit").hidden = !big;
  if (big) $("fit").replaceChildren(icon("alert"), `Too big for this printer (${mm(state!.room, 0)} mm usable).`, button("Cut it into pieces", "scissors", () => go("Cut")));
}
function mode(m: typeof shown) {
  shown = m;
  stopPlaying();
  view.mode(m);
  for (const b of $("modes").children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.mode === m));
  $("legend").hidden = $("layers").hidden = m !== "paths";
  $("extra").hidden = m !== "paths" || (job?.filaments.length ?? 1) < 2;
  $("apart").hidden = m !== "pieces";
  fits(); stats(); buttons();
}
function modes() {
  const all: [typeof shown, string, IconName, boolean][] = [["model", "Model", "box", !!mesh], ["pieces", "Pieces", "puzzle", !!cut], ["paths", "Toolpaths", "route", !!layers.length]];
  $("modes").replaceChildren(...all.filter(([m]) => m !== "pieces" || cut).map(([m, label, i, on]) => button(label, i, () => { mode(m); view.look("iso"); }, { "data-mode": m, disabled: !on, "aria-pressed": String(m === shown) })));
}

// The side panel
const SECTIONS: [Section, IconName][] = [["Part", "box"], ["Colours", "palette"], ["Nozzle", "thermometer"], ["Settings", "sliders"], ["Cut", "scissors"], ["Cost", "coins"], ["Printers", "printer"]];
const nozzleKeys = () => new Set(state!.tabs.find((t) => t.title === "Nozzle")!.groups.flatMap((g) => g.fields.map((f) => f.key)));
function rail() {
  if (!state) return;
  const nozzle = nozzleKeys(), all = Object.keys(rolls[active].overrides);
  const count: Partial<Record<Section, number>> = { Nozzle: all.filter((k) => nozzle.has(k)).length, Settings: Object.keys(overrides).length + all.filter((k) => !nozzle.has(k)).length, Colours: rolls.length > 1 ? rolls.length : 0 };
  const focus = document.activeElement?.id;
  $("tabs").replaceChildren(...SECTIONS.map(([n, i], at) => el("button", {
    role: "tab", id: `tab-${n}`, "aria-label": n, "aria-selected": String(n === section), "aria-controls": "body", tabIndex: n === section ? 0 : -1, onclick: () => go(n),
    onkeydown: (e: KeyboardEvent) => { const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (by) { e.preventDefault(); go(SECTIONS[(at + by + SECTIONS.length) % SECTIONS.length][0], true); } },
  }, icon(i, 19), n, count[n] ? el("b", { textContent: String(count[n]), title: n === "Colours" ? "Filaments" : "Changed settings" }) : false)));
  if (focus?.startsWith("tab-")) $(focus)?.focus();
}
function go(n: Section, focus = false) { section = n; render(); $("body").scrollTop = 0; if (focus) $(`tab-${n}`).focus(); }
function render() {
  if (!state) return;
  rail();
  const body = $("body"), top = body.scrollTop, id = document.activeElement?.closest("#body") ? document.activeElement.id : "";
  body.setAttribute("aria-labelledby", `tab-${section}`);
  body.replaceChildren(...{ Part: partTab, Colours: coloursTab, Nozzle: nozzleTab, Settings: settingsPane, Cut: cutTab, Cost: costTab, Printers: printersTab }[section]());
  body.scrollTop = top;
  if (id) $(id)?.focus();
}
const change = () => { touch(); render(); };

function partTab(): HTMLElement[] {
  const upright = () => { arrange(); view.look("iso"); change(); };
  const out: HTMLElement[] = [el("h2", { textContent: model ? fileName(model) : "No model open" })];
  if (mesh) out.push(note(`${mm(size)} mm, ${mesh.triangles.toLocaleString("en")} triangles${mesh.counts.length > 1 ? `, ${mesh.counts.length} separate solids` : ""}`));
  out.push(button(model ? "Open another model" : "Open a model", "open", () => pickFile(openUpload)));
  if (!mesh) return out;
  if (!mesh.watertight) out.push(warn("The surface has holes or overlaps, so walls or infill may be missing. Check the toolpaths after slicing."));
  out.push(el("h3", { textContent: "Size and position" }), el("div", { className: "two" },
    field("Copies", number(copies, (v) => { copies = Math.round(clamp(v, 1, 100, 1)); change(); }, { min: 1, max: 100 })),
    field("Scale (%)", number(scale, (v) => { scale = clamp(v, 0.1, 100_000, 100); upright(); }, { min: 0.1, max: 100_000 }))));
  out.push(el("div", { className: "three", style: "margin-top:9px" }, ...["X", "Y", "Z"].map((a, i) => field(`Rotate ${a} (°)`, number(rotate[i], (v) => { rotate[i] = clamp(v, -360, 360, 0); upright(); }, { min: -360, max: 360 })))));
  out.push(el("div", { className: "chips", role: "group", "aria-label": "Turn a quarter" }, ...["X", "Y", "Z"].map((a, i) => button(`90° ${a}`, "turn", () => { rotate[i] = (rotate[i] + 90) % 360; upright(); })), ...(rotate.some(Boolean) || scale !== 100 ? [button("Reset", "reset", () => { rotate = [0, 0, 0]; scale = 100; upright(); })] : [])));
  out.push(el("div", { className: "stack" }, field("Side on the plate", choice([["keep", "As shown"], ["auto", "Let the slicer choose"]], orient, (v) => { orient = v; touch(); }))),
    note("Printed parts split most easily between layers. Turn yours so the main load runs along the layers, not across them."));
  out.push(el("h3", { textContent: "Also on this plate" }));
  extras.forEach((e, i) => out.push(el("div", { className: "item" }, el("div", { className: "line" }, el("span", { className: "grow", textContent: fileName(e.model), style: "overflow-wrap:anywhere" }), small(`Remove ${fileName(e.model)}`, "trash", () => { extras.splice(i, 1); change(); })),
    el("div", { className: "two" }, !e.attached && field("Copies", number(e.copies ?? 1, (v) => { e.copies = Math.round(clamp(v, 1, 50, 1)); change(); }, { min: 1, max: 50 })), rolls.length > 1 && field("Filament", choice(rolls.map((_, k) => [String(k + 1), String(k + 1)]), String(e.filament ?? 1), (v) => { e.filament = +v; touch(); }))),
    el("label", { className: "line" }, el("input", { type: "checkbox", checked: !!e.attached, onchange: (x: Event) => { e.attached = (x.target as HTMLInputElement).checked; change(); } }), "Belongs in the main part, at its own position"))));
  out.push(button("Add a model", "plus", () => pickFile((f) => work(`Adding ${f.name}…`, async (p) => { extras.push({ model: await upload(f, p), copies: 1, filament: 1 }); change(); }))), note("Added models show up in the toolpaths once you slice."));
  return out;
}

function coloursTab(): HTMLElement[] {
  const s = state!, out: HTMLElement[] = [el("h2", { textContent: "Filaments" })];
  rolls.forEach((r, i) => {
    const used = job && !stale ? job.filaments[i] : undefined;
    out.push(el("div", { className: `item${rolls.length > 1 ? ` click${i === active ? " on" : ""}` : ""}`, onclick: (e: Event) => { if (i !== active && !(e.target as Element).closest("input,select,button")) activate(i); } }, el("div", { className: "line" },
      el("input", { type: "color", value: r.color.toLowerCase(), "aria-label": `Colour of filament ${i + 1}`, oninput: (e: Event) => { r.color = (e.target as HTMLInputElement).value.toUpperCase(); recolor(); }, onchange: () => { touch(); render(); } }),
      el("div", { className: "grow" }, choice(s.filaments.map((f) => [f, f]), r.preset ?? s.filament, (v) => { r.preset = v; active = i; pickPreset({ filament: v }); }, { "aria-label": `Filament ${i + 1}` })),
      rolls.length > 1 && small(`Remove filament ${i + 1}`, "trash", () => {
        rolls.splice(i, 1);
        const shift = (n: number) => n === i + 1 ? 1 : n > i + 1 ? n - 1 : n;
        bodyFilaments = bodyFilaments.map(shift); bands = bands.map((b) => ({ ...b, filament: shift(b.filament) })); for (const e of extras) e.filament = shift(e.filament ?? 1);
        if (rolls.length === 1) { paint = "one"; bands = []; }
        active = Math.min(active, rolls.length - 1);
        touch(); activate(active);
      })), used && used.grams > 0 && el("span", { className: "quiet", textContent: `${used.grams} g${used.wasteGrams ? `, of which ${used.wasteGrams} g purged` : ""}` })));
  });
  if (s.slots === 1) return [...out, note(`${s.printer} has one nozzle and no filament changer, so each print uses one filament. To combine colours, pick a preset with an MMU3 or several tools, or print each colour as its own part and join them.`)];
  out.push(el("div", { style: "margin-top:8px" }, button("Add a filament", "plus", () => { rolls.push({ preset: rolls[0].preset ?? s.filament, color: COLORS[rolls.length % COLORS.length], overrides: {} }); if (paint === "one") paint = (mesh?.counts.length ?? 1) > 1 ? "body" : "height"; touch(); activate(rolls.length - 1); }, { disabled: rolls.length >= s.slots })));
  if (rolls.length < 2) return [...out, note("Add a second filament to colour the part by solid or by height.")];
  const painted = /\.3mf$/i.test(model ?? "");
  out.push(el("h3", { textContent: "Where each goes" }), chips("Where each filament goes", [["one", painted ? "As painted" : "One filament"], ["body", "By solid"], ["height", "By height"]], paint, (v) => { paint = v as typeof paint; recolor(); change(); }));
  if (paint === "one") out.push(note(painted ? "Colours painted onto this 3MF in a slicer are kept. Filament numbers match the ones in the file." : "The whole part uses filament 1. The others are for models you add in the Part section."));
  if (paint === "body") {
    const n = mesh?.counts.length ?? 0;
    if (n < 2) out.push(note("This model is one solid. Colour it by height, or add an inlay in the Part section and mark it as belonging in the main part."));
    else {
      out.push(note(`Click a solid in the view to give it filament ${active + 1}, or choose here.`));
      for (let i = 0; i < n; i++) out.push(el("div", { className: "line", style: "margin-top:6px" }, dot(rolls[(bodyFilaments[i] ?? 1) - 1].color), el("span", { className: "grow", textContent: `Solid ${i + 1}` }), el("div", { style: "width:130px" }, choice(rolls.map((_, k) => [String(k + 1), `Filament ${k + 1}`]), String(bodyFilaments[i] ?? 1), (v) => setBody(i, +v), { "aria-label": `Filament for solid ${i + 1}` }))));
      out.push(note("Solids that share layers make the printer swap filament on every one of them, which purges a lot. By height wastes far less."));
    }
  }
  if (paint === "height") {
    out.push(el("div", { className: "line" }, dot(rolls[0].color), el("span", { textContent: "From the plate: filament 1" })), ...(bands.length ? [el("p", { className: "note", textContent: "Then, from each height up:" })] : []));
    bands.forEach((b, i) => out.push(el("div", { className: "line", style: "margin-top:6px" }, dot(rolls[b.filament - 1].color), el("div", { style: "width:70px" }, number(b.from, (v) => { b.from = clamp(v, 0.1, 5000, b.from); bands.sort((x, y) => x.from - y.from); recolor(); change(); }, { min: 0.1, "aria-label": `Height of change ${i + 1} in mm` })), "mm",
      el("div", { className: "grow" }, choice(rolls.map((_, k) => [String(k + 1), `Filament ${k + 1}`]), String(b.filament), (v) => { b.filament = +v; recolor(); change(); }, { "aria-label": `Filament of change ${i + 1}` })), small(`Remove change ${i + 1}`, "trash", () => { bands.splice(i, 1); recolor(); change(); }))));
    const z = shown === "paths" && layers.length ? layers[+$<HTMLInputElement>("l-range").value - 1].z : undefined, at = z && z < size[2] && !bands.some((b) => Math.abs(b.from - z) < 0.05) ? z : undefined;
    out.push(el("div", { style: "margin-top:9px" }, button(at ? `Change at ${at.toFixed(1)} mm, the layer shown` : "Add a change", "plus", () => {
      const last = bands.at(-1)?.from ?? 0;
      bands.push({ from: Math.max(0.2, Math.round((at ?? last + (Math.max(size[2], 1) - last) / 2) * 10) / 10), filament: Math.min(rolls.length, (bands.at(-1)?.filament ?? 1) % rolls.length + 1) });
      bands.sort((x, y) => x.from - y.from); recolor(); change();
    }, { disabled: bands.length >= 40 })));
  }
  return out;
}
function setBody(i: number, n: number) {
  bodyFilaments = Array.from({ length: mesh!.counts.length }, (_, k) => k === i ? n : bodyFilaments[k] ?? 1);
  recolor(); change();
}

const rollPicker = () => rolls.length > 1 ? [el("div", { className: "chips", role: "group", "aria-label": "Filament to edit" }, ...rolls.map((r, i) => el("button", { "aria-pressed": String(i === active), onclick: () => activate(i) }, dot(r.color), `Filament ${i + 1}`)))] : [];
function nozzleTab(): HTMLElement[] {
  const s = state!, t = s.tabs.find((x) => x.title === "Nozzle")!, r = rolls[active].overrides, [low, high] = s.materialRange;
  const out: HTMLElement[] = [el("h2", { textContent: "Nozzle" })];
  if (s.nozzles.length > 1) out.push(chips("Nozzle size", s.nozzles.map((n) => [n.preset, `${n.size} mm`]), s.printer, (v) => pickPreset({ printer: v })), note("Choose the size that is fitted. Smaller shows finer detail, larger prints faster and makes thicker lines."));
  if (s.hardened) out.push(warn("This filament is abrasive. It needs a hardened nozzle."));
  out.push(...rollPicker(), ...groups(t));
  if (low && high) {
    const now = [t.groups[0].fields[0], t.groups[0].fields[1]].map((f) => +(r[f.key] ?? s.values[f.key]));
    out.splice(out.findIndex((e) => e.textContent === "Flow"), 0, now.some((v) => v < low || v > high) ? warn(`The filament's maker gives ${low} to ${high} °C. SliceBridge won't slice outside that.`) : note(`The filament's maker gives ${low} to ${high} °C.`));
  }
  const live = s.printers.filter((p) => p.connection !== "bambu-connect");
  if (live.length) out.push(el("h3", { textContent: "Heat now" }));
  for (const p of live) {
    if (p.connection === "prusalink") { out.push(note(`${p.id}: PrusaLink can't set temperatures. Use the printer's own screen.`)); continue; }
    const nozzle = el("input", { type: "number", min: "0", max: "300", value: r.nozzle_temperature ?? s.values.nozzle_temperature }), plate = el("input", { type: "number", min: "0", max: "100", placeholder: "leave" });
    const send = (n?: number, b?: number) => work("Sending…", async () => { say((await call<{ message: string }>("panel_heat", { id: p.id, ...(n === undefined ? {} : { nozzle: n }), ...(b === undefined ? {} : { bed: b }) })).message); });
    out.push(el("div", { className: "stack" }, el("strong", { textContent: p.id }), el("div", { className: "two" }, field("Nozzle (°C)", nozzle), field("Plate (°C)", plate)), el("div", { className: "line" },
      button("Heat…", "flame", () => { const n = nozzle.value === "" ? undefined : +nozzle.value, b = plate.value === "" ? undefined : +plate.value; ask(`Heat ${p.id}?`, [[n === undefined ? "" : `Nozzle to ${n} °C.`, b === undefined ? "" : `Plate to ${b} °C.`, "It stays hot until you turn it off."].join(" ")], ["Someone is with the printer"], "Heat", "flame", () => send(n, b)); }),
      button("Turn heat off", "stop", () => send(0, 0)))));
  }
  return out;
}

function settingRow(f: Field, kind: Tab["kind"]): HTMLElement {
  const base = state!.values[f.key] ?? "", mine = kind === "filament" ? rolls[active].overrides : overrides, now = mine[f.key] ?? base, id = `f-${f.key}`;
  const row = el("div", { className: `row${f.key in mine ? " changed" : ""}` });
  const set = (v: string) => { if (v === base || v === "") delete mine[f.key]; else mine[f.key] = v; row.classList.toggle("changed", f.key in mine); touch(); };
  const input = f.type === "bool" ? el("input", { id, type: "checkbox", checked: now === "1", onchange: (e: Event) => set((e.target as HTMLInputElement).checked ? "1" : "0") })
    : f.type === "enum" ? choice([...new Set([...(now ? [now] : [""]), ...f.options!])].map((o) => [o, o || "default"]), now, set, { id })
    : el("input", { id, type: f.type === "text" ? "text" : "number", step: "any", min: f.min ?? "", max: f.max ?? "", value: now, placeholder: "default", onchange: (e: Event) => { const i = e.target as HTMLInputElement; if (f.type !== "text" && !i.checkValidity()) { say(`${f.label} must be from ${f.min} to ${f.max}${f.unit ? ` ${f.unit}` : ""}.`, "bad"); i.value = mine[f.key] ?? base; return; } set(i.value); } });
  row.append(el("label", { htmlFor: id, title: f.key }, f.label, f.unit ? el("span", { className: "u", textContent: ` ${f.unit}`, style: "display:inline" }) : ""), input,
    small(`Reset ${f.label}`, "reset", () => { delete mine[f.key]; change(); }, { className: "undo" }));
  return row;
}
const groups = (t: Tab, wanted: (f: Field) => boolean = () => true) => t.groups.flatMap((g) => { const f = g.fields.filter(wanted); return f.length ? [el("h3", { textContent: g.title }), ...f.map((x) => settingRow(x, t.kind))] : []; });

function settingsPane(): HTMLElement[] {
  const s = state!, tabs = s.tabs.filter((t) => t.title !== "Nozzle"), list = el("div");
  const find = el("input", { id: "find", type: "search", placeholder: "Find a setting", "aria-label": "Find a setting", value: query, oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; fill(); } });
  const fill = () => {
    const q = query.trim().toLowerCase();
    if (q) {
      const hits = s.tabs.flatMap((t) => groups(t, (f) => f.label.toLowerCase().includes(q) || f.key.replaceAll("_", " ").includes(q.replaceAll("_", " "))));
      return list.replaceChildren(...(hits.length ? hits : [note("Nothing by that name here. Any OrcaSlicer setting can be added below by its own name."), ...other()]));
    }
    const t = tabs.find((x) => x.title === settingsTab)!, filament = t.kind === "filament";
    list.replaceChildren(el("div", { className: "chips", role: "tablist", "aria-label": "Kinds of setting" }, ...tabs.map((x) => el("button", { role: "tab", textContent: x.title, "aria-selected": String(x.title === settingsTab), onclick: () => { settingsTab = x.title; fill(); } }))), ...(filament ? rollPicker() : []), ...groups(t), ...other());
  };
  fill();
  const n = Object.keys(overrides).length + rolls.reduce((a, r) => a + Object.keys(r.overrides).length, 0);
  return [el("div", { className: "line" }, el("h2", { className: "grow", textContent: "Settings" }), n > 0 && button(`Undo ${n} change${n > 1 ? "s" : ""}`, "reset", () => { overrides = {}; for (const r of rolls) r.overrides = {}; change(); })), el("div", { className: "find" }, icon("search"), find), list];
}
/** Settings the panel has no field for, by their OrcaSlicer name. */
function other(): HTMLElement[] {
  const known = new Set(state!.tabs.flatMap((x) => x.groups.flatMap((g) => g.fields.map((f) => f.key))));
  const key = el("input", { placeholder: "setting_name", "aria-label": "Setting name" }), value = el("input", { placeholder: "value", "aria-label": "Setting value" });
  return [el("h3", { textContent: "Any other OrcaSlicer setting" }),
    ...Object.keys(overrides).filter((k) => !known.has(k)).map((k) => el("div", { className: "row changed" }, el("label", { textContent: k, style: "overflow-wrap:anywhere" }), el("span", { textContent: overrides[k] }), small(`Reset ${k}`, "reset", () => { delete overrides[k]; change(); }, { className: "undo" }))),
    el("div", { className: "stack" }, el("div", { className: "two" }, key, value), button("Add setting", "plus", () => { if (key.value.trim() && value.value.trim()) { overrides[key.value.trim()] = value.value.trim(); change(); } }))];
}

// Cutting a big part into pieces
const cutKey = (p?: Piece, dowel?: number) => p ? `p${p.id}` : `d${dowel}`;
function cutTab(): HTMLElement[] {
  const s = state!, out: HTMLElement[] = [el("h2", { textContent: "Cut into pieces" })];
  if (!mesh) return [...out, note("Open a model first.")];
  if (cut) return [...out, ...cutResult(cut)];
  out.push(note(tooBig() ? `This part is ${mm(size, 0)} mm. ${s.printer} can take pieces up to ${mm(s.room, 0)} mm.` : "This part already fits. You can still cut it, for example to avoid supports."));
  out.push(chips("How to cut", [["auto", "Fit the printer"], ["grid", "Equal pieces"], ["exact", "Exact places"]], how.way, (v) => { how.way = v as typeof how.way; render(); }));
  if (how.way === "auto") out.push(note("Uses the fewest pieces that fit, and moves cuts a little to where the joints are small but still have room for dowels."));
  if (how.way === "grid") out.push(el("div", { className: "three" }, ...["X", "Y", "Z"].map((a, i) => field(`Along ${a}`, number(how.grid[i], (v) => { how.grid[i] = Math.round(clamp(v, 1, 25, 1)); render(); }, { min: 1, max: 25 })))));
  if (how.way === "exact") out.push(el("div", { className: "three" }, ...["X", "Y", "Z"].map((a, i) => field(`${a} (0 to ${size[i].toFixed(0)})`, el("input", { value: how.exact[i], placeholder: "120, 240", "aria-label": `Cuts along ${a} in mm`, onchange: (e: Event) => { how.exact[i] = (e.target as HTMLInputElement).value; } })))), note("In mm from the part's lowest corner, with commas between."));
  out.push(el("h3", { textContent: "Joints" }),
    el("div", { className: "row" }, el("label", { htmlFor: "c-dowels", textContent: "Dowels and holes" }), el("input", { id: "c-dowels", type: "checkbox", checked: how.dowels, onchange: (e: Event) => { how.dowels = (e.target as HTMLInputElement).checked; render(); } })),
    ...(how.dowels ? [
      el("div", { className: "row" }, el("label", { htmlFor: "c-size", textContent: "Dowel size" }), choice([["", "To suit"], ...["2", "3", "4", "5", "6", "8", "10", "12"].map((d): [string, string] => [d, `${d} mm`])], how.dowel, (v) => { how.dowel = v; }, { id: "c-size" })),
      el("div", { className: "row" }, el("label", { htmlFor: "c-gap" }, "Gap around dowels", el("span", { className: "u", textContent: " mm", style: "display:inline" })), number(how.clearance, (v) => { how.clearance = clamp(v, 0, 1, 0.15); render(); }, { id: "c-gap", min: 0, max: 1 }))] : []),
    el("div", { className: "row" }, el("label", { htmlFor: "c-num", textContent: "Matching numbers on joints" }), el("input", { id: "c-num", type: "checkbox", checked: how.numbers, onchange: (e: Event) => { how.numbers = (e.target as HTMLInputElement).checked; } })));
  out.push(el("div", { style: "margin-top:12px" }, button("Cut into pieces", "scissors", doCut, { className: "main", disabled: !!busy, "data-idle": "" })));
  return out;
}
const doCut = () => work("Cutting…", async () => {
  const args: Record<string, unknown> = { model, printer: state!.printer, scale: scale / 100, rotate, connector: how.dowels ? "dowels" : "none", clearance: how.clearance, numbers: how.numbers };
  if (how.dowels && how.dowel) args.dowel = +how.dowel;
  if (how.way === "grid") args.grid = how.grid;
  if (how.way === "exact") {
    const at = how.exact.map((t) => t.split(/[,;\s]+/).filter(Boolean).map(Number));
    if (at.flat().some((n) => !Number.isFinite(n))) throw new Error("Cut places must be numbers, such as 120, 240.");
    if (!at.flat().length) throw new Error("Give at least one place to cut.");
    args.cuts = { x: at[0], y: at[1], z: at[2] };
  }
  const { id } = await call<{ id: string }>("panel_cut", args);
  await openCut(await finishCut(id));
  await app.updateModelContext({ content: [{ type: "text", text: `The person cut ${cut!.model} in the panel: cut ${cut!.id}, ${cut!.pieces.length} pieces for ${cut!.printer}, ${cut!.joints.length} joints. Files are in ${cut!.guide.replace(/ASSEMBLY.md$/, "")}` }] }).catch(() => {});
});
async function finishCut(id: string): Promise<Cut> { for (;;) { const { cut: c } = await call<{ cut: Cut | null }>("panel_cut_wait", { id }); if (c) return c; } }
async function openCut(c: Cut) {
  const list: PieceMesh[] = [];
  for (const p of c.pieces) {
    const chunks: Uint16Array[] = [];
    let min: number[] = [], span: number[] = [];
    for (let from: number | null = 0; from !== null;) { const r: { min: number[]; size: number[]; data: string; next: number | null } = await call("panel_piece", { id: c.id, piece: p.id, from }); chunks.push(new Uint16Array(bytes(r.data).buffer)); min = r.min; span = r.size; from = r.next; }
    list.push({ id: p.id, chunks, min, size: span, color: PIECE_COLORS[(p.id - 1) % PIECE_COLORS.length] });
  }
  cut = c; chosen = undefined; cutJobs = new Map();
  view.setPieces(list);
  section = "Cut";
  modes(); mode("pieces"); render(); view.look("iso");
  sweep((t) => view.explode(t * +$<HTMLInputElement>("a-range").value / 100), 550);
}
function cutResult(c: Cut): HTMLElement[] {
  const done = [...cutJobs.values()], ready = done.flatMap((j) => j.result ? [j.result] : []), total = c.pieces.length + c.dowels.length;
  const status = (k: string) => { const j = cutJobs.get(k); return !j ? false : j.error ? el("span", { className: "badge", title: j.error, style: "color:var(--bad)" }, icon("alert", 14), "Failed") : j.result ? el("span", { className: "badge" }, icon("check", 14), `${time(j.result.seconds)}, ${j.result.grams} g`) : el("span", { className: "badge" }, icon("loader", 14), "Slicing"); };
  const see = (k: string) => { const j = cutJobs.get(k)?.result; return j ? button("Open", "route", () => work("Loading toolpaths…", () => openJob(j)), { className: "bare" }) : false; };
  const out: HTMLElement[] = [note(`${c.pieces.length} pieces and ${c.joints.length} joints for ${c.printer}. Each file is already turned the way it prints best.`), ...c.warnings.map(warn)];
  for (const p of c.pieces) out.push(el("div", { className: `item click${chosen === p.id ? " on" : ""}`, onclick: (e: Event) => { if (!(e.target as Element).closest("button")) choosePiece(p.id); } },
    el("div", { className: "line" }, dot(PIECE_COLORS[(p.id - 1) % PIECE_COLORS.length]), el("button", { className: "bare grow", style: "justify-content:start;padding:0;min-height:24px;font-weight:600", "aria-pressed": String(chosen === p.id), textContent: `Piece ${p.id}`, onclick: () => choosePiece(p.id) }), status(cutKey(p)), see(cutKey(p))),
    el("span", { className: "quiet", textContent: `${mm(p.size, 0)} mm${p.supports ? ", with support" : ""}${p.brim ? ", with a brim" : ""}${p.joints.length ? `. Joints ${p.joints.join(", ")}` : ""}` }),
    ...(chosen === p.id ? [note(p.advice.join(" "))] : [])));
  for (const d of c.dowels) out.push(el("div", { className: "item" }, el("div", { className: "line" }, icon("cylinder", 14), el("strong", { className: "grow", textContent: `${d.count} dowels, ${d.diameter} × ${d.length} mm` }), status(cutKey(undefined, d.diameter)), see(cutKey(undefined, d.diameter)))));
  if (ready.length === total) out.push(el("table", { style: "margin-top:10px" }, ...([["Print time", time(ready.reduce((a, j) => a + j.seconds, 0))], ["Filament", `${ready.reduce((a, j) => a + j.grams, 0).toFixed(1)} g`], ["Your cost", `${ready.reduce((a, j) => a + j.cost.total, 0).toFixed(2)} ${ready[0].cost.currency}`], ["Quote", `${ready.reduce((a, j) => a + j.cost.quote, 0).toFixed(2)} ${ready[0].cost.currency}`]] as const).map(([a, b]) => el("tr", { className: a === "Print time" ? "sum" : "" }, el("td", { textContent: a }), el("td", { textContent: b })))));
  out.push(el("div", { className: "line", style: "margin-top:12px;flex-wrap:wrap" }, button(done.length ? "Slice all again" : "Slice all pieces", "layers", slicePieces, { className: "main", disabled: !!busy, "data-idle": "" }), button("Cut differently", "scissors", () => { closeCut(); render(); }, { disabled: !!busy, "data-idle": "" })));
  out.push(el("h3", { textContent: "Files and assembly" }), el("p", { className: "note", style: "overflow-wrap:anywhere", textContent: `One STL per piece, the dowels and ASSEMBLY.md, with the order to join them, are in ${c.guide.replace(/[\\/]ASSEMBLY.md$/, "")}` }));
  return out;
}
function choosePiece(id: number) { chosen = chosen === id ? undefined : id; if (shown !== "pieces") mode("pieces"); view.focus(chosen); render(); }
function closeCut() { cut = undefined; view.clearPieces(); if (shown === "pieces") mode(mesh ? "model" : "paths"); modes(); }
const slicePieces = () => work("Slicing every piece…", async (progress) => {
  const c = cut!, { jobs } = await call<{ jobs: { label: string; piece?: number; id: string }[] }>("panel_slice_pieces", { id: c.id, process: state!.process, filament: rolls[0].preset, bed_type: bed, overrides: { ...overrides, ...rolls[0].overrides } });
  const keys = jobs.map((j) => j.piece ? `p${j.piece}` : `d${/([\d.]+) mm/.exec(j.label)![1]}`);
  cutJobs = new Map(jobs.map((j, i) => [keys[i], { id: j.id }]));
  if (section === "Cut") render();
  let n = 0;
  for (const [i, j] of jobs.entries()) {
    progress(`Slicing ${j.label.toLowerCase()} (${++n} of ${jobs.length})…`);
    const entry = cutJobs.get(keys[i])!;
    try { entry.result = await finish(j.id); } catch (e) { entry.error = (e as Error).message; }
    if (cut !== c) return;
    if (section === "Cut") render();
  }
  const failed = [...cutJobs.values()].filter((j) => j.error);
  if (failed.length) throw new Error(`${failed.length} of ${jobs.length} didn't slice. ${failed[0].error}`);
});

function costTab(): HTMLElement[] {
  const c = state!.costs, out: HTMLElement[] = [el("h2", { textContent: "Cost and quote" })], preset = rolls[active].preset ?? state!.filament;
  const n = (v: number) => v.toFixed(2);
  if (job && !stale) {
    const k = job.cost;
    const rows: [string, number][] = [["Filament", k.material], ["Electricity", k.electricity], ["Machine time", k.machine], ["Failed prints", k.failures], ["Labour", k.labour]];
    out.push(el("h3", { textContent: `This print (${k.currency})` }), el("table", {}, ...rows.map(([a, b]) => el("tr", {}, el("td", { textContent: a }), el("td", { textContent: n(b) }))),
      el("tr", { className: "sum" }, el("td", { textContent: "Your cost" }), el("td", { textContent: n(k.total) })),
      el("tr", { className: "sum" }, el("td", { textContent: "Quote" }), el("td", { textContent: n(k.quote) })),
      job.copies > 1 && el("tr", {}, el("td", { textContent: "Quote per part" }), el("td", { textContent: n(k.quotePerPart) }))), note(k.assumptions.join(". ") + "."));
  } else out.push(note(job ? "Slice again to see the cost of this print." : "Slice the part to see what it costs."));
  const perKg = el("input", { type: "number", min: "0", step: "any", value: String(c.filamentPerKg[preset] ?? ""), placeholder: "from the preset" });
  const currency = el("input", { value: c.currency, maxLength: 8 });
  const fields: [keyof CostConfig, string][] = [["electricityPerKwh", "Electricity per kWh"], ["averageWatts", "Average power (W)"], ["machinePerHour", "Machine per hour"], ["labourPerHour", "Labour per hour"], ["labourMinutes", "Labour minutes per job"], ["failurePercent", "Failed prints (%)"], ["markupPercent", "Markup on quotes (%)"]];
  const inputs = fields.map(([k]) => el("input", { type: "number", min: "0", step: "any", value: String(c[k]) }));
  out.push(el("h3", { textContent: "Your prices" }), el("div", { className: "stack" }, field(`${preset}, per kg`, perKg), el("div", { className: "two" }, field("Currency", currency), ...fields.map(([, label], i) => field(label, inputs[i]))),
    button("Save prices", "check", () => work("Saving…", async () => {
      const a: Record<string, unknown> = { currency: currency.value.trim() || "USD", ...Object.fromEntries(fields.map(([k], i) => [k, +inputs[i].value || 0])) };
      if (perKg.value !== "") a.filamentPerKg = { [preset]: +perKg.value };
      state!.costs = (await call<{ costs: CostConfig }>("panel_costs", a)).costs;
      change();
      say(job ? "Saved. Slice again to update the cost." : "Saved.");
    }), { className: "main" })));
  return out;
}

const LINKS = { prusalink: "PrusaLink", "bambu-connect": "Bambu Connect app", "bambu-lan": "LAN Developer Mode (experimental)" };
const cap = (a: string) => a[0].toUpperCase() + a.slice(1);
const slotName = (n: Loaded["slot"]) => n === "external" ? "External spool" : n >= 128 ? `AMS HT ${n - 127}` : `AMS ${"ABCD"[n >> 2]}, slot ${n % 4 + 1}`;
function printersTab(): HTMLElement[] {
  const s = state!, out: HTMLElement[] = [el("h2", { textContent: "Printers" })];
  if (!s.printers.length) out.push(note("None yet. Add one below to send prints straight from here."));
  for (const p of s.printers) {
    const live = el("div", { className: "stack", style: "margin:0" });
    const show = () => work(`Asking ${p.id}…`, async () => {
      const t = (await call<{ status: Status }>("panel_status", { id: p.id })).status;
      const deg = (a?: number, b?: number) => a === undefined ? "–" : `${Math.round(a)}${b ? ` of ${Math.round(b)}` : ""} °C`;
      live.replaceChildren(el("strong", { textContent: [t.state, t.secondsLeft && !t.ready ? `${time(t.secondsLeft)} left` : ""].filter(Boolean).join(", ") }), ...(t.progress !== undefined && !t.ready ? [el("progress", { max: 100, value: t.progress, "aria-label": "Progress" })] : []),
        el("span", { className: "quiet", textContent: `Nozzle ${deg(t.nozzle, t.nozzleTarget)}, plate ${deg(t.bed, t.bedTarget)}${t.nozzleDiameter ? `, ${t.nozzleDiameter} mm nozzle` : ""}` }),
        ...(t.loaded ?? []).filter((x) => x.material).map((x) => el("span", { className: "line quiet" }, dot(x.color ?? "transparent"), `${slotName(x.slot)}: ${x.material}`)));
    });
    const control = (action: string) => ask(`${cap(action)} the print on ${p.id}?`, action === "stop" ? ["A stopped print can't be continued."] : action === "resume" ? ["The printer will start moving."] : [], [], cap(action), action === "pause" ? "pause" : action === "stop" ? "stop" : "play", () => work("Sending…", async () => { say((await call<{ message: string }>("panel_control", { id: p.id, action })).message); }));
    out.push(el("div", { className: "device" }, el("div", { className: "line" }, el("strong", { className: "grow", textContent: p.id }), small(`Remove ${p.id}`, "trash", () => ask(`Remove ${p.id}?`, ["Its saved password or access code is deleted."], [], "Remove", "trash", () => work("Removing…", async () => { s.printers = (await call<{ printers: Printer[] }>("panel_remove_printer", { id: p.id })).printers; render(); })))),
      el("span", { className: "quiet", textContent: `${p.preset}. ${LINKS[p.connection]}${p.host ? `, ${p.host}` : ""}` }), live,
      p.connection !== "bambu-connect" && el("div", { className: "chips", style: "margin:2px 0" }, button("Status", "info", show), button("Pause", "pause", () => control("pause")), button("Resume", "play", () => control("resume")), button("Stop", "stop", () => control("stop")))));
  }
  const prusa = s.printer.startsWith("Prusa");
  const id = el("input", { placeholder: "Workshop printer" }), host = el("input", { placeholder: "192.168.1.20" }), user = el("input", { value: "maker" }), secret = el("input", { type: "password", autocomplete: "off" }), serial = el("input", {}), watts = el("input", { type: "number", min: "0", placeholder: String(s.costs.averageWatts) });
  const link = choice((prusa ? ["prusalink"] : ["bambu-connect", "bambu-lan"]).map((v) => [v, LINKS[v as keyof typeof LINKS]]), prusa ? "prusalink" : "bambu-connect", () => update());
  const more = el("div", { className: "stack", style: "margin:0" });
  const update = () => {
    const h = link.value;
    const parts: (HTMLElement | false)[] = h === "bambu-connect" ? [note("Sliced files open in Bambu's own app on this computer. You start the print there.")] : [
      field("Address", host), h === "prusalink" && field("User name", user), field(h === "prusalink" ? "PrusaLink password" : "Access code", secret), h === "bambu-lan" && field("Serial number", serial),
      note(h === "prusalink" ? "Both are on the printer under Settings, Network, PrusaLink." : "Needs Developer Mode on the printer. Bambu Lab doesn't support it, and it lets anyone on your network with the access code control the printer.")];
    more.replaceChildren(...parts.filter((x) => x !== false));
  };
  update();
  out.push(el("h3", { textContent: "Add a printer" }), note(`Uses the preset chosen above: ${s.printer}`), el("div", { className: "stack" }, field("Name", id), field("Connection", link), more, field("Average power (W)", watts),
    button("Add printer", "plus", () => work("Connecting to the printer…", async () => {
      const local = link.value !== "bambu-connect";
      s.printers = (await call<{ printers: Printer[] }>("panel_save_printer", { id: id.value.trim(), preset: s.printer, connection: link.value, ...(local ? { host: host.value.trim(), secret: secret.value } : {}), ...(link.value === "prusalink" ? { username: user.value.trim() } : {}), ...(link.value === "bambu-lan" ? { serial: serial.value.trim() } : {}), ...(watts.value ? { averageWatts: +watts.value } : {}) })).printers;
      render();
    }), { className: "main" })));
  return out;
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

const bare = (preset: string) => preset.replace(/\d\.\d+(?= nozzle)/, "");
function printDialog() {
  const j = job!, mine = state!.printers.filter((p) => bare(p.preset) === bare(j.printer));
  if (!mine.length) { go("Printers"); return say(`Add your ${j.printer} here first.`); }
  const slots = el("div", { className: "stack" }), connectApp = mine.every((p) => p.connection === "bambu-connect"), several = j.filaments.filter((f) => f.grams).length > 1;
  let picked: (number | null)[] | undefined, known = true, turn = 0;
  const printer = () => mine.find((p) => p.id === which.value)!;
  const which = choice(mine.map((p) => [p.id, p.id]), mine[0].id, () => { match(); });
  const upload = button("Upload only", "upload", () => { $<HTMLDialogElement>("ask").close(); work("Uploading…", async () => say((await call<{ message: string }>("panel_send", { job_id: j.id, printer_id: which.value })).message)); }, { hidden: connectApp });
  const update = ask(connectApp ? "Open in Bambu Connect" : "Start this print?", [field("Printer", which), slots, `${time(j.seconds)}, ${j.grams} g of ${j.filaments.length > 1 ? `${j.filaments.length} filaments` : j.filament}. ${j.nozzle} mm nozzle, ${j.bedType} at ${j.bedTemperature} °C.`, ...j.warnings.map(warn)],
    connectApp ? [] : ["The plate is clear, clean and the right type", several ? "These filaments are loaded" : "This filament is loaded"], connectApp ? "Open" : "Start print", connectApp ? "open" : "play",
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
  scale = 100; rotate = [0, 0, 0]; copies = 1; orient = "keep"; bodyFilaments = []; bands = []; extras = [];
  paint = rolls.length > 1 ? paint : "one";
}
async function openModel(path: string) {
  const turn = ++modelLoad;
  const chunks: Uint16Array[] = [];
  type Part = NonNullable<typeof mesh> & { volume: number; data: string; next: number | null };
  let r: Part | undefined, from: number | null = 0;
  while (from !== null) {
    r = await call<Part>("panel_mesh", { model: path, from });
    if (turn !== modelLoad) return;
    chunks.push(new Uint16Array(bytes(r.data).buffer));
    from = r.next;
  }
  if (model !== path) { job = undefined; stale = false; layers = []; view.clearPaths(); closeCut(); }
  model = path; mesh = r!;
  $("drop").hidden = true;
  view.setModel(chunks, r!.size, r!.counts);
  modes(); mode("model"); recolor(); arrange(); view.look("iso"); stats(); render(); buttons();
}

async function openJob(j: SliceResult) {
  job = j; stale = false;
  stats(); buttons();
  const chunks: Uint8Array[] = [], all: LayerInfo[] = [];
  for (let from: number | null = 0; from !== null;) {
    const r: { layers: LayerInfo[]; data: string; next: number | null } = await call("panel_toolpaths", { job_id: j.id, from });
    if (job?.id !== j.id) return;
    all.push(...r.layers); chunks.push(bytes(r.data)); from = r.next;
  }
  layers = all;
  view.setPaths(chunks, layers, j.filaments.map((f) => f.color));
  $<HTMLInputElement>("l-range").max = String(layers.length);
  byFilament = j.filaments.filter((f) => f.grams).length > 1;
  const used = new Set<number>();
  for (const c of chunks) for (let o = 10; o < c.length; o += 12) used.add(c[o]);
  $("extra").replaceChildren(button("By filament", "palette", () => { byFilament = !byFilament; legend(j, used); }, { id: "by-filament" }));
  legend(j, used);
  modes(); mode("paths"); view.look("iso"); render();
  play(1100);
  if (j.warnings.length) say(j.warnings.join("\n"));
}
function legend(j: SliceResult, used: Set<number>) {
  view.byFilament(byFilament);
  $("by-filament").setAttribute("aria-pressed", String(byFilament));
  const seconds = new Map(j.features.map((f) => [f.name, f.seconds]));
  $("legend").replaceChildren(...(byFilament ? j.filaments.map((f) => el("span", { className: "line", style: "padding:3px 8px" }, dot(f.color), f.preset, el("em", { textContent: `${f.grams} g` })))
    : [...used].sort((a, b) => a - b).map((i) => {
      view.showFeature(i, true);
      const b: HTMLButtonElement = el("button", { "aria-pressed": "true", title: "Show or hide", onclick: () => { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); view.showFeature(i, on); } },
        dot(FEATURE_COLORS[i]), FEATURE_NAMES[i], el("em", { textContent: seconds.has(FEATURE_NAMES[i]) ? time(seconds.get(FEATURE_NAMES[i])!) : "" }));
      return b;
    })));
}
function layer(n: number) {
  $<HTMLInputElement>("l-range").value = String(n);
  view.showLayers(n);
  $("l-now").textContent = `Layer ${n}\nof ${layers.length}\n${layers[n - 1]?.z.toFixed(2)} mm`;
}
/** Runs from 0 to 1. With reduced motion it goes straight to the end. */
function sweep(show: (t: number) => void, ms: number, done?: () => void) {
  stopPlaying();
  if (calm()) { show(1); done?.(); return; }
  const began = performance.now();
  const step = (now: number) => { const t = Math.max(0, Math.min(1, (now - began) / ms)); show(t); if (t < 1) playing = requestAnimationFrame(step); else { playing = 0; done?.(); } };
  playing = requestAnimationFrame(step);
}
const playButton = (on: boolean) => { const b = $("l-play"); b.replaceChildren(icon(on ? "pause" : "play")); b.title = on ? "Pause" : "Watch it print"; b.setAttribute("aria-label", b.title); };
/** Shows the part being built up, from the layer given. */
function play(ms: number, from = 0) { sweep((t) => layer(Math.max(1, Math.round((from + (1 - from) * t) * layers.length))), ms, () => playButton(false)); playButton(!!playing); }
function stopPlaying() { cancelAnimationFrame(playing); playing = 0; playButton(false); }

function stats() {
  const j = job, items: [IconName, string, string][] = j ? [["clock", "Print time", time(j.seconds)], ["weight", "Filament", `${j.grams} g, ${j.metres} m`], ...(j.wasteGrams ? [["recycle", "Purged", `${j.wasteGrams} g`] as [IconName, string, string]] : []), ["coins", "Your cost", `${j.cost.total.toFixed(2)} ${j.cost.currency}`], ["tag", "Quote", `${j.cost.quote.toFixed(2)} ${j.cost.currency}`]] : [];
  $("stats").className = stale ? "stale" : "";
  if (!j) return $("stats").replaceChildren(el("div", { style: "display:block" }, el("span", { className: "quiet", textContent: shown === "pieces" ? "Slice the pieces to see print time, filament and cost" : model ? "Slice it to see print time, filament and cost" : "Open a model to start" })));
  $("stats").replaceChildren(...items.map(([i, a, b]) => el("div", {}, icon(i, 18), el("dt", { textContent: a }), el("dd", { textContent: b }))));
}

/** Big models outlast one tool call, so keep asking. */
async function finish(id: string): Promise<SliceResult> {
  for (;;) { const { job: j } = await call<{ job: SliceResult | null }>("panel_job", { job_id: id }); if (j) return j; }
}

const doSlice = () => work("Slicing with OrcaSlicer…", async () => {
  const s = state!, several = rolls.length > 1;
  const r = await call<{ job?: SliceResult; job_id?: string }>("slice_model", {
    model, printer: s.printer, process: s.process, bed_type: bed, overrides, copies, orient, rotate, scale: scale / 100,
    filaments: rolls.map((x) => ({ preset: x.preset ?? s.filament, color: x.color, overrides: x.overrides })),
    ...(several && paint === "body" && mesh!.counts.length > 1 ? { body_filaments: mesh!.counts.map((_, i) => bodyFilaments[i] ?? 1) } : {}),
    ...(several && paint === "height" && bands.length ? { color_bands: bands } : {}),
    ...(extras.length ? { extra_models: extras } : {}),
  });
  const j = r.job ?? await finish(r.job_id!);
  await openJob(j);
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
const openUpload = (file: File) => work(`Opening ${file.name}…`, async (progress) => {
  const path = await upload(file, progress);
  model = undefined; // the same name may hold a new shape
  reset();
  await openModel(path);
});
let onfile: (f: File) => void = openUpload;
const pickFile = (then: (f: File) => void) => { onfile = then; $("file").click(); };

$("printer").onchange = (e) => pickPreset({ printer: (e.target as HTMLSelectElement).value });
$("filament").onchange = (e) => { rolls[active].preset = (e.target as HTMLSelectElement).value; pickPreset({}); };
$("process").onchange = (e) => pickPreset({ process: (e.target as HTMLSelectElement).value });
$("bed").onchange = (e) => { bed = (e.target as HTMLSelectElement).value; touch(); };
$("slice").onclick = doSlice;
$("print").onclick = printDialog;
$("l-range").oninput = () => { stopPlaying(); layer(+$<HTMLInputElement>("l-range").value); };
$("l-range").onchange = () => { if (section === "Colours") render(); };
$("l-play").onclick = () => { if (playing) return stopPlaying(); const at = +$<HTMLInputElement>("l-range").value / layers.length, from = at >= 1 ? 0 : at; play(7000 * (1 - from), from); };
$("a-range").oninput = () => { stopPlaying(); view.explode(+$<HTMLInputElement>("a-range").value / 100); };
$("cams").append(...(["iso", "top", "front", "side"] as const).map((c) => el("button", { textContent: c === "iso" ? "3D" : cap(c), onclick: () => view.look(c) })));
$("choose").prepend(icon("open"));
$("drop").prepend(icon("upload", 34));
$("choose").onclick = () => pickFile(openUpload);
$<HTMLInputElement>("file").onchange = (e) => { const i = e.target as HTMLInputElement; if (i.files?.[0]) onfile(i.files[0]); onfile = openUpload; i.value = ""; };
view.onpick = (kind, i) => {
  if (kind === "piece") choosePiece(i);
  else if (section === "Colours" && paint === "body" && rolls.length > 1 && mesh!.counts.length > 1) setBody(i, active + 1);
};
const stage = $("stage");
stage.ondragover = (e) => { e.preventDefault(); stage.classList.add("over"); };
stage.ondragleave = (e) => { if (!stage.contains(e.relatedTarget as Node)) stage.classList.remove("over"); };
stage.ondrop = (e) => { e.preventDefault(); stage.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) openUpload(f); };

function expandButton(full: boolean) { $("expand").replaceChildren(icon(full ? "minimize" : "maximize"), full ? "Exit full screen" : "Full screen"); }
function context(c: ReturnType<App["getHostContext"]>) {
  if (!c) return;
  if (c.theme) { applyDocumentTheme(c.theme); if (state) view.setBed(state.bed.area, css("--grid"), css("--plate")); }
  if (c.displayMode) { const full = c.displayMode === "fullscreen"; $("app").classList.toggle("full", full); expandButton(full); }
  if (c.availableDisplayModes) $("expand").hidden = !c.availableDisplayModes.includes("fullscreen");
}
$("expand").onclick = async () => { const r = await app.requestDisplayMode({ mode: app.getHostContext()?.displayMode === "fullscreen" ? "inline" : "fullscreen" }); context({ ...app.getHostContext(), displayMode: r.mode }); };
app.onhostcontextchanged = context;

/** Takes over the choices behind a job that Claude sliced, so the person carries on from it. */
function adopt(j: SliceResult, tabs: Tab[]) {
  const clean = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.replace(/%$/, "")]));
  const filamentKeys = new Set(tabs.filter((t) => t.kind === "filament").flatMap((t) => t.groups.flatMap((g) => g.fields.map((f) => f.key))));
  const all = Object.entries(clean(j.overrides)), shared = all.filter(([k]) => filamentKeys.has(k));
  overrides = Object.fromEntries(all.filter(([k]) => !filamentKeys.has(k)));
  rolls = j.filaments.map((f) => ({ preset: f.preset, color: f.color, overrides: { ...Object.fromEntries(shared), ...clean(f.overrides) } }));
  active = 0; bed = j.bedType; copies = j.copies; orient = j.orient; scale = Math.round(j.scale * 1e4) / 100; rotate = [...j.rotate];
  bodyFilaments = [...j.bodyFilaments]; bands = j.bands.map((b) => ({ ...b })); extras = j.extras.map((e) => ({ ...e }));
  paint = bands.length ? "height" : bodyFilaments.length ? "body" : "one";
}
app.ontoolresult = (r) => {
  const s = r.structuredContent as { state: State; model: string | null; job?: SliceResult; job_id?: string; cut?: Cut; cut_id?: string; scale?: number; rotate?: number[] } | undefined;
  if (r.isError || !s) return say((r.content ?? []).map((c) => c.type === "text" ? c.text : "").join("\n") || "That didn't work", "bad");
  if (s.job) adopt(s.job, s.state.tabs);
  if (s.cut_id) { scale = (s.scale ?? 1) * 100; rotate = s.rotate ?? [0, 0, 0]; section = "Cut"; }
  setState(s.state);
  if (s.model) work(s.cut_id ? "Cutting…" : s.job_id ? "Slicing with OrcaSlicer…" : "Loading the model…", async () => {
    await openModel(s.model!);
    if (s.cut_id) return openCut(s.cut ?? await finishCut(s.cut_id));
    const j = s.job ?? (s.job_id ? await finish(s.job_id) : undefined);
    if (!j) return;
    if (!s.job) { adopt(j, s.state.tabs); recolor(); arrange(); }
    await openJob(j);
  });
};
expandButton(false); playButton(false); modes(); mode("model"); stats(); buttons();
app.connect().then(() => context(app.getHostContext()));
