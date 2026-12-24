import { spawn } from "node:child_process";

/** Opens a link with whatever the computer uses for it. No shell is involved. */
export function openUrl(url: string): Promise<void> {
  const [cmd, args] = process.env.SLICEBRIDGE_OPEN ? [process.env.SLICEBRIDGE_OPEN, [url]]
    : process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: "ignore", detached: true });
    p.on("error", reject);
    p.on("exit", (code) => code === 0 ? resolve() : reject(new Error(`${cmd} failed`)));
    p.unref();
    setTimeout(resolve, 4000).unref(); // some openers stay running with the browser
  });
}
