// The Play tab's sums, in a thread of their own so the page never waits for them. build.mjs puts this inside the panel.
import { MATTER } from "./matter.ts";
import { trial, type Ask, type Model } from "./trials.ts";

type Job = { model?: Model; ask: Ask };
let model: Model | undefined;
const page = self as unknown as { onmessage: (e: { data: Job }) => void; postMessage(m: unknown): void };
page.onmessage = ({ data }) => {
  model = data.model ?? model;
  try {
    const work = trial(model!, data.ask, MATTER);
    for (let told = performance.now(); ;) {
      const r = work.next();
      if (r.done) return page.postMessage({ done: r.value });
      if (performance.now() - told > 120) { told = performance.now(); page.postMessage({ part: r.value }); }
    }
  } catch (e) { page.postMessage({ error: (e as Error).message }); }
};
page.postMessage({ ready: true });
