import { App, applyDocumentTheme } from "@modelcontextprotocol/ext-apps";
import { FEATURE_COLORS, FEATURE_NAMES, View3D, type LayerInfo } from "./view3d.ts";
import type { CostConfig } from "../src/config.ts";
import type { SliceResult } from "../src/orca.ts";
import type { Status } from "../src/printers.ts";
import type { Tab } from "../src/settings.ts";

type Printer = { id: string; preset: string; connection: "prusalink" | "bambu-connect" | "bambu-lan"; host?: string; username?: string; serial?: string; averageWatts?: number; hasSecret: boolean };
type State = {
  engine: string; printer: string; process: string; filament: string; bedType: string; printerPresets: string[]; processes: string[]; filaments: string[];
  beds: { name: string; temperature: number }[]; values: Record<string, string>; tabs: Tab[]; bed: { area: number[][]; height: number }; costs: CostConfig; printers: Printer[];
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Child = Node | string | false | undefined;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (k in e) (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, String(v));
  e.append(...children.filter((c): c is Node | string => !!c));
  return e;
}

const app = new App({ name: "SliceBridge", version: "0.1.0" }, {}, { autoResize: true });
const view = new View3D($("stage"));
let state: State | undefined, job: SliceResult | undefined, model: string | undefined;
let overrides: Record<string, string> = {}, bed: string | undefined, copies = 1, orient = "keep", scale = 100, rotate = [0, 0, 0];
let tab = "Quality", stale = false, busy = 0, layers: LayerInfo[] = [], modelLoad = 0;

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const time = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : m ? `${m} min` : `${s} s`; };
const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

function say(message: string, bad = false) {
  $("msg").hidden = !message;
  $("msg").className = bad ? "bad" : "";
  $("msg").firstElementChild!.textContent = message;
}
async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await app.callServerTool({ name, arguments: args }, { timeout: 11 * 60_000 });
  if (r.isError) throw new Error((r.content ?? []).map((c) => c.type === "text" ? c.text : "").join("\n") || "That didn't work");
  return r.structuredContent as T;
}
async function work<T>(label: string, run: () => Promise<T>): Promise<T | undefined> {
  busy++; buttons(); say(label);
  try { const r = await run(); if ($("msg").firstElementChild!.textContent === label) say(""); return r; }
  catch (e) { say((e as Error).message, true); }
  finally { busy--; buttons(); }
}
function buttons() {
  $<HTMLButtonElement>("slice").disabled = !!busy || !model || !state;
  $("slice").textContent = job && stale ? "Slice again" : "Slice";
  $<HTMLButtonElement>("print").disabled = !!busy || !job || stale;
}
const touch = () => { if (job) stale = true; stats(); buttons(); };

function options(id: string, values: string[], current: string, label: (v: string) => string = (v) => v) {
  $<HTMLSelectElement>(id).replaceChildren(...values.map((v) => el("option", { value: v, textContent: label(v), selected: v === current })));
}
function setState(s: State) {
  const printerChanged = state?.printer !== s.printer;
  state = s;
  if (!bed || !s.beds.some((b) => b.name === bed)) bed = s.beds.some((b) => b.name === s.bedType) ? s.bedType : s.beds[0]?.name;
  options("printer", s.printerPresets, s.printer);
  options("filament", s.filaments, s.filament);
  options("process", s.processes, s.process);
  options("bed", s.beds.map((b) => b.name), bed ?? "", (v) => `${v} (${s.beds.find((b) => b.name === v)!.temperature} °C)`);
  if (printerChanged) { view.setBed(s.bed.area, css("--grid")); if (!model) view.look("iso"); }
  tabs(); buttons();
}
const pickPreset = (change: Partial<State>) => work("Loading presets…", async () => {
  setState((await call<{ state: State }>("panel_state", { printer: state!.printer, process: state!.process, filament: state!.filament, ...change })).state);
  touch();
});

