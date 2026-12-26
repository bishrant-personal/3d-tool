// The panel in a real browser, talking to the built server and the real OrcaSlicer. Needs OrcaSlicer and Chromium; run `npm run build` first.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { build } from "esbuild";
import { chromium, type FrameLocator, type Page } from "playwright-core";
import { coloursOf } from "../src/colours.ts";
import { resinTools } from "../src/resin.ts";
import { fakeSdcp } from "./fakes.ts";
import { call, CORE, MODEL, P1S, root, SERIAL, setup, TWO } from "./setup.ts";

const { home, prusa, bambu, client, close, start } = await setup();
const SHOTS = process.env.SHOTS, browser = await chromium.launch(), errors: string[] = [];
after(async () => { await browser.close(); await close(); });
const host = await build({ entryPoints: [join(root, "test/host.ts")], bundle: true, write: false, format: "iife" });
const html = ((await client.readResource({ uri: "ui://slicebridge/panel.html" })).contents[0] as { text: string }).text;

/** Opens the panel on a tool's result. `sent` collects what the panel asks the server to slice or cut. */
async function open(result: unknown, { theme = "light" as "light" | "dark", width = 1120, height = 740, still = true, by = client } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: still ? "reduce" : "no-preference" });
  const sent: { name: string; arguments: any }[] = [];
  page.setDefaultTimeout(12_000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.exposeFunction("callTool", (p: { name: string; arguments: Record<string, unknown> }) => { if (/^(slice_model|panel_(cut|slice_pieces|print|heat))$/.test(p.name)) sent.push(p); return by.callTool(p, { timeout: 300_000 }); });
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
  await f.locator("#working").waitFor({ state: "hidden", timeout: 240_000 }); // a resin slice takes minutes on a busy computer
  const bad = f.locator("#msg.bad");
  if (await bad.isVisible()) assert.fail(await bad.innerText());
  await sliced(page, f);
  // One that was already being made for the same settings is used as it is.
  return (sent.slice(n).find((x) => x.name === "slice_model") ?? sent.findLast((x) => x.name === "slice_model"))!.arguments;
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
  await f.getByText(/refused the username or password/).first().waitFor();
  // What was typed is still there when the tab is drawn again, as after a slice.
  await tab(f, "Part"); await tab(f, "Printers");
  assert.deepEqual([await f.getByLabel("Name", { exact: true }).inputValue(), await f.getByLabel("Address", { exact: true }).inputValue()], ["core", prusa.host]);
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
  await f.locator("#l-now strong", { hasText: /^260$/ }).waitFor();
  assert.ok(await redraws(f, page, () => f.getByLabel("Layer shown").fill("90")), "the layer slider");
  await f.locator("#l-now strong", { hasText: /^90$/ }).waitFor();
  assert.ok(await redraws(f, page, () => press(f, /^Outer wall/, false)), "hiding a feature");
  for (const cam of ["Top", "Front", "Right", "Reset view"]) assert.ok(await redraws(f, page, () => f.getByRole("button", { name: cam, exact: true }).press("Enter")), cam);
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
  await press(f, "Status"); await f.locator(".live").getByText(/PRINTING/).waitFor();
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
  await press(f, "Reset rotation"); await press(f, "Reset scale");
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
  await f.locator(".entry.on", { hasText: "two_solids.stl" }).waitFor();
  await fill(f, "Copies", "3"); await f.locator(".entry", { hasText: /two_solids\.stl\s*× 3/ }).waitFor();
  const a = await slice(o);
  assert.deepEqual([a.copies, a.rotate, a.extra_models[0].copies], [2, [0, 90, 0], 3]);
  await tab(f, "Part");
  await press(f, "Slicer chooses");
  await fill(f, "Copies", "1");
  await f.getByText(/Belongs in the main part/).click();
  await f.locator("#brand").selectOption({ label: "Prusa" }); await f.locator("#working").waitFor({ state: "hidden" });
  await f.locator("#printer").selectOption("Prusa MK4S 0.4 nozzle");
  await f.locator("#working").waitFor({ state: "hidden" });
  const b = await slice(o);
  assert.deepEqual([b.orient, b.extra_models[0].attached, b.printer], ["auto", true, "Prusa MK4S 0.4 nozzle"]);
  // Live supports slice too while settings change, but never the same thing twice.
  const asked = sent.filter((x) => x.name === "slice_model").map((x) => JSON.stringify(x.arguments));
  assert.equal(new Set(asked).size, asked.length);
  await page.close();
});

