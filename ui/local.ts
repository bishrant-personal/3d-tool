// The page for `slicebridge ui`.
import { no3D, showPanel } from "./frame.ts";
import { loader } from "./loader.ts";
import { setupCard } from "./setup.ts";

// Kept for this tab only, so that a reload still works.
const token = location.hash.slice(1) || sessionStorage.getItem("token") || "";
sessionStorage.setItem("token", token);
history.replaceState(null, "", "/"); // keep the token out of the address bar and history
async function ask(path: string, body?: unknown): Promise<any> {
  let r: Response;
  try { r = await fetch(path, { method: "POST", headers: { "x-slicebridge": token, "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }); }
  catch { return { isError: true, content: [{ type: "text", text: "SliceBridge isn't running any more. Start it again in the terminal." }] }; }
  if (r.ok) return r.json();
  return { isError: true, content: [{ type: "text", text: r.status === 403 ? "This tab is no longer allowed in. Open the link from the terminal again." : await r.text() }] };
}

// While the tool is being worked on, a new build reloads the page.
const build = document.body.dataset.dev;
if (build) setInterval(async () => { const now = await fetch("/dev").then((r) => r.ok ? r.text() : build, () => build); if (now !== build) location.reload(); }, 1500);

const wait = loader(document.getElementById("wait")!, "Opening 3D Tool");
let start = await ask("/start");
if (start.setup) {
  wait.show(setupCard(start.setup));
  // The installer needs a moment to finish after the program first appears.
  let tries = 0;
  while (start.setup || start.result?.isError && ++tries < 20) { await new Promise((r) => setTimeout(r, 3000)); start = await ask("/start"); if (start.isError) break; if (!start.setup) wait.show(); }
}
const blind = no3D();
if (!start.html || blind) wait.say(blind ?? start.content[0].text);
else await showPanel(start, (p) => ask("/call", p), () => wait.note("Still opening. This computer is busy.")).then(wait.stop, (e) => wait.say((e as Error).message));
