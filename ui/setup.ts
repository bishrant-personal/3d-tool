// Shown when OrcaSlicer isn't on this computer yet: the right download, and what to do with it.
import type { Setup } from "../src/local.ts";

const FROM = "https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v2.5.4/";
const FILES: Record<string, { name: string; file: string; mb: number; steps: string[] }> = {
  "win32-x64": { name: "Windows", file: "OrcaSlicer_Windows_Installer_V2.5.4_x64.exe", mb: 159, steps: ["Open the downloaded file.", "Follow the installer and keep its suggested folder."] },
  "win32-arm64": { name: "Windows on ARM", file: "OrcaSlicer_Windows_Installer_V2.5.4_arm64.exe", mb: 144, steps: ["Open the downloaded file.", "Follow the installer and keep its suggested folder."] },
  darwin: { name: "Mac", file: "OrcaSlicer_Mac_universal_V2.5.4.dmg", mb: 359, steps: ["Open the downloaded file.", "Drag OrcaSlicer into Applications, then open it once from there."] },
  "linux-x64": { name: "Linux", file: "OrcaSlicer_Linux_AppImage_Ubuntu2404_V2.5.4.AppImage", mb: 201, steps: ["Move the file to ~/Applications/OrcaSlicer.AppImage.", "Make it executable: chmod +x ~/Applications/OrcaSlicer.AppImage"] },
  "linux-arm64": { name: "Linux on ARM", file: "OrcaSlicer_Linux_AppImage_Ubuntu2404_aarch64_V2.5.4.AppImage", mb: 196, steps: ["Move the file to ~/Applications/OrcaSlicer.AppImage.", "Make it executable: chmod +x ~/Applications/OrcaSlicer.AppImage"] },
};

export function setupCard({ os, arch }: Setup): HTMLElement {
  const f = FILES[`${os}-${arch}`] ?? FILES[os], card = document.createElement("section");
  const add = <K extends keyof HTMLElementTagNameMap>(to: HTMLElement, tag: K, text = "") => { const e = document.createElement(tag); e.textContent = text; to.append(e); return e; };
  card.className = "setup";
  add(card, "h1", "Install OrcaSlicer to start");
  add(card, "p", "3D Tool uses this free program to slice your models. You only do this once.");
  const get = add(card, "a", f ? `Download for ${f.name}` : "See all downloads");
  get.className = "get"; get.rel = "noopener noreferrer"; get.target = "_blank";
  get.href = f ? FROM + f.file : "https://github.com/OrcaSlicer/OrcaSlicer/releases/tag/v2.5.4";
  add(card, "small", f ? `Version 2.5.4, ${f.mb} MB, from OrcaSlicer's official GitHub page` : "From OrcaSlicer's official GitHub page");
  if (f) { const steps = add(card, "ol"); for (const s of [...f.steps, "Come back here. This page carries on by itself."]) add(steps, "li", s); }
  const state = add(card, "p", "Waiting for OrcaSlicer to be installed");
  state.className = "state"; state.setAttribute("role", "status");
  return card;
}
