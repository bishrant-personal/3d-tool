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
    await f.getByText(/^Layer 260/).waitFor({ timeout: 40_000 });
    if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: join(process.env.SHOTS, "local.png") }); }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); p.kill(); }
});