// Settings, cost and printers
const EXTRA = ["Object", "Cost", "Printers"];
function tabs() {
  const names = [...state!.tabs.map((t) => t.title), ...EXTRA];
  $("tabs").replaceChildren(...names.map((n) => el("button", { role: "tab", textContent: n, "aria-selected": n === tab, onclick: () => { tab = n; tabs(); } })));
  const body = $("body");
  if (tab === "Object") body.replaceChildren(...objectTab());
  else if (tab === "Cost") body.replaceChildren(...costTab());
  else if (tab === "Printers") body.replaceChildren(...printersTab());
  else body.replaceChildren(...settingsTab(state!.tabs.find((t) => t.title === tab)!));
}

function settingsTab(t: Tab): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const g of t.groups) {
    out.push(el("h3", { textContent: g.title }));
    for (const f of g.fields) {
      const base = state!.values[f.key] ?? "", now = overrides[f.key] ?? base, id = `f-${f.key}`;
      const row = el("div", { className: `row${f.key in overrides ? " changed" : ""}` });
      const set = (v: string) => { if (v === base || v === "") delete overrides[f.key]; else overrides[f.key] = v; row.classList.toggle("changed", f.key in overrides); touch(); };
      const input = f.type === "bool" ? el("input", { id, type: "checkbox", checked: now === "1", onchange: (e: Event) => set((e.target as HTMLInputElement).checked ? "1" : "0") })
        : f.type === "enum" ? el("select", { id, onchange: (e: Event) => set((e.target as HTMLSelectElement).value) }, ...[...new Set([...(now ? [now] : [""]), ...f.options!])].map((o) => el("option", { value: o, textContent: o || "default", selected: o === now })))
        : el("input", { id, type: f.type === "text" ? "text" : "number", step: "any", min: f.min ?? "", max: f.max ?? "", value: now, onchange: (e: Event) => set((e.target as HTMLInputElement).value) });
      row.append(el("label", { htmlFor: id, title: f.key }, f.label, f.unit ? el("span", { className: "u", textContent: ` ${f.unit}`, style: "display:inline" }) : ""), input,
        el("button", { className: "undo", textContent: "↺", title: "Back to the preset", "aria-label": `Reset ${f.label}`, onclick: () => { delete overrides[f.key]; touch(); tabs(); } }));
      out.push(row);
    }
  }
  const known = new Set(state!.tabs.flatMap((x) => x.groups.flatMap((g) => g.fields.map((f) => f.key))));
  const others = Object.keys(overrides).filter((k) => !known.has(k));
  const key = el("input", { placeholder: "setting_name", "aria-label": "Setting name" }), value = el("input", { placeholder: "value", "aria-label": "Setting value" });
  out.push(el("h3", { textContent: "Any other OrcaSlicer setting" }),
    ...others.map((k) => el("div", { className: "row changed" }, el("label", { textContent: k }), el("span", { textContent: overrides[k] }), el("button", { className: "undo", textContent: "↺", "aria-label": `Reset ${k}`, onclick: () => { delete overrides[k]; touch(); tabs(); } }))),
    el("div", { className: "stack" }, key, value, el("button", { textContent: "Add setting", onclick: () => { if (key.value.trim() && value.value.trim()) { overrides[key.value.trim()] = value.value.trim(); touch(); tabs(); } } })));
  return out;
}

const field = (label: string, input: HTMLElement) => el("label", {}, el("span", { textContent: label }), input);

