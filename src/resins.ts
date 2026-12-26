// What the panel needs for resin printers: their resins with tested exposure times, settings, ready-made presets and cost. Slicing itself is in resin.ts.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir, loadConfig, type CostConfig } from "./config.ts";
import type { Colour } from "./colours.ts";
import { ownPrice, priceNote, round, settle, type Cost } from "./cost.ts";
import { failPercent, resinPrice, wastePercent, type Priced } from "./prices.ts";
import known from "./exposures.json" with { type: "json" };
import type { Look } from "./looks.ts";
import type { SliceRequest, SliceResult } from "./orca.ts";
import { resinDefaults, resinPrinters, sliceResin, storable, type ResinPrinter, type ResinResult } from "./resin.ts";
import { unmet } from "./fields.ts";
import { fit, followsReturn, needsOf, STRENGTHS } from "./resin-rules.ts";
import type { Rules } from "./rules.ts";
import type { Field, Tab } from "./settings.ts";

// ---- Kinds of resin. Prices are typical shop prices in USD, washing and curing times starting points: see docs/PRESETS.md.

type Kind = { label: string; perKg: number; density: number; wash: string; cure: string; note?: string };
const ALCOHOL = "in 95% or stronger alcohol";
const KINDS: Record<string, Kind> = {
  standard: { label: "Standard", perKg: 25, density: 1.1, wash: `3 min ${ALCOHOL}`, cure: "4 min" },
  "abs-like": { label: "ABS-like", perKg: 20, density: 1.1, wash: `3 min ${ALCOHOL}`, cure: "5 min" },
  "high-speed": { label: "High speed", perKg: 30, density: 1.1, wash: `3 min ${ALCOHOL}`, cure: "4 min" },
  "plant-based": { label: "Plant-based", perKg: 30, density: 1.1, wash: `3 min ${ALCOHOL}`, cure: "4 min" },
  tough: { label: "Tough", perKg: 40, density: 1.12, wash: `4 min ${ALCOHOL}`, cure: "15 min", note: "Check the bottle: tough resins cure from under 30 seconds to 30 minutes, and too long makes them brittle." },
  "water-wash": { label: "Water-washable", perKg: 30, density: 1.09, wash: "4 min in a tub of water", cure: "4 min", note: "Dry it fully before curing, or it may crack. The used water is still resin waste, so never pour it down a drain." },
  clear: { label: "Clear", perKg: 30, density: 1.1, wash: `3 min ${ALCOHOL}`, cure: "2 min", note: "Too much light turns it yellow." },
  flexible: { label: "Flexible", perKg: 65, density: 1.11, wash: `3 min ${ALCOHOL}`, cure: "25 min", note: "Let it dry fully before curing." },
  castable: { label: "Castable", perKg: 74, density: 1.11, wash: `5 min ${ALCOHOL}, then rinse in fresh alcohol`, cure: "10 min", note: "Follow the bottle: castable resins differ most." },
  dental: { label: "Dental", perKg: 88, density: 1.1, wash: `5 min ${ALCOHOL}`, cure: "5 min", note: "Presets here are for models only, never for anything worn in the mouth." },
  other: { label: "Special", perKg: 40, density: 1.1, wash: `3 min ${ALCOHOL}`, cure: "5 min", note: "Check the bottle for washing and curing." },
};

