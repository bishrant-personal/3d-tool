// A minimal MCP Apps host for the end-to-end test. Tool calls go to the real server through the page's `callTool`.
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
declare global { interface Window { callTool(p: unknown): Promise<any>; contexts: unknown[]; open_(html: string, result: any, theme: "light" | "dark"): Promise<void>; bridge: AppBridge } }
window.contexts = [];
window.open_ = async (html, result, theme) => {
  document.documentElement.style.background = theme === "dark" ? "#111" : "#fff";
  const f = document.createElement("iframe");
  f.sandbox.add("allow-scripts");
  f.style.cssText = "width:100%;border:0;display:block;height:640px";
  document.body.replaceChildren(f);
  const bridge = window.bridge = new AppBridge(null, { name: "test-host", version: "1" }, { serverTools: {}, updateModelContext: { text: {} } }, { hostContext: { theme, displayMode: "inline", availableDisplayModes: ["inline", "fullscreen"] } });
  bridge.oncalltool = (p) => window.callTool(p);
  bridge.onupdatemodelcontext = async (p) => { window.contexts.push(p); return {}; };
  bridge.onrequestdisplaymode = async ({ mode }) => ({ mode });
  bridge.onsizechange = ({ height }) => { if (height) f.style.height = `${height}px`; };
  const ready = new Promise<void>((r) => { bridge.oninitialized = () => r(); });
  await bridge.connect(new PostMessageTransport(f.contentWindow!, f.contentWindow!));
  f.srcdoc = html;
  await ready;
  await bridge.sendToolInput({ arguments: {} });
  await bridge.sendToolResult(result);
};
