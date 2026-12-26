// The models a person has: the ones they opened, the ones they sliced, and the ones that come with the tool.
import { sectionOf } from "./sections.ts";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, sep } from "node:path";
import { dataDir, replaceFile } from "./config.ts";
import { MODEL_TYPES, plainName } from "./model.ts";
import { getJob, type SliceResult } from "./orca.ts";
import flat from "./flat.json" with { type: "json" };
import { dressOf, look, NAMED, type Dress, type Look } from "./palette.ts";

export type Guide = { about?: string; needs?: string[]; assembly?: string[]; /** the finished thing, its parts put together */ whole?: string };
export type Asset = { path: string; /** which piece of the object it belongs to */ section?: { name: string; nth: number }; /** what the person calls it, or its file name */ name: string; /** a copy of ours, which deleting really deletes */ copy: boolean; added: number; last?: { seconds: number; quote: number; printer: string }; category: string; /** the folder it is in, for parts that belong together */ set?: Guide & { id: string; name: string }; /** the same for a model that is one part */ guide?: Guide; /** the colours it is meant to be, or the one the person gave it */ dress?: Dress; /** the person gave it another colour than it comes in */ recoloured?: boolean; /** how many of this part one whole model takes */ copies?: number; /** what this part is the right size for, where one of several is printed, and what the choice is called */ size?: string; sizes?: string; /** its place among the parts of its leaflet */ nth?: number; /** what a model that comes with the tool was made to be printed with */ tips?: { kind: "filament" | "resin"; material?: string; settings: Record<string, string> } };

const isModel = (f: string) => MODEL_TYPES.includes(extname(f).toLowerCase());
const list = (dir: string, deep = false) => existsSync(dir) ? readdirSync(dir, { recursive: deep, encoding: "utf8" }).filter(isModel).map((f) => join(dir, f)) : [];

