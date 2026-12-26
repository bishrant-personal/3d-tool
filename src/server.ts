#!/usr/bin/env node
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { getUiCapability, registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { acceptedContent, CLIENT_CAPABILITIES_META_KEY, type ClientCapabilities, inputRequired, McpServer, type ServerContext } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { cli } from "./cli.ts";
import { resinPrice } from "./prices.ts";
import { changeConfig, dataDir, findPrinter, lastRate, loadConfig, MONEY, publicPrinter } from "./config.ts";
import { failPercent, filamentPrice, wastePercent } from "./prices.ts";
import { powerOf } from "./power.ts";
import { packLayers, parseGcode, type Layer } from "./gcode.ts";
import { beginCut, getCut, nextCut, roomOf, slicePieces, suggestCut, waitCut } from "./cuts.ts";
import { loadMesh, packView, viewOf, type Mesh } from "./mesh.ts";
import { lieWell } from "./orient.ts";
import { landSummary, orderLand } from "./lands.ts";
import { addModels, colourAsset, deleteAsset, dressFor, flatFor, library, madeFor, ownCopy, placeAssets, renameAsset } from "./library.ts";
import { findModel, keepNewest, MODEL_TYPES, plainName, sliceable } from "./model.ts";
import { cancelJob, filamentSlots, getJob, orcaVersion, profiles, sameButNozzle, wait, type SliceRequest, type SliceResult } from "./orca.ts";
import { checkLoaded, checkMatch, connect, findPrinters, heat, matchFilaments, savePrinter, send, sendAndStart, watch, wayNote, waysOf } from "./printers.ts";
import { clearLog, readLog, record } from "./log.ts";
import { JOINTS, jointName, type Connector } from "./joints.ts";
import type { Cut } from "./split.ts";
import { news, first, product, withHighFlow, type Preset } from "./profiles.ts";
import { rupeeRate } from "./rate.ts";
import { bars, keepBar } from "./bars.ts";
import { coloursOf, makers, roughly } from "./colours.ts";
import { abrasive, bedMax, clogs, drying, hasHighFlow, highFlowTwin, shipped, twoNozzles, type Material } from "./nozzles.ts";
import { looks } from "./looks.ts";
import { checkResin, resinLayers, resinTools } from "./resin.ts";
import { isResin, keepJob, resinBrands, resinState, type ResinJob } from "./resins.ts";
import { beginAny } from "./slice.ts";
import { BED_TYPES, bedTemperatures, fieldValues, TABS, tabsFor } from "./settings.ts";

const PANEL = "ui://slicebridge/panel.html";
const CHUNK = 400_000;
/** Comfortably inside the time chat apps allow a tool call. */
const PATIENCE = Number(process.env.SLICEBRIDGE_WAIT_MS ?? 40_000);

const duration = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
/** On a server of its own: no printer is in reach, so nothing here may connect to one. */
/** Chat apps limit the size of an answer. A page of our own takes more at once, so it needs fewer trips. */
const ROOM = process.env.SLICEBRIDGE_PAGE ? 16 : 2;
const HOSTED = !!process.env.SLICEBRIDGE_ORIGIN;
/** In rupees too, for someone who works in them. */
const money = (n: number, currency: string) => { const c = currency === "USD" ? loadConfig().costs : undefined, rate = c?.showIn === "NPR" ? lastRate(c) : 0; return rate ? `NRs ${(n * rate).toFixed(2)} (${n.toFixed(2)} USD)` : `${n.toFixed(2)} ${currency}`; };

function summary(j: SliceResult): string {
  const changed = Object.entries(j.overrides).map(([k, v]) => `${k}=${v}`).join(", ");
  const resin = (j as Partial<ResinJob>).resin;
  if (resin) return [
    `Job ${j.id}: ${basename(j.model)}${j.copies > 1 ? ` ×${j.copies}` : ""} on ${j.printer}, a resin printer`,
    `${j.process} layers in ${j.filament}${changed ? `; changed: ${changed}` : ""}`,
    `Estimated ${duration(j.seconds)}, ${resin.ml} ml (${j.grams} g)${resin.supportMl ? `, of which ${resin.supportMl} ml is supports and pad` : ""}, ${j.layers} layers`,
    `Cost ${money(j.cost.total, j.cost.currency)}, quote ${money(j.cost.quote, j.cost.currency)}. ${j.cost.assumptions.join("; ")}`, `File for the printer: ${j.gcode}`,
    ...j.warnings.map((w) => `Warning: ${w}`),
  ].join("\n");
  return [
    `Job ${j.id}: ${basename(j.model)}${j.copies > 1 ? ` ×${j.copies}` : ""} on ${j.printer}`,
    `${j.process}; ${j.filaments.length > 1 ? `${j.filaments.length} filaments` : j.filament}; ${j.bedType} at ${j.bedTemperature} °C${changed ? `; changed: ${changed}` : ""}`,
    `Estimated ${duration(j.seconds)}, ${j.grams} g (${j.metres} m), ${j.layers} layers`,
    ...(j.filaments.length > 1 ? [...j.filaments.map((f, i) => `  ${i + 1}. ${f.preset}, ${f.color}: ${f.grams} g`), `${j.changes} filament change${j.changes === 1 ? "" : "s"}, ${j.wasteGrams} g of the filament is purged`] : []),
    `Cost ${money(j.cost.total, j.cost.currency)}, quote ${money(j.cost.quote, j.cost.currency)}. ${j.cost.assumptions.join("; ")}`,
    ...j.warnings.map((w) => `Warning: ${w}`),
  ].join("\n");
}

const cutSummary = (c: Cut) => [
  `Cut ${c.id}: ${basename(c.model)}, ${c.size.map((n) => n.toFixed(0)).join(" × ")} mm, into ${c.pieces.length} pieces (${c.grid.join(" × ")}) for ${c.printer}`,
  ...c.pieces.map((p) => `  Piece ${p.id}: ${p.size.map((n) => n.toFixed(0)).join(" × ")} mm as printed, ${p.side}${p.supports ? ", with support" : ""}${p.brim ? ", with a brim" : ""}; joints ${p.joints.join(", ") || "none"}; ${p.file}`),
  ...c.dowels.map((d) => `  ${d.count} dowels ${d.diameter} × ${d.length} mm: ${d.file}`), ...(c.extras ?? []).map((e) => `  ${e.count} × ${e.name}${e.file ? `: ${e.file}` : e.note ? ` (${e.note})` : ""}`),
  `${c.joints.length} joints, ${c.joints.filter((j) => j.numbered).length} with matching numbers. Holes are ${(2 * c.clearance).toFixed(2)} mm wider than what goes in them.`,
  ...c.joints.filter((j) => j.kind).map((j) => `  Joint ${j.id} (pieces ${j.pieces.join(" and ")}): ${j.kind === "none" ? "flat faces" : `${j.count} × ${jointName(j.kind).toLowerCase()}, ${j.diameter} mm, ${j.depth} mm deep`}, ${j.hold}. ${j.why}`),
  ...(c.suggestion ? [`Suggested joints: ${c.suggestion.connector}. ${c.suggestion.why}`] : []),
  ...c.warnings.map((w) => `Warning: ${w}`),
  `Assembly guide: ${c.guide}`, "Next: slice_pieces makes a separate job for every piece.",
].join("\n");

/** How to turn a model that lies badly in its file, kept as long as the model is. */
const lies = new WeakMap<object, number[] | null>();
const lying = (m: Mesh) => { if (!lies.has(m)) lies.set(m, lieWell(m.bodies) ?? null); return lies.get(m) ?? undefined; };
const getMesh = async (path: string) => loadMesh(await sliceable(findModel(path)));
let toolpaths: { id: string; layers: Layer[] } | undefined;

/** A filament preset leaves retraction to the printer unless it has its own. */
const withPrinter = <T extends Record<string, unknown>>(filament: T, machine: Record<string, unknown>): T => {
  const out: Record<string, unknown> = { ...filament };
  for (const f of TABS.flatMap((t) => t.kind === "filament" ? t.groups.flatMap((g) => g.fields) : [])) if (f.key.startsWith("filament_") && [undefined, "", "nil"].includes(first(out[f.key]))) out[f.key] = machine[f.key.slice(9)];
  return out as T;
};

/** Everyday filaments before the special ones, when one has to be suggested. */
const oddity = (preset: string) => { const p = product(preset); return /aero|support|foam|tough|wood|glow|marble|metal|sparkle|galaxy|-?[CG]F\b|lite|85A|90A|AMS/i.test(p) ? 2 : /basic|95A|^\S+ (PLA|PETG|ABS|ASA|TPU|PC)$/i.test(p) ? 0 : 1; };

async function panelState(q: { printer?: string; process?: string; filament?: string; filaments?: string[]; high_flow?: boolean; /** the filaments come from another printer */ moved?: boolean }) {
  const pr = await profiles();
  const { printers, costs } = loadConfig();
  const printer = q.printer ?? printers[0]?.preset ?? "Bambu Lab P1S 0.4 nozzle", resin = resinBrands();
  // The resin list writes FlashForge and QIDI.
  const sameBrand = (b: { name: string }, x: { name: string }) => b.name.toLowerCase().startsWith(x.name.toLowerCase());
  const brands = [...pr.brands().map((b) => ({ ...b, resin: resin.find((x) => sameBrand(b, x))?.printers ?? [] })), ...resin.filter((x) => !pr.brands().some((b) => sameBrand(b, x))).map((x) => ({ name: x.name, start: x.printers[0], printers: [], resin: x.printers }))];
  const shared = { brandNews: news(pr), hosted: HOSTED, engine: await orcaVersion(), brands, costs, bars: bars(), printers: printers.map(publicPrinter), resinReady: !!resinTools().slicer && !!resinTools().converter };
  if (isResin(printer)) return { ...shared, ...resinState({ printer, process: q.process, filaments: q.filaments ?? (q.filament ? [q.filament] : []) }), ways: HOSTED ? [] : await waysOf(printer) };
  const same = pr.printers().filter((p) => sameButNozzle(p.name, printer));
  const d = pr.defaults(printer), vendor = pr.vendorOf(printer);
  const processes = pr.compatible(printer, "process"), filaments = pr.compatible(printer, "filament");
  const known = pr.cleanPrinter(printer), m = pr.resolve(vendor, "machine", printer), slots = filamentSlots(known, vendor, [m.nozzle_diameter].flat().length, m.change_filament_gcode), size = Number(first(m.nozzle_diameter)) || 0.4, fitted = shipped(known), names = pr.printers().map((p) => p.name);
  // Another printer or nozzle keeps the person's choices: the same product where there is one, or else the same material.
  const process = pr.carry(printer, "process", q.process) ?? d.process, flow = q.high_flow && hasHighFlow(printer, size) ? withHighFlow : (x: Preset) => x, base = flow(pr.resolve(vendor, "process", process));
  const asked = (q.filaments?.length ? q.filaments : [q.filament]).slice(0, slots), swaps: { from: string; to: string }[] = [];
  const rolls = asked.map((name) => {
    const preset = pr.carry(printer, "filament", name, q.moved) ?? d.filament, f = flow(pr.resolve(vendor, "filament", preset));
    if (name && product(name) !== product(preset)) swaps.push({ from: product(name), to: product(preset) });
    return { preset, filament: f, type: first(f.filament_type), values: fieldValues(base, withPrinter(f, m)), temps: bedTemperatures(f), colours: coloursOf(preset), ...(roughly(preset) ? { roughly: true } : {}), price: filamentPrice(preset, first(f.filament_type), Number(first(f.filament_cost)) || 0),
      range: [Number(first(f.nozzle_temperature_range_low)) || 0, Number(first(f.nozzle_temperature_range_high)) || 0], dry: drying(preset, first(f.filament_type)), hardened: abrasive(preset, first(f.filament_type), Number(first(f.required_nozzle_HRC)) || 0), clogs: clogs(preset, first(f.filament_type), size), clogsFast: clogs(preset, first(f.filament_type), size, true) };
  });
  // OrcaSlicer's own rule: each filament's temperature has to lie within what the others allow.
  if (q.process && product(q.process) !== product(process)) swaps.push({ from: product(q.process), to: product(process) });
  const heat = (r: typeof rolls[number]) => Number(r.values.nozzle_temperature) || 0;
  const pair = rolls.flatMap((a, i) => rolls.flatMap((b, k) => k > i && [[a, b], [b, a]].some(([x, y]) => y.range[1] > 0 && (heat(x) < y.range[0] || heat(x) > y.range[1])) ? [[i, k]] : []))[0];
  const beds = BED_TYPES.filter((b) => rolls.every((r) => r.temps[b])).map((name) => ({ name, temperature: rolls[0].temps[name] }));
  const groups = makers(pr, vendor, filaments, rolls.map((r) => r.preset)), mine = groups.find((g) => g.filaments.includes(rolls[0].preset));
  const others = {
    nozzles: same.map((p) => ({ size: Number(/(\d\.\d+) nozzle/.exec(p.name)?.[1]) || 0, preset: p.name })).sort((a, b) => a.size - b.size),
    // The same maker's filament is suggested first, then the general ones.
    filaments: [...new Set([mine, ...groups])].flatMap((g) => [...(g?.filaments ?? [])].sort((a, b) => oddity(a) - oddity(b))).map((preset) => { const f = pr.resolve(vendor, "filament", preset), temps = bedTemperatures(f), at = (k: string) => Number(first(f[k])) || 0; return { preset, type: pr.typeOf(preset), heat: Math.max(at("nozzle_temperature"), at("nozzle_temperature_initial_layer")), range: [at("nozzle_temperature_range_low"), at("nozzle_temperature_range_high")], plate: temps[pr.bedFor(printer, temps)] }; }),
  };
  const area = (m.printable_area as string[]).map((p) => p.split("x").map(Number)), usual = pr.bedFor(printer, rolls[0].temps);
  return {
    ...shared, tech: "filament" as const, usual: { averageWatts: powerOf(pr.systemPrinter(printer), rolls[0].type, { averageWatts: undefined }, printers.find((x) => sameButNozzle(x.preset, printer))?.averageWatts).watts, failurePercent: Math.max(...rolls.map((r) => failPercent(r.type, "filament"))), wastePercent: Math.max(...rolls.map((r) => wastePercent(r.type, "filament"))) }, ways: HOSTED ? [] : await waysOf(printer), wayNote: wayNote(known), printer, process, filament: rolls[0].preset, swaps,
    bedType: beds.some((b) => b.name === usual) ? usual : beds[0]?.name ?? usual, slots, nozzles: others.nozzles, fitted: { ...fitted, material: fitted.material as Material, highFlow: hasHighFlow(printer, size), sides: twoNozzles(printer), twin: highFlowTwin(printer).find((n) => names.includes(n)) }, room: await roomOf(printer),
    layer: [Number(first(m.min_layer_height)) || 0, Number(first(m.max_layer_height)) || 10],
    rolls: rolls.map(({ filament, temps, ...r }) => r),
    clash: pair ? `Filaments ${pair[0] + 1} and ${pair[1] + 1} (${rolls[pair[0]].type} and ${rolls[pair[1]].type}) need different nozzle temperatures, so they can't share a print.` : !beds.length ? "No plate suits all of these filaments, so they can't share a print." : undefined,
    processes, filaments, makers: groups, beds, tabs: tabsFor(m, vendor, bedMax(known)), looks: looks(printer, vendor, m, rolls, rolls[0].values, others),
    bed: { area, height: Number(first(m.printable_height)) },
  };
}

const settings = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), turn = z.array(z.number().min(-360).max(360)).length(3);
const placeShape = z.strictObject({ at: z.array(z.number().min(-2000).max(2000)).length(2).optional(), rotate: turn.optional(), scale: z.number().min(0.001).max(1000).optional() });
const requestShape = {
  model: z.string().describe("Path of an STL, 3MF, OBJ or STEP file on the computer running SliceBridge"),
  printer: z.string().optional().describe('Exact printer preset, e.g. "Bambu Lab P1S 0.4 nozzle" or "Prusa CORE One HF 0.4 nozzle". Defaults to the first configured printer.'),
  process: z.string().optional().describe("Process preset; defaults to the printer's own default"),
  filament: z.string().optional().describe("Filament preset; defaults to the printer's own default"),
  bed_type: z.enum(BED_TYPES as [string, ...string[]]).optional().describe("Build plate; defaults to the one the printer ships with"),
  overrides: settings.optional().describe('OrcaSlicer settings to change, e.g. {"sparse_infill_density": 40, "wall_loops": 4, "enable_support": true}. See get_settings.'),
  nozzle: z.number().min(0.1).max(2).optional().describe("Slice for another nozzle size of this printer, in mm. Presets are picked to match."),
  nozzle_material: z.enum(["brass", "stainless", "hardened", "carbide"]).optional().describe("What the fitted nozzle is made of. Defaults to what the printer ships with. Only decides whether abrasive filaments get a warning"),
  high_flow: z.boolean().optional().describe("A high flow nozzle is fitted, on Bambu Lab printers that have one. Prusa has HF printer presets instead"),
  filaments: z.array(z.strictObject({ nozzle: z.number().int().min(1).max(2).optional().describe("On H2D, H2C and X2D: 1 is the left (X2D: main) nozzle, 2 the right (auxiliary). Leave out to let OrcaSlicer choose"), preset: z.string().optional(), color: z.string().optional().describe("#RRGGBB"), overrides: settings.optional().describe("Filament settings for this one only") })).min(1).max(16).optional().describe("Several filaments or colours, numbered from 1. Replaces filament. The printer needs an AMS, MMU or several tools. A 3MF painted in a slicer keeps its painted colours."),
  body_filaments: z.array(z.number().int().min(1).max(16)).max(64).optional().describe("Filament number for each separate solid in the file, largest first (STEP files, and 3MF files with several objects, keep their own order). open_slicer says how many there are."),
  color_bands: z.array(z.strictObject({ from: z.number().positive().describe("Height in mm"), filament: z.number().int().min(1).max(16) })).max(40).optional().describe("Change filament from a height upwards. Purges far less than colouring bodies that share layers."),
  extra_models: z.array(z.strictObject({ model: z.string(), copies: z.number().int().min(1).max(50).optional(), filament: z.number().int().min(1).max(16).optional(), scale: z.number().min(0.001).max(1000).optional(), rotate: turn.optional(), places: z.array(placeShape).min(1).max(50).optional().describe("As for the main model"), attached: z.boolean().optional().describe("Part of the main model, exported in the same position, such as inlaid text") })).max(20).optional().describe("More models on the same plate"),
  copies: z.number().int().min(1).max(100).optional(),
  places: z.array(placeShape).min(1).max(100).optional().describe("One for each copy, instead of copies: how it is turned and scaled, and at: its middle as [x, y] in mm from the middle of the plate. Give at to every object on the plate, or to none to have it arranged"),
  orient: z.enum(["keep", "auto"]).optional().describe("keep (default), or auto (OrcaSlicer chooses)"),
  rotate: turn.optional().describe("Degrees to turn the part about X, Y and Z before slicing"),
  scale: z.number().min(0.001).max(1000).optional().describe("1 is actual size in mm; 25.4 for a part drawn in inches"),
};
type RequestArgs = z.infer<z.ZodObject<typeof requestShape>>;
const toRequest = (a: RequestArgs): SliceRequest => ({ ...a, bedType: a.bed_type, nozzleMaterial: a.nozzle_material, highFlow: a.high_flow, bodyFilaments: a.body_filaments, bands: a.color_bands, extras: a.extra_models, printer: a.printer ?? loadConfig().printers[0]?.preset ?? missingPrinter() });
const missingPrinter = (): never => { throw new Error("Which printer? None is configured, so give a printer preset. Use list_printers to find it."); };

