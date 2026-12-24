#!/usr/bin/env node
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { getUiCapability, registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { acceptedContent, CLIENT_CAPABILITIES_META_KEY, type ClientCapabilities, inputRequired, McpServer, type ServerContext } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";
import { cli } from "./cli.ts";
import { dataDir, findPrinter, loadConfig, publicPrinter, saveConfig } from "./config.ts";
import { packLayers, parseGcode, type Layer } from "./gcode.ts";
import { beginCut, getCut, roomOf, slicePieces, waitCut } from "./cuts.ts";
import { loadMesh, packView, viewOf } from "./mesh.ts";
import { findModel, keepNewest, MODEL_TYPES, sliceable } from "./model.ts";
import { begin, filamentSlots, getJob, orcaVersion, profiles, sameButNozzle, wait, type SliceRequest, type SliceResult } from "./orca.ts";
import { checkLoaded, checkMatch, connect, heat, matchFilaments, savePrinter, send, sendAndStart } from "./printers.ts";
import type { Cut } from "./split.ts";
import { first } from "./profiles.ts";
import { BED_TYPES, bedTemperatures, fieldValues, TABS } from "./settings.ts";

const PANEL = "ui://slicebridge/panel.html";
const CHUNK = 400_000;
/** Comfortably inside the time chat apps allow a tool call. */
const PATIENCE = Number(process.env.SLICEBRIDGE_WAIT_MS ?? 40_000);

const duration = (s: number) => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const money = (n: number, currency: string) => `${n.toFixed(2)} ${currency}`;

function summary(j: SliceResult): string {
  const changed = Object.entries(j.overrides).map(([k, v]) => `${k}=${v}`).join(", ");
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
  ...c.dowels.map((d) => `  ${d.count} dowels ${d.diameter} × ${d.length} mm: ${d.file}`),
  `${c.joints.length} joints, ${c.joints.filter((j) => j.numbered).length} with matching numbers. Holes are ${(2 * c.clearance).toFixed(2)} mm wider than the dowels.`,
  ...c.warnings.map((w) => `Warning: ${w}`),
  `Assembly guide: ${c.guide}`, "Next: slice_pieces makes a separate job for every piece.",
].join("\n");

const getMesh = async (path: string) => loadMesh(await sliceable(findModel(path)));
let toolpaths: { id: string; layers: Layer[] } | undefined;

/** A filament preset leaves retraction to the printer unless it has its own. */
const withPrinter = <T extends Record<string, unknown>>(filament: T, machine: Record<string, unknown>): T => {
  const out: Record<string, unknown> = { ...filament };
  for (const f of TABS.flatMap((t) => t.kind === "filament" ? t.groups.flatMap((g) => g.fields) : [])) if (f.key.startsWith("filament_") && [undefined, "", "nil"].includes(first(out[f.key]))) out[f.key] = machine[f.key.slice(9)];
  return out as T;
};

async function panelState(q: { printer?: string; process?: string; filament?: string }) {
  const pr = await profiles();
  const { printers, costs } = loadConfig();
  const printer = q.printer ?? printers[0]?.preset ?? "Bambu Lab P1S 0.4 nozzle";
  const same = pr.printers().filter((p) => sameButNozzle(p.name, printer));
  const d = pr.defaults(printer), vendor = pr.vendorOf(printer);
  const processes = pr.compatible(printer, "process"), filaments = pr.compatible(printer, "filament");
  // Keep the person's choice when the new printer supports it.
  const process = q.process && processes.includes(q.process) ? q.process : d.process;
  const filament = q.filament && filaments.includes(q.filament) ? q.filament : d.filament;
  const m = pr.resolve(vendor, "machine", printer), f = pr.resolve(vendor, "filament", filament);
  const temps = bedTemperatures(f);
  const area = (m.printable_area as string[]).map((p) => p.split("x").map(Number));
  return {
    engine: await orcaVersion(), printer, process, filament, bedType: d.bedType,
    slots: filamentSlots(printer, vendor, [m.nozzle_diameter].flat().length), nozzles: same.map((p) => ({ size: Number(/(\d\.\d+) nozzle/.exec(p.name)?.[1]) || 0, preset: p.name })).sort((a, b) => a.size - b.size),
    room: await roomOf(printer), materialRange: [Number(first(f.nozzle_temperature_range_low)) || 0, Number(first(f.nozzle_temperature_range_high)) || 0], hardened: (Number(first(f.required_nozzle_HRC)) || 0) >= 40,
    printerPresets: pr.printers().map((p) => p.name), processes, filaments,
    beds: BED_TYPES.filter((b) => temps[b]).map((name) => ({ name, temperature: temps[name] })),
    values: fieldValues(pr.resolve(vendor, "process", process), withPrinter(f, m)), tabs: TABS,
    bed: { area, height: Number(first(m.printable_height)) }, costs, printers: printers.map(publicPrinter),
  };
}

const settings = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])), turn = z.array(z.number().min(-360).max(360)).length(3);
const requestShape = {
  model: z.string().describe("Path of an STL, 3MF, OBJ or STEP file on the computer running SliceBridge"),
  printer: z.string().optional().describe('Exact printer preset, e.g. "Bambu Lab P1S 0.4 nozzle" or "Prusa CORE One HF 0.4 nozzle". Defaults to the first configured printer.'),
  process: z.string().optional().describe("Process preset; defaults to the printer's own default"),
  filament: z.string().optional().describe("Filament preset; defaults to the printer's own default"),
  bed_type: z.enum(BED_TYPES as [string, ...string[]]).optional().describe("Build plate; defaults to the one the printer ships with"),
  overrides: settings.optional().describe('OrcaSlicer settings to change, e.g. {"sparse_infill_density": 40, "wall_loops": 4, "enable_support": true}. See get_settings.'),
  nozzle: z.number().min(0.1).max(2).optional().describe("Slice for another nozzle size of this printer, in mm. Presets are picked to match."),
  filaments: z.array(z.object({ preset: z.string().optional(), color: z.string().optional().describe("#RRGGBB"), overrides: settings.optional().describe("Filament settings for this one only") })).min(1).max(16).optional().describe("Several filaments or colours, numbered from 1. Replaces filament. The printer needs an AMS, MMU or several tools. A 3MF painted in a slicer keeps its painted colours."),
  body_filaments: z.array(z.number().int().min(1).max(16)).max(64).optional().describe("Filament number for each separate solid in the file, largest first (STEP files keep their own order). open_slicer says how many there are."),
  color_bands: z.array(z.object({ from: z.number().positive().describe("Height in mm"), filament: z.number().int().min(1).max(16) })).max(40).optional().describe("Change filament from a height upwards. Purges far less than colouring bodies that share layers."),
  extra_models: z.array(z.object({ model: z.string(), copies: z.number().int().min(1).max(50).optional(), filament: z.number().int().min(1).max(16).optional(), scale: z.number().min(0.001).max(1000).optional(), rotate: turn.optional(), attached: z.boolean().optional().describe("Part of the main model, exported in the same position, such as inlaid text") })).max(20).optional().describe("More models on the same plate"),
  copies: z.number().int().min(1).max(100).optional(),
  orient: z.enum(["keep", "auto"]).optional().describe("keep (default), or auto (OrcaSlicer chooses)"),
  rotate: turn.optional().describe("Degrees to turn the part about X, Y and Z before slicing"),
  scale: z.number().min(0.001).max(1000).optional().describe("1 is actual size in mm; 25.4 for a part drawn in inches"),
};
type RequestArgs = z.infer<z.ZodObject<typeof requestShape>>;
const toRequest = (a: RequestArgs): SliceRequest => ({ ...a, bedType: a.bed_type, bodyFilaments: a.body_filaments, bands: a.color_bands, extras: a.extra_models, printer: a.printer ?? loadConfig().printers[0]?.preset ?? missingPrinter() });
const missingPrinter = (): never => { throw new Error("Which printer? None is configured, so give a printer preset. Use list_printers to find it."); };