function objectTab(): HTMLElement[] {
  return [el("div", { className: "stack" },
    field("Copies", el("input", { type: "number", min: "1", max: "100", value: String(copies), onchange: (e: Event) => { copies = Math.max(1, Math.min(100, Math.round(+(e.target as HTMLInputElement).value || 1))); touch(); tabs(); } })),
    field("Scale (%)", el("input", { type: "number", min: "1", max: "100000", value: String(scale), onchange: (e: Event) => { scale = Math.max(1, +(e.target as HTMLInputElement).value || 100); touch(); tabs(); } })),
    ...["X", "Y", "Z"].map((a, i) => field(`Rotate ${a} (°)`, el("input", { type: "number", min: "-360", max: "360", value: String(rotate[i]), onchange: (e: Event) => { rotate[i] = Math.max(-360, Math.min(360, +(e.target as HTMLInputElement).value || 0)); touch(); tabs(); } }))),
    field("Orientation", el("select", { onchange: (e: Event) => { orient = (e.target as HTMLSelectElement).value; touch(); } },
      ...[["keep", "As modelled"], ["auto", "Let OrcaSlicer choose"]].map(([v, t]) => el("option", { value: v, textContent: t, selected: v === orient })))),
    el("button", { textContent: "Open another model", onclick: () => $("file").click() })),
    el("p", { className: "note", textContent: "Layers are the weakest direction of a printed part, so turn it so that the main load runs along them, not across." })];
}

function costTab(): HTMLElement[] {
  const c = state!.costs, out: HTMLElement[] = [];
  const n = (v: number) => v.toFixed(2);
  if (job && !stale) {
    const k = job.cost;
    const rows: [string, number][] = [["Filament", k.material], ["Electricity", k.electricity], ["Machine time", k.machine], ["Failed prints", k.failures], ["Labour", k.labour]];
    out.push(el("h3", { textContent: `This print (${k.currency})` }), el("table", {}, ...rows.map(([a, b]) => el("tr", {}, el("td", { textContent: a }), el("td", { textContent: n(b) }))),
      el("tr", { className: "sum" }, el("td", { textContent: "Your cost" }), el("td", { textContent: n(k.total) })),
      el("tr", { className: "sum" }, el("td", { textContent: "Quote" }), el("td", { textContent: n(k.quote) })),
      job.copies > 1 && el("tr", {}, el("td", { textContent: "Quote per part" }), el("td", { textContent: n(k.quotePerPart) }))), el("p", { className: "note", textContent: k.assumptions.join(". ") + "." }));
  }
  const perKg = el("input", { type: "number", min: "0", step: "any", value: String(c.filamentPerKg[state!.filament] ?? ""), placeholder: "from the preset" });
  const currency = el("input", { value: c.currency, maxLength: 8 });
  const fields: [keyof CostConfig, string][] = [["electricityPerKwh", "Electricity per kWh"], ["averageWatts", "Average power (W)"], ["machinePerHour", "Machine rate per hour"], ["labourPerHour", "Labour rate per hour"], ["labourMinutes", "Labour minutes per job"], ["failurePercent", "Failed prints (%)"], ["markupPercent", "Markup on quotes (%)"]];
  const inputs = fields.map(([k]) => el("input", { type: "number", min: "0", step: "any", value: String(c[k]) }));
  out.push(el("h3", { textContent: "Your prices" }), el("div", { className: "stack" }, field("Currency", currency), field(`${state!.filament}, per kg`, perKg), ...fields.map(([, label], i) => field(label, inputs[i])),
    el("button", { className: "main", textContent: "Save prices", onclick: () => work("Saving…", async () => {
      const a: Record<string, unknown> = { currency: currency.value.trim() || "USD", ...Object.fromEntries(fields.map(([k], i) => [k, +inputs[i].value || 0])) };
      if (perKg.value !== "") a.filamentPerKg = { [state!.filament]: +perKg.value };
      state!.costs = (await call<{ costs: CostConfig }>("panel_costs", a)).costs;
      touch(); tabs();
      if (job) say("Saved. Slice again to update the cost.");
    }) })));
  return out;
}