/** Where a maker's own guide differs from the usual for its kind. All that match count, the last one most. */
const CARE: { name: RegExp; wash?: string; cure?: string; note?: string; source: string }[] = [
  { name: /^Liqcreate (?!Elastomer|Flexible|Premium Flex)/, cure: "30 min", source: "https://www.liqcreate.com/supportarticles/post-curing-3d-print-liqcreate-resin/" },
  { name: /^Liqcreate (Elastomer|Flexible|Premium Flex)/, wash: `2 min ${ALCOHOL}, then 3 min in a fresh bath`, cure: "30 min, the first 5 in water", source: "https://www.liqcreate.com/supportarticles/instructions-3dprinted-flex-soft-premium/" },
  { name: /^Liqcreate Wax Castable/, wash: `3 min ${ALCOHOL}, then 3 min in a fresh bath`, cure: "At least 15 min", source: "https://www.liqcreate.com/supportarticles/working-with-liqcreate-wax-castable-3d-printing-resin/" },
  { name: /^Liqcreate Dental Model Pro/, wash: `2 min ${ALCOHOL}, then 2 min in a fresh bath`, source: "https://www.liqcreate.com/supportarticles/dental-model-pro-3d-resin-instructions/" },
  { name: /^Anycubic (UV )?Tough Resin/, cure: "Under 30 s", note: "Longer makes it brittle and lets it shrink.", source: "https://cdn.shopify.com/s/files/1/0245/5519/2380/files/Anycubic_Tough_Resin_User_Manual_V1.0-EN_2.pdf" },
  { name: /^Siraya Tech Fast \(Tough/, cure: "1 to 2 min", note: "Longer makes it brittle.", source: "https://siraya.tech/pages/abs-like-fast-tough-grey-user-guide" },
  { name: /^Siraya Tech Simple/, wash: "20 to 30 s at a time in water, 2 to 3 min in all", cure: "2 min", source: "https://siraya.tech/pages/simple-resin-user-guide" },
  { name: /^Siraya Tech Sculpt/, cure: "15 min", note: "To stand heat it also needs baking. Follow Siraya's guide.", source: "https://siraya.tech/pages/sculpt-user-guide" },
  { name: /^Phrozen Water.Washable/, wash: "1 min at most in a tub of water", cure: "30 min", source: "https://phrozen3d.com/uploads/Blogs/shopify/Water-Washable_Series_EH_20251104.pdf" },
  { name: /^Phrozen Water.Washable Dental/, wash: "5 min in clean water, without brushing", source: "https://cdn.shopify.com/s/files/1/0282/4218/2226/files/Phrozen_Water_-_Washable_Dental_Model_Resin_User_Guide_.docx.pdf" },
  { name: /^Prusament Resin Flex80/, cure: "60 min", source: "https://blog.prusa3d.com/how-and-what-to-print-with-prusament-resin-flex80_83433/" },
];
/** By name, sold for use in the mouth. The makers' own steps for that aren't here, so the dental model preset leaves them alone. */
const WORN = /^(Power Resins (C&B|C-Temp|Clear Smile|Denture|Night Guard|Surgical Guide|Temp)|Liqcreate Tray)/;
const careOf = (r: { name: string; kind: string }) => Object.assign({ wash: KINDS[r.kind].wash, cure: KINDS[r.kind].cure, note: KINDS[r.kind].note }, ...CARE.filter((c) => c.name.test(r.name)).map(({ name, source, ...c }) => c)) as { wash: string; cure: string; note?: string };

// ---- Resins and their exposure times

type Row = { layer: number; exposure: number; bottomExposure: number; bottomLayers: number; /** the slowest and fastest anyone publishes */ range: [number, number]; source?: string; quality: "maker" | "profile" | "third party" | "guess"; hollowOnly?: boolean };
type Resin = { name: string; brand: string; kind: string; rows: Row[]; colours: Colour[] };

const HEX: Record<string, string> = {
  "prusa orange": "#FF8040", "rich black": "#595959", "transparent clear": "#F3F6F4", "prusa pro green": "#00C48D", "solid grey": "#9C9D9D", "alabaster white": "#D6D7D8", "ivory white": "#E5CCAB", "neutral beige": "#BF9C87", "bright cyan": "#007AA9", "bright magenta": "#AB2E69", "bright yellow": "#CCB529", "grass green": "#007F4A", "anthracite grey": "#808080", "sand stone": "#AE894E", "ultra violet": "#3C3878", "terra brown": "#584135", "classic red": "#A31C25", "brick red": "#7F403A", "transparent red": "#D21B31", "transparent amber": "#FFC107", "transparent green": "#1DAF5E", "transparent blue": "#00107B", amber: "#F8AD07",
  grey: "#8C9196", gray: "#8C9196", "space grey": "#5B6166", "ceramic grey": "#A9ADAE", "easy grey": "#9A9FA3", "dark grey": "#55595D", "metal grey": "#7B8085", "navy grey": "#4A5666", "sonic grey": "#6F757A", "lava grey": "#6B6766", "tough grey": "#74797D", "snow-gray": "#D5D8DA", "model gray": "#9DA2A5",
  black: "#1C1E20", "smoky black": "#2C2E31", "obsidian black": "#141517", "lava black": "#1F1D1D", "rapid black": "#17181A", graphite: "#3A3D40", smoke: "#6E7073", white: "#F4F4F1", "ultra white": "#FAFAF8", "mecha white": "#EDEDEA", "snowman white": "#F7F8F8", "white smoke": "#EDEDEB", creamy: "#F1E6CF", ivory: "#F2EAD3", vanilla: "#F0E3BE", beige: "#DEC9A6",
  clear: "#DDE7EA", translucent: "#DDE7EA", "ultra clear": "#E3ECEF", "high clear": "#E3ECEF", "clear v2": "#DDE7EA", "clear blue": "#5FA9DD", "clear green": "#6CC08B", "clear red": "#DD5A5A", red: "#C8312E", "santa red": "#C21F2B", maroon: "#6E1F2B", "red clay": "#B2573D", "red-clay": "#B2573D", orange: "#EE7B22", pumpkin: "#E8772E", peach: "#F6B493",
  yellow: "#F2C51D", lemon: "#F3E03B", lime: "#A9D13C", green: "#3E9A56", "elf green": "#2B8A57", "mint green": "#9BDCBB", "emerald blue": "#1E8C98", blue: "#2F6FC4", "true blue": "#2456B8", "royal blu": "#274FB0", "slate blue": "#6A6FC9", "medium slate blue": "#7B68EE", violet: "#7A4FB5", purple: "#6E43A6", orchid: "#C46BC4", "glow in dark": "#D6EBC1",
};
const hexOf = (name: string) => HEX[name.toLowerCase().replace(/^neon-/, "").trim()];
const COMMON: Colour[] = ["Grey", "White", "Black", "Clear", "Beige", "Red", "Blue", "Green", "Yellow"].map((n) => [n, hexOf(n)]);
/** The colours named with an exposure, or in the resin's own name. */
function coloursIn(name: string, listed: string[] = []): Colour[] {
  const inside = [...(/\(([^)]+)\)/.exec(name)?.[1] ?? "").split(/[/,]/), ...listed].map((x) => x.trim()).filter((x) => hexOf(x));
  if (inside.length) return [...new Set(inside)].map((n) => [n, hexOf(n)]);
  const word = Object.keys(HEX).sort((a, b) => b.length - a.length).find((w) => new RegExp(`[ -]${w}$`, "i").test(name));
  return word ? [[word[0].toUpperCase() + word.slice(1), HEX[word]]] : COMMON;
}

const table = known as unknown as { date: string; sources: string[]; resins: [name: string, brand: string, kind: string, colours?: string[]][]; printers: Record<string, [resin: number, rows: number[][]][]> };
const QUALITY = ["maker", "profile", "third party"] as const;
const USUAL_BOTTOM = 5;
/** Printers with a colour screen, which lets through about a quarter of the light. Resins on the same screens in the table (Elegoo Mars, Creality LD-002R, Phrozen Shuffle) take 8 to 12 s, and Anycubic gives 9 s and 60 s for the Photon S. */
const COLOUR_SCREEN = /^(Anet N[47]|Anycubic Photon( S| X| Zero)?|EPAX (X1|X10|X156 4K Color)|Elegoo Mars C|FlashForge Explorer MAX|Kelant S400|Longer Orange (10|30|120)|Nova3D (Elfin2?|Bene4)|Peopoly Phenom( L)?|Phrozen Shuffle 16|QIDI (S-Box|Shadow5\.5|Shadow6\.0 Pro)|Voxelab Polaris 5\.5|Wanhao D[78]|Zortrax Inkspire)$/;
/** Exposure against that for 0.05 mm layers: the middle of what the table gives for one resin on one printer (39 pairs at 0.03 mm, 350 at 0.1 mm). */
const THIN = 0.85, THICK = 1.3;
const middle = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)];
const lists = new Map<string, Resin[]>();
function resinsOf(p: ResinPrinter): Resin[] {
  const cached = lists.get(p.preset);
  if (cached) return cached;
  const usual = p.brand === "Prusa" ? 10 : USUAL_BOTTOM, inside = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(v * 100) / 100));
  const found = (table.printers[p.preset] ?? []).map(([i, rows]): Resin => {
    const [name, brand, kind, colours] = table.resins[i];
    return { name, brand, kind, colours: coloursIn(name, colours), rows: rows.map(([layer, exposure, bottomExposure, bottomLayers, source, low = exposure, high = exposure, quality = 0, hollow = 0]) => ({ layer, exposure, bottomExposure, bottomLayers: bottomLayers || usual, range: [low, high], source: table.sources[source], quality: QUALITY[quality], ...(hollow ? { hollowOnly: true } : {}) })) };
  });
  // A colour with its own time is in the entry for it, not in the general one.
  for (const r of found) { const apart = new Set(found.filter((o) => o.name.startsWith(`${r.name} (`)).flatMap((o) => o.colours.map(([n]) => n))), rest = r.colours.filter(([n]) => !apart.has(n)); if (rest.length) r.colours = rest; }
  // Any other bottle: the middle of what is published for this printer, to be checked with a test print.
  const at = (layer: number, k: "exposure" | "bottomExposure") => { const v = found.filter((r) => /standard|abs-like/.test(r.kind)).flatMap((r) => r.rows.filter((x) => x.layer === layer).map((x) => x[k])); return v.length ? middle(v) : undefined; };
  const colour = COLOUR_SCREEN.test(p.preset), base = at(0.05, "exposure") ?? (colour ? 8 : 2.5), bottom = at(0.05, "bottomExposure") ?? (colour ? 60 : 30);
  const guess = (layer: number, times: number): Row => { const e = inside(base * times, p.minExposure, p.maxExposure); return { layer, exposure: e, bottomExposure: inside(bottom, p.minBottomExposure, p.maxBottomExposure), bottomLayers: usual, range: [e, e], quality: "guess" }; };
  const all = [...found, { name: "Other resin", brand: "Other", kind: "standard", colours: COMMON, rows: [guess(0.03, THIN), guess(0.05, 1), guess(0.1, THICK)] }];
  lists.set(p.preset, all);
  return all;
}

