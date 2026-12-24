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
import { loadMesh, packMesh } from "./mesh.ts";
import { findModel, keepNewest, MODEL_TYPES, sliceable } from "./model.ts";
import { begin, getJob, orcaVersion, profiles, wait, type SliceRequest, type SliceResult } from "./orca.ts";
import { checkMatch, connect, savePrinter, send, sendAndStart } from "./printers.ts";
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
    `${j.process}; ${j.filament}; ${j.bedType} at ${j.bedTemperature} °C${changed ? `; changed: ${changed}` : ""}`,
    `Estimated ${duration(j.seconds)}, ${j.grams} g (${j.metres} m), ${j.layers} layers`,
    `Cost ${money(j.cost.total, j.cost.currency)}, quote ${money(j.cost.quote, j.cost.currency)}. ${j.cost.assumptions.join("; ")}`,
    ...j.warnings.map((w) => `Warning: ${w}`),
  ].join("\n");
}

const getMesh = async (path: string) => loadMesh(await sliceable(findModel(path)));
let toolpaths: { id: string; layers: Layer[] } | undefined;

async function panelState(q: { printer?: string; process?: string; filament?: string }) {
  const pr = await profiles();
  const { printers, costs } = loadConfig();
  const printer = q.printer ?? printers[0]?.preset ?? "Bambu Lab P1S 0.4 nozzle";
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
    printerPresets: pr.printers().map((p) => p.name), processes, filaments,
    beds: BED_TYPES.filter((b) => temps[b]).map((name) => ({ name, temperature: temps[name] })),
    values: fieldValues(pr.resolve(vendor, "process", process), f), tabs: TABS,
    bed: { area, height: Number(first(m.printable_height)) }, costs, printers: printers.map(publicPrinter),
  };
}

const requestShape = {
  model: z.string().describe("Path of an STL, 3MF, OBJ or STEP file on the computer running SliceBridge"),
  printer: z.string().optional().describe('Exact printer preset, e.g. "Bambu Lab P1S 0.4 nozzle" or "Prusa CORE One HF 0.4 nozzle". Defaults to the first configured printer.'),
  process: z.string().optional().describe("Process preset; defaults to the printer's own default"),
  filament: z.string().optional().describe("Filament preset; defaults to the printer's own default"),
  bed_type: z.enum(BED_TYPES as [string, ...string[]]).optional().describe("Build plate; defaults to the one the printer ships with"),
  overrides: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe('OrcaSlicer settings to change, e.g. {"sparse_infill_density": 40, "wall_loops": 4, "enable_support": true}. See get_settings.'),
  copies: z.number().int().min(1).max(100).optional(),
  orient: z.enum(["keep", "auto"]).optional().describe("keep (default), or auto (OrcaSlicer chooses)"),
  rotate: z.array(z.number().min(-360).max(360)).length(3).optional().describe("Degrees to turn the part about X, Y and Z before slicing"),
  scale: z.number().min(0.001).max(1000).optional().describe("1 is actual size in mm; 25.4 for a part drawn in inches"),
};
type RequestArgs = z.infer<z.ZodObject<typeof requestShape>>;
const toRequest = (a: RequestArgs): SliceRequest => ({ ...a, bedType: a.bed_type, printer: a.printer ?? loadConfig().printers[0]?.preset ?? missingPrinter() });
const missingPrinter = (): never => { throw new Error("Which printer? None is configured, so give a printer preset. Use list_printers to find it."); };

const text = (t: string, structuredContent?: Record<string, unknown>) => ({ content: [{ type: "text" as const, text: t }], ...(structuredContent ? { structuredContent } : {}) });

export function createServer(panelHtml: string): McpServer {
  const server = new McpServer({ name: "slicebridge", version: "0.2.0" }, {
    instructions: "SliceBridge slices 3D models with OrcaSlicer and its official presets, estimates cost, and sends jobs to Bambu Lab and Prusa printers. Start with open_slicer or slice_model. Times, weights and costs are slicer estimates. A preset's filament price is not a current price: ask for the person's own if cost matters. Never ask for a printer's password or access code in chat; the person enters it in the panel's Printers tab, or with `slicebridge add-printer` in a terminal. Only a person can start a print. The slicer doesn't check strength: don't say a part will hold a load because of its infill or walls.",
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
      about = `${basename(model)}: ${m.size.map((n) => n.toFixed(1)).join(" × ")} mm, ${(m.volume / 1000).toFixed(1)} cm³${m.watertight ? "" : ", not watertight"}.`;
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

  server.registerTool("compare_slices", {
    title: "Compare slices", description: "Slice one model in 2 to 6 ways (printers, filaments or settings) and compare time, filament and cost.",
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

  server.registerTool("start_print", {
    title: "Start print", description: "Upload a sliced job and start it. The person is asked to confirm first.",
    inputSchema: z.object({ job_id: z.string(), printer_id: z.string(), ams_slot: z.number().int().min(0).max(15).optional().describe("Bambu LAN only: AMS slot, from 0. Leave out for the external spool.") }),
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
  }, async ({ job_id, printer_id, ams_slot }, ctx) => {
    const job = getJob(job_id), p = findPrinter(printer_id);
    checkMatch(job, p);
    const ok = confirmed(ctx, `Start printing ${basename(job.model)} on ${p.id}? ${duration(job.seconds)}, ${job.grams} g of ${job.filament}, ${job.bedType} at ${job.bedTemperature} °C. Check that the plate is clear and this filament is loaded.`);
    return ok === true ? text(await sendAndStart(job_id, printer_id, ams_slot)) : ok;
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
  appTool("panel_mesh", { model: z.string(), from: z.number().int().min(0) }, async ({ model, from }) => packMesh(await getMesh(model), from, 16_000));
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
  appTool("panel_print", { job_id: z.string(), printer_id: z.string(), ams_slot: z.number().int().min(0).max(15).optional() }, async (a) => ({ message: await sendAndStart(a.job_id, a.printer_id, a.ams_slot) }));
  appTool("panel_control", { id: z.string(), action: z.enum(["pause", "resume", "stop"]) }, async ({ id, action }) => { await connect(findPrinter(id))[action](); return { message: `${action} accepted` }; });

  return server;
}

if (process.argv.length > 2) await cli(process.argv.slice(2));
else {
  // The panel sits beside the built server.
  const html = readFileSync(join(import.meta.dirname, "panel.html"), "utf8");
  serveStdio(() => createServer(html));
}