const LINKS = { prusalink: "PrusaLink", "bambu-connect": "Bambu Connect app", "bambu-lan": "LAN Developer Mode (experimental)" };
function printersTab(): HTMLElement[] {
  const s = state!, out: HTMLElement[] = [];
  for (const p of s.printers) {
    const live = el("span", { className: "note", style: "margin:0" });
    const show = () => work(`Asking ${p.id}…`, async () => {
      const t = (await call<{ status: Status }>("panel_status", { id: p.id })).status;
      const deg = (a?: number, b?: number) => a === undefined ? "–" : `${Math.round(a)}${b ? `/${Math.round(b)}` : ""} °C`;
      live.textContent = [t.state, t.progress !== undefined && !t.ready ? `${Math.round(t.progress)}%` : "", t.secondsLeft && !t.ready ? `${time(t.secondsLeft)} left` : "", `nozzle ${deg(t.nozzle, t.nozzleTarget)}`, `bed ${deg(t.bed, t.bedTarget)}`].filter(Boolean).join(", ");
    });
    const control = (action: string) => ask(`${action[0].toUpperCase()}${action.slice(1)} the print on ${p.id}?`, action === "stop" ? ["A stopped print can't be continued."] : action === "resume" ? ["The printer will start moving."] : [], [], action[0].toUpperCase() + action.slice(1), () => work("Sending…", async () => { say((await call<{ message: string }>("panel_control", { id: p.id, action })).message); }));
    out.push(el("div", { className: "card", style: "margin-top:10px" }, el("strong", { textContent: p.id }), el("span", { textContent: p.preset }), el("span", { className: "note", style: "margin:0", textContent: LINKS[p.connection] + (p.host ? `, ${p.host}` : "") }), live,
      el("div", {}, ...(p.connection === "bambu-connect" ? [] : [el("button", { textContent: "Status", onclick: show }), ...["pause", "resume", "stop"].map((a) => el("button", { textContent: a[0].toUpperCase() + a.slice(1), onclick: () => control(a) }))]),
        el("button", { textContent: "Remove", onclick: () => ask(`Remove ${p.id}?`, ["Its saved password or access code is deleted."], [], "Remove", () => work("Removing…", async () => { s.printers = (await call<{ printers: Printer[] }>("panel_remove_printer", { id: p.id })).printers; tabs(); })) }))));
  }
  const prusa = s.printer.startsWith("Prusa");
  const id = el("input", { placeholder: "Workshop printer" }), host = el("input", { placeholder: "192.168.1.20" }), user = el("input", { value: "maker" }), secret = el("input", { type: "password", autocomplete: "off" }), serial = el("input", {}), watts = el("input", { type: "number", min: "0", placeholder: String(s.costs.averageWatts) });
  const how = el("select", {}, ...(prusa ? ["prusalink"] : ["bambu-connect", "bambu-lan"]).map((v) => el("option", { value: v, textContent: LINKS[v as keyof typeof LINKS] })));
  const more = el("div", { className: "stack" });
  const update = () => {
    const h = how.value;
    const parts: (HTMLElement | false)[] = (h === "bambu-connect" ? [el("p", { className: "note", textContent: "Sliced files open in Bambu's own app on this computer. You start the print there." })] : [
      field("Address", host), h === "prusalink" && field("User name", user), field(h === "prusalink" ? "PrusaLink password" : "Access code", secret), h === "bambu-lan" && field("Serial number", serial),
      el("p", { className: "note", textContent: h === "prusalink" ? "Both are on the printer under Settings, Network, PrusaLink." : "Needs Developer Mode on the printer. Bambu Lab doesn't support it, and it lets anyone on your network with the access code control the printer." })]);
    more.replaceChildren(...parts.filter((x) => x !== false));
  };
  how.onchange = update; update();
  out.push(el("h3", { textContent: "Add a printer" }), el("p", { className: "note", textContent: `Uses the preset chosen above: ${s.printer}` }), el("div", { className: "stack" }, field("Name", id), field("Connection", how), more, field("Average power (W)", watts),
    el("button", { className: "main", textContent: "Add printer", onclick: () => work("Connecting to the printer…", async () => {
      const local = how.value !== "bambu-connect";
      s.printers = (await call<{ printers: Printer[] }>("panel_save_printer", { id: id.value.trim(), preset: s.printer, connection: how.value, ...(local ? { host: host.value.trim(), secret: secret.value } : {}), ...(how.value === "prusalink" ? { username: user.value.trim() } : {}), ...(how.value === "bambu-lan" ? { serial: serial.value.trim() } : {}), ...(watts.value ? { averageWatts: +watts.value } : {}) })).printers;
      tabs();
    }) })));
  return out;
}