// ---- How the plate moves, where the printer's maker gives other figures than UVtools' profile. mm, mm/min and seconds.

const ELEGOO = "https://wiki.elegoo.com/en/resin-settings", ANYCUBIC_WIKI = "https://wiki.anycubic.com/en/filament-and-resin/resin-settings", PHROZEN_SHEET = "https://docs.google.com/spreadsheets/d/1E67ocALDAf7BNviGRMqu2sFZ80k3slcZ4WKMgdnZS3I";
const PHROZEN = "https://phrozen3d.com/en/pages/resin-", ANYCUBIC = "https://store.anycubic.com/blogs/news/resin-settings-for-anycubic-3d-printers", CREALITY = "https://store.creality.com/au/blogs/all/creality-resin-3d-printers-settings";
type Moves = { printer: RegExp; source: string; /** faster than the profile, so only for resins the figures were given for */ own?: true; kinds?: RegExp; /** by name */ resins?: RegExp; move: Record<string, number> };
const lift = (height: number, speed: number, rest?: number) => ({ LiftHeight: height, LiftSpeed: speed, ...(rest === undefined ? {} : { WaitTimeBeforeCure: rest }) });
const MOVES: Moves[] = [
  { printer: /^Phrozen Sonic /, source: `${PHROZEN}sonic-mighty-8k`, move: { TransitionLayerCount: 6 } },
  { printer: /^Phrozen Sonic Mega 8K$/, source: `${PHROZEN}mega-8k`, move: { ...lift(7, 45, 4), BottomLiftHeight: 8, BottomLiftSpeed: 45, BottomWaitTimeBeforeCure: 4, RetractSpeed: 150 } },
  { printer: /^Phrozen Sonic Mighty 8K$/, source: `${PHROZEN}sonic-mighty-8k`, move: { ...lift(8, 60), BottomLiftHeight: 8, BottomLiftSpeed: 60, RetractSpeed: 150 } },
  { printer: /^Phrozen Sonic Mini 8K S$/, source: `${PHROZEN}sonic-mini-8k-s`, move: { ...lift(6, 60, 3), BottomLiftHeight: 6, BottomLiftSpeed: 60, RetractSpeed: 150 } },
  { printer: /^Phrozen Sonic Mini 8K$/, source: `${PHROZEN}mini-8k`, move: { ...lift(6, 60), BottomLiftSpeed: 60 } },
  { printer: /^Phrozen Sonic Mighty Revo$/, source: `${PHROZEN}mighty-revo`, move: { ...lift(8, 60), BottomLiftHeight: 8, BottomLiftSpeed: 60, RetractSpeed: 150 } },
  { printer: /^Phrozen (Sonic Mini( 4K)?|Shuffle 4K)$/, source: PHROZEN_SHEET, move: { ...lift(6, 60), BottomLiftHeight: 6, BottomLiftSpeed: 60 } },
  { printer: /^Phrozen Transform$/, source: PHROZEN_SHEET, move: { ...lift(10, 60), BottomLiftSpeed: 60 } },
  { printer: /^Phrozen /, source: `${PHROZEN}sonic-mighty-8k`, resins: /^Phrozen Onyx Impact Plus/, move: { WaitTimeBeforeCure: 9, BottomWaitTimeBeforeCure: 9 } },
  { printer: /^Elegoo Mars 3$/, source: ELEGOO, move: { LiftSpeed: 80 } },
  { printer: /^Elegoo Mars 4 (Max|DLP)$/, source: ELEGOO, move: { LiftHeight: 7 } },
  { printer: /^Elegoo Saturn 3 Ultra$/, source: ELEGOO, move: { WaitTimeBeforeCure: 1, BottomWaitTimeBeforeCure: 1 } },
  { printer: /^Elegoo Jupiter 2$/, source: ELEGOO, move: { ...lift(9, 60), BottomLiftHeight: 9, BottomLiftSpeed: 60 } },
  { printer: /^Anycubic Photon Mono M(7|7 Pro|7 Max|5|5s|5s Pro)$/, source: ANYCUBIC, own: true, move: { ...lift(8, 360, 0.5), RetractSpeed: 360 } },
  // The store's page gives 5 mm at 180 with other exposure times. These go with the times used here.
  { printer: /^Anycubic Photon P1$/, source: ANYCUBIC_WIKI, own: true, move: { ...lift(9, 360, 2), BottomLiftHeight: 9, BottomWaitTimeBeforeCure: 30, RetractSpeed: 360 } },
  { printer: /^Anycubic Photon P1 Max$/, source: ANYCUBIC_WIKI, own: true, move: { ...lift(12, 360, 2), BottomLiftHeight: 12, BottomWaitTimeBeforeCure: 150, RetractSpeed: 360 } },
  { printer: /^Anycubic Photon P1 Max$/, source: ANYCUBIC_WIKI, own: true, kinds: /^(tough|plant-based|water-wash)$/, move: { WaitTimeBeforeCure: 4 } },
  { printer: /^Anycubic Photon Mono 4 Ultra$/, source: ANYCUBIC, own: true, move: { ...lift(5, 480, 1), RetractSpeed: 480 } },
  { printer: /^Anycubic Photon Mono 4$/, source: ANYCUBIC, own: true, move: { ...lift(6, 240), RetractSpeed: 240 } },
  { printer: /^Anycubic Photon M3 Max$/, source: ANYCUBIC, move: lift(10, 120) },
  { printer: /^Creality Halot (One CL-60|Sky CL-89|Lite CL-89L)$/, source: CREALITY, own: true, move: lift(7, 300, 2) },
  { printer: /^Creality Halot One (Plus CL-79|Pro CL-70)$/, source: CREALITY, own: true, move: lift(7, 180, 1) },
  { printer: /^Creality Halot Max CL-133$/, source: CREALITY, move: lift(7, 60, 1) },
  { printer: /^Creality LD-006$/, source: CREALITY, move: lift(5, 60) },
  { printer: /^Creality Halot (One CL-60|Sky CL-89|Lite CL-89L|One Plus CL-79|One Pro CL-70|Max CL-133)$/, source: CREALITY, kinds: /^castable$/, move: { ...lift(7, 60, 5), BottomLiftSpeed: 60 } },
  { printer: /^Creality LD-006$/, source: CREALITY, kinds: /^castable$/, move: { LiftSpeed: 50, BottomLiftSpeed: 50, WaitTimeBeforeCure: 5 } },
  { printer: /^Creality Halot (One CL-60|Sky CL-89|Lite CL-89L)$/, source: CREALITY, own: true, kinds: /^(abs-like|tough)$/, move: lift(7, 60) },
  { printer: /^Creality Halot (One CL-60|Sky CL-89|Lite CL-89L|Max CL-133)$/, source: CREALITY, own: true, kinds: /^(tough|dental)$/, move: { WaitTimeBeforeCure: 3 } },
  { printer: /^Creality Halot One (Plus CL-79|Pro CL-70)$/, source: CREALITY, own: true, kinds: /^(tough|dental)$/, move: lift(7, 60) },
  { printer: /^Creality Halot X1$/, source: "https://wiki.creality.com/en/halot-series/halot-x1/resin-parameters", move: { LiftSpeed: 180, BottomLiftSpeed: 120 } },
];
/** Soft resins peel badly at speed, so they keep the slower profile. */
const movesOf = (p: ResinPrinter, r: Resin): Record<string, number> => Object.assign({}, ...MOVES.filter((m) => m.printer.test(p.preset) && (!m.own || r.brand === p.brand && r.kind !== "flexible") && (!m.kinds || m.kinds.test(r.kind)) && (!m.resins || m.resins.test(r.name))).map((m) => m.move));