const text = (t: string, structuredContent?: Record<string, unknown>) => ({ content: [{ type: "text" as const, text: t }], ...(structuredContent ? { structuredContent } : {}) });

export function createServer(panelHtml: string): McpServer {
  const server = new McpServer({ name: "slicebridge", version: "0.3.0" }, {
    instructions: "SliceBridge slices 3D models with OrcaSlicer and its official presets, estimates cost, and sends jobs to Bambu Lab and Prusa printers. Start with open_slicer or slice_model. For a part bigger than the printer, use cut_model, then slice_pieces. Times, weights and costs are slicer estimates. A preset's filament price is not a current price: ask for the person's own if cost matters. Never ask for a printer's password or access code in chat; the person enters it in the panel's Printers tab, or with `slicebridge add-printer` in a terminal. Only a person can start a print. The slicer doesn't check strength: don't say a part will hold a load because of its infill or walls.",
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
    inputSchema: requestShape, annotations: { readOnlyHint: false, destructiveHint: false }, _meta: ui,
  }, async (args) => {
    const request = toRequest(args), id = begin(request);
    const job = await wait(id, PATIENCE);
    if (!job) return text(`Still slicing: job ${id}. Use slice_status to get the result.`, { view: "pending", model: request.model, job_id: id, state: await panelState(request) });
    const state = await panelState({ printer: job.printer, process: job.process, filament: job.filament });
    return text(summary(job), { view: "job", model: job.model, job, state });
  });

  server.registerTool("slice_status", {
    title: "Slice status", description: "Wait for a slice that was still running, and get its result.",
    inputSchema: z.object({ job_id: z.string() }), annotations: { readOnlyHint: true },
  }, async ({ job_id }) => { const j = await wait(job_id, PATIENCE); return text(j ? summary(j) : `Job ${job_id} is still slicing.`); });

  const cutShape = {
    model: requestShape.model, printer: requestShape.printer, scale: requestShape.scale, rotate: turn.optional(),
    grid: z.array(z.number().int().min(1).max(25)).length(3).optional().describe("Pieces along X, Y and Z. Left out, the fewest that fit the printer."),
    cuts: z.object({ x: z.array(z.number()).optional(), y: z.array(z.number()).optional(), z: z.array(z.number()).optional() }).optional().describe("Exact cut positions, mm from the part's lowest corner. Replaces grid."),
    connector: z.enum(["dowels", "none"]).optional(), dowel: z.number().min(1.5).max(30).optional().describe("Dowel diameter, mm. Left out, it is chosen for each joint."),
    clearance: z.number().min(0).max(1).optional().describe("Gap all round between dowel and hole, mm. Default 0.15."), numbers: z.boolean().optional().describe("Engrave matching joint numbers. Default true."),
  };
  const startCut = (a: z.infer<z.ZodObject<typeof cutShape>>) => beginCut({ ...a, printer: a.printer ?? loadConfig().printers[0]?.preset ?? missingPrinter() });
  registerAppTool(server, "cut_model", {
    title: "Cut model", description: "Cut a part that is too big for the printer into pieces that fit, as separate files, each turned the way it prints best. Adds dowel holes, dowels, matching joint numbers and an assembly guide, so the pieces can be glued into one part.",
    inputSchema: cutShape, annotations: { readOnlyHint: false, destructiveHint: false }, _meta: ui,
  }, async (a) => {
    const id = startCut(a), cut = await waitCut(id, PATIENCE), state = await panelState({ printer: a.printer });
    return text(cut ? cutSummary(cut) : `Still cutting: cut ${id}. Use cut_status to get the result.`, { view: "cut", model: a.model, cut_id: id, cut, scale: a.scale, rotate: a.rotate, state });
  });
  server.registerTool("cut_status", {
    title: "Cut status", description: "Wait for a cut that was still running, or read a finished one again.",
    inputSchema: z.object({ cut_id: z.string() }), annotations: { readOnlyHint: true },
  }, async ({ cut_id }) => { const c = await waitCut(cut_id, PATIENCE); return text(c ? cutSummary(c) : `Cut ${cut_id} is still running.`); });
  const { model: _m, printer: _p, copies: _c, orient: _o, rotate: _r, scale: _s, extra_models: _e, body_filaments: _b, color_bands: _h, nozzle: _n, ...pieceShape } = requestShape;
  server.registerTool("slice_pieces", {
    title: "Slice pieces", description: "Slice the pieces and dowels of a cut, each as its own job, with the support, brim and walls each needs. Gives time, filament and cost for each and in total.",
    inputSchema: z.object({ cut_id: z.string(), pieces: z.array(z.number().int()).optional().describe("Only these pieces; left out, all of them and the dowels"), ...pieceShape }), annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ cut_id, pieces, bed_type, ...base }) => {
    const until = Date.now() + PATIENCE, started = slicePieces(getCut(cut_id), { ...base, bedType: bed_type }, pieces);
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

  server.registerTool("compare_slices", {
    title: "Compare slices", description: "Slice one model in 2 to 6 ways (printers, nozzles, filaments or settings) and compare time, filament and cost.",
    inputSchema: z.object({ base: z.object(requestShape), variants: z.array(z.object({ label: z.string(), ...z.object(requestShape).partial().shape })).min(2).max(6) }),
    annotations: { readOnlyHint: false, destructiveHint: false },
  }, async ({ base, variants }) => {
    const until = Date.now() + PATIENCE;
    const started = variants.map(({ label, ...v }) => {
      // Presets belong to a printer, so the base's don't carry over to another one.
      const inherited = v.printer && v.printer !== base.printer ? { ...base, process: undefined, filament: undefined, bed_type: undefined } : base;
      return { label, id: begin(toRequest({ ...inherited, ...v, overrides: { ...base.overrides, ...v.overrides } } as RequestArgs)) };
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
    title: "List printers", description: "The person's configured printers, and the printer presets OrcaSlicer has for Bambu Lab and Prusa.",
    inputSchema: z.object({ query: z.string().optional().describe('Filter presets, e.g. "P1S" or "CORE One 0.4"') }), annotations: { readOnlyHint: true },
  }, async ({ query }) => {
    const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const presets = (await profiles()).printers().map((p) => p.name).filter((n) => words.every((w) => n.toLowerCase().includes(w)));
    const mine = loadConfig().printers.map((p) => `${p.id}: ${p.preset}, ${p.connection}${p.host ? ` at ${p.host}` : ""}`);
    return text(`Configured:\n${mine.join("\n") || "none"}\n\nPresets:\n${presets.join("\n") || "no match"}`);
  });

  server.registerTool("list_presets", {
    title: "List presets", description: "Official process or filament presets for a printer.",
    inputSchema: z.object({ printer: z.string(), kind: z.enum(["process", "filament"]), query: z.string().optional() }), annotations: { readOnlyHint: true },
  }, async ({ printer, kind, query }) => {
    const pr = await profiles(), words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const all = pr.compatible(printer, kind).filter((n) => words.every((w) => n.toLowerCase().includes(w)));
    return text(`Default: ${pr.defaults(printer)[kind]}\n${all.slice(0, 80).join("\n") || "no match"}${all.length > 80 ? `\n…and ${all.length - 80} more; narrow it with query` : ""}`);
  });

  server.registerTool("get_settings", {
    title: "Get settings", description: "Current values of slicer settings for a printer, process and filament. Without a query it gives the common ones by tab; with one it searches every OrcaSlicer setting.",
    inputSchema: z.object({ printer: z.string(), process: z.string().optional(), filament: z.string().optional(), query: z.string().optional() }), annotations: { readOnlyHint: true },
  }, async ({ printer, process, filament, query }) => {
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
    currency: z.string().max(8).optional(), electricityPerKwh: z.number().min(0).optional(), averageWatts: z.number().min(0).max(5000).optional(),
    machinePerHour: z.number().min(0).optional(), labourPerHour: z.number().min(0).optional(), labourMinutes: z.number().min(0).optional(),
    failurePercent: z.number().min(0).max(90).optional(), markupPercent: z.number().min(0).optional(),
    filamentPerKg: z.record(z.string(), z.number().min(0)).optional().describe("Price per kg by exact filament preset name"),
  };
  const setCosts = (a: z.infer<z.ZodObject<typeof costShape>>) => {
    const c = loadConfig();
    const given = Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined));
    c.costs = { ...c.costs, ...given, filamentPerKg: { ...c.costs.filamentPerKg, ...a.filamentPerKg } };
    saveConfig(c);
    return c.costs;
  };
  server.registerTool("set_costs", {
    title: "Set costs", description: "Save the person's own prices and rates, used for cost and quotes in later slices. Use only figures they gave.",
    inputSchema: z.object(costShape), annotations: { readOnlyHint: false, destructiveHint: false },
  }, async (a) => text(`Saved. ${JSON.stringify(setCosts(a))}`));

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
    const ok = confirmed(ctx, `Start printing ${basename(job.model)} on ${p.id}? ${duration(job.seconds)}, ${job.grams} g of ${job.filaments.length > 1 ? `${job.filaments.length} filaments` : job.filament}, ${job.nozzle} mm nozzle, ${job.bedType} at ${job.bedTemperature} °C.${from} Check that the plate is clear and the right filament is loaded.`);
    return ok === true ? text(await sendAndStart(job_id, printer_id, slots)) : ok;
  });

  server.registerTool("set_temperature", {
    title: "Set temperature", description: "Heat or cool a printer's nozzle or bed while nothing is printing, for example to change filament or clean the nozzle. 0 turns a heater off. Heating asks the person to confirm. Bambu LAN only.",
    inputSchema: z.object({ printer_id: z.string(), nozzle: z.number().min(0).max(300).optional(), bed: z.number().min(0).max(100).optional() }), annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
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

  appTool("panel_state", { printer: z.string().optional(), process: z.string().optional(), filament: z.string().optional() }, async (a) => ({ state: await panelState(a) }));
  appTool("panel_job", { job_id: z.string() }, async ({ job_id }) => ({ job: await wait(job_id, Math.min(PATIENCE, 20_000)) ?? null }));
  appTool("panel_mesh", { model: z.string(), from: z.number().int().min(0) }, async ({ model, from }) => {
    const m = await getMesh(model), v = viewOf(m);
    return { size: m.size, volume: m.volume, watertight: m.watertight, triangles: m.triangles, counts: v.counts, simplified: v.simplified, ...packView(v, from, 16_000) };
  });
  appTool("panel_cut", cutShape, async (a) => ({ id: startCut(a) }));
  appTool("panel_cut_wait", { id: z.string() }, async ({ id }) => ({ cut: await waitCut(id, Math.min(PATIENCE, 20_000)) ?? null }));
  appTool("panel_piece", { id: z.string(), piece: z.number().int(), from: z.number().int().min(0) }, async ({ id, piece, from }) => {
    const p = getCut(id).pieces.find((x) => x.id === piece);
    if (!p) throw new Error("No such piece");
    const m = await loadMesh(p.placed), v = viewOf(m, 40_000);
    return { min: m.min, size: m.size, ...packView(v, from, 16_000) };
  });
  appTool("panel_slice_pieces", { id: z.string(), pieces: z.array(z.number().int()).optional(), ...pieceShape }, async ({ id, pieces, bed_type, ...base }) => ({ jobs: slicePieces(getCut(id), { ...base, bedType: bed_type }, pieces) }));
  appTool("panel_match", { job_id: z.string(), printer_id: z.string() }, async ({ job_id, printer_id }) => {
    const job = getJob(job_id), p = findPrinter(printer_id), s = p.connection === "bambu-lan" ? await connect(p).status() : undefined;
    return { matches: matchFilaments(job, s?.loaded), loaded: s?.loaded ?? null };
  });
  appTool("panel_heat", { id: z.string(), nozzle: z.number().min(0).max(300).optional(), bed: z.number().min(0).max(100).optional() }, async ({ id, ...t }) => ({ message: await heat(findPrinter(id), t) }));
  appTool("panel_toolpaths", { job_id: z.string(), from: z.number().int().min(0) }, async ({ job_id, from }) => {
    if (toolpaths?.id !== job_id) toolpaths = { id: job_id, layers: parseGcode(readFileSync(getJob(job_id).gcode, "utf8")) };
    return packLayers(toolpaths.layers, from, CHUNK);
  });
  appTool("panel_upload", { name: z.string().max(200), data: z.string().max(1_500_000), first: z.boolean(), last: z.boolean() }, async ({ name, data, first: isFirst, last }) => {
    const safe = basename(name).replace(/[^\w.-]+/g, "_");
    if (!MODEL_TYPES.includes(extname(safe).toLowerCase())) throw new Error("Use an STL, 3MF, OBJ or STEP file.");
    const dir = join(dataDir(), "models");
    mkdirSync(dir, { recursive: true });
    const path = join(dir, safe), part = `${path}.part`;
    (isFirst ? writeFileSync : appendFileSync)(part, Buffer.from(data, "base64"));
    if (last) { renameSync(part, path); keepNewest(dir, 30); }
    return { path };
  });
  appTool("panel_costs", costShape, async (a) => ({ costs: setCosts(a) }));
  appTool("panel_save_printer", {
    id: z.string(), preset: z.string(), connection: z.enum(["prusalink", "bambu-connect", "bambu-lan"]), host: z.string().optional(),
    username: z.string().max(64).optional(), secret: z.string().max(200).optional(), serial: z.string().optional(), averageWatts: z.number().min(0).max(5000).optional(),
  }, async (a) => {
    return { printers: (await savePrinter(a)).map(publicPrinter) };
  });
  appTool("panel_remove_printer", { id: z.string() }, async ({ id }) => {
    const c = loadConfig();
    c.printers = c.printers.filter((p) => p.id !== id);
    saveConfig(c);
    return { printers: c.printers.map(publicPrinter) };
  });
  appTool("panel_status", { id: z.string() }, async ({ id }) => ({ status: await connect(findPrinter(id)).status() }));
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