/** A dialog whose action stays off until every box is ticked. */
function ask(title: string, lines: (string | HTMLElement)[], checks: string[], action: string, go: () => void) {
  const d = $<HTMLDialogElement>("ask");
  const ok = el("button", { className: "main", textContent: action, disabled: checks.length > 0, onclick: () => { d.close(); go(); } });
  const boxes = checks.map(() => el("input", { type: "checkbox", onchange: () => { ok.disabled = !boxes.every((b) => b.checked); } }));
  d.replaceChildren(el("h2", { textContent: title }), ...lines.map((l) => typeof l === "string" ? el("p", { className: "note", textContent: l }) : l), ...checks.map((c, i) => el("label", { className: "check" }, boxes[i], c)), el("div", { className: "end" }, el("button", { textContent: "Cancel", onclick: () => d.close() }), ok));
  d.showModal();
}

function printDialog() {
  const j = job!, mine = state!.printers.filter((p) => p.preset === j.printer);
  if (!mine.length) { tab = "Printers"; tabs(); return say(`Add your ${j.printer} in the Printers tab first.`); }
  const which = el("select", {}, ...mine.map((p) => el("option", { value: p.id, textContent: p.id })));
  const slot = el("select", {}, el("option", { value: "", textContent: "External spool" }), ...[0, 1, 2, 3].map((n) => el("option", { value: String(n), textContent: `AMS slot ${n + 1}` })));
  const slotField = field("Filament from", slot);
  const printer = () => mine.find((p) => p.id === which.value)!;
  which.onchange = () => { slotField.hidden = printer().connection !== "bambu-lan"; };
  which.onchange(new Event("change"));
  const connectApp = mine.every((p) => p.connection === "bambu-connect");
  const upload = el("button", { textContent: "Upload only", hidden: connectApp, onclick: () => { $<HTMLDialogElement>("ask").close(); work("Uploading…", async () => say((await call<{ message: string }>("panel_send", { job_id: j.id, printer_id: which.value })).message)); } });
  ask(connectApp ? "Open in Bambu Connect" : "Start this print?", [field("Printer", which), slotField, `${time(j.seconds)}, ${j.grams} g of ${j.filament}. ${j.bedType} at ${j.bedTemperature} °C.`, ...j.warnings.map((w) => `Slicer warning: ${w}`)],
    connectApp ? [] : ["The plate is clear, clean and the right type", "This filament is loaded"], connectApp ? "Open" : "Start print",
    () => work("Sending to the printer…", async () => say((await call<{ message: string }>("panel_print", { job_id: j.id, printer_id: which.value, ...(slot.value !== "" && printer().connection === "bambu-lan" ? { ams_slot: +slot.value } : {}) })).message)));
  $("ask").querySelector(".end")!.prepend(upload);
}

// Model and toolpaths
async function openModel(path: string) {
  const turn = ++modelLoad;
  const chunks: Uint16Array[] = [];
  type Part = { size: number[]; volume: number; watertight: boolean; triangles: number; data: string; next: number | null };
  let r: Part | undefined, from: number | null = 0;
  while (from !== null) {
    r = await call<Part>("panel_mesh", { model: path, from });
    if (turn !== modelLoad) return;
    const b = bytes(r.data);
    chunks.push(new Uint16Array(b.buffer));
    from = r.next;
  }
  if (model !== path) { job = undefined; stale = false; view.clearPaths(); $<HTMLButtonElement>("v-paths").disabled = true; }
  model = path;
  $("drop").hidden = true;
  view.setModel(chunks, r!.size, css("--part"));
  const s = r!.size, big = s[2] > state!.bed.height;
  $("info").textContent = `${path.split(/[\\/]/).pop()}, ${s.map((n) => n.toFixed(1)).join(" × ")} mm${r!.watertight ? "" : ", not watertight"}${big ? ", taller than this printer" : ""}`;
  mode("model"); stats(); buttons();
}

