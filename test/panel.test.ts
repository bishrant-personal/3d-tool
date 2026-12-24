// The panel in a real browser, talking to the built server and the real OrcaSlicer. Needs OrcaSlicer and Chromium; run `npm run build` first.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { build } from "esbuild";
import { chromium, type FrameLocator, type Page } from "playwright-core";
import { call, CORE, MODEL, P1S, root, SERIAL, setup, TWO } from "./setup.ts";

const { home, prusa, bambu, client, close } = await setup();
const SHOTS = process.env.SHOTS, browser = await chromium.launch(), errors: string[] = [];
after(async () => { await browser.close(); await close(); });
const host = await build({ entryPoints: [join(root, "test/host.ts")], bundle: true, write: false, format: "iife" });
const html = ((await client.readResource({ uri: "ui://slicebridge/panel.html" })).contents[0] as { text: string }).text;

/** Opens the panel on a tool's result. `sent` collects what the panel asks the server to slice or cut. */
async function open(result: unknown, { theme = "light" as "light" | "dark", width = 1120, height = 740, still = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: still ? "reduce" : "no-preference" });
  const sent: { name: string; arguments: any }[] = [];
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.exposeFunction("callTool", (p: { name: string; arguments: Record<string, unknown> }) => { if (/^(slice_model|panel_(cut|slice_pieces|print|heat))$/.test(p.name)) sent.push(p); return client.callTool(p, { timeout: 300_000 }); });
  await page.setContent("<!doctype html><body style='margin:12px'></body>");
  await page.addScriptTag({ content: host.outputFiles[0].text });
  await page.evaluate(([h, r, th]) => window.open_(h as string, r, th as "light"), [html, result, theme] as const);
  return { page, f: page.frameLocator("iframe"), sent };
}
const shot = async (p: Page, name: string) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true }); } };
const tab = (f: FrameLocator, name: string) => f.locator("nav").getByRole("tab", { name, exact: true }).click();
const press = (f: FrameLocator, name: string | RegExp, exact = true) => f.getByRole("button", { name, exact }).click();
const fill = async (f: FrameLocator, label: string, value: string) => { const i = f.getByLabel(label, { exact: true }); await i.fill(value); await i.press("Tab"); };
const sliced = async (page: Page, f: FrameLocator) => { await f.locator("#stats:not(.stale) dt").first().waitFor({ timeout: 60_000 }); await f.locator("#working").waitFor({ state: "hidden", timeout: 60_000 }); await page.waitForTimeout(50); };
/** Slices with what is set in the panel and returns the request and the job. */
async function slice({ page, f, sent }: Awaited<ReturnType<typeof open>>) {
  const n = sent.length;
  await f.locator("#slice").click();
  await f.locator("#working").waitFor({ state: "visible" }).catch(() => {});
  await f.locator("#working").waitFor({ state: "hidden", timeout: 60_000 });
  const bad = f.locator("#msg.bad");
  if (await bad.isVisible()) assert.fail(await bad.innerText());
  await sliced(page, f);
  return sent.slice(n).find((x) => x.name === "slice_model")!.arguments;
}
/** Whether the 3D view looks different after something is done. */
async function redraws(f: FrameLocator, page: Page, act: () => Promise<unknown>) {
  const pixels = () => f.locator("#stage canvas").screenshot();
  const before = await pixels();
  await act();
  await page.waitForTimeout(150);
  return !before.equals(await pixels());
}
const addPrinters = async () => {
  for (const p of [{ id: "core", preset: CORE, connection: "prusalink", host: prusa.host, secret: "prusa-pass" }, { id: "p1s", preset: P1S, connection: "bambu-lan", host: "127.0.0.1", secret: "12345678", serial: SERIAL }]) assert.ok(!(await call(client, "panel_save_printer", p)).error);
};

