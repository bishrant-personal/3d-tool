// Shared by the end-to-end tests: the built server, stand-in printers, and two clients, one that can show the panel and ask the person, one that can do neither.
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { fakeBambu, fakePrusa } from "./fakes.ts";

export const root = join(import.meta.dirname, "..");
export const MODEL = join(root, "test/fixtures/nema17_bracket.stl"), TWO = join(root, "test/fixtures/two_solids.stl"), P1S = "Bambu Lab P1S 0.4 nozzle", CORE = "Prusa CORE One HF 0.4 nozzle", SERIAL = "01P00A000000001";

export const call = async (c: Client, name: string, args: Record<string, unknown>) => {
  const r = await c.callTool({ name, arguments: args }, { timeout: 300_000 }) as any;
  return { error: !!r.isError, text: r.content.map((x: any) => x.text).join("\n") as string, data: r.structuredContent, raw: r };
};

export async function setup() {
  const home = mkdtempSync(join(tmpdir(), "sb-home-")), prusa = await fakePrusa("prusa-pass"), bambu = await fakeBambu(SERIAL, "12345678");
  // Presets already on this computer save downloading them again for every run.
  if (process.env.TEST_PROFILES) cpSync(process.env.TEST_PROFILES, join(home, "profiles"), { recursive: true });
  /** What the person answers when the client asks, and what they were asked. */
  const person = { answer: "decline" as "accept" | "decline", asked: [] as string[] };
  async function start(capabilities: object, extra: Record<string, string> = {}) {
    const c = new Client({ name: "test", version: "1" }, { capabilities });
    if ((capabilities as any).elicitation) c.setRequestHandler("elicitation/create", async (r: any) => { person.asked.push(r.params.message); return person.answer === "accept" ? { action: "accept", content: { confirm: true } } : { action: "decline" }; });
    const env = { ...process.env, SLICEBRIDGE_HOME: home, SLICEBRIDGE_BAMBU_MQTT_PORT: String(bambu.mqttPort), SLICEBRIDGE_BAMBU_FTPS_PORT: String(bambu.ftpsPort), SLICEBRIDGE_SETTLE_MS: "50", ...extra } as Record<string, string>;
    await c.connect(new StdioClientTransport({ command: process.execPath, args: [join(root, "dist/server.js")], env, stderr: "inherit" }));
    return c;
  }
  const client = await start({ elicitation: { form: {} }, extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } }), plain = await start({});
  return { home, prusa, bambu, person, start, client, plain, close: async () => { await client.close(); await plain.close(); prusa.close(); bambu.close(); } };
}