async function openJob(j: SliceResult) {
  job = j; stale = false;
  stats(); buttons();
  const chunks: Uint8Array[] = [];
  layers = [];
  for (let from: number | null = 0; from !== null;) {
    const r: { layers: LayerInfo[]; data: string; next: number | null } = await call("panel_toolpaths", { job_id: j.id, from });
    if (job?.id !== j.id) return;
    layers.push(...r.layers); chunks.push(bytes(r.data)); from = r.next;
  }
  view.setPaths(chunks, layers);
  const range = $<HTMLInputElement>("l-range");
  range.max = String(layers.length); // before the value, which it limits
  range.value = range.max;
  $("l-top").textContent = `${layers.length}`;
  const used = new Set<number>();
  for (const c of chunks) for (let o = 10; o < c.length; o += 11) used.add(c[o]);
  const seconds = new Map(j.features.map((f) => [f.name, f.seconds]));
  $("legend").replaceChildren(...[...used].sort((a, b) => a - b).map((i) => {
    const b: HTMLButtonElement = el("button", { "aria-pressed": "true", title: "Show or hide", onclick: () => { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); view.showFeature(i, on); } },
      el("i", { style: `background:${FEATURE_COLORS[i]}` }), FEATURE_NAMES[i], el("em", { textContent: seconds.has(FEATURE_NAMES[i]) ? time(seconds.get(FEATURE_NAMES[i])!) : "" }));
    return b;
  }));
  $<HTMLButtonElement>("v-paths").disabled = false;
  layer(); mode("paths"); view.look("iso");
  if (tab === "Cost") tabs();
  if (j.warnings.length) say(`Slicer warning: ${j.warnings.join("\n")}`);
}
function layer() {
  const n = +$<HTMLInputElement>("l-range").value;
  view.showLayers(n);
  $("l-now").textContent = `Layer ${n}\n${layers[n - 1]?.z.toFixed(2)} mm`;
}
function mode(m: "model" | "paths") {
  view.mode(m);
  $("v-model").setAttribute("aria-pressed", String(m === "model"));
  $("v-paths").setAttribute("aria-pressed", String(m === "paths"));
  $("legend").hidden = $("layers").hidden = m !== "paths";
}
function stats() {
  const j = job, items: [string, string][] = j ? [["Print time", time(j.seconds)], ["Filament", `${j.grams} g, ${j.metres} m`], ["Your cost", `${j.cost.total.toFixed(2)} ${j.cost.currency}`], ["Quote", `${j.cost.quote.toFixed(2)} ${j.cost.currency}`]] : [];
  $("stats").className = stale ? "stale" : "";
  $("stats").replaceChildren(...items.map(([a, b]) => el("div", {}, el("dt", { textContent: a }), el("dd", { textContent: b }))));
}

/** Big models outlast one tool call, so keep asking. */
async function finish(id: string): Promise<SliceResult> {
  for (;;) { const { job: j } = await call<{ job: SliceResult | null }>("panel_job", { job_id: id }); if (j) return j; }
}

const doSlice = () => work("Slicing with OrcaSlicer…", async () => {
  const s = state!;
  const r = await call<{ job?: SliceResult; job_id?: string }>("slice_model", { model, printer: s.printer, process: s.process, filament: s.filament, bed_type: bed, overrides, copies, orient, rotate, scale: scale / 100 });
  const j = r.job ?? await finish(r.job_id!);
  await openJob(j);
  // So Claude knows what the person did here.
  await app.updateModelContext({ content: [{ type: "text", text: `The person sliced ${j.model} in the panel: job ${j.id}, ${j.printer}, ${j.process}, ${j.filament}, ${j.bedType}, changes ${JSON.stringify(j.overrides)}, ${time(j.seconds)}, ${j.grams} g, cost ${j.cost.total} ${j.cost.currency}, quote ${j.cost.quote}. ${j.warnings.join("; ")}` }] }).catch(() => {});
});

