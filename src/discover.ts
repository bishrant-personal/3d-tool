// Finds printers on this network by the ways they announce themselves. Nothing is scanned and no password is sent.
//  - Bambu Lab: notices on UDP 2021 and 1990 (wiki.bambulab.com/en/general/printer-network-ports)
//  - Resin printers with SDCP: they answer "M99999" on UDP 3000
//  - PrusaLink, OctoPrint and Moonraker: multicast DNS
import { createSocket } from "node:dgram";
import { networkInterfaces } from "node:os";
import mdns from "multicast-dns";
import type { PrinterConfig } from "./config.ts";

export type Found = { connection: PrinterConfig["connection"]; name: string; host: string; serial?: string; /** as the printer calls its model */ model?: string };

/** Bambu Lab's model codes, as in OrcaSlicer's resources/printers. */
const BAMBU: Record<string, string> = { "BL-P001": "X1 Carbon", "3DPrinter-X1-Carbon": "X1 Carbon", "BL-P002": "X1", "3DPrinter-X1": "X1", C11: "P1P", C12: "P1S", C13: "X1E", N1: "A1 mini", N2S: "A1", N6: "X2D", N7: "P2S", N9: "A2L", O1C: "H2C", O1C2: "H2C", O1D: "H2D", O1E: "H2D Pro", O1S: "H2S" };
const isAddress = (a: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a);
/** Text from the network, made safe to show and to keep. */
const clean = (s: unknown) => String(s ?? "").replace(/[^\w .()+-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);

export function readBambuNotice(text: string, from: string): Found | undefined {
  if (!/urn:bambulab-com:device:3dprinter:1/i.test(text)) return;
  const field = (k: string) => new RegExp(`^${k.replaceAll(".", "\\.")}:[ \\t]*(.*?)[ \\t]*$`, "im").exec(text)?.[1];
  const serial = field("USN"), code = field("DevModel.bambu.com") ?? "", where = field("Location") ?? "", model = BAMBU[code] && `Bambu Lab ${BAMBU[code]}`;
  if (!serial || !/^[A-Za-z0-9]{8,24}$/.test(serial)) return;
  return { connection: "bambu-lan", name: clean(field("DevName.bambu.com")) || model || "Bambu Lab printer", host: isAddress(where) ? where : from, serial, model };
}

export function readSdcp(text: string, from: string): Found | undefined {
  try {
    const d = JSON.parse(text).Data;
    if (!d || !/^[A-Za-z0-9]{8,40}$/.test(d.MainboardID)) return;
    return { connection: "sdcp", name: clean(d.Name) || clean(d.MachineName) || "Resin printer", host: isAddress(d.MainboardIP) ? d.MainboardIP : from, serial: d.MainboardID, model: clean(d.MachineName) || undefined };
  } catch { return; }
}

const own = () => Object.values(networkInterfaces()).flat().filter((x) => x && x.family === "IPv4" && !x.internal) as { address: string; netmask: string }[];
const broadcasts = () => own().map(({ address, netmask }) => { const m = netmask.split(".").map(Number); return address.split(".").map((n, i) => (Number(n) & m[i]) | (~m[i] & 255)).join("."); });
const TEST = process.env.SLICEBRIDGE_FIND_TEST?.split(",").map(Number); // Bambu's port and SDCP's, on this computer only

/** Asks one address, or a whole network by its broadcast address. */
export function sdcpHello(to: string | string[], ms: number): Promise<Found[]> {
  return new Promise((resolve) => {
    const out = new Map<string, Found>(), s = createSocket("udp4"), one = typeof to === "string";
    const timer = setTimeout(() => finish(), ms), finish = () => { clearTimeout(timer); try { s.close(); } catch { /* closed */ } resolve([...out.values()]); };
    s.on("error", finish);
    s.on("message", (m, r) => { const f = readSdcp(m.toString(), r.address); if (f) { out.set(f.serial!, f); if (one) finish(); } });
    s.bind(() => { try { if (!one) s.setBroadcast(true); for (const a of [to].flat()) s.send("M99999", TEST?.[1] ?? 3000, a, () => {}); } catch { finish(); } });
  });
}

function bambu(ms: number): Promise<Found[]> {
  return new Promise((resolve) => {
    const out = new Map<string, Found>(), all = (TEST ? [TEST[0]] : [2021, 1990]).map((port) => {
      const s = createSocket({ type: "udp4", reuseAddr: true }); // the maker's app may be listening too
      s.on("error", () => { try { s.close(); } catch { /* closed */ } });
      s.on("message", (m, r) => { const f = readBambuNotice(m.toString(), r.address); if (f) out.set(f.serial!, f); });
      s.bind(port, () => { for (const { address } of own()) try { s.addMembership("239.255.255.250", address); } catch { /* not on this one */ } });
      return s;
    });
    setTimeout(() => { for (const s of all) try { s.close(); } catch { /* closed */ } resolve([...out.values()]); }, ms);
  });
}

const SERVICES = { "_prusalink._tcp.local": "prusalink", "_octoprint._tcp.local": "octoprint", "_moonraker._tcp.local": "moonraker" } as const;
type Answer = { type: string; name: string; data?: any };
/** Puts one device's name, port and address together from the records it sent. */
export function readMdns(answers: Answer[]): Found[] {
  return answers.flatMap((a): Found[] => {
    const connection = SERVICES[a.name.toLowerCase() as keyof typeof SERVICES];
    if (a.type !== "PTR" || !connection || typeof a.data !== "string") return [];
    const srv = answers.find((x) => x.type === "SRV" && x.name === a.data)?.data, address = srv && answers.find((x) => x.type === "A" && x.name.toLowerCase() === String(srv.target).toLowerCase())?.data;
    if (!srv || !isAddress(address)) return [];
    const usual = connection === "moonraker" ? 7125 : 80;
    return [{ connection, name: clean(a.data.slice(0, -a.name.length - 1)) || connection, host: Number(srv.port) === usual ? address : `${address}:${Number(srv.port)}` }];
  });
}

async function byName(ms: number): Promise<Found[]> {
  const heard: Answer[] = [], seen = new Set<string>(), all = own().map(({ address }) => {
    const m = mdns({ interface: address, reuseAddr: true });
    m.on("error", () => {}); m.on("warning", () => {});
    m.on("response", (r: { answers: Answer[]; additionals: Answer[] }) => {
      for (const x of [...r.answers, ...r.additionals]) if (["PTR", "SRV", "A"].includes(x.type) && heard.length < 5000) heard.push(x);
      // Small printers answer with the name alone, so ask for the rest.
      type Q = { name: string; type: "SRV" | "A" };
      const wanted = r.answers.flatMap((x): Q[] => x.type === "PTR" && x.name.toLowerCase() in SERVICES ? [{ name: String(x.data), type: "SRV" }] : x.type === "SRV" ? [{ name: String(x.data.target), type: "A" }] : []);
      const more = wanted.filter((x) => !seen.has(x.type + x.name));
      for (const x of more) seen.add(x.type + x.name);
      if (more.length) m.query({ questions: more as never });
    });
    const go = () => m.query({ questions: Object.keys(SERVICES).map((name) => ({ name, type: "PTR" as const })) });
    go();
    return { m, again: setTimeout(go, ms / 3) };
  });
  await new Promise((r) => setTimeout(r, ms));
  for (const { m, again } of all) { clearTimeout(again); try { m.destroy(); } catch { /* closed */ } }
  return readMdns(heard);
}

/** Takes about seven seconds: Bambu Lab printers speak up only every five or so. */
export async function discover(): Promise<Found[]> {
  const ms = TEST ? 1000 : 7000, quiet = (p: Promise<Found[]>) => p.catch(() => [] as Found[]);
  const all = (await Promise.all([quiet(bambu(ms)), quiet(sdcpHello(TEST ? ["127.0.0.1"] : ["255.255.255.255", ...broadcasts()], Math.min(ms, 3000))), TEST ? [] : quiet(byName(Math.min(ms, 4000)))])).flat();
  return [...new Map(all.map((f) => [`${f.connection} ${f.host}`, f])).values()].sort((a, b) => a.name.localeCompare(b.name));
}
