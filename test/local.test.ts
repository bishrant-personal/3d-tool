// `slicebridge ui` in a real browser. Needs OrcaSlicer and Chromium; run `npm run build` first.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";

const root = join(import.meta.dirname, "..");
test("without its token the hosted page doesn't start, and nothing is left running", async () => {
  const p = spawn(process.execPath, [join(root, "dist/server.js"), "ui"], { env: { ...process.env, SLICEBRIDGE_HOME: mkdtempSync(join(tmpdir(), "sb-ui-")), SLICEBRIDGE_ORIGIN: "https://x.invalid", SLICEBRIDGE_TOKEN: "" }, stdio: "ignore" });
  const timer = setTimeout(() => p.kill(), 10_000), code = await new Promise((ok) => p.once("exit", ok));
  clearTimeout(timer);
  assert.equal(code, 1);
});

test("the panel runs in a browser tab, and only for the person with the link", async () => {
  const browser = await chromium.launch();
  const home = mkdtempSync(join(tmpdir(), "sb-ui-"));
  if (process.env.TEST_PROFILES) cpSync(process.env.TEST_PROFILES, join(home, "profiles"), { recursive: true });
  const p = spawn(process.execPath, [join(root, "dist/server.js"), "ui", "test/fixtures/nema17_bracket.stl"], { cwd: root, env: { ...process.env, SLICEBRIDGE_HOME: home, SLICEBRIDGE_OPEN: process.platform === "win32" ? "whoami" : "true" } });
  try {
    const link = await new Promise<string>((ok, bad) => { let s = ""; p.stdout.on("data", (d) => { s += d; const m = /http:\S+/.exec(s); if (m) ok(m[0]); }); p.once("exit", () => bad(new Error("it stopped"))); });
    const [base, token] = link.split("#"), { port } = new URL(base);
    const post = (headers: Record<string, string>) => new Promise<number>((ok, bad) => { const r = request({ port, host: "127.0.0.1", method: "POST", path: "/call", headers }, (x) => { x.resume(); ok(x.statusCode!); }); r.on("error", bad); r.end('{"name":"list_printers"}'); });
    assert.equal(await post({}), 403);
    assert.equal(await post({ "x-slicebridge": "0".repeat(48) }), 403);
    assert.equal(await post({ "x-slicebridge": token, host: "evil.example" }), 403, "a renamed address is refused");
    assert.equal(await post({ "x-slicebridge": token }), 200);
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, reducedMotion: "reduce" }), errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(link);
    const f = page.frameLocator("iframe");
    await f.locator("#info").getByText("50.0 × 45.0 × 52.0 mm").waitFor();
    assert.ok(!page.url().includes(token));
    assert.ok(await f.locator("#expand").isHidden());
    await f.locator("#slice").click();
    await f.locator("#l-now strong", { hasText: /^260$/ }).waitFor({ timeout: 40_000 });
    if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: join(process.env.SHOTS, "local.png") }); }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); p.kill(); }
});

test("an object is printed all together or section by section", async () => {
  const browser = await chromium.launch(), home = mkdtempSync(join(tmpdir(), "sb-ui-"));
  if (process.env.TEST_PROFILES) cpSync(process.env.TEST_PROFILES, join(home, "profiles"), { recursive: true });
  const p = spawn(process.execPath, [join(root, "dist/server.js"), "ui"], { cwd: root, env: { ...process.env, SLICEBRIDGE_HOME: home, SLICEBRIDGE_OPEN: process.platform === "win32" ? "whoami" : "true" } });
  try {
    const link = await new Promise<string>((ok, bad) => { let s = ""; p.stdout.on("data", (d) => { s += d; const m = /http:\S+/.exec(s); if (m) ok(m[0]); }); p.once("exit", () => bad(new Error("it stopped"))); });
    const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, reducedMotion: "reduce", colorScheme: "dark" }), errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); await page.goto(link);
    const f = page.frameLocator("iframe"), press = (name: string | RegExp) => f.getByRole("button", { name, exact: true }).click(), idle = () => f.locator("#working").waitFor({ state: "hidden", timeout: 40_000 }), shot = async (n: string) => { if (process.env.SHOTS) await page.screenshot({ path: join(process.env.SHOTS, `${n}.png`) }); };
    await f.locator(".kinds").getByRole("tab", { name: "Clocks" }).click(); await press("Open the folder Pebble Clock");
    assert.deepEqual(await f.locator(".part-of h2").allInnerTexts(), ["Clock body", "Hands"]); await page.waitForTimeout(2500); await shot("60-sections");
    // The new buttons look like the ones that were there.
    const look = (l: ReturnType<typeof f.locator>) => l.evaluate((b) => { const s = getComputedStyle(b); return [s.color, s.backgroundColor, s.borderColor, s.height]; });
    assert.deepEqual(await look(f.getByRole("button", { name: "Print section by section" })), await look(f.getByRole("button", { name: "All models" })));
    await press("Print all together"); await f.getByText(/^Plate 1 of 2, 5 parts in all$/).waitFor(); await idle(); assert.equal(await f.getByLabel("Section to print").count(), 0);
    assert.match((await f.locator(".sizes").innerText()).replace(/\s+/g, " "), /177.1 mm 17.71 cm/, "sizes are in both units");
    await press("Home"); await press("Print section by section"); await f.getByText(/^Section 1 of 2/).waitFor(); await idle();
    await f.getByLabel("Section to print").selectOption("1"); await f.getByText("On this plate: Hour hand, Minute hand, Cap").waitFor(); await idle(); await shot("61-section");
    await f.locator("#slice").click(); await f.locator("#stats:not(.stale) dt").first().waitFor({ timeout: 40_000 });
    await press("Home"); await press("Print section Hands"); await f.getByText("All 3 parts on one plate").waitFor(); await idle();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); p.kill(); }
});