test("objects are picked, moved, turned, scaled, duplicated and deleted on the plate", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw), { page, f } = o, info = (t: string | RegExp) => f.locator("#info").getByText(t).waitFor();
  await info("50.0 × 45.0 × 52.0 mm");
  const box = (await f.locator("#stage canvas").boundingBox())!, mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const field = (label: string) => f.getByLabel(label, { exact: true }), dragFrom = async (x: number, y: number, dx: number, dy: number) => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 }); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(60); };
  assert.ok(await f.locator("#tools").isHidden());
  await page.mouse.click(mid.x, mid.y + 20);
  await press(f, "Rotate");
  await shot(page, "13-rotate");
  // A ring shows a hand when the pointer is on it.
  let ring = 300;
  for (; ring > 30; ring -= 3) { await page.mouse.move(mid.x, mid.y - ring); if (await f.locator("#stage canvas").evaluate((c) => (c as HTMLElement).style.cursor) === "grab") break; }
  await dragFrom(mid.x, mid.y - ring, 60, 0);
  assert.ok((await Promise.all(["X", "Y", "Z"].map((a) => field(`Rotate ${a} (°)`).inputValue()))).some((v) => v !== "0"), "a ring turns it");
  await press(f, "Reset rotation"); await info("50.0 × 45.0 × 52.0 mm");
  await press(f, "Move");
  await dragFrom(mid.x + 12, mid.y + 24, 90, 0);
  assert.notEqual(await field("Position X (mm)").inputValue(), "0", "dragging the part moves it");
  await page.keyboard.press("Control+z");
  assert.equal(await field("Position X (mm)").inputValue(), "0");
  await press(f, "Scale"); await shot(page, "14-scale");
  await press(f, "Duplicate"); await f.getByText("Copy 2 of 2").waitFor();
  await fill(f, "Position X (mm)", "70"); await fill(f, "Position Y (mm)", "-60"); await press(f, "90° Z"); await fill(f, "Scale (%)", "50");
  await info("22.5 × 25.0 × 26.0 mm");
  await shot(page, "15-two-objects");
  const a = await slice(o);
  assert.deepEqual(a.places, [{ rotate: [0, 0, 0], scale: 1, at: a.places[0].at }, { rotate: [0, 0, 90], scale: 0.5, at: [70, -60] }]);
  await press(f, "Model");
  await fill(f, "Position X (mm)", "125"); await f.getByText(/hangs over the edge/).waitFor();
  await shot(page, "16-over-the-edge");
  await f.locator("#fit").getByRole("button", { name: "Arrange" }).click(); assert.ok(await f.locator("#fit").isHidden());
  await fill(f, "Position X (mm)", "0"); await fill(f, "Position Y (mm)", "0"); await fill(f, "Position X (mm)", "-20");
  await f.getByText(/Objects overlap/).waitFor();
  await f.locator("#stage").click({ position: { x: 20, y: box.height - 60 } }); assert.ok(await f.locator("#tools").isHidden(), "clicking beside it lets go");
  await f.locator("#entry-0").click(); await press(f, "Delete");
  assert.equal(await field("Copies").inputValue(), "1");
  await f.locator("#entry-0").click(); await page.keyboard.press("Delete");
  await f.getByText("No model open").waitFor(); assert.ok(await f.locator("#drop").isVisible()); assert.ok(await f.locator("#slice").isDisabled());
  await f.locator("#body").getByRole("button", { name: "Undo" }).click(); await info(/nema17/);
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
  // The reason is under the field, what was typed stays there, and slicing goes back to it.
  await f.locator(".row", { has: walls }).getByText(/Wall loops must be from .* Still using 2/).waitFor();
  assert.deepEqual([await walls.inputValue(), await walls.getAttribute("aria-invalid"), await f.locator("#msg.bad").count()], ["-3", "true", 0]);
  await tab(f, "Part"); await f.locator("#slice").click();
  await f.locator(".row", { has: walls }).locator(".wrong").waitFor();
  assert.equal(await walls.evaluate((i) => i === document.activeElement), true);
  await shot(page, "5b-wrong-value");
  await press(f, "Reset Wall loops"); assert.equal(await f.locator(".wrong").count(), 0);
  assert.equal(await walls.inputValue(), "2");
  await f.getByRole("searchbox").fill("brim");
  await f.getByLabel("Brim width mm").waitFor();
  assert.equal(await f.getByLabel("Wall loops", { exact: true }).count(), 0);
  // OrcaSlicer sets the width itself while the brim is on Automatic, so the field waits for another kind.
  assert.ok(await f.locator("#f-brim_width").isDisabled()); await f.locator("#f-brim_type-outer_only").click();
  await fill(f, "Brim width mm", "7");
  await f.getByRole("searchbox").fill("zzz"); await f.getByText(/Nothing by that name/).waitFor();
  await f.getByLabel("Setting name").fill("skirt_loops"); await f.getByLabel("Setting value").fill("3"); await press(f, "Add setting");
  await f.getByRole("searchbox").fill("");
  // Every section draws its fields, and a switch and a list can be changed
  for (const t of ["Quality", "Strength", "Speed", "Support", "Others", "Filament"]) { await f.locator("#body").getByRole("tab", { name: t, exact: true }).click(); assert.ok(await f.locator("#body .row").count() > 3, t); }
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

test("models are shown in their own colours, out of the filament's or resin's", async () => {
  const at = (n: string) => join(import.meta.dirname, "..", "models", "ready", `${n}.stl`), cap = at("pebble-clock-cap");
  const o = await open((await call(client, "open_slicer", { model: cap, printer: P1S })).raw, { theme: "dark" }), { page, f } = o;
  const picked = () => f.getByLabel(/^Colour of /), says = async () => (await picked().locator("option:checked").textContent())!.trim(), idle = () => f.locator("#working").waitFor({ state: "hidden" });
  await picked().waitFor(); await idle();
  assert.equal(await says(), "Black"); await shot(page, "colour-black");
  const want = async (name: string) => { const i = await picked().locator("option").evaluateAll((l, n) => l.findIndex((x) => x.textContent!.trim() === n), name); assert.ok(i >= 0, name); await picked().selectOption({ index: i }); };
  assert.ok(await redraws(f, page, () => want("Red")));
  assert.match((await slice(o)).filaments[0].color, /^#C12E1F$/i);
  await shot(page, "colour-red");
  // An added model that shares the filament keeps its look, and it is said how it prints.
  await f.getByRole("button", { name: "Add a model" }).waitFor();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), press(f, "Add a model")]);
  await chooser.setFiles(at("pebble-clock-dial")); await f.getByLabel("Colour of pebble-clock-dial.stl").waitFor(); await idle();
  await want("Blue"); await f.getByText(/print in its one colour/).waitFor(); await shot(page, "colour-two");
  assert.match((await slice(o)).filaments[0].color, /^#C12E1F$/i);
  await page.close();
  // Next time it opens as it was left, and a resin printer has its own colours for it.
  const again = await open((await call(client, "open_slicer", { model: cap, printer: P1S })).raw), ready = () => again.f.locator("#working").waitFor({ state: "hidden" });
  await again.f.getByLabel(/^Colour of /).waitFor(); await ready();
  assert.equal((await again.f.getByLabel(/^Colour of /).locator("option:checked").textContent())!.trim(), "Red");
  await again.f.locator("#brand").selectOption("Anycubic"); await ready();
  await again.f.locator("#printer").selectOption("Anycubic Photon Mono M7 Pro"); await ready();
  const now = (await again.f.getByLabel(/^Colour of /).locator("option:checked").textContent())!.trim();
  assert.match(now, /red/i); await shot(again.page, "colour-resin");
  await again.page.close();
});

