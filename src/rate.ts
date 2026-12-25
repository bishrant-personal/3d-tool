// The latest US dollar to Nepali rupee rate, from free public services that need no key.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "./config.ts";

export type Rate = { nprPerUsd: number; date: string; source: string };

const good = (rate: number) => { if (!(rate > 0 && Number.isFinite(rate))) throw new Error("no dollar rate was published"); return rate; };
/** The bank's selling rate: what a dollar costs someone paying in rupees. */
export function fromRastraBank(body: any): Rate {
  const day = [...body?.data?.payload ?? []].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  const usd = day?.rates?.find((r: any) => r.currency?.iso3 === "USD");
  return { nprPerUsd: good(Number(usd?.sell) / Number(usd?.currency?.unit)), date: String(day.date), source: "Nepal Rastra Bank" };
}
export function fromExchangeRateApi(body: any): Rate {
  return { nprPerUsd: Math.round(good(Number(body?.rates?.NPR)) * 100) / 100, date: new Date(body.time_last_update_unix * 1000).toISOString().slice(0, 10), source: "exchangerate-api.com" };
}
async function get(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

let kept: { at: number; rate: Rate } | undefined;
export async function rupeeRate(now = Date.now()): Promise<Rate> {
  const file = join(dataDir(), "rate.json"), day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  if (!kept) try { kept = JSON.parse(readFileSync(file, "utf8")); } catch { /* none saved yet */ }
  if (kept && !(kept.rate?.nprPerUsd > 0)) kept = undefined;
  if (kept && Math.abs(now - kept.at) < 3600_000) return kept.rate;
  const sources = [
    // A week back, because the bank publishes nothing new on some days.
    async () => fromRastraBank(await get(`https://www.nrb.org.np/api/forex/v1/rates?page=1&per_page=10&from=${day(now - 7 * 86400_000)}&to=${day(now + 86400_000)}`)),
    async () => fromExchangeRateApi(await get("https://open.er-api.com/v6/latest/USD")),
  ];
  for (const source of sources) try {
    kept = { at: now, rate: await source() };
    mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(kept));
    return kept.rate;
  } catch { /* try the next one */ }
  if (kept) return kept.rate; // an older rate, shown with its date
  throw new Error("Couldn't get today's exchange rate. Check the internet connection and try again.");
}
