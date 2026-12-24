// Shows the panel in an ordinary browser tab, for `slicebridge ui`. The page stands in for the AI app.
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";

const token = location.hash.slice(1), dark = matchMedia("(prefers-color-scheme: dark)"), theme = () => dark.matches ? "dark" as const : "light" as const;
history.replaceState(null, "", "/"); // keep the token out of the address bar and history
async function ask(path: string, body?: unknown): Promise<any> {
  let r: Response;
  try { r = await fetch(path, { method: "POST", headers: { "x-slicebridge": token, "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }); }
  catch { return { isError: true, content: [{ type: "text", text: "SliceBridge isn't running any more. Start it again in the terminal." }] }; }
  if (r.ok) return r.json();
  return { isError: true, content: [{ type: "text", text: r.status === 403 ? "This tab is no longer allowed in. Open the link from the terminal again." : await r.text() }] };
}

const start = await ask("/start");
if (!start.html) document.body.textContent = start.content[0].text;
else {
  const f = document.createElement("iframe");
  f.sandbox.add("allow-scripts");
  f.title = "SliceBridge";
  document.body.replaceChildren(f);
  // Already as big as it gets, so there is no full screen button.
  const context = () => ({ theme: theme(), displayMode: "fullscreen" as const, availableDisplayModes: ["inline" as const] });
  const bridge = new AppBridge(null, { name: "slicebridge-local", version: "1.0.0" }, { serverTools: {}, updateModelContext: { text: {} } }, { hostContext: context() });
  bridge.oncalltool = (p) => ask("/call", p);
  bridge.onupdatemodelcontext = async () => ({});
  const ready = new Promise<void>((r) => { bridge.oninitialized = () => r(); });
  await bridge.connect(new PostMessageTransport(f.contentWindow!, f.contentWindow!));
  f.srcdoc = start.html;
  await ready;
  dark.onchange = () => bridge.setHostContext(context());
  await bridge.sendToolInput({ arguments: {} });
  await bridge.sendToolResult(start.result);
}