type Notes = { names: Record<string, string>; deleted: Record<string, number>; /** where the person put a model */ places: Record<string, { category?: string; folder?: string }>; /** the colour the person gave a model */ colours: Record<string, Look> };
const file = () => join(dataDir(), "library.json"), copies = () => join(dataDir(), "models") + sep;
/** Where a model of ours is now. Paths that were written down before the tool's folder was moved, or through a link to it, still lead to the same model. */
export function whereNow(path: string): string {
  const own = join(import.meta.dirname, "..", "models"), was = path.replace(/\\/g, "/");
  if (path.startsWith(own + sep)) return path;
  const at = was.lastIndexOf("/models/"), here = at < 0 ? "" : join(own, was.slice(at + 8));
  if (!here || !existsSync(here)) return path;
  try { return realpathSync(path) === realpathSync(here) ? here : path; } catch { return here; } // gone from its old place
}
function notes(): Notes {
  const moved = <T>(o: Record<string, T> = {}) => Object.fromEntries(Object.entries(o).map(([k, v]) => [whereNow(k), v]));
  try { const n = JSON.parse(readFileSync(file(), "utf8")); return { names: moved(n.names), deleted: moved(n.deleted), places: moved(n.places), colours: moved(n.colours) }; }
  catch { return { names: {}, deleted: {}, places: {}, colours: {} }; }
}
function keep(n: Notes) { mkdirSync(dataDir(), { recursive: true }); replaceFile(file(), JSON.stringify(n)); }

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
/** An empty name goes back to the file's own. */
export function renameAsset(path: string, name: string) {
  // A folder is renamed by its id.
  if (!library().some((a) => a.path === path || a.set?.id === path)) throw new Error("That model isn't in the list any more");
  const n = notes(), clean = tidy(name);
  if (clean && clean !== basename(path)) n.names[path] = clean; else delete n.names[path];
  keep(n);
}
/** Models name their colours, as in "Cap (black)". The panel finds the closest one of the filament or resin. */
const NAMING = new RegExp(`\\((?:print in )?(${Object.keys(NAMED).join("|")})\\b[^()]*\\)$`, "i");
export function namedColour(name: string): Look | undefined {
  const said = NAMING.exec(name)?.[1].toLowerCase();
  return said ? look(said) : undefined;
}
/** The colours a model is shown in: the one the person gave it, or the ones it comes with. */
export function dressFor(path: string, n = notes()): Dress | undefined {
  const picked = n.colours[path], dir = join(import.meta.dirname, "..", "models") + sep;
  if (picked) return { looks: [picked] };
  // A piece of a cut has the colour of the model it was cut from.
  if (basename(dirname(dirname(path))) === "cuts") try { const from = whereNow(JSON.parse(readFileSync(join(dirname(path), "cut.json"), "utf8")).model as string), d = from === path ? undefined : dressFor(from, n); return d && { looks: [d.looks[0]] }; } catch { return; }
  const own = path.startsWith(dir) ? dressOf(path) : undefined, said = own ? undefined : namedColour(n.names[path] ?? ours(path, dir)?.name ?? "");
  return own ?? (said && { looks: [said] });
}
/** Whether a model comes with colours of its own to go back to. */
const comes = (path: string, n: Notes) => !!n.colours[path] && !!dressFor(path, { ...n, colours: {} });
/** Without a colour, models go back to the ones they come with. */
export function colourAsset(paths: string[], to?: Look) {
  const n = notes();
  for (const p of paths) if (to) n.colours[p] = { name: tidy(to.name), color: to.color }; else delete n.colours[p];
  keep(n);
}
/** Takes a model off the list. Files that are elsewhere on the computer are never touched. */
export function deleteAsset(paths: string | string[], undo: boolean) {
  const all = [paths].flat(), there = undo ? undefined : new Set(library().map((a) => a.path)), n = notes();
  if (there && !all.every((p) => there.has(p))) throw new Error("That model isn't in the list any more");
  for (const p of all) if (undo) delete n.deleted[p]; else n.deleted[p] = Date.now();
  keep(n);
}
/** Puts models in a category, and in a folder if one is named. Nothing moves on the disk. */
export function placeAssets(paths: string[], category: string, folder: string) {
  const n = notes(), there = new Set(library().map((a) => a.path));
  for (const p of paths) if (there.has(p)) n.places[p] = { category: tidy(category) || YOURS, folder: tidy(folder) };
  keep(n);
}
/** Puts files the tool has just made in a folder of their own, each with its name. */
export function addSet(files: { path: string; name: string }[], category: string, folder: string) {
  const n = notes();
  for (const f of files) { n.places[f.path] = { category, folder: tidy(folder) }; n.names[f.path] = tidy(f.name); delete n.deleted[f.path]; }
  keep(n);
}
/** A copy of ours of a file. Another model of the same name stays, and this one gets a number; the same file again is the same model. */
export function ownCopy(from: string, name = basename(from)): string {
  const dir = join(dataDir(), "models"), ext = extname(name), stem = plainName(basename(name, ext));
  mkdirSync(dir, { recursive: true });
  const same = (p: string) => statSync(p).size === statSync(from).size && readFileSync(p).equals(readFileSync(from));
  let path = join(dir, stem + ext);
  for (let n = 2; existsSync(path) && !same(path); n++) path = join(dir, `${stem} (${n})${ext}`);
  if (!existsSync(path)) copyFileSync(from, path);
  return path;
}
/** Models an assistant made for the person: kept as copies of ours, in a category. */
export function addModels(files: { path: string; name: string }[], category: string, folder = "") {
  const to = tidy(category);
  if (!to || to.toLowerCase() === YOURS.toLowerCase()) throw new Error(`Name a category such as Home, Desk or Toys. ${YOURS} is for files the person adds.`);
  for (const f of files) if (!isModel(f.path) || !existsSync(f.path)) throw new Error(`There is no STL, 3MF, OBJ or STEP file at ${f.path}`);
  const known = library().map((a) => a.category).find((c) => c.toLowerCase() === to.toLowerCase()) ?? to;
  const kept = files.map((f) => ({ name: f.name, path: ownCopy(f.path) }));
  addSet(kept, known, folder);
  return { category: known, files: kept };
}
/** Our own copies of deleted models go for good once there has been time to undo. */
function clear(n: Notes) {
  for (const [path, at] of Object.entries(n.deleted)) if (Date.now() - at > 5 * 60_000 && path.startsWith(copies()) && existsSync(path) && statSync(path).mtimeMs <= at) rmSync(path);
}