test("colours by solid and by height, printed from the AMS", async () => {
  await addPrinters();
  const o = await open((await call(client, "open_slicer", { model: TWO, printer: P1S })).raw), { page, f } = o;
  await f.getByText(/2 separate solids/).waitFor();
  await tab(f, "Filament");
  await press(f, "Add a filament"); await f.getByLabel("Colour of filament 2").waitFor();
  await f.locator("#working").waitFor({ state: "hidden" });
  // Only colours the maker sells are offered.
  const paint = async (n: number, name: string) => { await f.locator(`#roll-${n - 1}`).click(); const s = f.getByLabel(`Colour of filament ${n}`), at = await s.locator("option").evaluateAll((o, want) => o.findIndex((x) => x.textContent!.trim().startsWith(want)), name); assert.ok(at >= 0, name); await s.selectOption({ index: at }); };
  await paint(1, "Red"); await paint(2, "Blue");
  // Filament 2 is the active one, so clicking the big solid paints it blue
  const stage = (await f.locator("#stage").boundingBox())!;
  assert.ok(await redraws(f, page, () => page.mouse.click(stage.x + stage.width * 0.42, stage.y + stage.height * 0.5)));
  const chosen = async () => [await f.getByLabel("Filament for solid 1").inputValue(), await f.getByLabel("Filament for solid 2").inputValue()];
  assert.ok((await chosen()).includes("2"), "a click in the view chooses");
  await f.getByLabel("Filament for solid 1").selectOption("1"); await f.getByLabel("Filament for solid 2").selectOption("2");
  await shot(page, "7-colours");
  const a = await slice(o);
  assert.deepEqual(a.body_filaments, [1, 2]);
  for (const x of a.filaments) assert.ok(coloursOf(x.preset).some((c) => c.slice(1).includes(x.color.toUpperCase())), `${x.color} is a colour ${x.preset} is sold in`);
  assert.notEqual(a.filaments[0].color, a.filaments[1].color);
  await f.getByText("Purged", { exact: true }).waitFor();
  await shot(page, "8-by-filament");
  assert.ok(await redraws(f, page, () => press(f, "By filament")), "colours by feature or filament");
  await press(f, "By height"); await press(f, "Remove change 1");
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
  await f.locator("#brand").selectOption({ label: "Prusa" }); await f.locator("#working").waitFor({ state: "hidden" });
  await f.locator("#printer").selectOption("Prusa MK4S 0.4 nozzle");
  await f.getByText(/one nozzle and no filament changer/).waitFor();
  await page.close();
});

const cutIt = (f: FrameLocator) => f.locator("#cut-go").click(), isCut = (f: FrameLocator) => f.locator("#pieces").waitFor({ timeout: 90_000 });

test("a part too big for the plate is cut, pulled apart and sliced", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw), { page, f, sent } = o;
  await fill(f, "Scale (%)", "500");
  await press(f, "Cut it into pieces");
  await shot(page, "10-too-big");
  // What goes wrong with a button in the side panel is said under that button.
  await press(f, "Exact places"); await cutIt(f);
  await f.locator("#body .wrong.here").getByText("Give at least one place to cut.").waitFor();
  assert.equal(await f.locator("#msg").isVisible(), false); await shot(page, "10b-wrong-cut");
  await press(f, "Fit the printer");
  assert.equal(await f.locator("#joinery .best").getAttribute("aria-pressed"), "true", "the suggestion comes first");
  await press(f, /^Round pins/, false); await f.getByText("Fine tuning").click();
  await f.locator("#c-size").selectOption("6"); await fill(f, "Gap around joints mm", "0.2");
  await cutIt(f); await isCut(f);
  assert.deepEqual([sent[0].arguments.connector, sent[0].arguments.size, sent[0].arguments.clearance, sent[0].arguments.scale], ["dowels", 6, 0.2, 5]);
  assert.ok(await f.locator("#going").isHidden());
  assert.ok(await redraws(f, page, () => f.getByLabel("Pull apart").fill("100")));
  await shot(page, "11-pieces");
  assert.ok(await redraws(f, page, () => f.locator("#piece-2-go").click()), "choosing a piece dims the others");
  await f.getByText(/Print it .* whole part/).waitFor();
  await press(f, "Slice all pieces");
  await f.locator("#working").waitFor({ state: "visible" }); await f.locator("#working").waitFor({ state: "hidden", timeout: 240_000 });
  await shot(page, "12-pieces-sliced");
  assert.equal(await f.locator("#msg.bad, #body .wrong").count(), 0);
  await f.getByText("Your cost").last().waitFor();
  await f.locator("#pieces").getByRole("button", { name: "Open", exact: true }).click();
  await f.locator("#l-now strong", { hasText: /^\d+$/ }).waitFor({ timeout: 90_000 });
  await press(f, "Pieces");
  await press(f, "Cut differently");
  await press(f, "Equal pieces"); await fill(f, "Along X", "2");
  await cutIt(f); await f.locator("#body .wrong.here").getByText(/These cuts leave a piece of 125 × 225 × 260 mm/).waitFor();
  assert.ok(await f.locator("#going").isHidden() && await f.locator("#fit").isVisible(), "the plate is back as it was");
  await tab(f, "Part"); await fill(f, "Scale (%)", "400"); await tab(f, "Cut");
  await f.getByText(/This part already fits/).waitFor();
  await press(f, "Exact places"); await f.getByLabel("Cuts along Z in mm").fill("abc");
  await cutIt(f); await f.getByText(/must be numbers/).waitFor();
  await f.getByLabel("Cuts along Z in mm").fill("104");
  await press(f, /^Flat faces/, false); await f.locator("#c-num").click();
  assert.equal(await f.locator("#c-size").count(), 0, "nothing to size without a joint");
  await cutIt(f); await isCut(f);
  const last = sent.at(-1)!.arguments;
  assert.deepEqual([last.cuts.z, last.connector, last.numbers], [[104], "none", false]);
  await press(f, "Cut differently"); await press(f, "Equal pieces"); await fill(f, "Along X", "2"); await press(f, /^Best for this part/, false);
  // What the server itself says of its progress
  await f.locator("#going").evaluate((g) => { const all: string[] = []; (window as any).went = all; new MutationObserver(() => { const t = g.querySelector("strong")?.textContent; if (t && t !== all.at(-1)) all.push(t); }).observe(g, { childList: true, subtree: true, characterData: true }); });
  await cutIt(f); await isCut(f);
  const went = (await f.locator("#going").evaluate(() => (window as any).went as string[])).map((t) => parseInt(t));
  if (went[0] === 100) went.shift(); // what the cut before left behind, out of sight
  assert.ok(went.length >= 2 && went.every((v, i) => !i || v > went[i - 1]) && went.at(-1) === 100, went.join());
  assert.equal(sent.at(-1)!.arguments.connector, "auto");
  assert.deepEqual(sent.at(-1)!.arguments.grid, [2, 1, 1]);
  await page.close();
});