async function upload(file: File) {
  await work(`Opening ${file.name}…`, async () => {
    if (!/\.(stl|3mf|obj|ste?p)$/i.test(file.name)) throw new Error("Use an STL, 3MF, OBJ or STEP file.");
    const data = new Uint8Array(await file.arrayBuffer()), size = 720_000;
    let path = "";
    for (let i = 0; i === 0 || i < data.length; i += size) {
      let s = "";
      const part = data.subarray(i, i + size);
      for (let k = 0; k < part.length; k += 8192) s += String.fromCharCode(...part.subarray(k, k + 8192));
      path = (await call<{ path: string }>("panel_upload", { name: file.name, data: btoa(s), first: i === 0, last: i + size >= data.length })).path;
    }
    model = undefined; // the same name may hold a new shape
    await openModel(path);
  });
}

$("printer").onchange = (e) => pickPreset({ printer: (e.target as HTMLSelectElement).value });
$("filament").onchange = (e) => pickPreset({ filament: (e.target as HTMLSelectElement).value });
$("process").onchange = (e) => pickPreset({ process: (e.target as HTMLSelectElement).value });
$("bed").onchange = (e) => { bed = (e.target as HTMLSelectElement).value; touch(); };
$("slice").onclick = doSlice;
$("print").onclick = printDialog;
$("msg-x").onclick = () => say("");
$("l-range").oninput = layer;
$("v-model").onclick = () => mode("model");
$("v-paths").onclick = () => mode("paths");
for (const b of document.querySelectorAll<HTMLElement>("[data-cam]")) b.onclick = () => view.look(b.dataset.cam as "iso");
$("choose").onclick = () => $("file").click();
$<HTMLInputElement>("file").onchange = (e) => { const i = e.target as HTMLInputElement; if (i.files?.[0]) upload(i.files[0]); i.value = ""; };
const stage = $("stage");
stage.ondragover = (e) => { e.preventDefault(); stage.classList.add("over"); };
stage.ondragleave = () => stage.classList.remove("over");
stage.ondrop = (e) => { e.preventDefault(); stage.classList.remove("over"); const f = e.dataTransfer?.files[0]; if (f) upload(f); };

function context(c: ReturnType<App["getHostContext"]>) {
  if (!c) return;
  if (c.theme) { applyDocumentTheme(c.theme); if (state) view.setBed(state.bed.area, css("--grid")); }
  if (c.displayMode) { const full = c.displayMode === "fullscreen"; $("app").classList.toggle("full", full); $("expand").textContent = full ? "Exit full screen" : "Full screen"; }
  if (c.availableDisplayModes) $("expand").hidden = !c.availableDisplayModes.includes("fullscreen");
}
$("expand").onclick = async () => { const r = await app.requestDisplayMode({ mode: app.getHostContext()?.displayMode === "fullscreen" ? "inline" : "fullscreen" }); context({ ...app.getHostContext(), displayMode: r.mode }); };
app.onhostcontextchanged = context;
app.ontoolresult = (r) => {
  const s = r.structuredContent as { state: State; model: string | null; job?: SliceResult; job_id?: string } | undefined;
  if (r.isError || !s) return say((r.content ?? []).map((c) => c.type === "text" ? c.text : "").join("\n") || "That didn't work", true);
  if (s.job) { overrides = { ...s.job.overrides }; for (const k in overrides) overrides[k] = overrides[k].replace(/%$/, ""); bed = s.job.bedType; copies = s.job.copies; orient = s.job.orient; scale = s.job.scale * 100; rotate = [...s.job.rotate]; }
  setState(s.state);
  if (s.model) work(s.job_id ? "Slicing with OrcaSlicer…" : "Loading the model…", async () => { await openModel(s.model!); const j = s.job ?? (s.job_id ? await finish(s.job_id) : undefined); if (j) await openJob(j); });
};
app.connect().then(() => context(app.getHostContext()));