test("set up a printer, slice, inspect and print", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: CORE })).raw), { page, f } = o;
  await f.getByText("50.0 × 45.0 × 52.0 mm").first().waitFor();
  await shot(page, "1-part");
  await tab(f, "Printers");
  await fill(f, "Name", "core"); await fill(f, "Address", prusa.host); await fill(f, "PrusaLink password", "wrong");
  await press(f, "Add printer");
  await f.getByText(/refused the username or password/).waitFor();
  await fill(f, "PrusaLink password", "prusa-pass");
  await press(f, "Add printer");
  await press(f, "Remove core"); await press(f, "Cancel");
  await press(f, "Status");
  await f.getByText(/Nozzle 2\d °C, plate/).waitFor();
  await tab(f, "Settings");
  await f.getByRole("tab", { name: "Strength" }).click();
  await fill(f, "Density %", "35");
  await f.locator("nav").getByTitle("Changed settings").waitFor();
  const a = await slice(o);
  assert.equal(a.overrides.sparse_infill_density, "35");
  assert.match(await page.evaluate(() => JSON.stringify(window.contexts)), /sparse_infill_density/);
  await shot(page, "2-toolpaths");
  await f.getByText(/^Layer 260/).waitFor();
  assert.ok(await redraws(f, page, () => f.getByLabel("Layer shown").fill("90")), "the layer slider");
  await f.getByText(/^Layer 90/).waitFor();
  assert.ok(await redraws(f, page, () => press(f, /^Outer wall/, false)), "hiding a feature");
  for (const cam of ["Top", "Front", "Side", "3D"]) assert.ok(await redraws(f, page, () => press(f, cam)), cam);
  assert.ok(await redraws(f, page, () => press(f, "Model")), "showing the model");
  await press(f, "Toolpaths");
  await tab(f, "Cost");
  const quote = () => f.locator("#stats").innerText();
  const before = await quote();
  await shot(page, "3-cost");
  await fill(f, "Labour per hour", "60"); await fill(f, "Labour minutes per job", "10");
  await press(f, "Save prices");
  await f.getByText(/Slice again to update/).waitFor();
  await slice(o);
  assert.notEqual(await quote(), before, "prices change the quote");
  await press(f, "Print…");
  const go = f.getByRole("button", { name: "Start print" });
  assert.ok(await go.isDisabled(), "both checks come first");
  await f.getByText("The plate is clear").click();
  assert.ok(await go.isDisabled());
  await f.getByText("This filament is loaded").click();
  await go.click();
  await f.getByText(/core accepted the print/).waitFor();
  assert.equal(prusa.printer.state, "PRINTING");
  await tab(f, "Printers");
  await press(f, "Status"); await f.getByText(/PRINTING/).waitFor();
  await shot(page, "4-printers");
  for (const [action, state] of [["Pause", "PAUSED"], ["Resume", "PRINTING"], ["Stop", "STOPPED"]]) { await press(f, action); await f.locator("dialog").getByRole("button", { name: action }).click(); await f.getByText(new RegExp(`${action.toLowerCase()} accepted`)).waitFor(); assert.equal(prusa.printer.state, state); }
  await press(f, "Remove core"); await f.locator("dialog").getByRole("button", { name: "Remove" }).click();
  await f.getByText(/None yet/).waitFor();
  prusa.printer.state = "IDLE";
  await page.close();
});

test("size, position and copies", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw), { page, f, sent } = o;
  await f.getByText("50.0 × 45.0 × 52.0 mm").first().waitFor();
  assert.ok(await redraws(f, page, () => fill(f, "Scale (%)", "200")));
  await f.locator("#info").getByText("100.0 × 90.0 × 104.0 mm").waitFor();
  assert.ok(await redraws(f, page, () => press(f, "90° X")));
  await f.locator("#info").getByText("100.0 × 104.0 × 90.0 mm").waitFor();
  assert.equal(await f.getByLabel("Rotate X (°)").inputValue(), "90");
  assert.ok(await f.locator("#fit").isHidden());
  await fill(f, "Scale (%)", "700");
  await f.getByText(/Too big for this printer/).waitFor();
  await press(f, "Reset");
  await f.locator("#info").getByText("50.0 × 45.0 × 52.0 mm").waitFor();
  await fill(f, "Copies", "2"); await fill(f, "Rotate Y (°)", "90");
  const chooser = page.waitForEvent("filechooser");
  await press(f, "Add a model");
  await (await chooser).setFiles(TWO);
  await press(f, "Remove two_solids.stl");
  const again = page.waitForEvent("filechooser");
  await press(f, "Add a model");
  await (await again).setFiles(TWO);
  await f.getByText("two_solids.stl").waitFor();
  await f.locator(".item").getByLabel("Copies").fill("3"); await f.locator(".item").getByLabel("Copies").press("Tab");
  const a = await slice(o);
  assert.deepEqual([a.copies, a.rotate, a.extra_models[0].copies], [2, [0, 90, 0], 3]);
  await tab(f, "Part");
  await f.getByLabel("Side on the plate").selectOption("auto");
  await f.getByText(/Belongs in the main part/).click();
  await f.locator("#printer").selectOption("Prusa MK4S 0.4 nozzle");
  await f.locator("#working").waitFor({ state: "hidden" });
  const b = await slice(o);
  assert.deepEqual([b.orient, b.extra_models[0].attached, b.printer], ["auto", true, "Prusa MK4S 0.4 nozzle"]);
  assert.equal(sent.length, 2);
  await page.close();
});

