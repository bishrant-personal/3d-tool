// `slicebridge ui`: the panel in a browser tab, with no AI app. Only this computer can reach it, and only with the link's token.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { openUrl } from "./open.ts";

async function read(req: IncomingMessage): Promise<any> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const p of req) { parts.push(p); if ((size += p.length) > 4_000_000) throw new Error("Too much at once"); }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}

export async function localPanel(model?: string) {
  const client = new Client({ name: "slicebridge-local", version: "1.0.0" }, { capabilities: { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } } });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(import.meta.dirname, "server.js")], env: process.env as Record<string, string>, stderr: "inherit" }));
  const page = readFileSync(join(import.meta.dirname, "local.html")), html = readFileSync(join(import.meta.dirname, "panel.html"), "utf8");
  const token = randomBytes(24).toString("hex");
  let port = 0;
  const http = createServer(async (req, res) => {
    const end = (code: number, type: string, body: string | Buffer) => res.writeHead(code, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer" }).end(body);
    try {
      // Another website can make a browser call this address, but it can't send this host name and the token.
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host ?? "")) return end(403, "text/plain", "No");
      if (req.method === "GET" && req.url === "/") return end(200, "text/html; charset=utf-8", page);
      if (req.method !== "POST" || req.url !== "/start" && req.url !== "/call") return end(404, "text/plain", "Not found");
      const given = Buffer.from(String(req.headers["x-slicebridge"] ?? ""));
      if (given.length !== token.length || !timingSafeEqual(given, Buffer.from(token))) return end(403, "text/plain", "No");
      const body = await read(req);
      const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args }, { timeout: 15 * 60_000 });
      const out = req.url === "/start" ? { html, result: await call("open_slicer", model ? { model: resolve(model) } : {}) } : await call(String(body.name), body.arguments ?? {});
      end(200, "application/json", JSON.stringify(out));
    } catch (e) { end(500, "text/plain", (e as Error).message); }
  });
  http.requestTimeout = 0;
  await new Promise<void>((ok, bad) => { http.once("error", bad); http.listen(Number(process.env.SLICEBRIDGE_PORT) || 0, "127.0.0.1", ok); });
  port = (http.address() as AddressInfo).port;
  const link = `http://127.0.0.1:${port}/#${token}`;
  console.log(`SliceBridge is running. Open this if your browser didn't:\n\n  ${link}\n\nPress Ctrl+C here to stop it.`);
  const stop = async () => { http.closeAllConnections(); http.close(); await client.close().catch(() => {}); process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
  await openUrl(link).catch(() => {});
}