/** The real server, made to report a cut step by step, so that each moment can be looked at. */
function slowly(steps: { part: number; step: string }[], hold: { at: number }) {
  const answer = (x: object) => ({ content: [], structuredContent: x });
  return { callTool: async (p: { name: string; arguments: any }, how: object) => {
    if (p.name === "panel_cut_suggest") return answer({ connector: "deep", why: "This part is tall, so its joints get bent. Longer pins hold better." });
    if (p.name !== "panel_cut_wait") return client.callTool(p, how);
    if (hold.at < steps.length) return answer({ cut: null, progress: steps[hold.at] });
    const r = await client.callTool(p, how) as any, c = r.structuredContent.cut;
    if (!c) return r;
    return answer({ cut: { ...c, warnings: [...c.warnings, "Joint 3 has room for only one dowel, so it can twist. Line it up by hand and clamp it while the glue sets.", "Joint 5 has room for only one dowel, so it can twist. Line it up by hand and clamp it while the glue sets."] } });
  } } as typeof client;
}

test("a part too big: how far the cut is, how the pieces join, and pieces picked both ways", async () => {
  const steps = [{ part: 0, step: "Waiting for other work to finish" }, { part: 0.04, step: "Finding where to cut" }, { part: 0.46, step: "Cutting along Y" }, { part: 0.81, step: "Turning piece 9 of 14" }];
  for (const [theme, width, height] of [["dark", 1440, 900], ["light", 1440, 900], ["dark", 390, 844]] as const) {
    const hold = { at: 0 }, name = `${theme}-${width}`, still = theme === "light";
    const { page, f, sent } = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw, { theme, width, height, still, by: slowly(steps, hold) });
    await fill(f, "Scale (%)", "500"); await tab(f, "Cut");
    await f.locator("#joinery .best").getByText("Mostly long pins").waitFor();
    await f.locator("#joinery").getByText(/This part is tall/).waitFor();
    await shot(page, `cut-1-setup-${name}`);
    await f.getByText("Fine tuning").click(); await f.locator("#c-gap").scrollIntoViewIfNeeded(); await shot(page, `cut-1b-joints-${name}`);
    await press(f, "Equal pieces"); for (const [a, n] of [["X", "2"], ["Y", "2"], ["Z", "3"]]) await fill(f, `Along ${a}`, n);
    await cutIt(f);
    const seen: number[] = [];
    for (const [i, s] of steps.entries()) {
      hold.at = i;
      if (!i) { await f.locator("#going").getByText("Waiting in line").waitFor(); assert.ok(await f.locator("#going-part").isHidden(), "no share of nothing"); assert.equal(await f.locator("#cut-go").innerText(), "Waiting in line"); await page.waitForTimeout(700); await shot(page, `cut-2-going-0-${name}`); continue; }
      await f.locator("#going").getByText(s.step).waitFor();
      const at = parseInt(await f.locator("#going-part").innerText());
      assert.equal(at, Math.round(s.part * 100)); seen.push(at);
      assert.equal(await f.locator("#cut-go").innerText(), `Cutting, ${at}%`);
      if (i === 2) { await page.waitForTimeout(still ? 100 : 2500); for (const id of ["#tools", "#fit", "#working", "#msg", "#status"]) assert.ok(await f.locator(id).isHidden(), `${id} makes room for the cut`); }
      if (i) await shot(page, `cut-2-going-${i}-${name}`);
    }
    assert.ok(seen.every((v, i) => !i || v > seen[i - 1]), "the percentage rises");
    assert.equal(await f.locator("#going-bar").evaluate((b: HTMLProgressElement) => b.value), 0.81);
    hold.at = 9; await isCut(f);
    assert.equal(sent[0].arguments.connector, "auto");
    await page.waitForTimeout(700); await shot(page, `cut-3-result-${name}`);
    const rows = f.locator("#pieces .entry"), n = await rows.count();
    assert.ok(n >= 8, String(n));
    assert.ok((await rows.evaluateAll((x) => x.map((r) => r.getBoundingClientRect().height))).every((h) => h < 50), "a line each");
    assert.ok(await f.locator("#slice-all").evaluate((b) => { const r = b.getBoundingClientRect(), t = document.getElementById("body")!.getBoundingClientRect(); return r.bottom <= t.bottom && r.top >= t.top; }), "the next step stays in sight");
    assert.equal(await f.locator(".wary .note", { hasText: "Joints 3 and 5" }).count(), 1, "the same warning is said once");
    await f.locator(".wary summary").click(); await shot(page, `cut-3b-watch-${name}`); await f.locator(".wary summary").click();
    // From the list to the plate
    assert.ok(await redraws(f, page, () => f.locator("#piece-7-go").click()));
    assert.equal(await f.locator("#piece-7-go").getAttribute("aria-expanded"), "true");
    await f.locator("#piece-7").getByText(/^Joint \d+ to piece/).first().waitFor();
    await page.waitForTimeout(400); await shot(page, `cut-4-chosen-${name}`);
    await f.locator("#piece-7-go").click(); assert.equal(await f.locator("#pieces .on").count(), 0);
    // From the plate to the list, whatever tab is open
    await tab(f, "Part");
    const box = (await f.locator("#stage canvas").boundingBox())!;
    for (const [x, y] of [[0.5, 0.5], [0.45, 0.6], [0.55, 0.42], [0.4, 0.5]]) { await page.mouse.click(box.x + box.width * x, box.y + box.height * y); if (await f.locator("#pieces .on").count()) break; }
    assert.equal(await f.locator("#pieces .on").count(), 1, "clicking a piece opens its line");
    assert.ok(await f.locator("body").evaluate((b) => b.scrollWidth <= innerWidth), "nothing is wider than the panel");
    await page.close();
  }
});

