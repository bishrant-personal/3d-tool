// The built server, the real OrcaSlicer, a real browser, and stand-in printers. Needs OrcaSlicer and Chromium; run `npm run build` first.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { build } from "esbuild";
import { chromium, type Browser, type FrameLocator, type Page } from "playwright-core";
import { fakeBambu, fakePrusa } from "./fakes.ts";

const root = join(import.meta.dirname, "..");
const MODEL = join(root, "test/fixtures/nema17_bracket.stl"), P1S = "Bambu Lab P1S 0.4 nozzle", CORE = "Prusa CORE One HF 0.4 nozzle", SERIAL = "01P00A000000001";
const SHOTS = process.env.SHOTS;
let home: string, client: Client, plain: Client, prusa: Awaited<ReturnType<typeof fakePrusa>>, bambu: Awaited<ReturnType<typeof fakeBambu>>, browser: Browser, answer: "accept" | "decline" = "decline", asked: string[] = [];

const call = async (c: Client, name: string, args: Record<string, unknown>) => {
  const r = await c.callTool({ name, arguments: args }) as any;
  return { error: !!r.isError, text: r.content.map((x: any) => x.text).join("\n") as string, data: r.structuredContent, raw: r };
};
async function start(capabilities: object, extra: Record<string, string> = {}) {
  const c = new Client({ name: "test", version: "1" }, { capabilities });
  if ((capabilities as any).elicitation) c.setRequestHandler("elicitation/create", async (r: any) => { asked.push(r.params.message); return answer === "accept" ? { action: "accept", content: { confirm: true } } : { action: "decline" }; });
  const env = { ...process.env, SLICEBRIDGE_HOME: home, SLICEBRIDGE_BAMBU_MQTT_PORT: String(bambu.mqttPort), SLICEBRIDGE_BAMBU_FTPS_PORT: String(bambu.ftpsPort), SLICEBRIDGE_SETTLE_MS: "50", ...extra } as Record<string, string>;
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [join(root, "dist/server.js")], env, stderr: "inherit" }));
  return c;
}

before(async () => {
  home = mkdtempSync(join(tmpdir(), "sb-home-"));
  prusa = await fakePrusa("prusa-pass");
  bambu = await fakeBambu(SERIAL, "12345678");
  client = await start({ elicitation: { form: {} }, extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } });
  plain = await start({});
  browser = await chromium.launch();
});
after(async () => { await browser?.close(); await client?.close(); await plain?.close(); prusa?.close(); bambu?.close(); });

