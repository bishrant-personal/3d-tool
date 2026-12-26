// The page of the hosted version. Each visitor with the key gets a machine of their own for a while.
import { no3D, showPanel } from "./frame.ts";
import { loader } from "./loader.ts";

type Machine = { url: string; token: string; name: string };
const key = location.hash.slice(1) || localStorage.getItem("key") || "";
const wait = loader(document.getElementById("wait")!, "Starting your slicer", "Usually about 30 seconds");
const ending = Object.assign(document.createElement("p"), { id: "ending", hidden: true });
ending.setAttribute("role", "status");
const say = wait.say;
const post = (url: string, headers: Record<string, string>, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const session = (body: unknown) => post("/api/session", { "x-key": key }, body);
const failed = (text: string) => ({ isError: true, content: [{ type: "text", text }] });
let machine: Machine | undefined;
async function ask(path: string, body: unknown = {}): Promise<any> {
  try {
    const r = await post(machine!.url + path, { "x-slicebridge": machine!.token }, body);
    return r.ok ? r.json() : failed(await r.text());
  } catch { return failed("This session has ended. Reload the page to start a new one."); }
}

// The panel is read from this page's own address while the machine starts. If the machine has another version, it sends its own.
const mark = document.body.dataset.panel, panel = key ? fetch(`/panel-${mark}.html`).then((r) => r.ok ? r.text() : undefined, () => undefined) : undefined;
async function enter() {
  const start = await ask("/start", { panel: await panel ? mark : undefined });
  if (start.same) start.html = await panel;
  return start;
}

async function begin() {
  if (!key) return say("Open this page with the full link you were given. The part after # is the key.");
  const blind = no3D();
  if (blind) return say(blind);
  // A reload goes back to the same machine while it is still running.
  machine = JSON.parse(sessionStorage.getItem("machine") ?? "null") ?? undefined;
  let start = machine && await enter();
  if (!start?.html) {
    const r = await session({});
    if (!r.ok) return say(r.status === 403 ? "That link's key isn't right. Check that you copied all of it." : (await r.json().catch(() => ({}))).error ?? "The slicer couldn't start. Try again in a minute.");
    machine = await r.json();
    sessionStorage.setItem("machine", JSON.stringify(machine));
    start = await enter();
  }
  if (!start.html) return say(start.content[0].text);
  localStorage.setItem("key", key);
  // Keep the machine while the page is open. It stops within 5 minutes of the page closing, which makes room for the next person, and after 45 minutes at most.
  const keep = async () => {
    const r = await session({ name: machine!.name }).catch(() => undefined), until = r?.ok ? (await r.json()).until as number : undefined;
    if (!until || until - Date.now() > 8 * 60_000) return;
    ending.textContent = `This session ends at ${new Date(until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Download what you need before then, and reload the page to start again.`;
    ending.hidden = false;
  };
  keep();
  setInterval(keep, 60_000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) keep(); });
  await showPanel(start, (p) => ask("/call", p), () => wait.note("Still opening. This computer is busy."));
  document.body.append(ending);
  await wait.stop();
}
begin().catch((e) => say(/3D/.test(e?.message) ? e.message : "The slicer couldn't start. Reload the page to try again."));