/** What makes a published figure doubtful, to be read before printing. */
function doubt(p: ResinPrinter, r: Resin, row: Row): string | undefined {
  if (row.bottomExposure < row.exposure) return `The source gives the bottom layers less light (${row.bottomExposure} s) than the rest (${row.exposure} s), which may be a slip. Check it before printing.`;
  if (p.preset === "Anycubic Photon P1 Max" && r.brand === "Anycubic") return "Anycubic's own pages differ for this printer, and its store gives shorter times. Print an exposure test first.";
  return undefined;
}

// ---- Settings

const num = (key: string, label: string, unit: string | undefined, min: number, max: number, more?: true): Field => ({ key, label, unit, type: "number", min, max, ...(more ? { more } : {}) });
const flag = (key: string, label: string, more?: true): Field => ({ key, label, type: "bool", ...(more ? { more } : {}) });
const pick = (key: string, label: string, options: readonly string[], more?: true): Field => ({ key, label, type: "enum", options: [...options], ...(more ? { more } : {}) }), hinted = (f: Field, hint: string): Field => ({ ...f, hint }), whole = (f: Field): Field => ({ ...f, whole: true });
/** Values UVtools writes into the printer's file, rather than settings of the slicer. */
const isMotion = (key: string) => /^[A-Z]/.test(key);
/** Settings of our own, worked out into others before slicing, and what they start at. */
const OWN: Record<string, string> = { support_strength: "medium", drain_holes: "0", drain_diameter: "3", edge_blur: "0", size_x: "100", size_y: "100", size_z: "100" };
const RESIN_KEYS = ["exposure_time", "initial_exposure_time", "faded_layers", "TransitionLayerCount"];

