// `slicebridge ui`: the panel in a browser tab, with no AI app. Only this computer can reach it, and only with the link's token.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { openUrl } from "./open.ts";
import { orcaPath, run } from "./orca.ts";

/** What the page needs to offer the right OrcaSlicer download. */
export type Setup = { os: string; arch: string };

const squeeze = promisify(gzip);

async function read(req: IncomingMessage): Promise<any> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const p of req) { parts.push(p); if ((size += p.length) > 4_000_000) throw new Error("Too much at once"); }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

export async function localPanel(model?: string) {
  // The hosted version runs this on a machine of its own, and its page is on another address.
  const origin = process.env.SLICEBRIDGE_ORIGIN, dev = origin ? undefined : process.env.SLICEBRIDGE_DEV;
  const token = origin || dev ? process.env.SLICEBRIDGE_TOKEN! : randomBytes(24).toString("hex");
  if ((origin || dev) && !/^[0-9a-f]{48}$/.test(token ?? "")) throw new Error("SLICEBRIDGE_TOKEN is missing");
  const client = new Client({ name: "slicebridge-local", version: "1.0.0" }, { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, "server.js")], env: { ...process.env as Record<string, string>, SLICEBRIDGE_PAGE: "1" }, stderr: "inherit" }));
  // The slicer's version and presets take longest to read, so that starts before the page asks for them.
  if (orcaPath()) void client.callTool({ name: "panel_state", arguments: {} }, { timeout: 15 * 60_000 }).catch(() => {});
  const page = readFileSync(join(import.meta.dirname, "local.html")), html = readFileSync(join(import.meta.dirname, "panel.html"), "utf8");
  const mark = createHash("sha256").update(html).digest("hex").slice(0, 16);
  let port = 0;
  const http = createServer(async (req, res) => {
    const end = (code: number, type: string, body: string | Buffer) => res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer", ...(origin ? { "access-control-allow-origin": origin, "access-control-allow-headers": "content-type,x-slicebridge", "access-control-max-age": "3600", vary: "origin" } : {}) }).end(body);
    try {
      // Another website can make a browser call this address, but it can't send this host name and the token.
      if (origin && req.method === "OPTIONS") return end(204, "text/plain", "");
      if (!origin && ![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host ?? "")) return end(403, "text/plain", "No");
      if (req.method === "GET" && req.url === "/") return end(200, "text/html; charset=utf-8", dev ? page.toString("utf8").replace("<body>", `<body data-dev="${dev}">`) : page);
      if (dev && req.method === "GET" && req.url === "/dev") return end(200, "text/plain", dev);
      if (req.method !== "POST" || req.url !== "/start" && req.url !== "/call") return end(404, "text/plain", "Not found");
      const given = Buffer.from(String(req.headers["x-slicebridge"] ?? ""));
      if (given.length !== token.length || !timingSafeEqual(given, Buffer.from(token))) return end(403, "text/plain", "No");
      const body = await read(req);
      if (req.url === "/start" && !orcaPath()) return end(200, "application/json", JSON.stringify({ setup: { os: process.platform, arch: process.arch } satisfies Setup }));
      const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }, { timeout: 15 * 60_000 });
      const out = req.url === "/start" ? { ...(body.panel === mark ? { same: true } : { html }), result: await call("open_slicer", model ? { model: resolve(model) } : {}) } : await call(String(body.name), body.arguments ?? {});
      const answer = JSON.stringify(out);
      // Over the internet, models and toolpaths are worth squeezing.
      if (!origin || answer.length < 4000 || !/\bgzip\b/.test(String(req.headers["accept-encoding"]))) return end(200, "application/json", answer);
      res.setHeader("content-encoding", "gzip");
      end(200, "application/json", await squeeze(answer, { level: 4 }));
    } catch (e) { end(500, "text/plain", (e as Error).message); }
  });
  http.requestTimeout = 0;
  // Without closing the tool behind the page, a port that is taken would leave this running for nothing.
  await new Promise<void>((ok, bad) => { http.once("error", bad); http.listen(Number(process.env.SLICEBRIDGE_PORT) || 0, origin ? "0.0.0.0" : "127.0.0.1", ok); }).catch(async (e) => { await client.close().catch(() => {}); throw e; });
  port = (http.address() as AddressInfo).port;
  // On a new machine the slicer's files come over the network when first read, so they are read now, before anyone slices.
  if (origin && orcaPath()) void run(["--help"], tmpdir(), 60_000).catch(() => {});
  if (origin) return console.log("Ready");
  const link = `http://127.0.0.1:${port}/#${token}`;
  console.log(`SliceBridge is running. Open this if your browser didn't:\n\n  ${link}\n\nPress Ctrl+C here to stop it.`);
  const stop = async () => { http.closeAllConnections(); http.close(); await client.close().catch(() => {}); process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
  if (process.env.SLICEBRIDGE_OPEN !== "false") await openUrl(link).catch(() => {});
}
