// Finds the person's model file and turns STEP into something OrcaSlicer's command line can read.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dataDir } from "./config.ts";
import { markBinary } from "./solid.ts";

export const MODEL_TYPES = [".stl", ".3mf", ".obj", ".step", ".stp"];

/** Checks a path a person or an AI tool typed, and returns the real one. */
export function findModel(given: string): string {
  let path = given.trim().replace(/^(["'])(.*)\1$/, "$2");
  if (/^file:\/\//i.test(path)) path = fileURLToPath(path);
  if (/^~(?=$|[\\/])/.test(path)) path = join(homedir(), path.slice(1));
  // Looking up a network path signs this computer in to whatever machine it names.
  if (process.platform === "win32" && /^[\\/]{2}/.test(path)) throw new Error("That file is on another computer. Copy it to this one first.");
  if (!isAbsolute(path)) throw new Error(`Give the model's full path, not "${given}"`);
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`No file at ${path} on this computer`);
  if (/\.gcode(\.3mf)?$/i.test(path)) throw new Error("That file is already sliced. Give the original model.");
  const ext = extname(path).toLowerCase();
  if (!MODEL_TYPES.includes(ext)) throw new Error(`Unsupported file type ${ext || "(none)"}. Use ${MODEL_TYPES.join(", ")}.`);
  if (!statSync(path).size) throw new Error(`${path} is empty`);
  return path;
}

type Occt = { ReadStepFile(data: Uint8Array, options: object): { success: boolean; meshes: { attributes: { position: { array: number[] } }; index: { array: number[] } }[] } };
let occt: Promise<Occt> | undefined;
function loadOcct(): Promise<Occt> {
  // In a build, the converter sits beside the server as its own replaceable files, as its LGPL licence asks.
  const beside = join(import.meta.dirname, "occt", "occt-import-js.cjs");
  occt ??= createRequire(import.meta.url)(existsSync(beside) ? beside : "occt-import-js")({ print: () => {}, printErr: () => {}, ...(existsSync(beside) ? { locateFile: (f: string) => join(import.meta.dirname, "occt", f) } : {}) });
  return occt!;
}

/** The file to slice: the model itself, or an STL made from a STEP file, reused until the STEP file changes. */
export async function sliceable(path: string): Promise<string> {
  if (!/\.ste?p$/i.test(path)) return path;
  const data = readFileSync(path);
  const dir = join(dataDir(), "converted");
  const out = join(dir, `${createHash("sha256").update(data).digest("hex").slice(0, 12)}_${basename(path, extname(path)).replace(/[^\w.-]+/g, "_").slice(0, 60)}.stl`);
  if (existsSync(out)) return out;
  // 0.02 mm is finer than a printer can show, so curves stay round.
  const r = (await loadOcct()).ReadStepFile(new Uint8Array(data), { linearUnit: "millimeter", linearDeflectionType: "absolute_value", linearDeflection: 0.02, angularDeflection: 0.25 });
  const count = r.success ? r.meshes.reduce((n, m) => n + m.index.array.length / 3, 0) : 0;
  if (!count) throw new Error(`Could not read a solid from ${path}. Try exporting it again as STEP AP214 or AP242, or as 3MF.`);
  const stl = Buffer.alloc(84 + count * 50);
  stl.writeUInt32LE(count, 80); markBinary(stl);
  let o = 84;
  for (const m of r.meshes) {
    const p = m.attributes.position.array, ix = m.index.array;
    for (let i = 0; i < ix.length; i += 3, o += 50) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) stl.writeFloatLE(p[ix[i + k] * 3 + a], o + 12 + k * 12 + a * 4);
  }
  mkdirSync(dir, { recursive: true });
  // Remember which triangles belong to which solid, so each can have its own colour.
  if (r.meshes.length > 1) writeFileSync(`${out}.bodies.json`, JSON.stringify(r.meshes.map((m) => m.index.array.length / 3)));
  writeFileSync(`${out}.${process.pid}`, stl);
  renameSync(`${out}.${process.pid}`, out);
  keepNewest(dir, 60);
  return out;
}

/** A name that is safe for a file, in whatever script it was written. */
export const plainName = (name: string, longest = 60) => {
  const clean = [...name.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, "_")].slice(0, longest).join("");
  return /[\p{L}\p{N}]/u.test(clean) ? clean : "model";
};

/** Deletes all but the newest entries, except any from the last hour, which may be in use. */
export function keepNewest(dir: string, count: number, only: RegExp = /./) {
  if (!existsSync(dir)) return;
  const all = readdirSync(dir).filter((x) => only.test(x)).map((x) => ({ x, t: statSync(join(dir, x), { throwIfNoEntry: false })?.mtimeMs ?? 0 })).sort((a, b) => b.t - a.t);
  for (const { x, t } of all.slice(count)) if (Date.now() - t > 3_600_000) rmSync(join(dir, x), { recursive: true, force: true });
}