function resinTabs(p: ResinPrinter): Tab[] {
  const moves = p.brand !== "Prusa", lifts = moves && !p.tilt;
  /** Only what this printer's file has a place for. */
  const held = (...f: Field[]) => f.filter((x) => p.holds.includes(x.key)), group = (title: string, ...fields: Field[]) => fields.length ? [{ title, fields }] : [], soft = p.holds.includes("greys");
  const one = !p.holds.includes("BottomWaitTimeBeforeCure"), oneReturn = !p.holds.includes("BottomRetractSpeed");
  const tabs: Tab[] = [
    { title: "Screen", kind: "process", groups: [
      ...(soft ? group("Edges", hinted(num("gamma_correction", "Smooth edges, 0 to 1", undefined, 0, 1), "Half-lit pixels along slopes. 0 leaves hard steps"), ...(moves ? [hinted(whole(num("edge_blur", "Soften further", "px", 0, 4)), "Hides layer lines, and blurs fine detail")] : [])) : []),
      ...(moves ? group("Waiting", ...held(num("WaitTimeBeforeCure", one ? "Before light, all layers" : "Before light", "s", 0, 10), num("WaitTimeAfterCure", "After light", "s", 0, 5), num("WaitTimeAfterLift", "After lift", "s", 0, 5))) : []),
      ...(lifts ? group("Lift", ...held(num("LiftHeight", "Height", "mm", 1, 15), num("LiftSpeed", "Speed", "mm/min", 20, 600), num("RetractSpeed", oneReturn ? "Return speed, all layers" : "Return speed", "mm/min", 20, 600))) : []),
      ...(lifts ? group("Lift in two steps", ...held(
        hinted(num("LiftHeight2", "Second height", "mm", 0, 15, true), "Lifted faster, after the height above. 0 for one step"), num("LiftSpeed2", "Second speed", "mm/min", 20, 600, true), hinted(num("RetractHeight2", "Slow return", "mm", 0, 15, true), "The last stretch down, at its own speed"), num("RetractSpeed2", "Slow return speed", "mm/min", 20, 600, true),
      ).filter((f) => f.key !== "RetractSpeed2" || p.holds.includes("RetractHeight2"))) : []),
      ...(moves ? group("Bottom layers", ...held(num("BottomWaitTimeBeforeCure", "Wait before light", "s", 0, 180, true), num("BottomWaitTimeAfterCure", "Wait after light", "s", 0, 5, true), num("BottomWaitTimeAfterLift", "Wait after lift", "s", 0, 5, true),
        ...(lifts ? [num("BottomLiftHeight", "Lift height", "mm", 1, 15, true), num("BottomLiftSpeed", "Lift speed", "mm/min", 20, 200, true), num("BottomRetractSpeed", "Return speed", "mm/min", 20, 600, true), num("BottomLiftHeight2", "Second lift height", "mm", 0, 15, true), num("BottomLiftSpeed2", "Second lift speed", "mm/min", 20, 600, true), num("BottomRetractHeight2", "Slow return", "mm", 0, 15, true), ...(p.holds.includes("BottomRetractHeight2") ? [num("BottomRetractSpeed2", "Slow return speed", "mm/min", 20, 600, true)] : [])] : []))) : []),
      ...(moves ? group("Light", ...held(whole(num("LightPWM", "Power, 0 to 255", undefined, 1, 255, true)), whole(num("BottomLightPWM", "Power, bottom layers", undefined, 1, 255, true)))) : []),
    ] },
    { title: "Exposure", kind: "filament", groups: [
      { title: "Exposure", fields: [num("exposure_time", "Each layer", "s", p.minExposure, Math.min(60, p.maxExposure))] },
      { title: "Bottom layers", fields: [num("initial_exposure_time", "Exposure", "s", p.minBottomExposure, Math.min(120, p.maxBottomExposure)), whole(num("faded_layers", "How many", undefined, 3, 20)), ...held(whole(num("TransitionLayerCount", "Layers to fade to normal", undefined, 0, 20)))] },
    ] },
    { title: "Supports", kind: "process", groups: [
      { title: "Supports", fields: [flag("supports_enable", "Supports"), pick("support_strength", "Strength", STRENGTHS), pick("support_tree_type", "Style", ["default", "branching"]), { key: "support_points_density_relative", label: "Amount", unit: "%", type: "percent", min: 50, max: 300, whole: true, hint: "How close together the tips are" }, flag("support_buildplate_only", "Start on the plate only", true)] },
      { title: "Size", fields: [num("support_head_front_diameter", "Tip", "mm", 0.2, 1.2), hinted(num("support_head_penetration", "Tip depth", "mm", 0.1, 0.8), "How far it goes into the part"), num("support_pillar_diameter", "Post", "mm", 0.5, 3), num("support_object_elevation", "Part above the plate", "mm", 5, 20)] },
      { title: "More sizes", fields: [num("support_head_width", "Tip length", "mm", 1, 4, true), num("support_base_diameter", "Foot width", "mm", 1, 10, true), num("support_base_height", "Foot height", "mm", 0, 5, true)] },
      { title: "Bracing", fields: [pick("support_pillar_connection_mode", "Between posts", ["zigzag", "cross", "dynamic"], true), num("support_max_pillar_link_distance", "Longest brace", "mm", 0, 30, true), num("support_max_bridge_length", "Longest arm", "mm", 1, 30, true), whole(num("support_max_bridges_on_pillar", "Arms on one post", undefined, 0, 10, true)), hinted(num("support_critical_angle", "Arm slope", "°", 15, 75, true), "How steeply arms and braces climb"), num("support_base_safety_distance", "Post to part", "mm", 0, 5, true), hinted(num("branchingsupport_pillar_widening_factor", "Thicker downwards, 0 to 1", undefined, 0, 1, true), "How much branches grow where they meet"), hinted(num("branchingsupport_max_weight_on_model", "Load resting on the part", undefined, 0, 100, true), "0 keeps branches off the part where they can reach the plate")] },
    ] },
    { title: "Pad", kind: "process", groups: [
      { title: "Pad", fields: [flag("pad_enable", "Pad"), num("pad_wall_thickness", "Thickness", "mm", 0.1, 3), num("pad_brim_size", "Edge", "mm", 0.1, 10), flag("pad_around_object", "Around the part", true)] },
      { title: "Shape", fields: [hinted(num("pad_wall_slope", "Side slope", "°", 45, 90, true), "90 is upright. Less is easier to get a scraper under"), hinted(num("pad_max_merge_distance", "Join pads closer than", "mm", 0, 100, true), "Pads further apart stay separate")] },
      { title: "Around the part", fields: [num("pad_object_gap", "Gap", "mm", 0.1, 3, true), num("pad_object_connector_stride", "Between links", "mm", 1, 30, true), num("pad_object_connector_width", "Link width", "mm", 0.1, 3, true), num("pad_object_connector_penetration", "Link depth", "mm", 0, 1, true)] },
    ] },
    { title: "Hollow", kind: "process", groups: [{ title: "Hollow", fields: [flag("hollowing_enable", "Hollow the part"), num("hollowing_min_thickness", "Wall", "mm", 1, 10), flag("drain_holes", "Make drain holes"), hinted(num("drain_diameter", "Hole size", "mm", 1.5, 10), "Under 2 mm they clog easily")] }, { title: "Fine tuning", fields: [num("hollowing_closing_distance", "Fill narrow spaces", "mm", 0, 10, true), num("hollowing_quality", "Accuracy, 0 to 1", undefined, 0, 1, true)] }] },
    { title: "Fit", kind: "process", groups: [
      { title: "Outline", fields: [hinted(num("absolute_correction", "All layers, wider or narrower", "mm", -0.3, 0.3), "Below 0 for holes that come out tight"), num("elefant_foot_compensation", "First layer shrink", "mm", 0, 0.5)] },
      { title: "Make up for shrinking", fields: [hinted(num("size_x", "Width, X", "%", 95, 105), "Size drawn ÷ size measured × 100"), num("size_y", "Depth, Y", "%", 95, 105), num("size_z", "Height, Z", "%", 95, 105)] },
      { title: "Fine tuning", fields: [whole(num("zcorrection_layers", "Light bleed correction", "layers", 0, 10, true)), hinted(num("elefant_foot_min_width", "Shrink no thinner than", "mm", 0, 2, true), "Keeps thin walls on the first layers"), pick("slicing_mode", "Holes in the model", ["regular", "close_holes"], true)] },
    ] },
  ];
  for (const f of tabs.flatMap((t) => t.groups.flatMap((g) => g.fields))) { const needs = needsOf(f.key); if (needs) f.needs = needs; }
  return tabs.map((t) => ({ ...t, groups: t.groups.filter((g) => g.fields.length) }));
}

// ---- Presets

