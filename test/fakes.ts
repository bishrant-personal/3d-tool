// Stand-ins for real printers. They check what SliceBridge sends; they can't prove how real firmware behaves.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer as httpServer, type IncomingMessage } from "node:http";
import { createSocket } from "node:dgram";
import type { AddressInfo, Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as tlsServer, type TLSSocket } from "node:tls";
import { createRequire } from "node:module";

const md5 = (s: string | Buffer) => createHash("md5").update(s).digest("hex");
const listen = (s: Server) => new Promise<number>((r) => s.listen(0, "127.0.0.1", () => r((s.address() as AddressInfo).port)));

export async function fakePrusa(password: string) {
  const log: string[] = [], files = new Map<string, Buffer>(), nonce = randomBytes(8).toString("hex");
  const printer = { state: "IDLE", temp_nozzle: 25, target_nozzle: 0, temp_bed: 24, target_bed: 0 };
  const nozzle = { size: 0.4 };
  const server = httpServer(async (req, res) => {
    const f = Object.fromEntries([...(req.headers.authorization ?? "").matchAll(/(\w+)=(?:"([^"]*)"|([^\s,]+))/g)].map((m) => [m[1], m[2] ?? m[3]]));
    const good = f.response === md5(`${md5(`maker:Printer API:${password}`)}:${nonce}:${f.nc}:${f.cnonce}:auth:${md5(`${req.method}:${req.url}`)}`);
    const chunks: Uint8Array[] = [];
    for await (const c of req) chunks.push(c as Uint8Array);
    if (!good) { res.writeHead(401, { "WWW-Authenticate": `Digest realm="Printer API", nonce="${nonce}", qop="auth"` }).end(); return; }
    log.push(`${req.method} ${req.url}`);
    const json = (o: unknown) => res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(o));
    const printing = printer.state === "PRINTING" || printer.state === "PAUSED";
    if (req.url === "/api/v1/status") return json({ printer, ...(printing ? { job: { id: 7, progress: 12, time_remaining: 600 } } : {}) });
    if (req.url === "/api/v1/info") return json({ nozzle_diameter: nozzle.size });
    if (req.url === "/api/v1/storage") return json({ storage_list: [{ path: "/usb", available: true, read_only: false }] });
    if (req.method === "PUT" && req.url!.startsWith("/api/v1/files/")) {
      if (req.headers["print-after-upload"] !== "?0") return void res.writeHead(500).end("would have started printing");
      files.set(req.url!, Buffer.concat(chunks)); return void res.writeHead(201).end();
    }
    if (req.method === "POST" && files.has(req.url!)) { printer.state = "PRINTING"; return void res.writeHead(204).end(); }
    if (req.url === "/api/v1/job/7/pause") { printer.state = "PAUSED"; return void res.writeHead(204).end(); }
    if (req.url === "/api/v1/job/7/resume") { printer.state = "PRINTING"; return void res.writeHead(204).end(); }
    if (req.url === "/api/v1/job/7" && req.method === "DELETE") { printer.state = "STOPPED"; return void res.writeHead(204).end(); }
    res.writeHead(404).end();
  });
  return { host: `127.0.0.1:${await listen(server)}`, log, files, printer, nozzle, close: () => { server.closeAllConnections(); server.close(); } };
}

/** MQTT over TLS plus implicit FTPS, with a certificate named after the serial number, which then counts as signed by Bambu Lab. `trouble` spoils an upload. */
export async function fakeBambu(serial: string, code: string) {
  const dir = mkdtempSync(join(tmpdir(), "bambu-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", `/CN=${serial}`, "-keyout", join(dir, "k"), "-out", join(dir, "c")], { stdio: "ignore" });
  const tls = { key: readFileSync(join(dir, "k")), cert: readFileSync(join(dir, "c")) };
  process.env.SLICEBRIDGE_BAMBU_CA = tls.cert.toString();
  const trouble: { upload?: "cut" | "refused" | "echo" } = {};
  const commands: Record<string, any>[] = [], files = new Map<string, Buffer>(), logins: string[] = [];
  const printer = { gcode_state: "IDLE", nozzle_temper: 25, bed_temper: 24, mc_percent: 0, mc_remaining_time: 0, nozzle_diameter: "0.4", vt_tray: { id: "254", tray_type: "" }, ams: { ams: [{ id: "0", tray: [{ id: "0" }, { id: "1", tray_type: "PLA", tray_color: "FF0000FF" }, { id: "2", tray_type: "PETG", tray_color: "000000FF" }, { id: "3", tray_type: "PLA", tray_color: "0000FFFF" }] }] } };
  const field = (s: string | Buffer) => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
  const packet = (type: number, body: Buffer) => { const n: number[] = []; let l = body.length; do { n.push((l & 127) | (l > 127 ? 128 : 0)); l >>= 7; } while (l); return Buffer.concat([Buffer.from([type, ...n]), body]); };
  const mqtt = tlsServer(tls, (s: TLSSocket) => {
    let buf = Buffer.alloc(0);
    s.on("error", () => {});
    s.on("data", (d) => {
      buf = Buffer.concat([buf, d as Uint8Array]);
      for (;;) {
        let len = 0, shift = 0, i = 1;
        for (; i < buf.length; i++) { len |= (buf[i] & 127) << shift; shift += 7; if (!(buf[i] & 128)) break; }
        if (i >= buf.length || buf.length < i + 1 + len) return;
        const type = buf[0], body = buf.subarray(i + 1, i + 1 + len);
        buf = buf.subarray(i + 1 + len);
        const str = (o: number) => body.subarray(o + 2, o + 2 + body.readUInt16BE(o)).toString();
        if (type >> 4 === 1) {
          let o = 10; const client = str(o); o += 2 + Buffer.byteLength(client);
          const user = str(o); o += 2 + Buffer.byteLength(user);
          const pass = str(o); logins.push(`${user}:${pass}`);
          s.write(packet(0x20, Buffer.from([0, user === "bblp" && pass === code ? 0 : 5])));
        } else if (type >> 4 === 8) s.write(packet(0x90, Buffer.concat([body.subarray(0, 2), Buffer.from([0])])));
        else if (type >> 4 === 3) {
          const topic = str(0); let o = 2 + Buffer.byteLength(topic);
          if ((type >> 1) & 3) { s.write(packet(0x40, body.subarray(o, o + 2))); o += 2; }
          const m = JSON.parse(body.subarray(o).toString());
          const report = (r: unknown) => s.write(packet(0x30, Buffer.concat([field(`device/${serial}/report`), Buffer.from(JSON.stringify(r))])));
          if (m.pushing) { report({ print: { command: "push_status", wifi_signal: "-50dBm" } }); report({ print: { command: "push_status", ...printer } }); }
          if (m.print) {
            commands.push(m.print);
            const file = m.print.url?.replace("ftp:///", "");
            const ok = m.print.command !== "project_file" || files.has(file) && md5(files.get(file)!) === m.print.md5;
            if (ok) printer.gcode_state = ({ project_file: "RUNNING", pause: "PAUSE", resume: "RUNNING", stop: "FAILED" } as Record<string, string>)[m.print.command] ?? printer.gcode_state;
            report({ print: { command: m.print.command, sequence_id: m.print.sequence_id, result: ok ? "success" : "failed", reason: ok ? undefined : "file missing" } });
          }
        }
      }
    });
  });
  const ftps = tlsServer(tls, (s: TLSSocket) => {
    let line = "", data: Promise<Buffer> | undefined;
    const say = (t: string) => s.write(t + "\r\n");
    s.on("error", () => {});
    s.on("data", async (d) => {
      line += d;
      for (let k; (k = line.indexOf("\r\n")) >= 0;) {
        const [cmd, ...rest] = line.slice(0, k).split(" "), arg = rest.join(" ");
        line = line.slice(k + 2);
        if (cmd === "USER") say("331 password");
        else if (cmd === "PASS") say(trouble.upload === "echo" ? `530 bad password ${arg}` : arg === code ? "230 ok" : "530 no");
        else if (cmd === "PASV") {
          let done!: (b: Buffer) => void;
          data = new Promise((r) => { done = r; });
          const srv = tlsServer(tls, (c) => { if (trouble.upload === "cut") { c.on("error", () => {}); return void setTimeout(() => { c.destroy(); srv.close(); }, 20); } const parts: Uint8Array[] = []; c.on("data", (x) => parts.push(x as Uint8Array)); c.on("end", () => { done(Buffer.concat(parts)); srv.close(); }); c.on("error", () => {}); });
          const port = await listen(srv); srv.unref();
          say(`227 Entering Passive Mode (127,0,0,1,${port >> 8},${port & 255})`);
        } else if (cmd === "STOR" && trouble.upload === "refused") say("553 Could not create file.");
        else if (cmd === "STOR") { say("150 go"); data!.then((b) => { files.set(arg, b); say("226 stored"); }); }
        else if (cmd === "QUIT") s.end("221 bye\r\n");
        else say("200 ok");
      }
    });
    say("220 fake");
  });
  return { mqttPort: await listen(mqtt), ftpsPort: await listen(ftps), commands, files, logins, printer, trouble, close: () => { mqtt.close(); ftps.close(); } };
}

async function form(req: IncomingMessage) {
  const chunks: Uint8Array[] = [];
  for await (const c of req) chunks.push(c as Uint8Array);
  const body = Buffer.concat(chunks), type = req.headers["content-type"] ?? "";
  return { body, form: type.startsWith("multipart/") ? await new Response(body, { headers: { "content-type": type } }).formData() : undefined };
}

/** Moonraker, or OctoPrint, as their API pages describe them. */
export async function fakeWeb(kind: "moonraker" | "octoprint", key: string) {
  const log: string[] = [], files = new Map<string, Buffer>(), printer = { state: "standby" };
  const server = httpServer(async (req, res) => {
    const { body, form: f } = await form(req), json = (o: unknown, code = 200) => void res.writeHead(code, { "Content-Type": "application/json" }).end(JSON.stringify(o));
    if (key && req.headers["x-api-key"] !== key) return json({ error: "You don't have the permission" }, kind === "moonraker" ? 401 : 403);
    const url = new URL(req.url!, "http://x"), at = `${req.method} ${url.pathname}`;
    if (req.method === "POST") log.push(at);
    const file = f?.get("file") as File | undefined, keep = async () => { if (f!.get("print") === "true") throw new Error("would have started"); files.set(file!.name, Buffer.from(await file!.arrayBuffer())); };
    if (kind === "moonraker") {
      if (at === "GET /printer/objects/query") return json({ result: { status: { webhooks: { state: "ready" }, print_stats: { state: printer.state, print_duration: 60, message: "" }, display_status: { progress: 0.1 }, extruder: { temperature: 24.6, target: 0 }, heater_bed: { temperature: 23, target: 0 }, configfile: { settings: { extruder: { nozzle_diameter: 0.4 } } } } } });
      if (at === "POST /server/files/upload") { await keep(); return json({ item: { path: file!.name, root: "gcodes" }, print_started: false, action: "create_file" }, 201); }
      if (at === "POST /printer/print/start") { if (!files.has(url.searchParams.get("filename")!)) return json({ error: { code: 400, message: "Unable to open file" } }, 400); printer.state = "printing"; return json({ result: "ok" }); }
      const to = { "/printer/print/pause": "paused", "/printer/print/resume": "printing", "/printer/print/cancel": "cancelled" }[url.pathname];
      if (to) { printer.state = to; return json({ result: "ok" }); }
    } else {
      const flags = { operational: true, ready: printer.state === "standby" || printer.state === "cancelled", printing: printer.state === "printing", paused: printer.state === "paused" };
      if (at === "GET /api/printer") return printer.state === "offline" ? json({ error: "Printer is not operational" }, 409) : json({ temperature: { tool0: { actual: 25, target: 0 }, bed: { actual: 24, target: 0 } }, state: { text: printer.state, flags } });
      if (at === "GET /api/job") return json({ progress: { completion: 10, printTimeLeft: 500 } });
      if (at === "POST /api/files/local") { await keep(); return json({ files: { local: { name: file!.name, path: file!.name } }, done: true }, 201); }
      const m = req.method === "POST" && body.length && !f ? JSON.parse(body.toString()) : {};
      if (url.pathname.startsWith("/api/files/local/") && files.has(decodeURIComponent(url.pathname.slice(17))) && m.command === "select" && m.print) { printer.state = "printing"; return void res.writeHead(204).end(); }
      if (at === "POST /api/job") { printer.state = m.command === "cancel" ? "cancelled" : m.action === "resume" ? "printing" : "paused"; return void res.writeHead(204).end(); }
    }
    json({ error: "Not found" }, 404);
  });
  return { host: `127.0.0.1:${await listen(server)}`, log, files, printer, close: () => { server.closeAllConnections(); server.close(); } };
}

/** A resin printer that speaks SDCP 3.0 over UDP, HTTP and WebSocket. */
export async function fakeSdcp(o: { model: string; pixels: string; files: string[] }) {
  const { WebSocketServer } = createRequire(createRequire(import.meta.url).resolve("mqtt"))("ws"), board = "000000000001d354", files = new Map<string, Buffer>(), commands: number[] = [], printer = { status: [0], print: 0 }, parts: Buffer[] = [];
  const server = httpServer(async (req, res) => {
    const { form: f } = await form(req), piece = Buffer.from(await (f!.get("File") as File).arrayBuffer()), name = (f!.get("File") as File).name;
    if (f!.get("Offset") === "0") parts.length = 0;
    const right = Number(f!.get("Offset")) === parts.reduce((n, p) => n + p.length, 0) && piece.length <= 1024 * 1024;
    parts.push(piece);
    const all = Buffer.concat(parts), last = all.length === Number(f!.get("TotalSize")), good = right && (!last || md5(all) === f!.get("S-File-MD5"));
    if (last && good) files.set(name, all);
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(good ? { code: "000000", messages: null, data: {}, success: true } : { code: "111111", messages: [{ field: "common_field", message: -2 }], success: false }));
  });
  new WebSocketServer({ server, path: "/websocket" }).on("connection", (ws: any) => ws.on("message", (d: Buffer) => {
    const m = JSON.parse(d.toString()), { Cmd, RequestID, Data } = m.Data;
    if (m.Topic !== `sdcp/request/${board}`) return;
    commands.push(Cmd);
    const Ack = Cmd === 128 && !files.has(Data.Filename) ? 2 : 0;
    if (!Ack) [printer.status, printer.print] = ({ 128: [[1], 3], 129: [[1], 6], 130: [[0], 8], 131: [[1], 3] } as Record<number, [number[], number]>)[Cmd] ?? [printer.status, printer.print];
    ws.send(JSON.stringify({ Data: { Cmd, Data: { Ack }, RequestID, MainboardID: board }, Topic: `sdcp/response/${board}` }));
    if (Cmd === 0) ws.send(JSON.stringify({ Status: { CurrentStatus: printer.status, PrintInfo: { Status: printer.print, CurrentLayer: 10, TotalLayer: 100, CurrentTicks: 1000, TotalTicks: 61000, ErrorNumber: 0 } }, Topic: `sdcp/status/${board}` }));
    if (Cmd === 1) ws.send(JSON.stringify({ Attributes: { MachineName: o.model, Resolution: o.pixels, SupportFileType: o.files }, Topic: `sdcp/attributes/${board}` }));
  }));
  const host = `127.0.0.1:${await listen(server)}`, udp = createSocket("udp4");
  udp.on("message", (m, r) => { if (m.toString() === "M99999") udp.send(JSON.stringify({ Id: "x", Data: { Name: "My Saturn", MachineName: o.model, MainboardIP: host.split(":")[0], MainboardID: board } }), r.port, r.address); });
  await new Promise<void>((r) => udp.bind(0, "127.0.0.1", r));
  return { host, board, udpPort: udp.address().port, files, commands, printer, close: () => { udp.close(); server.closeAllConnections(); server.close(); } };
}
