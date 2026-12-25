// Starts a machine for someone with the key, or keeps theirs running a little longer.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { Sandbox } from "@vercel/sandbox";
import snapshot from "../snapshot.json" with { type: "json" };

const HOME = "/opt/3d-tool", PORT = 8080, MINUTE = 60_000, LONGEST = 44 * MINUTE, LEASE = 5 * MINUTE, AT_ONCE = 3; // the free plan stops a machine at 45 minutes
const right = (given) => { const a = Buffer.from(String(given ?? "")), b = Buffer.from(process.env.TOOL_KEY ?? ""); return b.length > 20 && a.length === b.length && timingSafeEqual(a, b); };

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST" });
  if (!right(req.headers["x-key"])) return res.status(403).json({ error: "Wrong key" });
  try {
    if (req.body?.name) {
      if (!/^visit-[0-9a-f]{24}$/.test(req.body.name)) return res.status(400).json({ error: "No such session" });
      const box = await Sandbox.get({ name: String(req.body.name) });
      const now = Date.now(), until = +(box.expiresAt ?? now), last = +box.createdAt + LONGEST, more = Math.min(now + LEASE, last) - until;
      if (more > 30_000) await box.extendTimeout(Math.round(more));
      return res.json({ until: last });
    }
    let running = 0;
    for await (const b of await Sandbox.list({ namePrefix: "visit-", sortBy: "name", limit: 50 })) if (["pending", "running"].includes(b.status)) running++;
    if (running >= AT_ONCE) return res.status(503).json({ error: "Too many people are slicing right now. Try again in a few minutes." });
    const started = Date.now(), token = randomBytes(24).toString("hex");
    const box = await Sandbox.create({ name: `visit-${randomBytes(12).toString("hex")}`, source: { type: "snapshot", snapshotId: snapshot.id }, persistent: false, region: "bom1", resources: { vcpus: 2 }, ports: [PORT], timeout: LEASE,
      networkPolicy: { allow: ["www.nrb.org.np", "open.er-api.com"] } }); // the exchange rate is all it needs from the internet
    try {
      await box.runCommand({ cmd: "node", args: ["dist/server.js", "ui"], cwd: `${HOME}/app`, detached: true,
        env: { SLICEBRIDGE_ORIGIN: `https://${req.headers.host}`, SLICEBRIDGE_TOKEN: token, SLICEBRIDGE_PORT: String(PORT), SLICEBRIDGE_HOME: `${HOME}/data`, ORCA_SLICER: `${HOME}/orca/AppRun`, UVTOOLS_HOME: `${HOME}/uvtools` } });
      const url = box.domain(PORT);
      while (Date.now() - started < 45_000) {
        const r = await fetch(url, { signal: AbortSignal.timeout(3000) }).catch(() => undefined);
        if (r?.ok) return res.json({ url, token, name: box.name });
        await new Promise((ok) => setTimeout(ok, 500));
      }
      throw new Error("The slicer didn't answer");
    } catch (e) { await box.stop().catch(() => {}); throw e; }
  } catch (e) {
    console.error(e);
    const busy = [402, 429].includes(e?.response?.status);
    res.status(503).json({ error: busy ? "The free slicing allowance is used up for now, or too many people are slicing. Try again later." : "The slicer couldn't start. Try again in a minute." });
  }
}