test("settings: find, change, reset, refuse", async () => {
  const o = await open((await call(client, "slice_model", { model: MODEL, printer: P1S, overrides: { wall_loops: 4, nozzle_temperature: 215 } })).raw, { theme: "dark" }), { page, f } = o;
  await sliced(page, f);
  await tab(f, "Settings");
  await f.getByRole("tab", { name: "Strength" }).click();
  const walls = f.getByLabel("Wall loops", { exact: true });
  assert.equal(await walls.inputValue(), "4");
  await shot(page, "5-settings-dark");
  await press(f, "Reset Wall loops");
  assert.equal(await walls.inputValue(), "2");
  await f.getByRole("button", { name: "Slice again" }).waitFor();
  assert.ok(await f.getByRole("button", { name: "Print…" }).isDisabled());
  await fill(f, "Wall loops", "-3");
  await f.getByText(/Wall loops must be from/).waitFor();
  assert.equal(await walls.inputValue(), "2");
  await f.getByRole("searchbox").fill("brim");
  await f.getByLabel("Brim width mm").waitFor();
  assert.equal(await f.getByLabel("Wall loops", { exact: true }).count(), 0);
  await fill(f, "Brim width mm", "7");
  await f.getByRole("searchbox").fill("zzz"); await f.getByText(/Nothing by that name/).waitFor();
  await f.getByLabel("Setting name").fill("skirt_loops"); await f.getByLabel("Setting value").fill("3"); await press(f, "Add setting");
  await f.getByRole("searchbox").fill("");
  // Every section draws its fields, and a switch and a list can be changed
  for (const t of ["Quality", "Strength", "Speed", "Support", "Others", "Filament"]) { await f.getByRole("tab", { name: t, exact: true }).click(); assert.ok(await f.locator("#body .row").count() > 3, t); }
  await f.getByRole("tab", { name: "Support" }).click();
  await f.locator("#f-enable_support").click();
  const a = await slice(o);
  assert.deepEqual([a.overrides.brim_width, a.overrides.skirt_loops, a.overrides.enable_support, a.filaments[0].overrides.nozzle_temperature], ["7", "3", "1", "215"]);
  const job = JSON.parse(readFileSync(join(home, "jobs", /job (\w{8})/.exec(await page.evaluate(() => JSON.stringify(window.contexts.at(-1))))![1], "slicebridge.json"), "utf8"));
  assert.match(readFileSync(job.gcode, "utf8"), /^; skirt_loops = 3$/m);
  await press(f, /^Undo \d changes$/);
  assert.deepEqual((await slice(o)).overrides, {});
  await page.close();
});

test("nozzle size, temperature and heating", async () => {
  await addPrinters();
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw), { page, f } = o;
  await f.locator("#info").getByText("50.0 × 45.0").waitFor();
  await tab(f, "Nozzle");
  await press(f, "0.6 mm");
  await f.locator("#working").waitFor({ state: "hidden" });
  assert.equal(await f.locator("#printer").inputValue(), "Bambu Lab P1S 0.6 nozzle");
  await f.getByText(/maker gives 190 to/).first().waitFor();
  await fill(f, "Other layers °C", "500");
  await f.getByText(/must be from 0 to 400/).waitFor();
  await fill(f, "Other layers °C", "300");
  await f.locator("#slice").click(); await f.locator("#msg.bad").waitFor({ timeout: 30_000 });
  await fill(f, "Other layers °C", "225"); await fill(f, "Length mm", "0.6");
  await shot(page, "6-nozzle");
  const a = await slice(o);
  assert.deepEqual([a.filaments[0].overrides.nozzle_temperature, a.filaments[0].overrides.filament_retraction_length], ["225", "0.6"]);
  await tab(f, "Nozzle");
  const heat = f.getByRole("button", { name: "Heat…" }), count = bambu.commands.length;
  await fill(f, "Nozzle (°C)", "210"); await fill(f, "Plate (°C)", "50");
  await heat.click();
  assert.ok(await f.locator("dialog").getByRole("button", { name: "Heat" }).isDisabled());
  await f.getByText("Someone is with the printer").click();
  await f.locator("dialog").getByRole("button", { name: "Heat" }).click();
  await f.getByText(/nozzle heating to 210/).waitFor();
  assert.equal(bambu.commands.length, count + 1);
  await press(f, "Turn heat off"); await f.getByText(/nozzle heater off/).waitFor();
  assert.equal(bambu.commands.at(-1)!.param, "M104 S0\nM140 S0\n");
  await page.close();
});

