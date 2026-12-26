// The Play tab's sums, in a thread of their own so the page never waits for them. build.mjs puts this inside the panel.
import { MATTER } from "./matter.ts";
import { kept, trial, type Ask, type Model } from "./trials.ts";

/** Large results are handed over instead of copied, so the page isn't held up by them. What the next test uses again stays here. */
function buffers(of: unknown, model: Model): ArrayBufferLike[] {
  const out = new Set<ArrayBufferLike>(), stays = new Set<ArrayBufferLike>([model.points.buffer, ...kept(model)]), look = (x: unknown) => { if (ArrayBuffer.isView(x)) { if (!stays.has(x.buffer)) out.add(x.buffer); } else if (x && typeof x === "object") Object.values(x).forEach(look); };
  look(of); return [...out];
}
type Job = { model?: Model; ask: Ask };
let model: Model | undefined;
const page = self as unknown as { onmessage: (e: { data: Job }) => void; postMessage(m: unknown, hand?: ArrayBufferLike[]): void };
page.onmessage = ({ data }) => {
  model = data.model ?? model;
  try {
    const work = trial(model!, data.ask, MATTER);
    for (let told = performance.now(); ;) {
      const r = work.next();
      if (r.done) return page.postMessage({ done: r.value }, buffers(r.value, model!));
      if (performance.now() - told > 120) { told = performance.now(); page.postMessage({ part: r.value }); }
    }
  } catch (e) { page.postMessage({ error: (e as Error).message }); }
};
page.postMessage({ ready: true });