type Recipe = Pick<Look, "name" | "goodFor" | "tradeOff" | "avoid"> & { extra?: true; alone?: true; layer?: number; kinds?: RegExp; needs?: string; rules: Rules };
const HELD = { supports_enable: "1", support_tree_type: "default" };
const RECIPES: Recipe[] = [
  { name: "Tabletop Mini", goodFor: "28 to 32 mm figures with small support marks", tradeOff: "Faint layer lines can show up close. Lean figures back 10 to 15°", avoid: "Heavy models or wide flat areas", layer: 0.05,
    rules: { ...HELD, support_head_front_diameter: "0.4", support_head_penetration: "0.2", support_head_width: "3", support_pillar_diameter: "1", support_points_density_relative: "100", support_object_elevation: ">5" } },
  { name: "Display Detail", goodFor: "Busts and hero figures seen up close", tradeOff: "About 1.7 times as many layers, so a much longer print", avoid: "Heavy parts", layer: 0.03,
    rules: { ...HELD, support_head_front_diameter: "0.3", support_head_penetration: "0.15", support_head_width: "3", support_pillar_diameter: "1", support_points_density_relative: "120", support_object_elevation: ">5", faded_layers: ">6" } },
  { name: "Hollow Figure", goodFor: "Busts and statues of 50 to 100 mm that would waste resin if solid", tradeOff: "Leaves two small holes to plug, needs washing inside, and the shell is weaker", avoid: "Small or thin models", layer: 0.05,
    rules: { ...HELD, hollowing_enable: "1", drain_holes: "1", hollowing_min_thickness: "2", hollowing_quality: "0.7", hollowing_closing_distance: "2", support_head_front_diameter: "0.5", support_head_penetration: "0.3", support_head_width: "3", support_object_elevation: ">5" } },
  { name: "Big Statue", goodFor: "Helmets, props and statues over 100 mm", tradeOff: "Heavier support marks, two holes to plug, and washing inside", avoid: "Parts where holes can't be hidden", layer: 0.05,
    rules: { ...HELD, hollowing_enable: "1", drain_holes: "1", hollowing_min_thickness: "3", hollowing_closing_distance: "2", support_head_front_diameter: "0.8", support_head_penetration: "0.4", support_head_width: "3", support_pillar_diameter: "1.5", support_object_elevation: ">5" } },
  { name: "Strong Hold", goodFor: "Brackets and heavy or tall parts that fall off light supports", tradeOff: "Bigger marks to sand, and more resin because the part stays solid", avoid: "Figures with fine faces or hands", layer: 0.05, kinds: /^(tough|abs-like|standard|high-speed|plant-based|water-wash|clear|other)$/, needs: "a rigid resin",
    rules: { ...HELD, support_head_front_diameter: "0.8", support_head_penetration: "0.4", support_head_width: "3", support_pillar_diameter: "1.5", support_object_elevation: ">5", hollowing_enable: "0" } },
  { name: "Resin Draft", goodFor: "Quick size and fit checks", tradeOff: "Visible steps on curves and larger support marks", avoid: "Figures and jewellery", layer: 0.1, kinds: /^(?!flexible|castable|dental)/, needs: "a rigid resin",
    rules: { ...HELD, support_head_front_diameter: "0.6", support_head_penetration: "0.6", support_head_width: "3", support_pillar_diameter: "1.3", support_object_elevation: ">5" } },
  { name: "Flexible Parts", goodFor: "Gaskets, grips, tyres and stamps", tradeOff: "Large support marks", avoid: "Anything that has to stay stiff", kinds: /^flexible$/, needs: "a flexible resin",
    rules: { ...HELD, hollowing_enable: "0", support_head_front_diameter: "1.2", support_head_penetration: "0.5", support_head_width: "3", support_pillar_diameter: "1.5", support_points_density_relative: "150", support_object_elevation: ">6" } },
  { name: "Jewellery Casting", goodFor: "Rings and small pieces to be cast in metal", tradeOff: "Needs careful washing and a full cure", avoid: "Walls thinner than 0.5 or thicker than 5 mm", layer: 0.05, kinds: /^castable$/, needs: "a castable resin",
    rules: { ...HELD, support_head_front_diameter: "0.4", hollowing_enable: "0" } },
  { name: "Dental Model", goodFor: "Study models and arches printed flat on the plate", tradeOff: "The base can grow slightly", avoid: "Removable dies, or anything worn in the mouth", layer: 0.05, kinds: /^dental$/, needs: "a dental model resin",
    rules: { supports_enable: "0", pad_enable: "0", hollowing_enable: "0", elefant_foot_compensation: ">0.15" } },
  { name: "Exposure Test", goodFor: "Test pieces for a new resin or layer height", tradeOff: "Closed gaps mean less exposure is needed, missing details mean more", avoid: "Real parts", alone: true,
    rules: { supports_enable: "0", pad_enable: "0", hollowing_enable: "0" } },
  { name: "Flat on Plate", extra: true, goodFor: "Bases, tiles, coins and terrain with one flat side", tradeOff: "The base spreads slightly and is harder to pry off", avoid: "Parts without a flat side",
    rules: { supports_enable: "0", pad_enable: "0", hollowing_enable: "0", elefant_foot_compensation: ">0.15" } },
];
const heightName = (n: number) => `${n} mm`;

function resinLooks(p: ResinPrinter, mine: Resin, layer: number): Look[] {
  const all = resinsOf(p).filter((r) => r.brand !== "Other"), near = [...all.filter((r) => r.brand === mine.brand), ...all.filter((r) => r.brand === p.brand), ...all, ...resinsOf(p).filter((r) => r.brand === "Other")];
  const suits = (r: Recipe, x: Resin) => (!r.kinds || r.kinds.test(x.kind)) && !(r.name === "Dental Model" && WORN.test(x.name)), has = (r: Recipe, x: Resin) => !r.layer || x.rows.some((y) => y.layer === r.layer && !y.hollowOnly);
  return RECIPES.map((r) => {
    const { name, goodFor, tradeOff, avoid, rules } = r, split = (own: boolean) => Object.fromEntries(Object.entries(rules).filter(([k]) => RESIN_KEYS.includes(k) === own));
    const out: Look = { id: name.toLowerCase().replaceAll(" ", "-"), name, goodFor, tradeOff, avoid, extra: !!r.extra, alone: !!r.alone, process: split(false), filament: [split(true)], ...(r.layer && r.layer !== layer ? { at: heightName(r.layer) } : {}) };
    if (suits(r, mine) && has(r, mine)) return out;
    const other = near.find((x) => (suits(r, mine) ? x.kind === mine.kind : true) && suits(r, x) && has(r, x)) ?? near.find((x) => suits(r, x) && has(r, x));
    return { ...out, no: suits(r, mine) ? `Needs a resin with an exposure time for ${r.layer} mm layers` : `Needs ${r.needs}`, ...(other ? { fix: { slots: [0], filament: other.name } } : {}) };
  });
}

// ---- State, slicing and cost

export const isResin = (printer?: string) => !!printer && resinPrinters().some((p) => p.preset === printer);
const printerOf = (preset: string) => resinPrinters().find((p) => p.preset === preset)!;
export const resinRoom = (preset: string) => { const [w, d, h] = printerOf(preset).size; return [w - 7, d - 7, h - 12]; };
/** Brands with resin printers, those with exposure times first. */
export function resinBrands(): { name: string; printers: string[] }[] {
  const by = new Map<string, string[]>();
  for (const p of resinPrinters()) by.set(p.brand, [...by.get(p.brand) ?? [], p.preset]);
  const rank = (list: string[]) => list.some((p) => table.printers[p]) ? 0 : 1;
  return [...by].map(([name, printers]) => ({ name, printers: printers.sort((a, b) => a.localeCompare(b, "en", { numeric: true })) })).sort((a, b) => rank(a.printers) - rank(b.printers) || a.name.localeCompare(b.name));
}

