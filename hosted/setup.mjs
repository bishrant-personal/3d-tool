// Builds the machine image the hosted version starts from: OrcaSlicer and its presets, PrusaSlicer and UVtools for resin, and this tool.
// Run after `npm run build` in the parent folder:  node --env-file=.env.local setup.mjs
// Add --quick to start from the last image and send only the files that changed. The slicers stay as they are.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative } from "node:path";
import { Sandbox, Snapshot } from "@vercel/sandbox";
const UVTOOLS = "7.2.3", UVTOOLS_SHA = "b9624ce57fea0d857019ec98adbd733287d3dcf6f338d7fa992240eb1a1ab525";
const ORCA = "2.5.4", HOME = "/opt/3d-tool", root = process.env.LIVE_FROM ?? join(import.meta.dirname, "..") /* or a frozen copy */;
const files = (d) => readdirSync(d, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
const quick = process.argv.includes("--quick"), last = quick && JSON.parse(readFileSync(join(import.meta.dirname, "snapshot.json"), "utf8")).id;
const box = await Sandbox.create({ ...(quick ? { source: { type: "snapshot", snapshotId: last } } : { image: "vercel/sandbox/universal:latest" }), persistent: false, region: "bom1", resources: { vcpus: 4 }, timeout: 20 * 60_000 });
console.log("machine", box.name);
const sh = async (label, script, sudo = false) => {
  const t = Date.now(), r = await box.runCommand({ cmd: "bash", args: ["-lc", script], sudo });
  const out = ((await r.stdout()) + (await r.stderr())).trim();
  console.log(`${label}: exit ${r.exitCode}, ${((Date.now() - t) / 1000).toFixed(0)} s\n${out.slice(-1200)}`);
  if (r.exitCode) throw new Error(label + " failed");
};
try {
  if (!quick) await sh("folder", `mkdir -p ${HOME} && chown "$SUDO_USER" ${HOME} 2>/dev/null || chmod 777 ${HOME}; cat /etc/os-release | head -1`, true);
  if (!quick) await Promise.all([
    sh("libraries", "export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq --no-install-recommends libwebkit2gtk-4.1-0 libgtk-3-0t64 libgl1 libegl1 libglu1-mesa libopengl0 libgstreamer1.0-0 libgstreamer-plugins-base1.0-0 libsecret-1-0 libsm6 libice6 libmspack0t64 prusa-slicer unzip >/dev/null 2>&1; dpkg -l | grep -c webkit2gtk; dpkg -s prusa-slicer | grep Version", true),
    sh("OrcaSlicer", `cd ${HOME} && curl -fsSL -o o.AppImage https://github.com/OrcaSlicer/OrcaSlicer/releases/download/v${ORCA}/OrcaSlicer_Linux_AppImage_Ubuntu2404_V${ORCA}.AppImage && chmod +x o.AppImage && ./o.AppImage --appimage-extract >/dev/null && mv squashfs-root orca && rm o.AppImage && du -sh orca`),
    sh("UVtools", `cd ${HOME} && curl -fsSL -o u.zip https://github.com/sn4k3/UVtools/releases/download/v${UVTOOLS}/UVtools_linux-x64_v${UVTOOLS}.zip && echo "${UVTOOLS_SHA}  u.zip" | sha256sum -c && python3 -m zipfile -e u.zip uvtools && rm u.zip && chmod +x uvtools/UVtoolsCmd && du -sh uvtools`),
  ]);
  let app = [...files(join(root, "dist")), join(root, "test/fixtures/nema17_bracket.stl"), ...["bottle", "cap"].map((n) => join(root, "models/bottle", n + ".stl")), ...files(join(root, "models/ready")), ...files(join(root, "models/whole"))];
  const named = (f) => relative(root, f).replaceAll("\\", "/");
  if (quick) {
    const r = await box.runCommand("bash", ["-c", `cd ${HOME}/app && find dist models test -type f -exec sha1sum {} +`]);
    const there = new Map((await r.stdout()).trim().split("\n").map((l) => [l.slice(42), l.slice(0, 40)])), gone = new Set(there.keys());
    if (r.exitCode || there.size < 10) throw new Error("The last image could not be read. Run without --quick.");
    for (const f of app) gone.delete(named(f));
    app = app.filter((f) => there.get(named(f)) !== createHash("sha1").update(readFileSync(f)).digest("hex"));
    console.log(`${app.length} files to send, ${gone.size} to remove`);
    if (gone.size) await box.runCommand({ cmd: "rm", args: ["-f", "--", ...gone], cwd: `${HOME}/app` });
  }
  // About 20 MB at a time: the ready models are large.
  for (let i = 0; i < app.length;) {
    const some = [];
    for (let bytes = 0; i < app.length && (!some.length || bytes < 20e6); i++) { const content = readFileSync(app[i]); bytes += content.length; some.push({ path: `${HOME}/app/${relative(root, app[i]).replaceAll("\\", "/")}`, content }); }
    await box.writeFiles(some);
  }
  await box.writeFiles([{ path: `${HOME}/app/package.json`, content: Buffer.from('{"type":"module"}') }]);
  await sh("check", `cd ${HOME}/app && ORCA_SLICER=${HOME}/orca/AppRun SLICEBRIDGE_HOME=${HOME}/data node dist/server.js doctor`);
  const snap = await box.snapshot({ expiration: 0 });
  const at = join(import.meta.dirname, "snapshot.json"), old = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : {};
  writeFileSync(at, JSON.stringify({ id: snap.snapshotId, before: old.id }) + "\n");
  // The first slice from a new snapshot takes a minute while its files are fetched, so do that one here and not in front of someone.
  const token = "0".repeat(48), warm = await Sandbox.create({ source: { type: "snapshot", snapshotId: snap.snapshotId }, persistent: false, region: "bom1", resources: { vcpus: 2 }, ports: [8080], timeout: 8 * 60_000 });
  try {
    await warm.runCommand({ cmd: "node", args: ["dist/server.js", "ui"], cwd: `${HOME}/app`, detached: true, env: { SLICEBRIDGE_ORIGIN: "https://setup.invalid", SLICEBRIDGE_TOKEN: token, SLICEBRIDGE_PORT: "8080", SLICEBRIDGE_HOME: `${HOME}/data`, ORCA_SLICER: `${HOME}/orca/AppRun`, UVTOOLS_HOME: `${HOME}/uvtools` } });
    const url = warm.domain(8080), began = Date.now();
    while (!(await fetch(url, { signal: AbortSignal.timeout(3000) }).catch(() => undefined))?.ok && Date.now() - began < 60_000) await new Promise((r) => setTimeout(r, 500));
    const call = async (name, args) => (await fetch(`${url}/call`, { method: "POST", headers: { "x-slicebridge": token, "content-type": "application/json" }, body: JSON.stringify({ name, arguments: args }) })).json();
    for (const [model, printer] of [["models/bottle/bottle.stl", "Bambu Lab P1S 0.4 nozzle"], ["models/bottle/cap.stl", "Anycubic Photon Mono M7 Pro"]]) {
      const from = Date.now();
      let r = await call("slice_model", { model: `${HOME}/app/${model}`, printer });
      while (r.structuredContent?.job_id && Date.now() - from < 170_000) { const j = await call("panel_job", { job_id: r.structuredContent.job_id }); if (j.isError || j.structuredContent?.job) r = j; }
      console.log(`first slice, ${printer}:`, r.isError ? r.content[0].text : r.structuredContent?.job ? "done" : "not finished", Math.round((Date.now() - from) / 1000), "s");
    }
  } catch (e) { console.log("first slice failed:", e.message); } finally { await warm.stop(); }
  // The live version still uses the last one until the next deploy, so only the one before that goes.
  if (old.before) await Snapshot.get({ snapshotId: old.before }).then((x) => x.delete()).catch(() => {});
  console.log("snapshot", snap.snapshotId, Math.round(snap.sizeBytes / 1e6), "MB");
} catch (e) { console.error(e); await box.stop().catch(() => {}); process.exit(1); }
