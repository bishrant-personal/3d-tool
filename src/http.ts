import { createReadStream, statSync } from "node:fs";
import { request } from "node:http";
import type { PrinterConfig } from "./config.ts";

export type Answer = { status: number; headers: Record<string, string>; text: string };
/** How long a printer may take nothing and say nothing during an upload. */
export const quiet = () => Number(process.env.SLICEBRIDGE_QUIET_MS ?? 60_000);
const why = (e: unknown) => ((e as Error).cause as Error)?.message || (e as Error).message;

/** One request and its whole answer. */
export async function get(p: PrinterConfig, host: string, method: string, path: string, headers: Record<string, string> = {}, body?: string, timeout = 15_000, late?: string): Promise<Answer> {
  try {
    // A redirect could carry the key to another machine.
    const r = await fetch(`http://${host}${path}`, { method, headers: { Accept: "application/json", ...headers }, body, signal: AbortSignal.timeout(timeout), redirect: "error" });
    return { status: r.status, headers: Object.fromEntries(r.headers), text: await r.text() };
  } catch (e) {
    const slow = (e as Error).name === "TimeoutError";
    throw new Error(slow && late ? late : `Could not reach ${p.id} at ${host}: ${slow ? "it took too long to answer" : why(e)}`);
  }
}

/**
 * Sends a file from disk, as it is or as a form with some fields. Not with fetch, which gives up on an upload after five minutes,
 * and brings the program down when a printer answers before it has the whole file. Here only silence ends it.
 */
export function sendFile(p: PrinterConfig, host: string, method: string, path: string, headers: Record<string, string>, file: string, form?: { fields: Record<string, string>; name: string }): Promise<Answer> {
  const mark = `----slicebridge${Date.now().toString(36)}`, part = (name: string, more = "") => `--${mark}\r\nContent-Disposition: form-data; name="${name}"${more}\r\n`;
  const head = form ? Object.entries(form.fields).map(([k, v]) => `${part(k)}\r\n${v}\r\n`).join("") + `${part("file", `; filename="${form.name.replace(/["\r\n]/g, "_")}"`)}Content-Type: application/octet-stream\r\n\r\n` : "", tail = form ? `\r\n--${mark}--\r\n` : "";
  return new Promise((resolve, reject) => {
    const src = createReadStream(file), fail = (e: Error) => { src.destroy(); reject(new Error(`${p.id} stopped taking the file: ${e.message}`)); };
    const req = request(`http://${host}${path}`, { method, headers: { Accept: "application/json", ...headers, ...(form ? { "Content-Type": `multipart/form-data; boundary=${mark}` } : {}), "Content-Length": Buffer.byteLength(head) + statSync(file).size + Buffer.byteLength(tail) } }, (r) => {
      let text = "";
      r.setEncoding("utf8").on("data", (d) => { if (text.length < 1e6) text += d; }).on("error", fail);
      r.on("end", () => { src.destroy(); req.destroy(); resolve({ status: r.statusCode!, headers: r.headers as Record<string, string>, text }); });
    });
    req.setTimeout(quiet(), () => req.destroy(new Error("it went quiet"))).on("error", fail);
    src.on("error", (e) => req.destroy(e)).on("end", () => req.end(tail));
    if (head) req.write(head);
    src.pipe(req, { end: false });
  });
}

/** The answer as an object, whatever the printer sent. */
export function parse(p: PrinterConfig, text: string): any {
  let json: unknown;
  try { json = text ? JSON.parse(text) : {}; } catch { /* said below */ }
  if (!json || typeof json !== "object") throw new Error(`${p.id} answered, but not like a printer. Check the address and the kind of connection.`);
  return json;
}

type Ask = { /** used when the address has none */ port: number; headers?: Record<string, string>; body?: string; file?: { path: string; name: string; fields: Record<string, string> }; timeout?: number; /** what to say when it takes too long */ late?: string; /** a status that isn't a failure here */ allow?: number };
/** One request to a printer's web interface. Answers its JSON, or null for the allowed status. */
export async function talk(p: PrinterConfig, method: string, path: string, o: Ask): Promise<any> {
  const host = p.host!.includes(":") ? p.host! : `${p.host}:${o.port}`;
  const r = o.file ? await sendFile(p, host, method, path, o.headers ?? {}, o.file.path, o.file) : await get(p, host, method, path, o.headers, o.body, o.timeout, o.late);
  if (r.status === o.allow) return null;
  if (r.status < 300) return parse(p, r.text);
  let said = "";
  try { const e = JSON.parse(r.text)?.error; said = String(e?.message ?? e ?? "").slice(0, 200); } catch { /* a web page, not a reason */ }
  // Moonraker also answers 403 for a file that is in use.
  if (r.status === 401 || r.status === 403 && (!said || /permission|api.?key|credential|authori[sz]/i.test(said))) throw new Error(`${p.id} refused the API key`);
  throw new Error(said ? `${p.id} refused: ${said}` : `${p.id} answered HTTP ${r.status}${{ 413: ": the file is too large for it", 502: ": it may still be starting", 503: ": it may still be starting" }[r.status] ?? ""}`);
}