/** Where a file the person added goes. */
const YOURS = "New models";
/** The models that come with the tool, by the start of their file names. */
export const KINDS: Record<string, string> = {
  "desk-edge-shelf": "Desk", "phone-stand": "Phone stands", "ribbon-book-stand": "Desk", "fox-lamp": "Lamps", "ribbed-mushroom-lamp": "Lamps",
  "folded-planter": "Home", "twist-vase": "Home", "ribbon-cat": "Home", bottle: "Home", "flexi-gecko": "Toys", "gear-bearing": "Toys", "feather-drone": "Drones", "swift-drone": "Drones", "halo-drone": "Drones",
};
const spoken = (id: string) => { const t = id.replace(/[-_]+/g, " "); return t.charAt(0).toUpperCase() + t.slice(1); };
type Leaflet = { name: string; /** the tab it is under */ category?: string; about?: string; parts?: { file: string; name: string; copies?: number; /** only one size is printed */ size?: string; /** where a part is of another material than the rest */ material?: string; settings?: Record<string, string> }[]; /** what the sizes are of: "Tube" */ sizes?: string; material?: string; settings?: Record<string, string>; needs?: string[]; assembly?: string[]; kind?: "resin" };
type Place = Pick<Asset, "nth" | "section" | "category" | "set" | "copies" | "tips" | "guide" | "size" | "sizes"> & { name?: string };
const guide = (l: Leaflet, id: string, dir: string): Guide => { const whole = join(dir, "whole", `${id}.stl`); return { about: l.about, needs: l.needs, assembly: l.assembly, ...(existsSync(whole) ? { whole } : {}) }; };
const CASES: Record<string, string> = { body: "lower case", lower: "lower case", lid: "lid", upper: "lid", ring: "test ring", "fit-ring": "test ring" };
/** What each size of case fits. The same words for every design, so the choice of earbuds holds for all of them. */
const EARBUDS: Record<string, string> = {
  "airpods-2": "Apple AirPods 1 and 2", "airpods-3": "Apple AirPods 3", "airpods-4": "Apple AirPods 4", "airpods-pro-1": "Apple AirPods Pro 1", "airpods-pro-2": "Apple AirPods Pro 2", "airpods-pro-3": "Apple AirPods Pro 3",
  "galaxy-buds-2": "Samsung Galaxy Buds2, Buds2 Pro, Buds Pro and FE", "galaxy-buds-3": "Samsung Galaxy Buds3, Buds3 Pro and Buds3 FE", "galaxy-buds-4": "Samsung Galaxy Buds4 and Buds4 Pro",
};
/** The models that have a leaflet, the longest names first, so "clock" doesn't take the parts of "clock-stand". */
const leaflets = (dir: string) => existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort((a, b) => b.length - a.length) : [];
/** What is known about a model that comes with the tool: its own leaflet lies next to it. */
function ours(path: string, dir: string): Place | undefined {
  if (!path.startsWith(dir)) return;
  // Cases come in a size for each pair of earbuds, all in one folder for the design.
  const file = basename(path), sized = /^([a-z]+)-case-(.+?)-((?:fit-)?[a-z]+)\.stl$/.exec(file);
  if (sized) {
    const [, design, model, part] = sized;
    let l: Leaflet = { name: `${spoken(design)} case, ${spoken(model)}` };
    try { l = JSON.parse(readFileSync(join(dir, "ready", `${design}-case-${model}.json`), "utf8")); } catch { /* none written */ }
    const [name, fits] = l.name.split(/, (.*)/s);
    const device = EARBUDS[model] ?? fits ?? spoken(model);
    const name0 = spoken(CASES[part] ?? part), section = sectionOf(`${design}-case`, name0);
    return { category: "Cases", ...(section ? { section } : {}), size: device, sizes: "Your earbuds", name: `${spoken(CASES[part] ?? part)} (${device})`, set: { id: `ours:${design}-case`, name, ...guide(l, `${design}-case`, dir) }, tips: { kind: "resin", material: l.material, settings: l.settings ?? {} } };
  }
  const bottle = path.startsWith(join(dir, "bottle") + sep), id = bottle ? "bottle" : leaflets(join(dir, "ready")).find((k) => file.startsWith(`${k}-`) || file.startsWith(`${k}.`));
  if (!id) return;
  let l: Leaflet = { name: spoken(id) };
  try { l = JSON.parse(readFileSync(join(dir, "ready", `${id}.json`), "utf8")); } catch { /* none written */ }
  const part = l.parts?.find((p) => p.file === file), alone = l.parts ? l.parts.length === 1 : file === `${id}.stl` && !bottle, short = part?.name ?? spoken(file.replace(extname(file), "").replace(id, "").replace(/^-/, "") || id);
  const section = alone ? undefined : sectionOf(id, short);
  return { category: l.category ?? KINDS[id] ?? "Home", ...(section ? { section } : {}), name: alone ? l.name : short, ...(alone ? l.needs || l.assembly ? { guide: { whole: path, ...guide(l, id, dir) } } : {} : { set: { id: `ours:${id}`, name: l.name, ...guide(l, id, dir) } }), ...(part?.size && l.sizes ? { size: part.size, sizes: l.sizes } : {}), ...(part ? { nth: l.parts!.indexOf(part) } : {}), ...((part?.copies ?? 1) > 1 ? { copies: part!.copies } : {}),
    ...(l.settings || l.material ? { tips: { kind: l.kind === "resin" ? "resin" : "filament", material: part?.material ?? l.material, settings: part?.settings ?? l.settings ?? {} } } : {}) };
}
/** Pieces of the models that were cut, each cut a folder of its own. */
function cutPieces(): Map<string, { from: string; at: number; place: Place }> {
  const dir = join(dataDir(), "cuts"), out = new Map<string, { from: string; at: number; place: Place }>();
  for (const id of existsSync(dir) ? readdirSync(dir) : []) try {
    const f = join(dir, id, "cut.json"), c = JSON.parse(readFileSync(f, "utf8")) as { model: string; printer: string; pieces: { id: number; file: string }[]; dowels: { file: string; diameter: number; count: number }[]; extras?: { name: string; file?: string; count: number }[] };
    c.model = whereNow(c.model);
    const add = (file: string | undefined, name: string, copies = 1) => { if (file && existsSync(file) && !out.has(file)) out.set(file, { from: c.model, at: statSync(f).mtimeMs, place: { category: YOURS, name, ...(copies > 1 ? { copies } : {}), set: { id: `cut:${id}`, name: "", about: `Cut into ${c.pieces.length} pieces for ${c.printer}.`, ...(existsSync(c.model) ? { whole: c.model } : {}) } } }); };
    for (const p of c.pieces) add(p.file, `Piece ${p.id}`);
    for (const x of c.extras ?? []) add(x.file, x.name, x.count);
    for (const d of c.dowels) add(d.file, `Dowel, ${d.diameter} mm`, d.count);
  } catch { /* a cut that didn't finish */ }
  return out;
}