test("colours by solid and by height, printed from the AMS", async () => {
  await addPrinters();
  const o = await open((await call(client, "open_slicer", { model: TWO, printer: P1S })).raw), { page, f } = o;
  await f.getByText(/2 separate solids/).waitFor();
  await tab(f, "Colours");
  await press(f, "Add a filament"); await f.getByLabel("Colour of filament 2").waitFor();
  await f.locator("#working").waitFor({ state: "hidden" });
  await f.getByLabel("Colour of filament 1").fill("#ee1111"); await f.getByLabel("Colour of filament 2").fill("#1111ee");
  // Filament 2 is the active one, so clicking the big solid paints it blue
  const stage = (await f.locator("#stage").boundingBox())!;
  assert.ok(await redraws(f, page, () => page.mouse.click(stage.x + stage.width * 0.42, stage.y + stage.height * 0.5)));
  const chosen = async () => [await f.getByLabel("Filament for solid 1").inputValue(), await f.getByLabel("Filament for solid 2").inputValue()];
  assert.ok((await chosen()).includes("2"), "a click in the view chooses");
  await f.getByLabel("Filament for solid 1").selectOption("1"); await f.getByLabel("Filament for solid 2").selectOption("2");
  await shot(page, "7-colours");
  const a = await slice(o);
  assert.deepEqual([a.body_filaments, a.filaments.map((x: any) => x.color)], [[1, 2], ["#EE1111", "#1111EE"]]);
  await f.getByText("Purged", { exact: true }).waitFor();
  await shot(page, "8-by-filament");
  assert.ok(await redraws(f, page, () => press(f, "By filament")), "colours by feature or filament");
  await press(f, "By height");
  await f.getByLabel("Layer shown").fill("20"); await f.getByLabel("Layer shown").dispatchEvent("change");
  await press(f, /^Change at 4.0 mm/);
  await press(f, "Add a change"); await press(f, "Remove change 2");
  const b = await slice(o);
  assert.deepEqual([b.color_bands, b.body_filaments], [[{ from: 4, filament: 2 }], undefined]);
  // Print it
  bambu.printer.gcode_state = "IDLE";
  await press(f, "Print…");
  await f.getByLabel("Slot for filament 1").waitFor();
  assert.deepEqual([await f.getByLabel("Slot for filament 1").inputValue(), await f.getByLabel("Slot for filament 2").inputValue()], ["1", "3"]);
  await shot(page, "9-print");
  await f.getByText("The plate is clear").click(); await f.getByText("These filaments are loaded").click();
  await press(f, "Start print");
  await f.getByText(/p1s accepted the print/).waitFor();
  assert.deepEqual(bambu.commands.at(-1)!.ams_mapping, [1, 3]);
  bambu.printer.gcode_state = "IDLE";
  await press(f, "Print…"); await f.getByLabel("Slot for filament 1").waitFor(); await press(f, "Upload only");
  await f.getByText(/has not started/).waitFor();
  assert.equal(bambu.printer.gcode_state, "IDLE");
  await press(f, "Remove filament 2"); await f.locator("#working").waitFor({ state: "hidden" });
  assert.equal((await slice(o)).filaments.length, 1);
  await f.locator("#printer").selectOption("Prusa MK4S 0.4 nozzle");
  await f.getByText(/one nozzle and no filament changer/).waitFor();
  await page.close();
});