test("presets follow the nozzle and the filament, and say what to change", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw), { page, f } = o, idle = () => f.locator("#working").waitFor({ state: "hidden" });
  await f.locator("#info").getByText("50.0 × 45.0").waitFor();
  await tab(f, "Presets"); await f.locator("#looks-Unavailable").click();
  const flex = f.locator(".look", { hasText: "Soft Flex" });
  await flex.getByText(/Needs TPU/).waitFor();
  await flex.getByRole("button", { name: /Switch to .*TPU/ }).click(); await idle();
  assert.match(await f.locator("#filament").evaluate((e) => (e as HTMLSelectElement).selectedOptions[0].text), /TPU/);
  assert.equal((await slice(o)).overrides.sparse_infill_density, "10", "the preset is on after switching");
  // A wider nozzle takes fewer walls for the same strength.
  await f.locator("#filament").selectOption({ index: await f.locator("#filament option").evaluateAll((x) => x.findIndex((y) => /PLA Basic/.test(y.textContent!))) }); await idle();
  await tab(f, "Presets"); await f.locator("#look-strong").click();
  const walls = async () => { await tab(f, "Settings"); await f.locator("#body").getByRole("tab", { name: "Strength" }).click(); return +await f.getByLabel("Wall loops", { exact: true }).inputValue(); };
  const thin = await walls();
  await tab(f, "Nozzle"); await press(f, "0.8 mm"); await idle();
  assert.ok(await walls() < thin, "walls are counted by thickness");
  // A hardened nozzle and high flow go along with the job.
  await tab(f, "Nozzle"); await press(f, "High flow"); await idle();
  await f.getByLabel("Nozzle material").selectOption("hardened");
  const a = await slice(o);
  assert.deepEqual([a.nozzle_material, a.high_flow, a.printer], ["hardened", true, "Bambu Lab P1S 0.8 nozzle"]);
  await page.close();
});

test("resin printers have resins, exposure, presets and costs of their own", { skip: !resinTools().slicer || !resinTools().converter ? "needs PrusaSlicer and UVtools" : false }, async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw), { page, f } = o, idle = () => f.locator("#working").waitFor({ state: "hidden" });
  await f.locator("#info").getByText("50.0 × 45.0").waitFor();
  await f.locator("#brand").selectOption("Anycubic"); await idle();
  assert.deepEqual(await f.locator("#printer optgroup").evaluateAll((g) => g.map((x) => (x as HTMLOptGroupElement).label)), ["Filament printers", "Resin printers"]);
  await f.locator("#printer").selectOption("Anycubic Photon Mono M7 Pro"); await idle();
  assert.deepEqual(await f.locator("nav [role=tab]").evaluateAll((t) => t.map((x) => x.getAttribute("aria-label"))), ["Part", "Resin", "Screen", "Presets", "Settings", "Cut", "Play", "Cost", "Printers"]);
  assert.ok(await f.locator("#bed-label").isHidden());
  await tab(f, "Resin"); await f.getByText(/s a layer at 0.05 mm, from/).waitFor();
  await tab(f, "Presets"); await f.locator("#look-resin-draft").click(); await idle();
  assert.equal(await f.locator("#process").inputValue(), "0.1 mm", "the draft has a layer height of its own");
  // Going back to the maker's settings gives the layer height back, and a height of one's own switches the preset off.
  await f.locator("#look-none").click(); await idle(); await page.waitForTimeout(200); await idle(); assert.equal(await f.locator("#process").inputValue(), "0.05 mm");
  await f.locator("#look-resin-draft").click(); await idle(); assert.equal(await f.locator("#process").inputValue(), "0.1 mm");
  await tab(f, "Resin"); await fill(f, "Each layer s", "9").catch(() => f.locator("#f-exposure_time").fill("9").then(() => f.locator("#f-exposure_time").press("Tab")));
  await tab(f, "Screen"); await f.locator("#body").getByRole("button", { name: /^0.05 mm/ }).click(); await idle();
  await tab(f, "Presets"); assert.equal(await f.locator("#look-resin-draft").getAttribute("aria-pressed"), "false");
  await tab(f, "Resin"); assert.notEqual(await f.locator("#f-exposure_time").inputValue(), "9", "a time typed for one height isn't used for another");
  await tab(f, "Presets"); await f.locator("#look-resin-draft").click(); await idle();
  await fill(f, "Scale (%)", "40").catch(async () => { await tab(f, "Part"); await fill(f, "Scale (%)", "40"); });
  await shot(page, "14-resin");
  const a = await slice(o);
  assert.deepEqual([a.printer, a.process, a.bed_type, a.nozzle_material], ["Anycubic Photon Mono M7 Pro", "0.1 mm", undefined, undefined]);
  await f.locator("#stats").getByText(/ ml, /).waitFor();
  await f.locator("#msg").getByText(/Checked: no trapped|trapped|loose|island/i).waitFor({ timeout: 60_000 });
  await tab(f, "Cost"); await f.getByText("Washing and gloves", { exact: true }).waitFor();
  // Going back finds the filament side as it was.
  await f.locator("#printer").selectOption({ index: 0 }); await idle();
  assert.ok(await f.locator("nav").getByRole("tab", { name: "Nozzle" }).isVisible());
  assert.ok(await f.locator("#bed-label").isVisible());
  await page.close();
});

test("motion: the print builds up and can be paused; keys move between sections", async () => {
  const { page, f } = await open((await call(client, "slice_model", { model: MODEL, printer: P1S })).raw, { still: false });
  await sliced(page, f);
  await f.locator("#l-now strong", { hasText: /^260$/ }).waitFor(); assert.equal(await f.locator("#l-all").innerText(), "260");
  await press(f, "Watch it print"); await page.waitForTimeout(400); await f.locator("#l-play").dispatchEvent("click"); // a real click waits for a still frame, and that can take longer than the print
  const at = +await f.getByLabel("Layer shown").inputValue();
  assert.ok(at > 1 && at < 260, String(at));
  await page.waitForTimeout(150);
  assert.equal(+await f.getByLabel("Layer shown").inputValue(), at);
  await tab(f, "Part");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  assert.equal(await f.locator("nav [aria-selected=true]").getAttribute("aria-label"), "Presets");
  await press(f, "Full screen"); await press(f, "Exit full screen");
  assert.ok(await f.locator("nav button, #views button, #slice, #print, #expand").evaluateAll((b) => b.every((x) => x.querySelector("svg.i"))), "icons come from one set");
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
  for (const n of ["Part", "Nozzle", "Filament", "Presets", "Settings", "Cut", "Play", "Cost", "Printers"]) { await tab(f, n); assert.ok(await f.locator("body").evaluate((b) => b.scrollWidth <= innerWidth), `${n} doesn't scroll sideways`); }
  assert.ok(await f.locator("nav").evaluate((n) => n.scrollWidth <= n.clientWidth), "every section is in reach");
  await tab(f, "Part"); await shot(page, "13-phone");
  await pick(TWO); await f.getByText(/2 separate solids/).waitFor();
  await page.close();
});