const looksLike = (a: string, b: string) => { const w = b.toLowerCase().split(/[ -]+/); return a.toLowerCase().split(/[ -]+/).filter((x) => w.includes(x)).length; };
const heightIn = (process?: string | number) => parseFloat(String(process ?? "")) || undefined;
function choose(p: ResinPrinter, name?: string, process?: string | number): { resin: Resin; row: Row } {
  const all = resinsOf(p), own = all.filter((r) => r.brand === p.brand && r.kind === "standard"), was = table.resins.find((r) => r[0] === name);
  const resin = all.find((r) => r.name === name)
    // The same maker and kind on another printer, or else the printer maker's own standard resin.
    ?? (was && all.filter((r) => r.brand === was[1] && r.kind === was[2]).sort((a, b) => looksLike(b.name, was[0]) - looksLike(a.name, was[0]))[0])
    ?? (was && all.find((r) => r.kind === was[2])) ?? own.find((r) => /^\S+ Standard Resin/.test(r.name)) ?? own.find((r) => /standard/i.test(r.name)) ?? own[0] ?? all.find((r) => r.kind === "standard")!;
  const want = heightIn(process) ?? 0.05, row = [...resin.rows].sort((a, b) => Math.abs(a.layer - want) - Math.abs(b.layer - want))[0];
  return { resin, row };
}
/** PrusaSlicer's own values where a profile says nothing, read out of a file it made. */
const UNSAID = { support_points_density_relative: "100", support_buildplate_only: "0", support_max_pillar_link_distance: "10", support_max_bridges_on_pillar: "3", support_base_safety_distance: "1", pad_brim_size: "1.6", pad_around_object: "0", pad_object_gap: "1", pad_object_connector_stride: "10", pad_object_connector_width: "0.5", pad_object_connector_penetration: "0.3", hollowing_enable: "0", hollowing_min_thickness: "3", hollowing_closing_distance: "2", hollowing_quality: "0.5", zcorrection_layers: "0" };
const valuesFor = (p: ResinPrinter, resin: Resin, row: Row): Record<string, string> => storable(p.format, { ...UNSAID,
  ...Object.fromEntries(Object.entries(resinDefaults(p.preset, row.layer)).map(([k, v]) => [k, v.replace(/%$/, "")])), support_tree_type: "default", branchingsupport_pillar_widening_factor: "0.5", branchingsupport_max_weight_on_model: "10", slicing_mode: "regular", ...OWN, ...(p.holds.includes("BottomRetractSpeed") && !followsReturn(p.holds) ? { BottomRetractSpeed: "100" } : {}), // what UVtools writes when nothing is asked
  ...Object.fromEntries(["TransitionLayerCount", "LiftHeight2", "BottomLiftHeight2", "RetractHeight2", "BottomRetractHeight2", "WaitTimeBeforeCure", "WaitTimeAfterCure", "WaitTimeAfterLift", "BottomWaitTimeAfterCure", "BottomWaitTimeAfterLift"].filter((k) => p.holds.includes(k)).map((k) => [k, "0"])), ...p.notes, ...Object.fromEntries(Object.entries(movesOf(p, resin)).map(([k, v]) => [k, String(v)])),
  layer_height: String(row.layer), exposure_time: String(row.exposure), initial_exposure_time: String(row.bottomExposure), faded_layers: String(row.bottomLayers),
});

export function resinState(q: { printer: string; process?: string; filaments?: string[] }) {
  const p = printerOf(q.printer), [asked] = q.filaments ?? [], { resin, row } = choose(p, asked, q.process), kind = KINDS[resin.kind], all = resinsOf(p);
  const by = new Map<string, string[]>();
  for (const r of all) by.set(r.brand, [...by.get(r.brand) ?? [], r.name]);
  const rank = (n: string) => n === p.brand ? 0 : n === "Other" ? 2 : 1;
  const swapped = asked && asked !== resin.name && table.resins.some((r) => r[0] === asked);
  return {
    tech: "resin" as const, printer: p.preset, process: heightName(row.layer), filament: resin.name, bedType: "", slots: 1, nozzles: [], room: resinRoom(p.preset), layer: [0.01, 0.2],
    screen: { pixels: p.pixels, pixel: p.pixel, size: p.size, format: p.format, tilt: p.tilt, holds: p.holds },
    usual: { ...usualCosts(p), failurePercent: failPercent(resin.kind, "resin"), wastePercent: wastePercent(resin.kind, "resin") }, swaps: swapped ? [{ from: asked, to: resin.name }] : [],
    rolls: [{ preset: resin.name, type: kind.label, values: valuesFor(p, resin, row), range: row.range, hardened: false, colours: resin.colours, resin: { source: row.source, quality: row.quality, hollowOnly: !!row.hollowOnly, wash: careOf(resin).wash, cure: careOf(resin).cure, note: [doubt(p, resin, row), careOf(resin).note].filter(Boolean).join(" ") || undefined, perKg: priceOf(resin.name, resin.kind).perKg }, price: priceOf(resin.name, resin.kind) }],
    processes: [...new Set(resin.rows.map((r) => heightName(r.layer)))], filaments: all.map((r) => r.name),
    makers: [...by].map(([name, filaments]) => ({ name, filaments })).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name)),
    beds: [], tabs: resinTabs(p), looks: resinLooks(p, resin, row.layer), bed: { area: [[0, 0], [p.size[0], 0], [p.size[0], p.size[1]], [0, p.size[1]]], height: p.size[2] },
  };
}

/** Wear and power by the size of the plate: about 7, 10 and 13 inch screens. */
const CLASSES = [{ upTo: 170, watts: 45, wear: 0.08, screen: 70, film: 6 }, { upTo: 240, watts: 60, wear: 0.13, screen: 130, film: 12 }, { upTo: Infinity, watts: 100, wear: 0.25, screen: 200, film: 20 }];
const SCREEN_HOURS = 2000, FILM_LAYERS = 30_000;
/** What the cost uses for a printer where the person has given no price, in USD. */
const usualCosts = (p: ResinPrinter) => { const x = CLASSES.find((c) => p.size[0] <= c.upTo)!; return { resinWatts: x.watts, resinMachinePerHour: x.wear, alcoholPerLitre: 8, disposablesPerPrint: 0.42, filmPrice: x.film, screenPrice: x.screen }; };
/** One litre of alcohol washes about a litre of resin, and no print takes less than 50 ml. */
export function resinCost(r: { printer: string; name: string; ml: number; density: number; seconds: number; layers: number; copies: number; watts?: number }, c: CostConfig): Cost {
  const p = printerOf(r.printer), usual = { ...usualCosts(p), ...Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) } as ReturnType<typeof usualCosts> & CostConfig, of = resinsOf(p).find((x) => x.name === r.name)?.kind ?? "standard", kind = KINDS[of], hours = r.seconds / 3600;
  const priced = priceOf(r.name, of), perKg = ownPrice(r.name, c) ?? priced.perKg, grams = r.ml * r.density, material = grams / 1000 * perKg;
  // Even a tiny print leaves a film of resin on the plate, in the filter and in the wash.
  const lost = Math.max(5 * r.density, grams * (c.wastePercent ?? wastePercent(of, "resin")) / 100), waste = lost / 1000 * perKg;
  const ipa = /water/.test(kind.wash) ? 0 : Math.max(50, r.ml), wash = ipa / 1000 * usual.alcoholPerLitre + usual.disposablesPerPrint, film = usual.filmPrice * r.layers / FILM_LAYERS, screen = usual.screenPrice * hours / SCREEN_HOURS, wear = usual.resinMachinePerHour * hours;
  const watts = r.watts ?? usual.resinWatts, lamp = 40 / 6, electricity = (watts * hours + lamp) / 1000 * c.electricityPerKwh, machine = film + screen + wear;
  const s = settle([["Resin", material], ["Wastage", waste], ["Washing and gloves", wash], ["Electricity", electricity], ["Film and screen", film + screen], ["Machine wear", wear]], c.failurePercent ?? failPercent(of, "resin"), r.copies, c);
  return {
    currency: c.currency, material: round(material), waste: round(waste), electricity: round(electricity), machine: round(machine), ...s,
    used: { ...s.used, filaments: [{ preset: r.name, grams: Math.round(grams * 100) / 100, perKg }], hours, watts, electricityPerKwh: c.electricityPerKwh, machinePerHour: usual.resinMachinePerHour, wash: round(wash), wasteGrams: Math.round(lost * 100) / 100, wastePercent: Math.round(lost / (grams || 1) * 1000) / 10,
      resin: { layers: r.layers, lamp, alcohol: ipa, perLitre: usual.alcoholPerLitre, disposables: usual.disposablesPerPrint, film: usual.filmPrice, filmLayers: FILM_LAYERS, screen: usual.screenPrice, screenHours: SCREEN_HOURS } },
    assumptions: [priceNote(r.name, perKg, c, priced.from), `${watts} W average power, ${round(c.electricityPerKwh)} ${c.currency} per kWh`],
  };
}
/** What a resin costs per kg: its own price, or the usual one for its kind. */
const priceOf = (name: string, kind: string): Priced => resinPrice(name, kind) ?? { perKg: KINDS[kind as keyof typeof KINDS].perKg, from: "kind" };

