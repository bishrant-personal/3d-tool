// Stand-ins for real printers. They check what SliceBridge sends; they can't prove how real firmware behaves.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer as httpServer } from "node:http";
import type { AddressInfo, Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as tlsServer, type TLSSocket } from "node:tls";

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

/** MQTT over TLS plus implicit FTPS, with a certificate named after the serial number. */
export async function fakeBambu(serial: string, code: string) {
  const dir = mkdtempSync(join(tmpdir(), "bambu-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", `/CN=${serial}`, "-keyout", join(dir, "k"), "-out", join(dir, "c")], { stdio: "ignore" });
  const tls = { key: readFileSync(join(dir, "k")), cert: readFileSync(join(dir, "c")) };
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
        else if (cmd === "PASS") say(arg === code ? "230 ok" : "530 no");
        else if (cmd === "PASV") {
          let done!: (b: Buffer) => void;
          data = new Promise((r) => { done = r; });
          const srv = tlsServer(tls, (c) => { const parts: Uint8Array[] = []; c.on("data", (x) => parts.push(x as Uint8Array)); c.on("end", () => { done(Buffer.concat(parts)); srv.close(); }); c.on("error", () => {}); });
          const port = await listen(srv);
          say(`227 Entering Passive Mode (127,0,0,1,${port >> 8},${port & 255})`);
        } else if (cmd === "STOR") { say("150 go"); data!.then((b) => { files.set(arg, b); say("226 stored"); }); }
        else if (cmd === "QUIT") s.end("221 bye\r\n");
        else say("200 ok");
      }
    });
    say("220 fake");
  });
  return { mqttPort: await listen(mqtt), ftpsPort: await listen(ftps), commands, files, logins, printer, close: () => { mqtt.close(); ftps.close(); } };
}