test("printers on the Wi-Fi are found, set up and printed on, and the log shows it", { skip: !resinTools().slicer || !resinTools().converter ? "needs PrusaSlicer and UVtools" : false }, async () => {
  const SATURN = "Elegoo Saturn 4 Ultra 12K", saturn = await fakeSdcp({ model: "ELEGOO Saturn 4 Ultra 12K", pixels: "11520x5120", files: ["CTB", "GOO"] });
  const by = await start({ extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } }, { SLICEBRIDGE_FIND_TEST: `${20000 + process.pid % 20000},${saturn.udpPort}` });
  const o = await open((await call(by, "open_slicer", { model: MODEL, printer: P1S })).raw, { by }), { page, f } = o, idle = () => f.locator("#working").waitFor({ state: "hidden" });
  await f.locator("#info").getByText("50.0 × 45.0").waitFor();
  await tab(f, "Printers"); await shot(page, "20-find");
  await press(f, "Find printers on my Wi-Fi");
  await press(f, "Set up My Saturn"); await idle();
  assert.equal(await f.locator("#printer").inputValue(), SATURN, "the model it says it is gets picked");
  assert.equal(await f.getByLabel("Name", { exact: true }).inputValue(), "My Saturn");
  assert.equal(await f.getByLabel("Address", { exact: true }).inputValue(), "127.0.0.1");
  await fill(f, "Address", saturn.host);
  // The stand-in has a port of its own, so its board number is asked for like that of any printer typed in.
  await shot(page, "21-set-up");
  assert.ok(await f.locator("#print").getByText("Download").isVisible(), "until it is added, the file goes by hand");
  await call(by, "panel_save_printer", { id: "My Saturn", preset: SATURN, connection: "sdcp", host: saturn.host, serial: saturn.board });
  await f.locator("#printer").selectOption("Elegoo Saturn 4"); await idle();
  await f.locator("#brand").selectOption("Creality"); await idle(); await f.locator("#printer").selectOption("Creality CT-005 Pro"); await idle();
  await tab(f, "Screen"); await shot(page, "22-screen");
  await f.getByRole("button", { name: /^0.1 mm/ }).click(); await idle();
  assert.equal(await f.locator("#process").inputValue(), "0.1 mm");
  assert.ok(await f.locator("#body").evaluate((b) => [...b.querySelectorAll<HTMLElement>(".poses button, .facts>div")].every((x) => x.scrollWidth <= x.clientWidth)), "nothing is cut off");
  await tab(f, "Printers"); await f.getByText(/can't be sent to over Wi-Fi/).waitFor(); await shot(page, "22b-by-hand");
  await f.locator("#brand").selectOption("Elegoo"); await idle(); await f.locator("#printer").selectOption(SATURN); await idle();
  await f.getByRole("button", { name: "Remove My Saturn" }).waitFor();
  await tab(f, "Part"); await fill(f, "Scale (%)", "40");
  await slice(o);
  await press(f, "Print…");
  const go = f.getByRole("button", { name: "Start print" });
  for (const t of [/build plate is clean/, /vat holds enough/, /lid is on/]) { assert.ok(await go.isDisabled()); await f.getByText(t).click(); }
  await shot(page, "23-start"); await go.click();
  await f.getByText(/My Saturn accepted the print/).waitFor();
  assert.ok(saturn.commands.includes(128));
  await tab(f, "Printers"); await f.locator(".sect", { has: f.getByRole("button", { name: "Remove My Saturn" }) }).getByRole("button", { name: "Status" }).click(); await f.getByText(/^Exposing/).first().waitFor();
  const log = f.getByRole("log", { name: "Printer log" });
  for (const t of ["Added", "Sent a file", "Started a print"]) await log.getByText(t, { exact: true }).first().waitFor();
  await page.evaluate(() => scrollTo(0, 0)); await shot(page, "24-log");
  const [saved] = await Promise.all([page.waitForEvent("download").catch(() => undefined), press(f, "Save")]);
  if (saved) assert.match(readFileSync(await saved.path(), "utf8"), /Started a print/);
  await press(f, "Clear"); await f.locator("dialog").getByRole("button", { name: "Clear" }).click();
  await log.getByText(/Nothing yet/).waitFor();
  await page.close(); await by.close(); saturn.close();
});

test("the cost tab adds up, in dollars and rupees, at any width", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw, { theme: "dark" }), { page, f } = o;
  await tab(f, "Cost"); await f.getByText("Not sliced yet", { exact: true }).last().waitFor();
  await call(client, "panel_costs", { nprPerUsd: 150, showIn: "NPR" });
  await f.locator("#printer").selectOption(P1S); await f.locator("#working").waitFor({ state: "hidden" });
  await tab(f, "Part"); await tab(f, "Cost");
  assert.equal(await f.getByLabel("Electricity per kWh", { exact: true }).inputValue(), "11.1");
  await shot(page, "30-cost-empty");
  await f.locator("details.prices").first().scrollIntoViewIfNeeded();
  await f.getByLabel("Profit on quotes (%)", { exact: true }).scrollIntoViewIfNeeded(); await shot(page, "31-cost-prices");
  await fill(f, "Profit on quotes (%)", "100"); await press(f, "Save prices"); await f.getByText("Saved.", { exact: true }).waitFor();
  await slice(o); await tab(f, "Cost");
  const amount = (t: string) => +t.replace(/[^\d.]/g, "").replace(/^\./, ""), [cost, quote] = (await f.locator(".sums strong").allInnerTexts()).map(amount), parts = (await f.locator(".shares dd").allInnerTexts()).map(amount);
  assert.ok(Math.abs(quote - 2 * cost) <= 2.1, `${cost} doubled is ${quote}`);
  assert.ok(Math.abs(parts.reduce((a, b) => a + b, 0) - cost) <= parts.length, `${parts} make ${cost}`);
  await shot(page, "32-cost");
  for (const w of [1120, 400]) { await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(150); assert.ok(await f.locator("#body").evaluate((b) => [...b.querySelectorAll<HTMLElement>(".prices>.row, .sums>div, .shares>div")].every((x) => x.scrollWidth <= x.clientWidth + 1)), `nothing is cut off at ${w}`); }
  await shot(page, "33-cost-phone");
  await call(client, "panel_costs", { nprPerUsd: 0, showIn: "USD", markupPercent: 50 });
  await page.close();
});