export type ResinJob = SliceResult & { resin: { ml: number; supportMl?: number; height: number; format: string; checked: boolean } };
/** Slices like any other job, so the rest of the app can open, show and price it. */
export async function resinJob(req: SliceRequest, id: string): Promise<ResinJob> {
  const p = printerOf(req.printer), given = req.filaments?.[0], asked = given?.preset ?? req.filament;
  const own = Object.fromEntries(Object.entries({ ...req.overrides, ...given?.overrides }).map(([k, v]) => [k, String(v)]));
  const height = heightIn(own.layer_height ?? req.process), { resin, row } = choose(p, asked, height), kind = KINDS[resin.kind];
  if ((req.filaments?.length ?? 1) > 1) throw new Error("A resin printer prints one resin at a time.");
  if (req.orient === "auto") throw new Error("The slicer can't choose the side for resin prints. Turn the part yourself, usually about 45°.");
  // What the settings asked for need from each other. The panel has done this already, so for its jobs nothing is left to change.
  const start = valuesFor(p, resin, row), { set, say, wrong } = fit(start, own, p.holds), fields = resinTabs(p).flatMap((t) => t.groups.flatMap((g) => g.fields)), named = (k: string) => fields.find((f) => f.key === k)?.label ?? k;
  const [clash] = Object.entries(wrong).filter(([k]) => k !== "pad_around_object");
  if (clash) throw new Error(`${named(clash[0])}: ${clash[1][0].toLowerCase()}${clash[1].slice(1)}`);
  const moved = Object.entries(set).filter(([k]) => say[k]).map(([k, v]) => `${say[k]}: ${named(k)} is ${v === "1" ? "on" : v === "0" ? "off" : v} now.`), all = { ...set, ...own };
  const process = Object.fromEntries(Object.entries(own).filter(([k]) => !RESIN_KEYS.includes(k))), settings = Object.fromEntries(Object.entries(all).filter(([k]) => !RESIN_KEYS.includes(k) && !isMotion(k) && !(k in OWN) && k !== "layer_height" && !unmet({ needs: needsOf(k) }, (x) => all[x] ?? start[x]))) /* PrusaSlicer would check the sizes of supports that are off, too */, material = Object.fromEntries(Object.entries(own).filter(([k]) => RESIN_KEYS.includes(k)));
  const r = await sliceResin({
    model: req.model, printer: p.preset, ...(all.drain_holes === "1" ? { holes: "auto" as const, ...(all.drain_diameter ? { drain: Number(all.drain_diameter) } : {}) } : {}), stretch: ["size_x", "size_y", "size_z"].map((k) => Number(all[k] ?? 100) / 100), blur: Number(all.edge_blur ?? 0), layerHeight: row.layer, copies: req.copies, scale: req.scale, rotate: req.rotate, extras: req.extras, places: req.places,
    material: { name: resin.name, kind: resin.kind, exposure: Number(material.exposure_time ?? row.exposure), bottomExposure: Number(material.initial_exposure_time ?? row.bottomExposure), bottomLayers: Number(material.faded_layers ?? row.bottomLayers), density: kind.density },
    settings, motion: { ...movesOf(p, resin), ...Object.fromEntries(Object.entries(all).filter(([k]) => isMotion(k)).map(([k, v]) => [k, Number(v)])) },
  }, id);
  const light = r.material, warnings = [
    ...moved,
    ...(asked && asked !== resin.name ? [`There is no exposure time for ${asked} on this printer, so the one for ${resin.name} was used. Choose "Other resin" and set the time from the bottle instead.`] : []),
    ...(height && Math.abs(height - row.layer) > 0.001 ? [`There is no exposure time for ${heightName(height)} layers with ${resin.name}, so it was sliced at ${heightName(row.layer)}.`] : []),
    ...(light.bottomExposure < light.exposure ? [`The bottom layers get less light (${light.bottomExposure} s) than the rest (${light.exposure} s), so the print may not hold on to the plate. Check the time with the resin's maker first.`] : []),
    ...(p.preset === "Creality Halot X1" ? ["It isn't confirmed that this printer's files come out the right way round. Print something small with lettering first."] : []),
    ...r.warnings, ...(row.quality === "guess" && !material.exposure_time ? [`${table.printers[p.preset] ? "The exposure time is a usual one for this printer, not one for your resin." : "No exposure times are known for this printer, so this one is a rough guess."} Check the bottle and print an exposure test first.`] : []), ...(row.hollowOnly ? ["These exposure times are for hollow models only, with walls over 2 mm."] : [])];
  const job: ResinJob = {
    id, model: r.model, printer: r.printer, process: heightName(r.layerHeight), filament: resin.name, bedType: "", bedTemperature: 0, overrides: process, copies: r.copies, orient: "keep", scale: r.scale, rotate: r.rotate,
    filaments: [{ preset: resin.name, material: kind.label, color: given?.color ?? resin.colours[0][1], overrides: material, grams: r.grams, wasteGrams: 0 } as unknown as SliceResult["filaments"][number]],
    changes: 0, bodyFilaments: [], bands: [], extras: r.extras, ...(r.places ? { places: r.places } : {}), nozzle: 0, seconds: r.seconds, grams: r.grams, wasteGrams: 0, metres: 0, layers: r.layers, features: [], warnings,
    cost: resinCost({ printer: p.preset, name: resin.name, ml: r.ml, density: kind.density, seconds: r.seconds, layers: r.layers, copies: r.copies, watts: loadConfig().printers.find((x) => x.preset === p.preset)?.averageWatts }, loadConfig().costs), gcode: r.file, project: r.file,
    resin: { ml: r.ml, ...(r.supportMl === undefined ? {} : { supportMl: r.supportMl }), height: r.height, format: r.format, checked: r.checked },
  };
  keepJob(job);
  return job;
}
export const keepJob = (job: ResinJob) => writeFileSync(join(dataDir(), "jobs", job.id, "slicebridge.json"), JSON.stringify(job));
export type { ResinResult };