test("slicing, by tool", async (t) => {
  let id = "";
  await t.test("overrides and the right plate reach the G-code", async () => {
    const r = await call(client, "slice_model", { model: MODEL, printer: P1S, overrides: { sparse_infill_density: 40, wall_loops: 4 }, copies: 2 });
    assert.ok(!r.error, r.text);
    id = r.data.job.id;
    const g = readFileSync(r.data.job.gcode, "utf8");
    assert.match(g, /^; sparse_infill_density = 40%$/m);
    assert.match(g, /^; wall_loops = 4$/m);
    assert.match(g, /^; curr_bed_type = Textured PEI Plate$/m);
    assert.match(g, /^M190 S55\b/m);
    assert.deepEqual(r.data.job.warnings, []);
  });
  await t.test("mistakes give a clear reason", async () => {
    for (const [args, want] of [
      [{ model: join(root, "package.json"), printer: P1S }, /Unsupported/], [{ model: "/nope.stl", printer: P1S }, /No file/], [{ model: MODEL, printer: "Bambu P1S" }, /Did you mean/],
      [{ model: MODEL, printer: P1S, overrides: { post_process: "/bin/sh" } }, /can't be overridden/], [{ model: MODEL, printer: CORE, process: "0.20mm SPEED @CORE One 0.4" }, /not a process preset/],
      [{ model: MODEL, printer: P1S, bed_type: "Engineering Plate" }, /isn't meant for it/], [{ model: MODEL, printer: P1S, scale: 9 }, /could not slice/],
    ] as const) { const r = await call(client, "slice_model", args); assert.ok(r.error && want.test(r.text), `${JSON.stringify(args)} gave: ${r.text}`); }
  });
  await t.test("comparison across printers", async () => {
    const r = await call(client, "compare_slices", { base: { model: MODEL, printer: P1S }, variants: [{ label: "P1S" }, { label: "CORE One", printer: CORE }] });
    assert.match(r.text, /^P1S: \d.*\nCORE One: \d/);
  });
  await t.test("a slow slice is handed back as a job, then finished", async () => {
    const c = await start({}, { SLICEBRIDGE_WAIT_MS: "1" });
    try {
      const r = await call(c, "slice_model", { model: MODEL, printer: P1S });
      const job_id = /job (\w{8})/.exec(r.text)?.[1];
      assert.ok(r.data.view === "pending" && job_id, r.text);
      for (let i = 0; ; i++) {
        const s = await call(c, "slice_status", { job_id });
        if (/^Job \w+: nema17/.test(s.text)) break;
        assert.ok(!s.error && i < 200, s.text);
        await new Promise((done) => setTimeout(done, 50));
      }
    } finally { await c.close(); }
  });
  await t.test("an overhang is reported", async () => {
    const r = await call(client, "slice_model", { model: join(root, "test/fixtures/overhang.stl"), printer: P1S });
    assert.match(r.text, /Warning: .*enable support/);
  });
  await t.test("a STEP file slices like its STL, and can be turned", async () => {
    const r = await call(client, "slice_model", { model: MODEL.replace(".stl", ".step"), printer: P1S, rotate: [90, 0, 0] });
    assert.ok(!r.error, r.text);
    assert.ok(Math.abs(r.data.job.layers - 225) <= 1, `45 mm tall on its back, but ${r.data.job.layers} layers`);
  });
  await t.test("a scaled part is whole", async () => {
    for (const [scale, layers] of [[2, 520], [0.5, 130]]) assert.equal((await call(client, "slice_model", { model: MODEL, printer: P1S, scale })).data.job.layers, layers);
  });
  await t.test("a part in the wrong units says so", async () => {
    const r = await call(client, "slice_model", { model: MODEL, printer: P1S, scale: 0.03937 });
    assert.match(r.text, /drawn in inches/);
  });
  await t.test("panel tools refuse a client with no panel", async () => {
    assert.match((await call(plain, "panel_print", { job_id: id, printer_id: "x" })).text, /Only the slicer panel/);
  });
});

test("printers", async (t) => {
  const add = (o: object) => call(client, "panel_save_printer", o as never);
  const sliced = async (printer: string) => (await call(client, "slice_model", { model: MODEL, printer })).data.job.id as string;

  await t.test("a wrong password or serial is refused and not saved", async () => {
    assert.match((await add({ id: "core", preset: CORE, connection: "prusalink", host: prusa.host, secret: "wrong" })).text, /refused the username or password/);
    assert.match((await add({ id: "p1s", preset: P1S, connection: "bambu-lan", host: "127.0.0.1", secret: "12345678", serial: "01P00A000000002" })).text, /not serial/);
    assert.equal(bambu.logins.length, 0, "the access code must not reach a printer with the wrong certificate");
    assert.match((await call(client, "list_printers", { query: "MINI" })).text, /Configured:\nnone/);
  });
  await t.test("added printers keep their secrets private", async () => {
    const a = await add({ id: "core", preset: CORE, connection: "prusalink", host: prusa.host, secret: "prusa-pass" });
    const b = await add({ id: "p1s", preset: P1S, connection: "bambu-lan", host: "127.0.0.1", secret: "12345678", serial: SERIAL });
    assert.ok(!a.error && !b.error, a.text + b.text);
    const seen = JSON.stringify([b.raw, (await call(client, "list_printers", {})).raw, (await call(client, "open_slicer", {})).raw]);
    assert.ok(!seen.includes("prusa-pass") && !seen.includes("12345678"));
    if (process.platform !== "win32") assert.equal(statSync(join(home, "config.json")).mode & 0o777, 0o600);
  });
  for (const [id, preset, state, running] of [["core", CORE, () => prusa.printer.state, "PRINTING"], ["p1s", P1S, () => bambu.printer.gcode_state, "RUNNING"]] as const) {
    await t.test(`${id}: only a person can start a print`, async () => {
      const job = await sliced(preset), before = state();
      assert.match((await call(client, "send_to_printer", { job_id: job, printer_id: id })).text, /has not started/);
      assert.equal(state(), before);
      answer = "decline"; asked = [];
      assert.match((await call(client, "start_print", { job_id: job, printer_id: id })).text, /did not confirm/);
      assert.equal(asked.length, 1);
      assert.match((await call(plain, "start_print", { job_id: job, printer_id: id })).text, /can't ask/);
      assert.equal(state(), before);
      answer = "accept";
      assert.match((await call(client, "start_print", { job_id: job, printer_id: id })).text, /accepted/);
      assert.equal(state(), running);
      assert.match((await call(client, "start_print", { job_id: job, printer_id: id })).text, /nothing was started/, "a busy printer is left alone");
      for (const action of ["pause", "resume", "stop"]) assert.match((await call(client, "control_print", { printer_id: id, action })).text, /accepted/);
      assert.notEqual(state(), running);
    });
  }
  await t.test("the loaded filament and nozzle must match the job", async () => {
    const start = async (preset: string, printer_id: string, o = {}) => (await call(client, "start_print", { job_id: await sliced(preset), printer_id, ...o })).text;
    const count = bambu.commands.length;
    bambu.printer.gcode_state = "IDLE"; prusa.printer.state = "IDLE";
    assert.match(await start(P1S, "p1s", { ams_slot: 2 }), /reports PETG in AMS slot 3/);
    assert.match(await start(P1S, "p1s", { ams_slot: 0 }), /empty or unknown/);
    assert.equal(bambu.commands.length, count);
    assert.match(await start(P1S, "p1s", { ams_slot: 1 }), /accepted/);
    assert.deepEqual(bambu.commands.at(-1)!.ams_mapping, [-1, -1, -1, -1, 1]);
    prusa.nozzle.size = 0.6;
    const c = await start(CORE, "core");
    prusa.nozzle.size = 0.4;
    assert.match(c, /0.6 mm nozzle/);
  });
  await t.test("a saved password isn't sent to a new address", async () => {
    assert.match((await add({ id: "core", preset: CORE, connection: "prusalink", host: "127.0.0.1:9" })).text, /password or access code are needed/);
  });
  await t.test("a job for another printer is refused", async () => {
    const r = await call(client, "start_print", { job_id: await sliced(P1S), printer_id: "core" });
    assert.ok(r.error); assert.match(r.text, /sliced for/);
  });
  await t.test("files arrive whole", () => {
    assert.match([...prusa.files.values()][0].toString("utf8"), /; printer_model = /);
    assert.equal([...bambu.files.values()][0].subarray(0, 2).toString(), "PK");
    assert.equal(bambu.commands[0].use_ams, false);
  });
});

test("panel", async (t) => {
  const host = await build({ entryPoints: [join(root, "test/host.ts")], bundle: true, write: false, format: "iife" });
  const html = ((await client.readResource({ uri: "ui://slicebridge/panel.html" })).contents[0] as { text: string }).text;
  const errors: string[] = [];
  const open = async (result: unknown, theme: "light" | "dark", width: number, height: number): Promise<[Page, FrameLocator]> => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1 });
    page.setDefaultTimeout(8000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.exposeFunction("callTool", (p: { name: string; arguments: Record<string, unknown> }) => client.callTool(p));
    await page.setContent("<!doctype html><body style='margin:12px'></body>");
    await page.addScriptTag({ content: host.outputFiles[0].text });
    await page.evaluate(([h, r, th]) => window.open_(h as string, r, th as "light"), [html, result, theme] as const);
    return [page, page.frameLocator("iframe")];
  };
  const shot = async (p: Page, name: string) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }); };
  prusa.printer.state = "IDLE";

  await t.test("set up, slice, inspect and print", async () => {
    const [page, f] = await open((await call(client, "open_slicer", { model: MODEL, printer: CORE })).raw, "light", 1100, 700);
    await f.getByText("50.0 × 45.0 × 52.0 mm").waitFor();
    await shot(page, "1-model");
    await f.getByRole("tab", { name: "Strength" }).click();
    await f.getByRole("spinbutton", { name: "Density" }).fill("35");
    await f.getByRole("spinbutton", { name: "Density" }).blur();
    await f.getByRole("button", { name: "Slice", exact: true }).click();
    await f.getByText(/^Layer 260/).waitFor({ timeout: 20_000 }).catch(async (e) => { await shot(page, "failed"); throw e; });
    assert.match(await page.evaluate(() => JSON.stringify(window.contexts)), /sparse_infill_density/);
    await shot(page, "2-sliced");
    await f.getByLabel("Layer shown").fill("90");
    await f.getByRole("button", { name: /Outer wall/ }).click();
    await f.getByRole("tab", { name: "Cost" }).click();
    await f.getByText("Your cost").first().waitFor();
    await shot(page, "3-layers-cost");
    await f.getByRole("button", { name: "Print…" }).click();
    const go = f.getByRole("button", { name: "Start print" });
    assert.ok(await go.isDisabled(), "both checks come first");
    await f.getByText("The plate is clear").click();
    await f.getByText("This filament is loaded").click();
    await shot(page, "4-print");
    await go.click();
    await f.getByText(/core accepted the print/).waitFor();
    assert.equal(prusa.printer.state, "PRINTING");
    await f.getByRole("tab", { name: "Printers" }).click();
    await f.getByRole("button", { name: "Status" }).first().click();
    await f.getByText(/PRINTING/).waitFor();
    await shot(page, "5-printers");
    await page.close();
  });
  await t.test("changing a setting makes the result stale, and undo restores the preset", async () => {
    const [page, f] = await open((await call(client, "slice_model", { model: MODEL, printer: P1S, overrides: { wall_loops: 4 } })).raw, "dark", 1100, 700);
    await f.getByText(/^Layer \d+/).waitFor();
    await f.getByRole("tab", { name: "Strength" }).click();
    assert.equal(await f.getByRole("spinbutton", { name: "Wall loops" }).inputValue(), "4");
    await shot(page, "6-dark");
    await f.getByRole("button", { name: "Reset Wall loops" }).click();
    assert.equal(await f.getByRole("spinbutton", { name: "Wall loops" }).inputValue(), "2");
    await f.getByRole("button", { name: "Slice again" }).waitFor();
    assert.ok(await f.getByRole("button", { name: "Print…" }).isDisabled());
    await page.close();
  });
  await t.test("a dropped file opens, at phone width", async () => {
    const [page, f] = await open((await call(client, "open_slicer", {})).raw, "light", 390, 844);
    await f.locator("#file").setInputFiles(MODEL);
    await f.getByText("50.0 × 45.0 × 52.0 mm").waitFor();
    assert.ok(await f.locator("body").evaluate((b) => b.scrollWidth <= innerWidth), "no sideways scrolling");
    await shot(page, "7-phone");
    await page.close();
  });
  assert.deepEqual(errors, []);
});