test("the view cube turns with the plate, and its sides are the views", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw, { theme: "dark" }), { page, f } = o;
  const on = () => f.locator("#cube [aria-pressed=true], #home-view[aria-pressed=true]").evaluateAll((l) => l.map((b) => b.getAttribute("aria-label") ?? b.textContent!.trim())), face = (n: string) => f.locator("#cube").getByRole("button", { name: n, exact: true });
  await page.waitForTimeout(300); await shot(page, "40-cube");
  assert.deepEqual(await on(), ["Reset view"]);
  await face("Top").click(); await page.waitForTimeout(400); assert.deepEqual(await on(), ["Top"]);
  await face("Front").press("Enter"); await page.waitForTimeout(400); assert.deepEqual(await on(), ["Front"]);
  const b = (await f.locator("#cube").boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
  assert.ok(await redraws(f, page, async () => { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 40, y + 24, { steps: 5 }); await page.mouse.up(); }), "dragging the cube turns the plate");
  assert.deepEqual(await on(), []); await press(f, "Reset view"); await page.waitForTimeout(400); assert.deepEqual(await on(), ["Reset view"]);
  // The numbers are dragged sideways, or typed after a click.
  const z = f.getByLabel("Rotate Z (°)", { exact: true }), drag = async (label: string, by: number) => { const r = (await f.getByLabel(label, { exact: true }).boundingBox())!; await page.mouse.move(r.x + 20, r.y + r.height / 2); await page.mouse.down(); await page.mouse.move(r.x + 20 + by, r.y + r.height / 2, { steps: 4 }); };
  assert.ok(await redraws(f, page, () => drag("Rotate Z (°)", 60)), "the part turns while the number is dragged"); await shot(page, "41-scrub"); await page.mouse.up();
  assert.equal(await z.inputValue(), "30"); await page.keyboard.press("Control+z"); assert.equal(await z.inputValue(), "0", "one drag is one undo");
  await drag("Position X (mm)", 40); await page.mouse.up(); assert.equal(await f.getByLabel("Position X (mm)", { exact: true }).inputValue(), "20");
  await z.click(); await page.keyboard.type("45"); await page.keyboard.press("Tab"); assert.equal(await z.inputValue(), "45");
  await press(f, "Reset rotation"); assert.equal(await z.inputValue(), "0");
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200); await shot(page, "42-phone");
  assert.ok(await f.locator(".moves").evaluate((e) => e.scrollWidth <= e.clientWidth));
  await page.close();
});

test("supports show on the model as settings change", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw, { theme: "dark" }), { page, f, sent } = o, runs = () => sent.filter((x) => x.name === "slice_model");
  const done = () => f.locator("#status.done").waitFor({ timeout: 40_000 });
  await fill(f, "Rotate Y (°)", "90"); await page.waitForTimeout(900); assert.equal(runs().length, 0, "nothing is sliced while nothing is added");
  await tab(f, "Settings"); await f.getByRole("tab", { name: "Support" }).click();
  assert.equal(await f.locator('#body [data-group="Support"] .row').first().innerText(), "Enable support");
  assert.deepEqual((await f.locator("[id^=f-support_type-]").evaluateAll((l) => l.map((b) => b.id))).filter((x) => /manual/.test(x)), [], "painted only is for painted models");
  assert.ok(await redraws(f, page, () => f.locator("#f-enable_support").click()), "what needs support is tinted at once"); await shot(page, "50-supports-wait");
  assert.ok(await redraws(f, page, done), "supports appear"); await shot(page, "51-supports");
  assert.equal(await f.locator("#modes [aria-pressed=true]").innerText(), "Model"); assert.equal(runs().length, 1);
  await f.locator("[id='f-support_type-normal(auto)']").click(); await f.getByText("Updating supports…").waitFor(); await done(); await shot(page, "52-normal"); await f.locator("#cube").getByRole("button", { name: "Under", exact: true }).press("Enter"); await page.waitForTimeout(400); await shot(page, "54-under"); await press(f, "Reset view");
  assert.equal(runs().at(-1)!.arguments.overrides.support_type, "normal(auto)");
  // Going back to what is already sliced needs no slicing, and going off takes them away.
  const n = runs().length; assert.ok(await redraws(f, page, () => f.locator("#f-enable_support").click())); await page.waitForTimeout(900); assert.equal(runs().length, n);
  await f.locator("#f-enable_support").click(); await done(); assert.equal(runs().length, n);
  // A change to supports while they are off turns them on, a raft lifts the part, and the toolpaths follow any setting.
  await f.locator("#f-enable_support").click(); await fill(f, "Threshold angle °", "45").catch(() => f.locator("#f-support_threshold_angle").fill("45").then(() => f.locator("#f-support_threshold_angle").press("Tab")));
  assert.ok(await f.locator("#f-enable_support").isChecked()); await done();
  await f.locator("#f-raft_layers").fill("8"); await f.locator("#f-raft_layers").press("Tab"); await f.getByText("Updating supports…").waitFor(); await done(); await shot(page, "53-raft");
  await page.close();
});

test("a long dropdown can be searched, and shows what matched", async () => {
  const { page, f } = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw, { theme: "dark" });
  const picker = f.locator(".picker"), find = picker.getByRole("combobox");
  await f.locator("#brand").click(); await picker.waitFor(); await shot(page, "44-search-brand");
  assert.notEqual(await f.locator("#brand").evaluate((e) => getComputedStyle(e).borderTopWidth), "0px", "an open dropdown keeps its box");
  const all = await picker.getByRole("option").count(); assert.ok(all > 7);
  await find.fill("cre"); assert.ok((await picker.getByRole("option").count()) < all);
  for (const t of await picker.locator("mark").allInnerTexts()) assert.equal(t.toLowerCase(), "cre");
  await find.fill("zzz"); await picker.getByText("Nothing by that name.").waitFor();
  await page.keyboard.press("Escape"); await picker.waitFor({ state: "detached" });
  assert.equal(await f.locator("#brand").evaluate((e) => e === document.activeElement), true);
  // From the keyboard: typing opens it, and Enter picks.
  await f.locator("#filament").focus(); await page.keyboard.type("petg"); await picker.locator("mark").first().waitFor(); await shot(page, "45-search-filament");
  await page.keyboard.press("ArrowDown"); await page.keyboard.press("ArrowUp"); await page.keyboard.press("Enter");
  await f.locator("#working").waitFor({ state: "hidden" }); assert.match(await f.locator("#filament").evaluate((e) => (e as HTMLSelectElement).selectedOptions[0].text), /PETG/);
  // A click outside closes it, and a second click on the dropdown too.
  await f.locator("#brand").click(); await f.locator("#stage canvas").click({ position: { x: 300, y: 400 } }); assert.equal(await picker.count(), 0);
  await f.locator("#brand").click(); await f.locator("#brand").click(); assert.equal(await picker.count(), 0);
  // One of up to 7 opens as before.
  const short = f.locator("select").filter({ visible: true }), n = await short.count(); let tried = 0;
  for (let i = 0; i < n; i++) if (await short.nth(i).evaluate((e) => { const c = (e as HTMLSelectElement).options.length; return c > 1 && c < 8; })) { await short.nth(i).click(); assert.equal(await picker.count(), 0); await page.keyboard.press("Escape"); tried++; break; }
  assert.ok(tried);
  await tab(f, "Settings"); await f.getByLabel("Find a setting").fill("wall"); assert.ok(await f.locator("#body mark").count() > 2); await shot(page, "46-search-settings");
  await page.setViewportSize({ width: 390, height: 844 }); await f.locator("#printer").click(); await picker.waitFor();
  assert.ok(await picker.evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; }), "the list stays in sight");
  assert.ok(await picker.locator("[aria-selected=true]").evaluate((e) => { const r = e.getBoundingClientRect(), b = e.closest(".options")!.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom; }), "what is chosen is in sight"); await shot(page, "47-search-phone");
  await page.close();
});

