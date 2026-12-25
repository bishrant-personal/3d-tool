// Finding printers on the network, sending to each kind, and the log of what was done. Run `npm run build` first.
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import mdns from "multicast-dns";
import { BambuLan, readFingerprint } from "../src/bambu.ts";
import { loadConfig } from "../src/config.ts";
import { discover, readBambuNotice, readMdns, readSdcp } from "../src/discover.ts";
import { findModel } from "../src/model.ts";
import { Moonraker } from "../src/moonraker.ts";
import { OctoPrint } from "../src/octoprint.ts";
import { connect } from "../src/printers.ts";
import { PrusaLink } from "../src/prusalink.ts";
import { resinTools } from "../src/resin.ts";
import { fakeBambu, fakeSdcp, fakeWeb } from "./fakes.ts";
import { call, MODEL, P1S, setup } from "./setup.ts";

const KOBRA = "Anycubic Kobra S1 0.4 nozzle", SATURN = "Elegoo Saturn 4 Ultra 12K";
const NOTICE = (serial: string) => `NOTIFY * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nServer: UPnP/1.0\r\nLocation: 192.168.1.77\r\nNT: urn:bambulab-com:device:3dprinter:1\r\nUSN: ${serial}\r\nCache-Control: max-age=1800\r\nDevModel.bambu.com: C12\r\nDevName.bambu.com: Workshop\r\nDevConnect.bambu.com: lan\r\n\r\n`;

test("what printers announce is read, and nothing else is", () => {
  assert.deepEqual(readBambuNotice(NOTICE("01P00A000000009"), "10.0.0.1"), { connection: "bambu-lan", name: "Workshop", host: "192.168.1.77", serial: "01P00A000000009", model: "Bambu Lab P1S" });
  assert.equal(readBambuNotice(NOTICE("01P00A000000009").replace("bambulab-com", "example"), "10.0.0.1"), undefined);
  assert.equal(readBambuNotice(NOTICE("../../x"), "10.0.0.1"), undefined);
  assert.equal(readBambuNotice(NOTICE("01P00A000000009").replace("192.168.1.77", "evil.example/x"), "10.0.0.1")!.host, "10.0.0.1", "only an address counts as one");
  assert.equal(readSdcp("nonsense", "10.0.0.1"), undefined);
  assert.equal(readSdcp(JSON.stringify({ Data: { MainboardID: "000000000001d354", MachineName: "ELEGOO <b>Saturn</b> 3", MainboardIP: "10.0.0.9" } }), "10.0.0.1")!.model, "ELEGOO b Saturn b 3");
  assert.deepEqual(readMdns([{ type: "PTR", name: "_moonraker._tcp.local", data: "Voron @ pi._moonraker._tcp.local" }, { type: "SRV", name: "Voron @ pi._moonraker._tcp.local", data: { target: "pi.local", port: 7125 } }, { type: "A", name: "pi.local", data: "10.0.0.5" }]), [{ connection: "moonraker", name: "Voron pi", host: "10.0.0.5" }]);
  assert.deepEqual(readMdns([{ type: "PTR", name: "_ipp._tcp.local", data: "Paper._ipp._tcp.local" }]), []);
});

test("a PrusaLink printer is found on the network by name", async () => {
  // A small printer's way of answering: the name first, the rest only when asked.
  const m = mdns({ reuseAddr: true });
  const all = [{ name: "_prusalink._tcp.local", type: "PTR", data: "TestCore._prusalink._tcp.local" }, { name: "TestCore._prusalink._tcp.local", type: "SRV", data: { target: "testcore.local", port: 80 } }, { name: "testcore.local", type: "A", data: "192.168.1.60" }];
  m.on("query", (q: any) => { const answers = all.filter((a) => q.questions.some((x: any) => x.name === a.name)); if (answers.length) m.respond(answers as never); });
  const found = await discover();
  m.destroy();
  assert.deepEqual(found.find((f) => f.name === "TestCore"), { connection: "prusalink", name: "TestCore", host: "192.168.1.60" });
});