/** Newest first. */
export function library(): Asset[] {
  const n = notes();
  clear(n);
  const own = join(import.meta.dirname, ".."), last = new Map<string, { at: number; job: SliceResult }>(), jobs = join(dataDir(), "jobs");
  for (const id of existsSync(jobs) ? readdirSync(jobs) : []) {
    const f = join(jobs, id, "slicebridge.json");
    if (!existsSync(f)) continue;
    const job = getJob(id), at = statSync(f).mtimeMs;
    const model = whereNow(job.model);
    if (at > (last.get(model)?.at ?? 0)) last.set(model, { at, job });
  }
  // Sliced from the computer's temporary folder: something being tried out, not a model of the person's. Unless all of our data is there.
  const temp = tmpdir() + sep, tried = (p: string) => !dataDir().startsWith(temp) && p.toLowerCase().startsWith(temp.toLowerCase()) && !n.places[p];
  // Pieces of a cut are sliced too, but they belong to the model they were cut from.
  const sliced = [...last.keys()].filter((p) => existsSync(p) && isModel(p) && !tried(p) && !p.startsWith(dataDir() + sep) && !p.startsWith(join(own, "test") + sep));
  const all = new Set([...list(join(dataDir(), "models")), ...list(join(own, "models"), true), ...sliced]);
  const pieces = cutPieces(), dir = join(own, "models") + sep, plain = (path: string) => n.names[path] ?? ours(path, dir)?.name ?? basename(path);
  return [...all, ...pieces.keys()].filter((path) => !path.startsWith(join(dir, "whole") + sep) /* one without its leaflet isn't finished */ && (!path.startsWith(dir) || ours(path, dir))).map((path) => {
    const l = last.get(path), piece = pieces.get(path), at = ours(path, dir) ?? piece?.place, put = n.places[path], source = piece && ours(piece.from, dir);
    const set = put?.folder ? { id: `own:${put.folder.toLowerCase()}`, name: put.folder } : put ? undefined : at?.set && { ...at.set, name: piece ? `${source?.set ? `${source.set.name}, ` : ""}${plain(piece.from)}, cut` : at.set.name };
    if (set && n.names[set.id]) set.name = n.names[set.id];
    return { path, name: n.names[path] ?? at?.name ?? basename(path), copy: path.startsWith(copies()), added: Math.max(statSync(path).mtimeMs, l?.at ?? 0, piece?.at ?? 0), category: put?.category ?? (piece && (n.places[piece.from]?.category ?? source?.category)) ?? at?.category ?? YOURS,
      ...(set ? { set } : {}), ...(((d) => d && { dress: d })(dressFor(path, n))), ...(comes(path, n) ? { recoloured: true } : {}), ...(at?.copies ? { copies: at.copies } : {}), ...(at?.size ? { size: at.size, sizes: at.sizes } : {}), ...(at?.section ? { section: at.section } : {}), ...(at?.nth !== undefined ? { nth: at.nth } : {}), ...(at?.tips ? { tips: at.tips } : {}), ...(at?.guide ? { guide: at.guide } : {}), ...(l ? { last: { seconds: l.job.seconds, quote: l.job.cost.quote, printer: l.job.printer } } : {}) };
  }).filter((a) => !(n.deleted[a.path] >= a.added)).sort((a, b) => b.added - a.added);
}

/** Whether a file is one of ours, and what for. Ours lie in their files the way they are meant to be printed. */
export const madeFor = (path: string): "resin" | "filament" | undefined => { const o = ours(path, join(import.meta.dirname, "..", "models") + sep); return o && (o.tips?.kind ?? "filament"); };
/** Earbud cases lean back in their files, which suits resin. On filament they stand on a flat side: degrees about X. */
export const flatFor = (path: string): number[] | undefined => { const a = path.startsWith(join(import.meta.dirname, "..", "models") + sep) ? (flat as Record<string, number>)[basename(path, extname(path))] : undefined; return a === undefined ? undefined : [a, 0, 0]; };