test("a long visit: what is on show stays what gets sliced", async () => {
  const o = await open((await call(client, "open_slicer", { model: TWO, printer: P1S })).raw), { page, f, sent } = o, idle = () => f.locator("#working").waitFor({ state: "hidden", timeout: 60_000 });
  await f.getByText(/2 separate solids/).waitFor();
  // Something typed wrong for a filament goes with it, instead of stopping every slice without a word.
  await tab(f, "Filament"); await press(f, "Add a filament"); await f.getByLabel("Colour of filament 2").waitFor(); await idle();
  await tab(f, "Nozzle"); await f.locator("#f-nozzle_temperature").fill("9999"); await f.locator("#f-nozzle_temperature").press("Tab");
  await tab(f, "Filament"); await press(f, "Remove filament 2"); await idle();
  assert.equal((await slice(o)).filaments.length, 1);
  // High flow is still on after a resin printer, and so are its numbers.
  await tab(f, "Nozzle"); await press(f, "High flow"); await idle();
  const preset = await f.locator("#filament").inputValue();
  await f.locator("#brand").selectOption("Phrozen"); await idle();
  await f.locator("#brand").selectOption("Bambu Lab"); await idle();
  assert.equal(await f.locator("#filament").inputValue(), preset);
  const w = await slice(o), g = readFileSync((await call(client, "slice_model", w)).data.job.gcode, "utf8");
  assert.equal(w.high_flow, true);
  await tab(f, "Settings"); await f.getByLabel("Find a setting").fill("outer wall speed");
  assert.equal(await f.locator("#f-outer_wall_speed").inputValue(), /^; outer_wall_speed = (\d+)/m.exec(g)![1]);
  // Another brand and back gives the profile made for this printer.
  await f.locator("#brand").selectOption("Prusa"); await idle(); await f.locator("#brand").selectOption("Bambu Lab"); await idle();
  assert.equal(await f.locator("#filament").inputValue(), preset);
  // Pieces are asked for with the same nozzle, and say when settings have changed since.
  await tab(f, "Cut"); await press(f, "Equal pieces"); await fill(f, "Along X", "2"); await cutIt(f); await isCut(f);
  await f.locator("#slice-all").click(); await f.getByText("Print time").last().waitFor({ timeout: 90_000 }); await idle();
  assert.equal(sent.findLast((x) => x.name === "panel_slice_pieces")!.arguments.high_flow, true);
  assert.equal(await f.getByText(/Settings have changed since these were sliced/).count(), 0);
  await tab(f, "Settings"); await f.getByLabel("Find a setting").fill("wall loops"); await f.locator("#f-wall_loops").fill("6"); await f.locator("#f-wall_loops").press("Tab");
  await tab(f, "Cut"); await f.getByText(/Settings have changed since these were sliced/).waitFor();
  await f.locator("#brand").selectOption("Prusa"); await idle(); await f.getByText(/These pieces were cut for the Bambu Lab P1S/).waitFor();
  await page.close();
});

test("the part can be looked into before it is sliced, and choices are pictures", async () => {
  const o = await open((await call(client, "open_slicer", { model: MODEL, printer: P1S })).raw, { theme: "dark" }), { page, f } = o, on = () => f.locator("#modes [aria-pressed=true]").innerText();
  await tab(f, "Settings"); await f.getByRole("tab", { name: "Strength" }).click(); assert.equal(await on(), "Model");
  assert.ok(await redraws(f, page, () => f.locator("#f-sparse_infill_pattern-honeycomb").click())); assert.equal(await on(), "Inside"); await shot(page, "62-inside");
  assert.equal(await f.locator("#f-sparse_infill_density").inputValue(), "15"); assert.ok(await redraws(f, page, () => fill(f, "Density %", "40").catch(() => f.locator("#f-sparse_infill_density").fill("40")))); assert.equal(await f.getByRole("slider", { name: "Density" }).inputValue(), "40");
  const r = f.getByLabel("Layer shown"), all = +(await f.locator("#l-all").innerText()); assert.equal(all, 260);
  assert.ok(await redraws(f, page, () => r.evaluate((e) => { (e as HTMLInputElement).value = "200"; e.dispatchEvent(new Event("input", { bubbles: true })); }))); assert.equal(await f.locator("#l-now strong").innerText(), "200");
  await press(f, /^All \d+ patterns$/); await f.locator("#f-sparse_infill_pattern-lightning").click(); await f.getByText(/shows in the toolpaths after slicing/).waitFor(); await f.locator("#f-sparse_infill_pattern-cubic").click();
  for (const [t, id] of [["Quality", "seam_position"], ["Quality", "wall_generator"], ["Support", "support_type"], ["Others", "brim_type"]]) { await f.locator("#body").getByRole("tab", { name: t, exact: true }).click(); assert.ok(await f.locator(`[id^=f-${id}-] svg`).count() > 1, id); }
  const a = await slice(o); assert.deepEqual([a.overrides.sparse_infill_pattern, parseInt(a.overrides.sparse_infill_density)], ["cubic", 40]); assert.equal(await on(), "Toolpaths");
  await page.close();
});
test("nothing went wrong in the browser", () => assert.deepEqual(errors, []));