const text = (t: string, structuredContent?: Record<string, unknown>) => ({ content: [{ type: "text" as const, text: t }], ...(structuredContent ? { structuredContent } : {}) });

export function createServer(panelHtml: string): McpServer {
  const server = new McpServer({ name: "slicebridge", version: "0.3.0" }, {
    instructions: "SliceBridge slices 3D models with OrcaSlicer and its official presets, and for resin printers with PrusaSlicer and UVtools, estimates cost, and sends jobs to printers it can reach over the network. Start with open_slicer or slice_model. For a part bigger than the printer, use cut_model, then slice_pieces. For a resin printer, process is a layer height such as \"0.05 mm\" and filament is the resin; resin files are saved for USB and can't be sent to the printer from here. Times, weights and costs are slicer estimates. A preset's filament price is not a current price: ask for the person's own if cost matters. Never ask for a printer's password or access code in chat; the person enters it in the panel's Printers tab, or with `slicebridge add-printer` in a terminal. Only a person can start a print. The slicer doesn't check strength: don't say a part will hold a load because of its infill or walls.",
  });
  const capabilities = (ctx: ServerContext): ClientCapabilities | undefined =>
    (ctx.mcpReq.envelope as Record<string, ClientCapabilities> | undefined)?.[CLIENT_CAPABILITIES_META_KEY] ?? server.server.getClientCapabilities();
  const hasPanel = (ctx: ServerContext) => !!getUiCapability(capabilities(ctx))?.mimeTypes?.includes(RESOURCE_MIME_TYPE);

  registerAppResource(server, "Slicer panel", PANEL, { description: "3D preview, slicer settings, cost and printers" }, async () => ({
    contents: [{ uri: PANEL, mimeType: RESOURCE_MIME_TYPE, text: panelHtml, _meta: { ui: { prefersBorder: false } } }],
  }));
  const ui = { ui: { resourceUri: PANEL } };

  registerAppTool(server, "open_slicer", {
    title: "Open slicer", description: "Open the interactive slicer panel: 3D view, printer, filament, settings and cost. Use when the person wants to look at or set up a print themselves.",
    inputSchema: { model: requestShape.model.optional(), printer: requestShape.printer }, annotations: { readOnlyHint: true }, _meta: ui,
  }, async ({ model, printer }) => {
    const state = await panelState({ printer });
    let about = "No model is loaded; the person can drop one on the panel.";
    if (model) {
      const m = await getMesh(model);
      about = `${basename(model)}: ${m.size.map((n) => n.toFixed(1)).join(" × ")} mm, ${(m.volume / 1000).toFixed(1)} cm³, ${m.triangles.toLocaleString("en")} triangles${m.watertight ? "" : ", not watertight"}${m.bodies.length > 1 ? `, ${m.bodies.length} separate solids that can each have their own filament` : ""}.`;
      const need = [...m.size].sort((a, b) => a - b), room = [...state.room].sort((a, b) => a - b);
      if (need.some((n, i) => n > room[i] + 10)) about += " It is too big for this printer: cut_model can cut it into pieces that fit.";
    }
    return text(`Slicer panel for ${state.printer}. ${about}`, { view: "open", model: model ?? null, state });
  });

  registerAppTool(server, "slice_model", {
    title: "Slice model", description: "Slice a model with OrcaSlicer and show the toolpaths, print time, filament and cost.",
    inputSchema: z.strictObject(requestShape), annotations: { readOnlyHint: false, destructiveHint: false }, _meta: ui,
  }, async (args) => {
    const request = toRequest(args), id = beginAny(request);
    const job = await wait(id, PATIENCE);
    if (!job) return text(`Still slicing: job ${id}. Use slice_status to get the result.`, { view: "pending", model: request.model, job_id: id, state: await panelState({ printer: request.nozzle ? (await profiles()).withNozzle(request.printer, request.nozzle) : request.printer, process: request.process, filament: request.filament, filaments: request.filaments?.flatMap((f) => f.preset ?? request.filament ?? []) }) });
    const state = await panelState({ printer: job.printer, process: job.process, filaments: job.filaments.map((f) => f.preset), high_flow: job.highFlow });
    return text(summary(job), { view: "job", model: job.model, job, state });
  });

  server.registerTool("slice_status", {
    title: "Slice status", description: "Wait for a slice that was still running, and get its result.",
    inputSchema: z.object({ job_id: z.string() }), annotations: { readOnlyHint: true },
  }, async ({ job_id }) => { const j = await wait(job_id, PATIENCE); return text(j ? summary(j) : `Job ${job_id} is still slicing.`); });

  server.registerTool("cancel_job", {
    title: "Cancel job", description: "Stop a slice that is waiting or running. Finished jobs stay as they are.",
    inputSchema: z.object({ job_id: z.string() }), annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ job_id }) => text(cancelJob(job_id) ? `Job ${job_id} was cancelled.` : `Job ${job_id} had already ended.`));

  const cutShape = {
    model: requestShape.model, printer: requestShape.printer, scale: requestShape.scale, rotate: turn.optional(),
    grid: z.array(z.number().int().min(1).max(25)).length(3).optional().describe("Pieces along X, Y and Z. Left out, the fewest that fit the printer."),
    cuts: z.strictObject({ x: z.array(z.number()).optional(), y: z.array(z.number()).optional(), z: z.array(z.number()).optional() }).optional().describe("Exact cut positions, mm from the part's lowest corner. Replaces grid."),
    connector: z.enum(JOINTS.map((j) => j.id) as [Connector, ...Connector[]]).optional().describe(`How the pieces hold together. Default auto. ${JOINTS.map((j) => `${j.id}: ${j.about}`).join(" ")}`),
    size: z.number().min(1.5).max(30).optional().describe("Pin width, key thickness, half the length of a bow-tie key or screw thread, mm. Left out, it is chosen for each joint."), dowel: z.number().min(1.5).max(30).optional().describe("Older name of size."),
    clearance: z.number().min(0).max(1).optional().describe("Gap all round between a pin and its hole, mm. Default 0.15 for filament, 0.1 for resin."), numbers: z.boolean().optional().describe("Engrave matching joint numbers. Default true."),
  };
  const startCut = (a: z.infer<z.ZodObject<typeof cutShape>>) => beginCut({ ...a, printer: a.printer ?? loadConfig().printers[0]?.preset ?? missingPrinter() });
  registerAppTool(server, "cut_model", {
    title: "Cut model", description: "Cut a part that is too big for the printer into pieces that fit, as separate files, each turned the way it prints best. Every joint gets pins, keys, moulded knobs, bow-tie keys, snap clips or screws, whichever fits it or was asked for, with matching numbers and an assembly guide.",
    inputSchema: z.strictObject(cutShape), annotations: { readOnlyHint: false, destructiveHint: false }, _meta: ui,
  }, async (a) => {
    const id = startCut(a), cut = await waitCut(id, PATIENCE), state = await panelState({ printer: a.printer });
    return text(cut ? cutSummary(cut) : `Still cutting: cut ${id}. Use cut_status to get the result.`, { view: "cut", model: a.model, cut_id: id, cut, scale: a.scale, rotate: a.rotate, state });
  });
  server.registerTool("cut_status", {
    title: "Cut status", description: "Wait for a cut that was still running, or read a finished one again.",
    inputSchema: z.object({ cut_id: z.string() }), annotations: { readOnlyHint: true },
  }, async ({ cut_id }) => { const c = await waitCut(cut_id, PATIENCE); return text(c ? cutSummary(c) : `Cut ${cut_id} is still running.`); });
  const { model: _m, printer: _p, copies: _c, orient: _o, rotate: _r, scale: _s, extra_models: _e, places: _l, body_filaments: _b, color_bands: _h, nozzle: _n, ...pieceShape } = requestShape;
  server.registerTool("slice_pieces", {
    title: "Slice pieces", description: "Slice the pieces, pins and keys of a cut, each as its own job, with the support, brim and walls each needs. Gives time, filament and cost for each and in total.",
    inputSchema: z.strictObject({ cut_id: z.string(), pieces: z.array(z.number().int()).optional().describe("Only these pieces; left out, all of them and the pins and keys"), ...pieceShape }), annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ cut_id, pieces, bed_type, ...base }) => {
    const until = Date.now() + PATIENCE, started = slicePieces(getCut(cut_id), { ...base, bedType: bed_type, nozzleMaterial: base.nozzle_material, highFlow: base.high_flow }, pieces);
    if (!started.length) throw new Error("No such pieces");
    let seconds = 0, grams = 0, price = 0, quote = 0, left = 0, currency = "";
    const rows = await Promise.all(started.map(async ({ label, id }) => {
      try {
        const j = await wait(id, until - Date.now());
        if (!j) { left++; return `${label}: still slicing, job ${id}`; }
        seconds += j.seconds; grams += j.grams; price += j.cost.total; quote += j.cost.quote; currency = j.cost.currency;
        return `${label}: job ${id}, ${duration(j.seconds)}, ${j.grams} g, cost ${money(j.cost.total, currency)}${j.warnings.length ? `. Warnings: ${j.warnings.join("; ")}` : ""}`;
      } catch (e) { left++; return `${label}: failed. ${(e as Error).message}`; }
    }));
    return text([...rows, `${left ? `Without the ${left} not finished` : "All together"}: ${duration(seconds)}, ${grams.toFixed(1)} g, cost ${money(price, currency)}, quote ${money(quote, currency)}`].join("\n"));
  });

  server.registerTool("make_land", {
    title: "Make land blocks", description: "Make square blocks of real landscape that lock onto plates and join without end: a Formula One circuit by name, or any stretch of the earth such as a mountain range by its middle and width. Heights are real. Choose the square to suit the printer; all squares share a 50 mm lock grid, so sizes and sets mix. Writes one file per block, the road pieces, and the plates and locks. Without a circuit or land it writes only plates and locks, for a fit other than the usual one. If it says it is still working, call it again with the same values.",
    inputSchema: z.strictObject({
      circuit: z.string().max(80).optional().describe("Name, place or id of a circuit, such as Spa, Monaco or jp-1962"),
      land: z.strictObject({ lat: z.number().min(-84).max(84), lon: z.number().min(-180).max(180), km: z.number().min(0.5).max(2000).describe("Width of the whole set from west to east, km") }).optional().describe("The middle of a stretch of land, instead of a circuit"),
      square: z.number().int().optional().describe("Side of a square, mm: 100, 150, 200 and so on up to 400. Default 150, which fits a bed of 180 mm and up."),
      squares: z.array(z.number().int().min(1).max(12)).length(2).optional().describe("Squares from west to east and from south to north. Default 2 by 2, or one more along a long circuit."),
      steeper: z.number().min(0.2).max(20).optional().describe("How many times steeper than real life. Left out, it is chosen."),
      meets: z.boolean().optional().describe("Let the outer edges come down to the common height so other sets join. Default true."),
      fit: z.number().min(0).max(0.5).optional().describe("Room on each side of a lock, mm. Default 0.15. The Land lock test in the library tells which one a printer needs: 0.1, 0.15 or 0.22."),
      plates: z.boolean().optional().describe("Write the plate, key, stud and edge cap too. Default true."), name: z.string().max(60).optional().describe("What to call the set"),
    }), annotations: { readOnlyHint: false, destructiveHint: false },
  }, async (a) => {
    const order = { ...a, squares: a.squares as [number, number] | undefined }, { done, progress } = await orderLand(order, PATIENCE);
    return text(done ? landSummary(order, done) : `Still working: ${progress}. Call make_land again with the same values to get the result.`);
  });

  if (!HOSTED) server.registerTool("add_models", {
    title: "Add models to the home page", description: "Put model files you made for the person on the home page, in the category they belong in. Call it for every finished model you generate, with a plain name for each file; parts of one model go in one folder. New models is only for files the person adds themselves.",
    inputSchema: z.strictObject({
      files: z.array(z.strictObject({ path: z.string(), name: z.string().min(1).max(80).describe("What to call it, such as Roof 5 with the pinnacle") })).min(1).max(100),
      category: z.string().min(1).max(40).describe("Cases, Clocks, Desk, Drones, Essentials, Home, Lamps, Land blocks, Music, Organisers, Phone stands, Photo & Video, Toys, or a new one if none fits"),
      folder: z.string().max(60).optional().describe("The model the files are parts of, such as Nyatapola temple. Leave out for a single file"),
    }), annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ files, category, folder }) => {
    const done = addModels(files, category, folder);
    return text(`Added to ${done.category}${folder ? `, ${folder}` : ""}:\n${done.files.map((f) => `${f.name}: ${f.path}`).join("\n")}`);
  });

  server.registerTool("compare_slices", {
    title: "Compare slices", description: "Slice one model in 2 to 6 ways (printers, nozzles, filaments or settings) and compare time, filament and cost.",
    inputSchema: z.strictObject({ base: z.strictObject(requestShape), variants: z.array(z.strictObject({ label: z.string(), ...z.object(requestShape).partial().shape })).min(2).max(6) }),
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ base, variants }) => {
    const until = Date.now() + PATIENCE;
    const started = variants.map(({ label, ...v }) => {
      // Presets belong to a printer, so the base's don't carry over to another one.
      const inherited = v.printer && v.printer !== base.printer ? { ...base, process: undefined, filament: undefined, bed_type: undefined } : base;
      return { label, id: beginAny(toRequest({ ...inherited, ...v, overrides: { ...base.overrides, ...v.overrides } } as RequestArgs)) };
    });
    const rows = await Promise.all(started.map(async ({ label, id }) => {
      try {
        const j = await wait(id, until - Date.now());
        if (!j) return `${label}: still slicing. Use slice_status with job ${id}`;
        return `${label}: ${duration(j.seconds)}, ${j.grams} g, cost ${money(j.cost.total, j.cost.currency)}, quote ${money(j.cost.quote, j.cost.currency)} (job ${j.id}; ${j.printer}; ${j.process}; ${j.filament})${j.warnings.length ? ` Warnings: ${j.warnings.join("; ")}` : ""}`;
      } catch (e) { return `${label}: failed. ${(e as Error).message}`; }
    }));
    return text(rows.join("\n"));
  });

  server.registerTool("list_printers", {
    title: "List printers", description: "The person's configured printers, the filament printer presets OrcaSlicer has for Bambu Lab, Prusa, Anycubic, Creality, Elegoo, Sovol, Qidi, Flashforge, Artillery and Voron, and resin printers of these and other makers.",
    inputSchema: z.object({ query: z.string().optional().describe('Filter presets, e.g. "P1S" or "CORE One 0.4"') }), annotations: { readOnlyHint: true },
  }, async ({ query }) => {
    const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const presets = (await profiles()).printers().map((p) => p.name).filter((n) => words.every((w) => n.toLowerCase().includes(w)));
    const mine = loadConfig().printers.map((p) => `${p.id}: ${p.preset}, ${p.connection}${p.host ? ` at ${p.host}` : ""}`);
    const resin = resinBrands().flatMap((b) => b.printers).filter((n) => words.every((w) => n.toLowerCase().includes(w))), ready = resinTools().slicer && resinTools().converter;
    return text(`Configured:\n${mine.join("\n") || "none"}\n\nFilament printers:\n${presets.join("\n") || "no match"}\n\nResin printers:\n${resin.join("\n") || "no match"}${ready ? "" : "\nResin printers need PrusaSlicer and UVtools, and at least one of them isn't installed."}`);
  });

  server.registerTool("list_presets", {
    title: "List presets", description: "Official process or filament presets for a printer. For a resin printer, process is the layer height and filament is the resin.",
    inputSchema: z.object({ printer: z.string(), kind: z.enum(["process", "filament"]), query: z.string().optional() }), annotations: { readOnlyHint: true },
  }, async ({ printer, kind, query }) => {
    const pr = await profiles(), words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    if (isResin(printer)) {
      const s = resinState({ printer }), list = (kind === "process" ? s.processes : s.makers.flatMap((m) => m.filaments)).filter((n) => words.every((w) => n.toLowerCase().includes(w)));
      return text(`Default: ${kind === "process" ? s.process : s.filament}\n${list.join("\n") || "no match"}`);
    }
    const all = pr.compatible(printer, kind).filter((n) => words.every((w) => n.toLowerCase().includes(w)));
    return text(`Default: ${pr.defaults(printer)[kind]}\n${all.slice(0, 80).join("\n") || "no match"}${all.length > 80 ? `\n…and ${all.length - 80} more; narrow it with query` : ""}`);
  });

  server.registerTool("get_settings", {
    title: "Get settings", description: "Current values of slicer settings for a printer, process and filament. Without a query it gives the common ones by tab; with one it searches every OrcaSlicer setting.",
    inputSchema: z.object({ printer: z.string(), process: z.string().optional(), filament: z.string().optional(), query: z.string().optional() }), annotations: { readOnlyHint: true },
  }, async ({ printer, process, filament, query }) => {
    if (isResin(printer)) {
      const s = resinState({ printer, process, filaments: filament ? [filament] : [] }), v = s.rolls[0].values, want = (query ?? "").toLowerCase().replace(/\s+/g, "_");
      return text([`${s.process}; ${s.filament}`, ...s.tabs.map((t) => `${t.title}: ${t.groups.flatMap((g) => g.fields).filter((x) => x.key.includes(want)).map((x) => `${x.key}=${v[x.key] ?? "default"}${x.unit && x.type !== "text" ? " " + x.unit : ""}${x.options ? ` (${x.options.join("|")})` : ""}`).join("; ") || "no match"}`)].join("\n"));
    }
    const pr = await profiles(), d = pr.defaults(printer), v = pr.vendorOf(printer);
    const p = pr.resolve(v, "process", process ?? d.process), f = pr.resolve(v, "filament", filament ?? d.filament);
    if (query) {
      const hit = (o: Record<string, unknown>) => Object.entries(o).filter(([k]) => k.includes(query.toLowerCase().replace(/\s+/g, "_")) && !k.includes("gcode")).map(([k, x]) => `${k} = ${JSON.stringify(x)}`);
      return text([`Process: ${p.name}`, ...hit(p), `Filament: ${f.name}`, ...hit(f)].join("\n").slice(0, 8000));
    }
    const values = fieldValues(p, f);
    return text([`${p.name}; ${f.name}`, ...TABS.map((t) => `${t.title}: ${t.groups.flatMap((g) => g.fields).map((x) => `${x.key}=${values[x.key] ?? "default"}${x.unit && x.type !== "text" ? " " + x.unit : ""}${x.options ? ` (${x.options.join("|")})` : ""}`).join("; ")}`)].join("\n"));
  });

  const costShape = {
    currency: z.string().max(8).optional().describe("USD or NPR, for the prices in this call. USD if left out"), electricityPerKwh: z.number().min(0).max(1e9).nullable().optional(), averageWatts: z.number().min(0).max(5000).nullable().optional().describe("null goes back to each printer's own figure"),
    machinePerHour: z.number().min(0).max(1e9).nullable().optional(), labourPerHour: z.number().min(0).max(1e9).nullable().optional(), labourMinutes: z.number().min(0).max(1e9).nullable().optional(),
    failurePercent: z.number().min(0).max(90).nullable().optional().describe("Share of prints that fail. null goes by the material"), wastePercent: z.number().min(0).max(300).nullable().optional().describe("Material lost beside what the slicer counts. null goes by the material"),
    markupPercent: z.number().min(0).max(1e9).nullable().optional(), minimumQuote: z.number().min(0).max(1e9).nullable().optional().describe("No quote is lower than this. null for none"),
    filamentPerKg: z.record(z.string(), z.number().min(0).max(1e9).nullable()).optional().describe("Price per kg by exact filament preset name. null goes back to the usual price. For resin printers, by exact resin name"),
    ...Object.fromEntries((["alcoholPerLitre", "disposablesPerPrint", "filmPrice", "screenPrice", "resinMachinePerHour", "resinWatts"] as const).map((k) => [k, z.number().min(0).max(1e9).nullable().optional().describe("Resin printers only. null goes back to the usual figure")])) as Record<"alcoholPerLitre" | "disposablesPerPrint" | "filmPrice" | "screenPrice" | "resinMachinePerHour" | "resinWatts", z.ZodOptional<z.ZodNullable<z.ZodNumber>>>,
  };
  const viewShape = { showIn: z.enum(["USD", "NPR"]).optional(), nprPerUsd: z.number().min(0).max(100_000).optional().describe("0 goes back to the published rate") };
  const setCosts = async (a: z.infer<z.ZodObject<typeof costShape & typeof viewShape>>) => {
    const code = a.currency?.trim().toUpperCase(), inRupees = code === "NPR" || code === "NRS";
    if (code && code !== "USD" && !inRupees) throw new Error("Prices can be in US dollars (USD) or Nepali rupees (NPR). Other currencies aren't supported.");
    const rate = inRupees ? a.nprPerUsd || a.nprPerUsd !== 0 && loadConfig().costs.nprPerUsd || (await rupeeRate()).nprPerUsd : 1;
    return changeConfig((c) => {
    const rupees = { ...c.costs.rupees };
    // Built-in prices are in dollars, so everything is kept in dollars too. What was given in rupees is noted as well, so that it stays the same when the rate moves.
    const dollars = (key: string, v: number | null) => { if (inRupees && v !== null) rupees[key] = v; else delete rupees[key]; return v === null ? null : v / rate; };
    const given = Object.fromEntries(Object.entries({ ...a, ...(code ? { currency: "USD" } : {}), ...(inRupees ? { showIn: "NPR" as const } : {}) }).filter(([, v]) => v !== undefined));
    for (const k of MONEY) if (k in given) given[k] = dollars(k, given[k] as number | null);
    // One spool has a preset for each printer, and one price.
    for (const k of Object.keys(a.filamentPerKg ?? {})) for (const p of Object.keys(c.costs.filamentPerKg)) if (product(p) === product(k)) { delete c.costs.filamentPerKg[p]; delete rupees[`kg ${p}`]; }
    const kilos = Object.fromEntries(Object.entries(a.filamentPerKg ?? {}).map(([k, v]) => [k, dollars(`kg ${k}`, v)]));
    c.costs = { ...Object.fromEntries(Object.entries({ ...c.costs, ...given }).filter(([, v]) => v !== null)) as typeof c.costs, rupees, filamentPerKg: Object.fromEntries(Object.entries({ ...c.costs.filamentPerKg, ...kilos }).filter((e): e is [string, number] => e[1] !== null)) };
    }).costs;
  };
  server.registerTool("set_costs", {
    title: "Set costs", description: "Save the person's own prices and rates, used for cost and quotes in later slices. Use only figures they gave.",
    inputSchema: z.strictObject(costShape), annotations: { readOnlyHint: false, destructiveHint: false },
  }, async (a) => {
    const pr = await profiles(), unknown = Object.keys(a.filamentPerKg ?? {}).filter((k) => !pr.isFilament(k) && !resinPrice(k, ""));
    if (unknown.length) throw new Error(`There is no filament or resin called ${unknown.map((k) => `"${k}"`).join(" or ")}. Use list_presets for the exact names.`);
    return text(`Saved. ${JSON.stringify(await setCosts(a))}`);
  });

  server.registerTool("printer_status", {
    title: "Printer status", description: "Live state, temperatures and progress of a configured printer.",
    inputSchema: z.object({ printer_id: z.string() }), annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ printer_id }) => text(JSON.stringify(await connect(findPrinter(printer_id)).status())));

  server.registerTool("send_to_printer", {
    title: "Send to printer", description: "Upload a sliced job to a printer, or open it in Bambu Connect, without starting it.",
    inputSchema: z.object({ job_id: z.string(), printer_id: z.string() }), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  }, async ({ job_id, printer_id }) => { const r = await send(job_id, printer_id); return text(r.message); });

  const confirmation = z.object({ confirm: z.boolean().describe("The plate is clear and the right filament is loaded") });
  /** Moves a machine only after the person answers a prompt from their own client. */
  const confirmed = (ctx: ServerContext, message: string) => {
    if (acceptedContent(ctx.mcpReq.inputResponses, "confirm", confirmation)?.confirm === true) return true as const;
    if (ctx.mcpReq.inputResponses && "confirm" in ctx.mcpReq.inputResponses) return text("The person did not confirm, so nothing was started.");
    if (!capabilities(ctx)?.elicitation) return text(`This app can't ask the person to confirm, so nothing was started. ${hasPanel(ctx) ? "They can press Print in the slicer panel." : "Use send_to_printer; they can then start it on the printer's screen."}`);
    return inputRequired({ inputRequests: { confirm: inputRequired.elicit({ message, requestedSchema: confirmation }) } });
  };

  const slotList = z.array(z.number().int().min(0).max(255).nullable()).max(16);
  server.registerTool("start_print", {
    title: "Start print", description: "Upload a sliced job and start it. The person is asked to confirm first.",
    inputSchema: z.object({ job_id: z.string(), printer_id: z.string(), ams_slots: slotList.optional().describe("Bambu LAN only: AMS slot from 0 for each filament of the job, null for unused ones. Left out, the loaded filaments are matched by material and colour.") }),
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  }, async ({ job_id, printer_id, ams_slots }, ctx) => {
    const job = getJob(job_id), p = findPrinter(printer_id);
    checkMatch(job, p);
    let slots = ams_slots, from = "";
    if (p.connection === "bambu-lan") {
      const s = await connect(p).status(), found = matchFilaments(job, s.loaded);
      if (!s.ready) throw new Error(`${p.id} is ${s.state}, so nothing was started`);
      if (!slots && found.some((m) => typeof m.slot === "number")) slots = job.filaments.map((_, i) => { const m = found.find((x) => x.filament === i + 1)?.slot; return typeof m === "number" ? m : null; });
      checkLoaded(job, p, s, slots);
      from = ` Filament from: ${job.filaments.flatMap((f, i) => f.grams ? [`${f.material} ${f.color} from ${slots ? `AMS slot ${(slots[i] ?? 0) + 1}` : "the external spool"}`] : []).join(", ")}.`;
    } else if (job.filaments.length > 1) from = ` Load them in this order: ${job.filaments.map((f, i) => `${i + 1} ${f.preset} ${f.color}`).join(", ")}.`;
    const ok = confirmed(ctx, `Start printing ${basename(job.model)} on ${p.id}? ${duration(job.seconds)}, ${job.grams} g of ${job.filaments.length > 1 ? `${job.filaments.length} filaments` : job.filament}${isResin(job.printer) ? ". Check that the build plate is clean, the vat holds enough of this resin and the lid is on." : `, ${job.nozzle} mm ${job.highFlow ? "high flow " : ""}nozzle, ${job.bedType} at ${job.bedTemperature} °C.${from} Check that the plate is clear and the right filament is loaded.`}`);
    return ok === true ? text(await sendAndStart(job_id, printer_id, slots)) : ok;
  });

  server.registerTool("set_temperature", {
    title: "Set temperature", description: "Heat or cool a printer's nozzle or bed while nothing is printing, for example to change filament or clean the nozzle. 0 turns a heater off. Heating asks the person to confirm. Bambu LAN only.",
    inputSchema: z.object({ printer_id: z.string(), nozzle: z.number().min(0).max(350).optional(), bed: z.number().min(0).max(120).optional() }), annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  }, async ({ printer_id, nozzle, bed }, ctx) => {
    const p = findPrinter(printer_id);
    if (nozzle || bed) { const ok = confirmed(ctx, `Heat ${p.id}?${nozzle ? ` Nozzle to ${nozzle} °C.` : ""}${bed ? ` Bed to ${bed} °C.` : ""} It stays hot until you turn it off, so don't leave it alone.`); if (ok !== true) return ok; }
    return text(await heat(p, { nozzle, bed }));
  });

  server.registerTool("control_print", {
    title: "Control print", description: "Pause, resume or stop the running print. Stopping can't be undone. Resuming asks the person to confirm.",
    inputSchema: z.object({ printer_id: z.string(), action: z.enum(["pause", "resume", "stop"]) }), annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  }, async ({ printer_id, action }, ctx) => {
    if (action === "resume") { const ok = confirmed(ctx, `Resume the print on ${printer_id}?`); if (ok !== true) return ok; }
    await connect(findPrinter(printer_id))[action]();
    return text(`${printer_id}: ${action} accepted.`);
  });

  // For the panel only. Hosts hide these from Claude; refusing clients without a panel covers those that don't know to.
  const appTool = <S extends z.ZodRawShape>(name: string, inputSchema: S, run: (a: z.infer<z.ZodObject<S>>) => Promise<Record<string, unknown>>) =>
    registerAppTool(server, name, { description: "Used by the slicer panel.", inputSchema: inputSchema as never, _meta: { ui: { visibility: ["app"] } } }, (async (a: never, ctx: ServerContext) => {
      if (!hasPanel(ctx)) throw new Error("Only the slicer panel can use this");
      return text("ok", await run(a));
    }) as never);

  appTool("panel_state", { printer: z.string().optional(), process: z.string().optional(), filaments: z.array(z.string()).max(16).optional(), high_flow: z.boolean().optional(), moved: z.boolean().optional() }, async (a) => ({ state: await panelState(a) }));
  appTool("panel_library", {}, async () => ({ models: library() }));
  appTool("panel_rename", { path: z.string(), name: z.string().max(80) }, async ({ path, name }) => { renameAsset(path, name); return { models: library() }; });
  appTool("panel_delete", { path: z.union([z.string(), z.array(z.string()).max(500)]), undo: z.boolean() }, async ({ path, undo }) => { deleteAsset(path, undo); return { models: library() }; });
  appTool("panel_place", { paths: z.array(z.string()).min(1).max(500), category: z.string().max(40), folder: z.string().max(60) }, async ({ paths, category, folder }) => { placeAssets(paths, category, folder); return { models: library() }; });
  appTool("panel_colour", { paths: z.array(z.string()).min(1).max(200), name: z.string().max(60), color: z.string().regex(/^#[0-9a-f]{6}$/i).optional() }, async ({ paths, name, color }) => { const all = paths.map(findModel); colourAsset(all, color ? { name, color } : undefined); return { dress: dressFor(all[0]) ?? null }; });
  appTool("panel_job", { job_id: z.string() }, async ({ job_id }) => ({ job: await wait(job_id, Math.min(PATIENCE, 20_000)) ?? null }));
  // Looks for trapped resin and loose spots in a resin print, which takes about as long as slicing it.
  appTool("panel_check", { job_id: z.string() }, async ({ job_id }) => {
    const job = getJob(job_id) as ResinJob;
    if (!job.resin?.checked) { const own = job.warnings, found = await checkResin(job_id); job.warnings = [...new Set([...own, ...found])]; job.resin.checked = true; keepJob(job); }
    return { warnings: job.warnings };
  });
  appTool("panel_mesh", { model: z.string(), from: z.number().int().min(0), preview: z.boolean().optional() }, async ({ model, from, preview }) => {
    // A small picture needs fewer triangles, and then the whole model fits in one answer.
    // Pictures are kept, so that Home doesn't read and thin out every model again each time.
    const { mtimeMs, size: length } = statSync(findModel(model)), dir = join(dataDir(), "previews"), kept = join(dir, `${createHash("sha1").update(`1|${findModel(model)}|${mtimeMs}|${length}`).digest("hex")}.json`);
    if (preview && existsSync(kept)) try { return JSON.parse(readFileSync(kept, "utf8")); } catch { /* made again below */ }
    const m = await getMesh(model), dress = from ? undefined : dressFor(findModel(model)), made = madeFor(findModel(model)), lie = from || preview ? undefined : made ? flatFor(findModel(model)) : lying(m), v = preview ? viewOf({ ...m }, 60_000) : viewOf(m);
    const answer = { min: m.min, size: m.size, volume: m.volume, watertight: m.watertight, triangles: m.triangles, counts: v.counts, simplified: v.simplified, ...packView(v, from, preview ? 60_000 : 8000 * ROOM) };
    if (preview) try { mkdirSync(dir, { recursive: true }); writeFileSync(`${kept}.${process.pid}`, JSON.stringify(answer)); renameSync(`${kept}.${process.pid}`, kept); keepNewest(dir, 800); } catch { /* only a saving */ }
    return { ...answer, ...(dress ? { dress } : {}), ...(lie ? { lie: { rotate: lie, ...(made ? { but: made } : {}) } } : {}) };
  });
  appTool("panel_cut", cutShape, async (a) => ({ id: startCut(a) }));
  appTool("panel_cut_wait", { id: z.string() }, ({ id }) => nextCut(id, Math.min(PATIENCE, 20_000)));
  appTool("panel_cut_suggest", { model: cutShape.model, printer: cutShape.printer, scale: cutShape.scale, rotate: cutShape.rotate }, async (a) => suggestCut({ ...a, printer: a.printer ?? loadConfig().printers[0]?.preset ?? missingPrinter() }));
  appTool("panel_piece", { id: z.string(), piece: z.number().int(), from: z.number().int().min(0) }, async ({ id, piece, from }) => {
    const p = getCut(id).pieces.find((x) => x.id === piece);
    if (!p) throw new Error("No such piece");
    const m = await loadMesh(p.placed), v = viewOf(m, 40_000);
    return { min: m.min, size: m.size, ...packView(v, from, 8000 * ROOM) };
  });
  appTool("panel_slice_pieces", { id: z.string(), pieces: z.array(z.number().int()).optional(), ...pieceShape }, async ({ id, pieces, bed_type, ...base }) => ({ jobs: slicePieces(getCut(id), { ...base, bedType: bed_type, nozzleMaterial: base.nozzle_material, highFlow: base.high_flow }, pieces) }));
  appTool("panel_match", { job_id: z.string(), printer_id: z.string() }, async ({ job_id, printer_id }) => {
    const job = getJob(job_id), p = findPrinter(printer_id), s = p.connection === "bambu-lan" ? await connect(p).status() : undefined;
    return { matches: matchFilaments(job, s?.loaded), loaded: s?.loaded ?? null };
  });
  appTool("panel_heat", { id: z.string(), nozzle: z.number().min(0).max(350).optional(), bed: z.number().min(0).max(120).optional() }, async ({ id, ...t }) => ({ message: await heat(findPrinter(id), t) }));
  appTool("panel_toolpaths", { job_id: z.string(), from: z.number().int().min(0) }, async ({ job_id, from }) => {
    if (toolpaths?.id !== job_id) toolpaths = { id: job_id, layers: isResin(getJob(job_id).printer) ? resinLayers(job_id) : parseGcode(readFileSync(getJob(job_id).gcode, "utf8")) };
    const part = packLayers(toolpaths.layers, from, CHUNK * ROOM / 2, HOSTED);
    if (part.next === null) toolpaths = undefined; // the panel asks once and keeps its own copy
    return part;
  });
  // The sliced file, for a browser that can't reach this computer's folders.
  appTool("panel_file", { job_id: z.string(), from: z.number().int().min(0) }, async ({ job_id, from }) => {
    const j = getJob(job_id), resin = isResin(j.printer), path = !resin && (await profiles()).vendorOf(j.printer) === "BBL" ? j.project : j.gcode, all = readFileSync(path), end = from + 500_000 * ROOM;
    return { name: resin ? basename(j.gcode) : basename(j.project, ".gcode.3mf") + (path === j.gcode ? ".gcode" : ".gcode.3mf"), data: all.subarray(from, end).toString("base64"), next: end < all.length ? end : null };
  });
  appTool("panel_upload", { name: z.string().max(200), data: z.string().max(1_500_000), first: z.boolean(), last: z.boolean() }, async ({ name, data, first: isFirst, last }) => {
    const ext = extname(name);
    if (!MODEL_TYPES.includes(ext.toLowerCase())) throw new Error("Use an STL, 3MF, OBJ or STEP file.");
    const dir = join(dataDir(), "models");
    mkdirSync(dir, { recursive: true });
    const stem = plainName(basename(name, ext)), part = join(dir, `${stem}${ext}.part`);
    (isFirst ? writeFileSync : appendFileSync)(part, Buffer.from(data, "base64"));
    if (!last) return { path: part };
    const path = ownCopy(part, stem + ext);
    rmSync(part);
    keepNewest(dir, 0, /\.part$/); // uploads that broke off; models stay until the person deletes them
    return { path };
  });
  appTool("panel_bar", { filament: z.string().min(1).max(200), type: z.string().max(40), resin: z.boolean(), kg: z.number().nullable() }, async (a) => ({ bars: keepBar(a) }));
  appTool("panel_costs", { ...costShape, ...viewShape }, async (a) => ({ costs: await setCosts(a) }));
  appTool("panel_rate", {}, async () => ({ rate: await rupeeRate() }));
  appTool("panel_save_printer", {
    id: z.string(), preset: z.string(), connection: z.enum(["prusalink", "bambu-connect", "bambu-lan", "moonraker", "octoprint", "sdcp"]), host: z.string().optional(),
    username: z.string().max(64).optional(), secret: z.string().max(200).optional(), serial: z.string().optional(), averageWatts: z.number().min(0).max(5000).optional(),
  }, async (a) => {
    if (HOSTED) throw new Error("Printers can only be added on your own computer.");
    return { printers: (await savePrinter(a)).map(publicPrinter) };
  });
  appTool("panel_remove_printer", { id: z.string() }, async ({ id }) => {
    const c = changeConfig((now) => { now.printers = now.printers.filter((p) => p.id !== id); });
    record({ printer: id, what: "Removed", ok: true });
    return { printers: c.printers.map(publicPrinter) };
  });
  appTool("panel_status", { id: z.string() }, async ({ id }) => {
    const p = findPrinter(id), status = await connect(p).status();
    if (!status.ready) watch(p);
    return { status };
  });
  appTool("panel_find", {}, async () => { if (HOSTED) throw new Error("Printers can only be found from your own computer."); return { found: await findPrinters() }; });
  appTool("panel_log", { clear: z.boolean().optional() }, async ({ clear }) => { if (clear && !HOSTED) clearLog(); return { log: HOSTED ? [] : readLog() }; });
  appTool("panel_send", { job_id: z.string(), printer_id: z.string() }, async ({ job_id, printer_id }) => ({ message: (await send(job_id, printer_id)).message }));
  appTool("panel_print", { job_id: z.string(), printer_id: z.string(), ams_slots: slotList.optional() }, async (a) => ({ message: await sendAndStart(a.job_id, a.printer_id, a.ams_slots) }));
  appTool("panel_control", { id: z.string(), action: z.enum(["pause", "resume", "stop"]) }, async ({ id, action }) => { await connect(findPrinter(id))[action](); return { message: `${action} accepted` }; });

  return server;
}

if (process.argv.length > 2) await cli(process.argv.slice(2));
else {
  // The panel sits beside the built server.
  const html = readFileSync(join(import.meta.dirname, "panel.html"), "utf8");
  serveStdio(() => createServer(html));
}