test("a part too big for the plate is cut, pulled apart and sliced", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw), { page, f, sent } = o;
  await fill(f, "Scale (%)", "500");
  await press(f, "Cut it into pieces");
  await shot(page, "10-too-big");
  await f.locator("#c-size").selectOption("6"); await fill(f, "Gap around dowels mm", "0.2");
  await f.locator("#body").getByRole("button", { name: "Cut into pieces" }).click();
  await f.getByText(/^\d+ pieces and \d+ joints/).waitFor({ timeout: 60_000 });
  assert.deepEqual([sent[0].arguments.dowel, sent[0].arguments.clearance, sent[0].arguments.scale], [6, 0.2, 5]);
  assert.ok(await redraws(f, page, () => f.getByLabel("Pull apart").fill("100")));
  await shot(page, "11-pieces");
  assert.ok(await redraws(f, page, () => press(f, "Piece 2")), "choosing a piece dims the others");
  await f.getByText(/Print it .* whole part/).waitFor();
  await press(f, "Slice all pieces");
  await f.getByText("Your cost").last().waitFor({ timeout: 60_000 });
  await f.locator("#working").waitFor({ state: "hidden", timeout: 60_000 });
  await shot(page, "12-pieces-sliced");
  await f.getByRole("button", { name: "Open", exact: true }).first().click();
  await f.getByText(/^Layer \d+/).waitFor();
  await press(f, "Pieces");
  await press(f, "Cut differently");
  await press(f, "Equal pieces"); await fill(f, "Along X", "2");
  await f.locator("#body").getByRole("button", { name: "Cut into pieces" }).click(); await f.getByText(/These cuts leave a piece of 125 × 225 × 260 mm/).waitFor();
  await tab(f, "Part"); await fill(f, "Scale (%)", "400"); await tab(f, "Cut");
  await f.getByText(/This part already fits/).waitFor();
  await press(f, "Exact places"); await f.getByLabel("Cuts along Z in mm").fill("abc");
  await f.locator("#body").getByRole("button", { name: "Cut into pieces" }).click(); await f.getByText(/must be numbers/).waitFor();
  await f.getByLabel("Cuts along Z in mm").fill("104");
  await f.locator("#c-dowels").click(); await f.locator("#c-num").click();
  await f.locator("#body").getByRole("button", { name: "Cut into pieces" }).click(); await f.getByText(/^\d+ pieces and/).waitFor({ timeout: 60_000 });
  const last = sent.at(-1)!.arguments;
  assert.deepEqual([last.cuts.z, last.connector, last.numbers], [[104], "none", false]);
  await press(f, "Cut differently"); await press(f, "Equal pieces"); await fill(f, "Along X", "2");
  await f.locator("#body").getByRole("button", { name: "Cut into pieces" }).click(); await f.getByText(/^\d+ pieces and/).waitFor({ timeout: 60_000 });
  assert.deepEqual(sent.at(-1)!.arguments.grid, [2, 1, 1]);
  await page.close();
});

test("motion: the print builds up and can be paused; keys move between sections", async () => {
  const { page, f } = await open((await call(client, "slice_model", { model: MODEL, printer: P1S })).raw, { still: false });
  await sliced(page, f);
  await f.getByText(/^Layer 260/).waitFor();
  await press(f, "Watch it print"); await page.waitForTimeout(400); await press(f, "Pause");
  const at = +await f.getByLabel("Layer shown").inputValue();
  assert.ok(at > 1 && at < 260, String(at));
  await page.waitForTimeout(150);
  assert.equal(+await f.getByLabel("Layer shown").inputValue(), at);
  await tab(f, "Part");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowDown");
  assert.equal(await f.locator("nav [aria-selected=true]").getAttribute("aria-label"), "Nozzle");
  await press(f, "Full screen"); await press(f, "Exit full screen");
  assert.ok(await f.locator("nav button, #views button, #slice, #print, #expand").evaluateAll((b) => b.every((x) => x.querySelector("svg.i") || x.closest("#cams"))), "icons come from one set");
  await page.close();
});

test("at phone width: open, refuse, reopen", async () => {
  const { page, f } = await open((await call(client, "open_slicer", {})).raw, { width: 390, height: 844 });
  const bad = join(home, "broken.stl"), txt = join(home, "notes.txt");
  mkdirSync(home, { recursive: true }); writeFileSync(bad, "solid nothing\nendsolid"); writeFileSync(txt, "x");
  const pick = async (file: string) => { const c = page.waitForEvent("filechooser"); await f.getByRole("button", { name: /Choose a file|Open another model/ }).first().click(); await (await c).setFiles(file); };
  await pick(txt); await f.getByText(/Use an STL, 3MF, OBJ or STEP file/).waitFor();
  await pick(bad); await f.locator("#msg.bad").waitFor();
  await pick(MODEL); await f.locator("#info").getByText("50.0 × 45.0 × 52.0 mm").waitFor();
  for (const n of ["Part", "Colours", "Nozzle", "Settings", "Cut", "Cost", "Printers"]) { await tab(f, n); assert.ok(await f.locator("body").evaluate((b) => b.scrollWidth <= innerWidth), `${n} doesn't scroll sideways`); }
  assert.ok(await f.locator("nav").evaluate((n) => n.scrollWidth <= n.clientWidth), "every section is in reach");
  await tab(f, "Part"); await shot(page, "13-phone");
  await pick(TWO); await f.getByText(/2 separate solids/).waitFor();
  await page.close();
});

test("nothing went wrong in the browser", () => assert.deepEqual(errors, []));
