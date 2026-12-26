// Holds the panel in an ordinary web page, standing in for the AI app.
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";

/** What to say when the browser can't draw in 3D, which everything here needs. */
export function no3D(): string | undefined {
  const gl = document.createElement("canvas").getContext("webgl2");
  return gl ? undefined : "This browser can't show 3D right now. Close it completely and open it again, or try another browser.";
}

export async function showPanel(start: { html: string; result: any }, call: (p: unknown) => Promise<any>, slow?: () => void) {
  const dark = matchMedia("(prefers-color-scheme: dark)"), theme = () => dark.matches ? "dark" as const : "light" as const;
  const f = document.createElement("iframe");
  f.sandbox.add("allow-scripts", "allow-downloads");
  f.title = "SliceBridge";
  document.body.prepend(f);
  // Already as big as it gets, so there is no full screen button.
  const context = () => ({ theme: theme(), displayMode: "fullscreen" as const, availableDisplayModes: ["inline" as const] });
  const bridge = new AppBridge(null, { name: "slicebridge-local", version: "1.0.0" }, { openLinks: {}, serverTools: {}, updateModelContext: { text: {} } }, { hostContext: context() });
  bridge.oncalltool = call;
  bridge.onupdatemodelcontext = async () => ({});
  bridge.onopenlink = async ({ url }) => { if (!url.startsWith("https://")) return { isError: true }; open(url, "_blank", "noopener,noreferrer"); return {}; };
  const ready = new Promise<void>((r) => { bridge.oninitialized = () => r(); });
  await bridge.connect(new PostMessageTransport(f.contentWindow!, f.contentWindow!));
  f.srcdoc = start.html;
  // The panel only answers once its 3D view works. That takes about a second, but over 20 on a computer that is busy with something else.
  const late = setTimeout(() => slow?.(), 15_000);
  try { await Promise.race([ready, new Promise((_, no) => setTimeout(() => no(new Error("The 3D view couldn't start. Reload the page to try again.")), 120_000))]); } finally { clearTimeout(late); }
  dark.onchange = () => bridge.setHostContext(context());
  await bridge.sendToolInput({ arguments: {} });
  await bridge.sendToolResult(start.result);
}