/** A stand-in that answers whatever the test wants. */
async function serve(on: RequestListener) {
  const server = createServer(on);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { host: `127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.closeAllConnections(); server.close(); } };
}
const KEY = "sEcr3t-K3y-9x", dir = mkdtempSync(join(tmpdir(), "sb-links-")), big = join(dir, "big.gcode"), links = { moonraker: Moonraker, octoprint: OctoPrint, prusalink: PrusaLink };
writeFileSync(big, "G1 X1\n".repeat(400_000));
const link = (kind: keyof typeof links, host: string) => new links[kind]({ id: "p", preset: "x", connection: kind, host, secret: KEY });

test("a printer that answers before it has the whole file only fails that upload", async () => {
  // An upload with fetch brought the whole program down here.
  let crashed = 0;
  const count = () => { crashed++; };
  process.on("uncaughtException", count);
  for (const wait of [0, 100]) {
    const x = await serve((_, res) => void setTimeout(() => res.writeHead(403, { "Content-Type": "application/json" }).end('{"error":{"code":403,"message":"File is loaded, upload not permitted"}}'), wait));
    for (let i = 0; i < 15; i++) await assert.rejects(link("moonraker", x.host).upload(big, "a.gcode"), /refused: File is loaded/);
    x.close();
  }
  await new Promise((r) => setTimeout(r, 100));
  process.off("uncaughtException", count);
  assert.equal(crashed, 0);
});

test("a file arrives whole, and an upload ends when the printer goes quiet", async () => {
  const got: Buffer[] = [], ok = await serve(async (req, res) => { for await (const c of req) got.push(c as Buffer); res.writeHead(201).end("{}"); });
  await link("octoprint", ok.host).upload(big, "a.gcode"); ok.close();
  const all = Buffer.concat(got).toString();
  assert.ok(all.includes(readFileSync(big, "utf8"))); assert.match(all, /name="print"\r\n\r\nfalse\r\n/); assert.match(all, /filename="a\.gcode"/);
  process.env.SLICEBRIDGE_QUIET_MS = "300";
  const x = await serve((req) => { req.pause(); });
  await assert.rejects(link("moonraker", x.host).upload(big, "a.gcode"), /stopped taking the file: it went quiet/);
  delete process.env.SLICEBRIDGE_QUIET_MS; x.close();
});

test("odd answers are explained, and none of them counts as a ready printer", async () => {
  const say = async (status: number, body: string, want: RegExp, kinds = Object.keys(links) as (keyof typeof links)[]) => {
    const x = await serve((req, res) => { req.resume(); if (!req.headers.authorization && !req.headers["x-api-key"]) return void res.writeHead(401, { "WWW-Authenticate": 'Digest realm="x", nonce="y"' }).end(); res.writeHead(status).end(body); });
    for (const k of kinds) await assert.rejects(link(k, x.host).status(), want, `${k}, ${status}, ${body}`);
    x.close();
  };
  for (const body of ["null", "[]", "{}", '{"result":{"sta', "<html>router</html>"]) await say(200, body, /^Error: p answered, but not like/);
  await say(503, "<html>OctoPrint is starting</html>", /p answered HTTP 503/);
  await say(500, "null", /p answered HTTP 500/);
  await say(401, "", /p refused the/);
  await say(403, '{"error":"You don\'t have the permission"}', /refused the API key/, ["moonraker", "octoprint"]);
  const cut = await serve((_, res) => { res.writeHead(200, { "Content-Length": 500 }).write("{"); setTimeout(() => res.destroy(), 20); });
  for (const k of Object.keys(links) as (keyof typeof links)[]) await assert.rejects(link(k, cut.host).status(), /Could not reach p/);
  cut.close();
});

test("a stop that Klipper is slow to do isn't called unreachable", async () => {
  process.env.SLICEBRIDGE_ORDER_MS = "200";
  let done = false;
  const x = await serve((_, res) => void setTimeout(() => { done = true; res.end("{}"); }, 600));
  await assert.rejects(link("moonraker", x.host).stop(), /was told, but hasn't done it yet/);
  await new Promise((r) => setTimeout(r, 600));
  delete process.env.SLICEBRIDGE_ORDER_MS; x.close();
  assert.ok(done);
});

test("a key that a printer repeats is taken out of the error and the log", async () => {
  const home = process.env.SLICEBRIDGE_HOME; process.env.SLICEBRIDGE_HOME = dir;
  const x = await serve((req, res) => void res.writeHead(500).end(JSON.stringify({ error: `bad key ${req.headers["x-api-key"]}` })));
  await assert.rejects(connect({ id: "p", preset: "x", connection: "octoprint", host: x.host, secret: KEY }).status(), (e: Error) => /bad key •••/.test(e.message) && !e.message.includes(KEY));
  assert.ok(!readFileSync(join(dir, "printer-log.jsonl"), "utf8").includes(KEY));
  // Neither does a damaged settings file show what is in it.
  writeFileSync(join(dir, "config.json"), `{"printers":[{"id":"m","secret":${KEY}}]}`);
  assert.throws(loadConfig, (e: Error) => /it is damaged/.test(e.message) && !e.message.includes("sEcr"));
  writeFileSync(join(dir, "config.json"), '\uFEFF{"printers":[]}');
  assert.deepEqual(loadConfig().printers, []);
  if (home === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = home;
  x.close();
});

test("a Bambu upload that goes wrong ends soon, and a stranger isn't given the access code", async () => {
  const env = { ...process.env }, serial = "01P00A000000007", b = await fakeBambu(serial, KEY);
  Object.assign(process.env, { SLICEBRIDGE_BAMBU_MQTT_PORT: String(b.mqttPort), SLICEBRIDGE_BAMBU_FTPS_PORT: String(b.ftpsPort), SLICEBRIDGE_QUIET_MS: "500" });
  const p = { id: "p", preset: P1S, connection: "bambu-lan" as const, host: "127.0.0.1", serial, secret: KEY }, lan = new BambuLan({ ...p, certFingerprint: await readFingerprint(p) });
  b.trouble.upload = "cut"; await assert.rejects(lan.upload(big, "a.gcode.3mf"), /stopped (answering|taking the file)/);
  b.trouble.upload = "refused"; await assert.rejects(lan.upload(big, "a.gcode.3mf"), /553/);
  b.trouble.upload = undefined; await lan.upload(big, "a.gcode.3mf");
  assert.ok(b.files.get("a.gcode.3mf")!.equals(readFileSync(big)));
  delete process.env.SLICEBRIDGE_BAMBU_CA; // now only Bambu Lab's own signature will do
  await assert.rejects(readFingerprint(p), /no certificate from Bambu Lab/);
  assert.ok(b.logins.length === 0);
  for (const k of Object.keys(process.env)) if (/^SLICEBRIDGE_/.test(k) && !(k in env)) delete process.env[k];
  Object.assign(process.env, env); b.close();
});

test("a model on another computer isn't looked up", { skip: process.platform !== "win32" }, () => {
  for (const path of ["\\\\127.0.0.1\\nope\\a.stl", "//127.0.0.1/nope/a.stl", "file://127.0.0.1/nope/a.stl"]) assert.throws(() => findModel(path), /on another computer/);
});

const s = await setup(), saturn = await fakeSdcp({ model: "ELEGOO Saturn 4 Ultra 12K", pixels: "11520x5120", files: ["CTB", "GOO"] }), moon = await fakeWeb("moonraker", ""), octo = await fakeWeb("octoprint", "octo-key-1");
const bambuPort = 20000 + process.pid % 20000, client = await s.start({ elicitation: { form: {} }, extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } }, { SLICEBRIDGE_WAIT_MS: "240000", SLICEBRIDGE_FIND_TEST: `${bambuPort},${saturn.udpPort}` });
after(async () => { await client.close(); await s.close(); for (const x of [saturn, moon, octo]) x.close(); });
const add = (o: object) => call(client, "panel_save_printer", o as never), log = async () => (await call(client, "panel_log", {})).data.log as { printer: string; what: string; detail?: string; ok: boolean }[];

test("found printers come with their model and say if they are added", async () => {
  const shout = createSocket("udp4"), again = setInterval(() => shout.send(NOTICE("01P00A000000009"), bambuPort, "127.0.0.1"), 100);
  const { found } = (await call(client, "panel_find", {})).data;
  clearInterval(again); shout.close();
  assert.deepEqual(found.map((f: any) => [f.name, f.connection, f.preset]), [["My Saturn", "sdcp", resinTools().slicer ? SATURN : undefined], ["Workshop", "bambu-lan", P1S]]);
});

for (const [id, fake, connection, secret] of [["kobra", moon, "moonraker", undefined], ["shed", octo, "octoprint", "octo-key-1"]] as const) test(`${connection}: sent, started, paused, resumed and stopped`, async () => {
  if (secret) assert.match((await add({ id, preset: KOBRA, connection, host: fake.host, secret: "wrong" })).text, /refused the API key/);
  const a = await add({ id, preset: KOBRA, connection, host: fake.host, ...(secret ? { secret } : {}) });
  assert.ok(!a.error, a.text);
  const job = (await call(client, "slice_model", { model: MODEL, printer: KOBRA })).data.job.id;
  assert.match((await call(client, "send_to_printer", { job_id: job, printer_id: id })).text, /has not started/);
  assert.equal(fake.printer.state, "standby");
  assert.match([...fake.files.keys()][0], /\.gcode$/);
  assert.match([...fake.files.values()][0].toString(), /G1 /);
  assert.match((await call(client, "start_print", { job_id: job, printer_id: id })).text, /did not confirm/);
  assert.equal(fake.printer.state, "standby");
  assert.match((await call(client, "panel_print", { job_id: job, printer_id: id })).text + JSON.stringify((await call(client, "panel_status", { id })).data), /printing/);
  for (const [action, state] of [["pause", "paused"], ["resume", "printing"], ["stop", "cancelled"]]) { await call(client, "panel_control", { id, action }); assert.equal(fake.printer.state, state); }
  const lines = (await log()).filter((e) => e.printer === id), did = lines.map((e) => e.what);
  for (const what of ["Added", "Sent a file", "Started a print", "Paused", "Resumed", "Stopped"]) assert.ok(did.includes(what), `${what} in ${did}`);
  if (secret) assert.ok(lines.some((e) => !e.ok && /API key/.test(e.detail ?? "")), "failures are logged too");
});

test("several filaments aren't started where their slots are unknown", async () => {
  const job = (await call(client, "slice_model", { model: MODEL, printer: KOBRA, filaments: [{ color: "#FF0000" }, { color: "#0000FF" }], color_bands: [{ from: 20, filament: 2 }] })).data.job.id;
  moon.printer.state = "standby";
  assert.match((await call(client, "panel_print", { job_id: job, printer_id: "kobra" })).text, /Upload only/);
  assert.equal(moon.printer.state, "standby");
});

test("a resin printer takes its file in pieces and prints it", { skip: !resinTools().slicer || !resinTools().converter ? "needs PrusaSlicer and UVtools" : false }, async () => {
  assert.match((await add({ id: "goo", preset: "Elegoo Saturn 2", connection: "sdcp", host: saturn.host, serial: saturn.board })).text, /screen, not the 7680 × 4320/);
  assert.match((await add({ id: "goo", preset: SATURN, connection: "bambu-lan", host: saturn.host, serial: saturn.board })).text, /doesn't work with/);
  const a = await add({ id: "goo", preset: SATURN, connection: "sdcp", host: saturn.host, serial: saturn.board });
  assert.ok(!a.error, a.text);
  const job = (await call(client, "slice_model", { model: MODEL, printer: SATURN, scale: 0.5 })).data.job;
  const sent = await call(client, "panel_print", { job_id: job.id, printer_id: "goo" });
  assert.match(sent.text + JSON.stringify(sent.data), /accepted the print and is exposing/);
  const [name, got] = [...saturn.files][0];
  assert.match(name, /\.ctb$/); assert.ok(got.length > 1024 * 1024, "more than one piece"); assert.ok(got.equals(readFileSync(job.gcode)));
  for (const [action, n] of [["pause", 129], ["resume", 131], ["stop", 130]] as const) { await call(client, "panel_control", { id: "goo", action }); assert.ok(saturn.commands.includes(n)); }
});

test("the log keeps no password, and can be cleared", async () => {
  const file = join(s.home, "printer-log.jsonl"), text = readFileSync(file, "utf8");
  for (const secret of ["octo-key-1", "wrong"]) assert.ok(!text.includes(`"${secret}`) && !text.includes(secret + '"'), secret);
  assert.ok(!text.includes("octo-key-1"));
  assert.deepEqual((await call(client, "panel_log", { clear: true })).data.log, []);
  assert.ok(!existsSync(file));
});
