// The home page: every model the person has, with a preview that turns when they point at it.
import * as THREE from "three";
import type { Asset, Guide } from "../src/library.ts";
import { cutAt, heightsIn, paintWhole, tones } from "../src/palette.ts";
import { calm } from "./calm.ts";
import { icon, type IconName } from "./icons.ts";

export type Shape = { chunks: Uint16Array[]; size: number[]; /** triangles in each solid */ counts: number[] };
type Card = { asset: Asset; canvas: HTMLCanvasElement; name: HTMLElement; about: HTMLElement; /** the part of `about` that changes with each slice */ last: HTMLElement; el: HTMLElement; mesh?: THREE.Mesh; shape?: Shape; /** the colours it was last drawn in */ worn?: string; failed?: boolean };
/** Parts that belong together, shown as one card until it is opened. */
type Folder = { id: string; el: HTMLElement; canvas: HTMLCanvasElement; name: HTMLElement; about: HTMLElement; parts: Asset[]; /** the finished thing */ whole?: Card };
const W = 440, H = 330, START = -0.55;

export type Section = { name: string; parts: Asset[] };
export function home(host: HTMLElement, o: { list: () => Promise<Asset[]>; rename: (path: string, name: string) => Promise<Asset[]>; remove: (path: string | string[], undo: boolean) => Promise<Asset[]>; place: (paths: string[], category: string, folder: string) => Promise<Asset[]>; shape: (path: string) => Promise<Shape>; unpack: (chunks: Uint16Array[], size: number[]) => THREE.BufferGeometry; open: (path: string, a: Asset, picture: HTMLCanvasElement) => void; /** prints a whole object: its parts, on as many plates as they need */ together: (parts: Asset[], name: string, /** given to print one section after the other */ sections?: Section[], picture?: HTMLCanvasElement) => void; choice: (names: ({ group: string; values: [string, string][] } | [string, string])[], now: string, run: (v: string) => void, label: string) => HTMLElement; /** copies a file in and says where it went */ add: (file: File, progress: (t: string) => void) => Promise<string>; choose: () => void; about: (a: Asset) => string; /** for a model without a colour of its own */ color: () => string }) {
  const grid = host.querySelector<HTMLElement>(".cards")!, cards = new Map<string, Card>();
  const folders = new Map<string, Folder>(), title = host.querySelector<HTMLElement>(".top h1")!, tabs = host.querySelector<HTMLElement>(".kinds")!, leaflet = host.querySelector<HTMLElement>(".leaflet")!;
  let renderer: THREE.WebGLRenderer | undefined, turning = 0, visit = 0, all: Asset[] = [], kind = "", inside = "", part: "print" | "buy" | "build" = "print";
  const hero = leaflet, sheet = host.querySelector<HTMLElement>(".sheet")!, wholes = new Map<string, Card>(), kept = new Map<string, string[]>();
  /** The sizes the person chose. The earbuds hold for every case, other sizes for one folder. */
  const chosen = new Map<string, string>(), keyOf = (a: Asset) => a.sizes === "Your earbuds" ? "earbuds" : `size:${a.set?.id}`;
  const choiceOf = (key: string) => { if (!chosen.has(key)) try { chosen.set(key, localStorage.getItem(key) ?? ""); } catch { /* no storage here */ } return chosen.get(key) ?? ""; };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28, W / H, 0.1, 100), sun = new THREE.DirectionalLight(0xffffff, 2.3);
  sun.position.set(-0.7, -1, 1.5); camera.up.set(0, 0, 1); camera.position.set(0, -4.4, 1.9); camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7b8a92, 1.7), sun);

  /** The colours something has now: a finished picture takes them from its parts. */
  const coloursOf = (a: Asset): string[] => (a.dress?.looks ?? []).map((l) => l.color);
  const partsIn = (c: Card) => all.filter((a) => a.set?.whole === c.asset.path), stem = (path: string) => path.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
  const worn = (c: Card) => { const own = c.asset.name === undefined ? partsIn(c) : all.filter((a) => a.path === c.asset.path); return JSON.stringify(own.map((a) => [a.path, coloursOf(a), a.size])); };
  function tint(c: Card, g: THREE.BufferGeometry) {
    const { counts } = c.shape!, whole = c.asset.name === undefined, at = g.getAttribute("position").array as Float32Array, one = all.find((a) => a.path === c.asset.path);
    // A case is shown in the size that was chosen, or the first.
    const every = whole ? partsIn(c) : [], parts = mine(every), of = (file: string) => { const a = parts.find((p) => stem(p.path) === file) ?? parts.find((p) => stem(p.path).startsWith(file.replace(/[^-]+$/, "")) && stem(p.path).endsWith(file.replace(/^.*(?=-)/, ""))) ?? parts.find((p) => stem(p.path).startsWith(`${file}-`)) ?? every.find((p) => stem(p.path) === file); return a && coloursOf(a); }; // the picture is of one size, which may not be the chosen one
    const dress = one?.dress, cut = cutAt(at, counts, whole ? heightsIn(c.asset.path) : dress?.from ?? []), painted = whole ? paintWhole(c.asset.path, cut.at, cut.counts, of) : undefined;
    if (cut.at.length !== at.length) { g.setAttribute("position", new THREE.BufferAttribute(cut.at, 3)); g.computeVertexNormals(); }
    const colors = painted?.colors ?? (whole ? coloursOf(partsIn(c)[0] ?? {} as Asset) : coloursOf(one!)), by = painted?.of ?? tones(whole ? undefined : dress, cut.at, cut.counts), palette = (colors.length ? colors : [""]).map((x) => new THREE.Color(x || o.color())), out = new Float32Array(cut.at.length);
    for (let i = 0; i < by.length; i++) for (let v = 0; v < 3; v++) (palette[by[i]] ?? palette[0]).toArray(out, i * 9 + v * 3);
    return g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  }
  /** Only the card being drawn has its triangles laid out. The others keep the compact form they arrived in. */
  let held: Card | undefined;
  const none = new THREE.BufferGeometry();
  const drop = (c: Card) => { if (c.mesh && c.mesh.geometry !== none) { c.mesh.geometry.dispose(); c.mesh.geometry = none; } if (held === c) held = undefined; };
  const hold = (c: Card) => {
    if (held === c) return;
    if (held) drop(held);
    const { chunks, size } = c.shape!, g = tint(c, o.unpack(chunks, size)), k = 2 / Math.hypot(...size);
    c.mesh!.geometry = g.translate(-size[0] / 2, -size[1] / 2, -size[2] / 2).scale(k, k, k);
    held = c;
  };
  /** One renderer draws every preview, and each card keeps a copy. */
  const draw = (c: Card, angle: number) => {
    renderer ??= new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(W, H, false);
    const now = worn(c) + o.color();
    if (c.worn !== now) { drop(c); c.worn = now; }
    hold(c);
    const m = c.mesh!;
    m.rotation.z = angle;
    scene.add(m); renderer.render(scene, camera); scene.remove(m);
    const at = c.canvas.getContext("2d")!;
    at.clearRect(0, 0, W, H); at.drawImage(renderer.domElement, 0, 0);
    for (const f of folders.values()) if (f.whole === c) collage(f); // two cuts of one model share its picture
  };
  const turn = (c: Card) => {
    cancelAnimationFrame(turning);
    if (!c.mesh || calm()) return;
    const from = c.mesh.rotation.z, began = performance.now(), step = (now: number) => { draw(c, from + (now - began) / 1000 * 0.9); turning = requestAnimationFrame(step); };
    turning = requestAnimationFrame(step);
  };
  const settle = (c: Card) => {
    cancelAnimationFrame(turning);
    if (!c.mesh || calm()) return;
    const from = (c.mesh.rotation.z - START) % (Math.PI * 2), began = performance.now(), step = (now: number) => { const t = Math.min(1, (now - began) / 420), left = (1 - t) ** 3; draw(c, START + (from > Math.PI ? from - Math.PI * 2 : from) * left); if (t < 1) turning = requestAnimationFrame(step); };
    turning = requestAnimationFrame(step);
  };
  /** Two visits can want the same card. */
  const loading = new WeakSet<Card>();
  async function load(c: Card) {
    if (loading.has(c)) return;
    loading.add(c);
    try {
      const { size } = c.shape = await o.shape(c.asset.path), { guide, dress } = c.asset;
      // A stand that prints lying down is shown standing. The size stays that of the file.
      if (guide?.whole && guide.whole !== c.asset.path && !dress?.from?.length) await o.shape(guide.whole).then((s) => { c.shape = s; }, () => {});
      c.mesh = new THREE.Mesh(none, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, side: THREE.DoubleSide }));
      draw(c, START);
      c.about.prepend(`${size.map((n) => n.toFixed(0)).join(" × ")} mm`, document.createElement("br"));
    } catch { c.failed = true; c.about.prepend("This file can't be previewed", document.createElement("br")); }
    c.el.classList.remove("waiting");
    const f = c.asset.set && folders.get(c.asset.set.id);
    if (f) collage(f);
  }
  /** The parts a folder shows: up to four, and of a thing that comes in sizes only the parts of one. */
  const faces = (parts: Asset[]) => { const one = parts.find((p) => (p.size ?? "") && !/ring/i.test(p.name)); return (one ? parts.filter((p) => (p.size ?? "") === (one.size ?? "") && !/ring/i.test(p.name)) : parts).slice(0, 4); };
  const wholeOf = (path: string) => {
    let c = wholes.get(path);
    if (!c) { const none = document.createElement("span"); wholes.set(path, c = { asset: { path } as Asset, canvas: Object.assign(document.createElement("canvas"), { width: W, height: H }), name: none, about: none, last: none, el: document.createElement("div") }); c.el.className = "whole waiting"; c.canvas.setAttribute("aria-hidden", "true"); c.el.append(c.canvas); c.el.onpointerenter = () => turn(c!); c.el.onpointerleave = () => settle(c!); }
    return c;
  };
  /** A folder shows the finished thing, or its parts when there is no model of it whole. */
  function collage(f: Folder) {
    const at = f.canvas.getContext("2d")!, faced = faces(f.parts), ready = faced.map((p) => cards.get(p.path)).filter((c) => c?.mesh) as Card[], few = faced.length < 3, alone = faced.length === 1;
    at.clearRect(0, 0, W, H);
    if (f.whole?.mesh) { at.drawImage(f.whole.canvas, 0, 0); f.el.classList.remove("waiting"); return; }
    ready.forEach((c, i) => { const w = alone ? W : W / 2, h = few ? H : H / 2, k = Math.min(w / W, h / H) * (few ? 1 : 1.12); at.drawImage(c.canvas, (i % 2) * w + (w - W * k) / 2, (few ? 0 : i >> 1) * h + (h - H * k) / 2, W * k, H * k); });
    if (ready.length) f.el.classList.remove("waiting");
    if (inside === f.id && ready.length) { const c = hero.querySelector<HTMLCanvasElement>(".parts canvas"); c?.parentElement!.classList.remove("waiting"); const to = c?.getContext("2d"); to?.clearRect(0, 0, W, H); to?.drawImage(f.canvas, 0, 0); }
  }
  const toast = host.querySelector<HTMLElement>(".toast")!;
  let hiding = 0;
  const tell = (text: string, undo?: () => void) => {
    clearTimeout(hiding);
    const words = document.createElement("span"), b = document.createElement("button");
    words.textContent = text; b.textContent = "Undo"; b.onclick = () => { toast.hidden = true; undo!(); };
    toast.replaceChildren(words, ...(undo ? [b] : [])); toast.hidden = false;
    hiding = window.setTimeout(() => { toast.hidden = true; }, 9000);
  };
  const change = (run: Promise<Asset[]>, then?: () => void) => run.then((list) => { fill(list); then?.(); }, (e) => tell((e as Error).message));
  /** Asks before anything is deleted. */
  const sure = (name: string, about: string, go: () => void) => {
    const box = document.createElement("dialog"), head = document.createElement("h2"), words = document.createElement("p"), end = document.createElement("div"), no = document.createElement("button"), yes = document.createElement("button");
    head.textContent = `Delete ${name}?`; head.id = "sure"; box.setAttribute("aria-labelledby", "sure"); words.textContent = about; words.className = "quiet"; end.className = "end";
    no.textContent = "Cancel"; no.onclick = () => box.close(); yes.className = "main gone"; yes.append(icon("trash"), "Delete"); yes.onclick = () => { box.close(); go(); };
    end.append(no, yes); box.append(head, words, end); box.onclose = () => box.remove(); host.append(box); box.showModal(); no.focus();
  };
  const remove = (c: Card) => {
    const { path, name, copy } = c.asset;
    sure(name, copy ? "Its file is deleted too." : "It only leaves this list. The original file stays in its folder.", () => {
      if (c.asset.set && all.filter((a) => a.set?.id === c.asset.set!.id).length === 1) inside = "";
      change(o.remove(path, false), () => tell(copy ? `Deleted ${name}` : `Deleted ${name} from this list. The original file stays in its folder.`, () => change(o.remove(path, true))));
    });
  };
  /** The name turns into a field in place. */
  const rename = (c: { name: HTMLElement }, was: string, id: string) => {
    const field = document.createElement("input");
    let done = false;
    const end = (save: boolean) => {
      if (done) return;
      done = true;
      const to = field.value.trim();
      field.replaceWith(c.name);
      if (save && to !== was) { c.name.textContent = to || was; change(o.rename(id, to)); }
    };
    field.value = was; field.maxLength = 80; field.setAttribute("aria-label", "Name");
    field.onkeydown = (e) => { if (e.key === "Enter") end(true); if (e.key === "Escape") end(false); };
    field.onblur = () => end(true);
    c.name.replaceWith(field); field.focus(); field.select();
  };
  const act = (acts: HTMLElement, of: string, label: string, i: IconName, run: () => void) => { const b = document.createElement("button"); b.className = "icon"; b.title = label; b.setAttribute("aria-label", `${label} ${of}`); b.append(icon(i)); b.onclick = run; acts.append(b); };
  /** Asks which category and folder models go in. */
  const move = (parts: Asset[]) => {
    const box = document.createElement("dialog"), form = document.createElement("form"), head = document.createElement("h2"), id = "move";
    const ask = (label: string, value: string, options: string[], hint: string) => {
      const l = document.createElement("label"), t = document.createElement("span"), i = document.createElement("input"), d = document.createElement("datalist"), key = `${id}-${label.toLowerCase()}`;
      t.textContent = label; i.value = value; i.placeholder = hint; i.maxLength = 40; d.id = key; i.setAttribute("list", key); d.append(...[...new Set(options)].map((x) => new Option(x))); l.append(t, i, d); return { l, i };
    };
    const where = parts[0], c = ask("Category", where.category, all.map((a) => a.category), "Such as Desk"), f = ask("Folder", where.set?.name ?? "", all.flatMap((a) => a.set ? [a.set.name] : []), "None");
    const end = document.createElement("div"), no = document.createElement("button"), yes = document.createElement("button");
    head.textContent = parts.length > 1 ? `Move ${where.set?.name ?? "these"}` : `Move ${where.name}`; form.method = "dialog"; end.className = "end"; no.type = "button"; no.textContent = "Cancel"; no.onclick = () => box.close(); yes.className = "main"; yes.textContent = "Move"; end.append(no, yes);
    form.onsubmit = () => { inside = ""; if (c.i.value.trim() && kind) kind = c.i.value.trim(); change(o.place(parts.map((a) => a.path), c.i.value, f.i.value)); };
    form.append(head, c.l, f.l, end); box.append(form); box.onclose = () => box.remove(); host.append(box); box.showModal(); c.i.select();
  };
  const makeFolder = (id: string): Folder => {
    const el = document.createElement("article"), open = document.createElement("button"), acts = document.createElement("div"), canvas = document.createElement("canvas"), name = document.createElement("strong"), about = document.createElement("span"), frame = document.createElement("span");
    el.className = "card folder waiting"; canvas.width = W; canvas.height = H; canvas.setAttribute("aria-hidden", "true"); frame.className = "frame"; frame.append(icon("open", 28), canvas); open.className = "open"; open.append(frame); acts.className = "acts"; el.append(open, name, about, acts);
    const f: Folder = { id, el, canvas, name, about, parts: [] };
    const label = () => f.parts[0].set!.name;
    act(acts, "folder", "Rename", "pencil", () => rename(f, label(), id)); act(acts, "folder", "Move", "open", () => move(f.parts));
    act(acts, "folder", "Delete", "trash", () => { const paths = f.parts.map((p) => p.path), was = label(), copies = f.parts.filter((p) => p.copy).length; sure(was, `${paths.length === 1 ? "The model" : `All ${paths.length} models`} in this folder ${paths.length === 1 ? "leaves" : "leave"} the list.${copies ? " Files you opened here are deleted too." : ""}`, () => change(o.remove(paths, false), () => tell(`Deleted ${was} from this list`, () => change(o.remove(paths, true))))); });
    open.onclick = name.onclick = about.onclick = () => enter(id);
    el.onpointerenter = open.onfocus = () => { if (f.whole) turn(f.whole); };
    el.onpointerleave = open.onblur = () => { if (f.whole) settle(f.whole); };
    return f;
  };
  const make = (asset: Asset): Card => {
    const el = document.createElement("article"), open = document.createElement("button"), acts = document.createElement("div"), canvas = document.createElement("canvas"), name = document.createElement("strong"), about = document.createElement("span"), frame = document.createElement("span");
    el.className = "card waiting"; canvas.width = W; canvas.height = H; canvas.setAttribute("aria-hidden", "true"); frame.className = "frame"; frame.append(icon("box", 28), canvas);
    name.textContent = asset.name;
    open.className = "open"; open.append(frame); acts.className = "acts";
    el.append(open, name, about, acts);
    const last = document.createElement("span"); about.append(last);
    const c: Card = { asset, canvas, name, about, last, el };
    act(acts, asset.name, "Rename", "pencil", () => rename(c, c.asset.name, c.asset.path)); act(acts, asset.name, "Move", "open", () => move([c.asset])); act(acts, asset.name, "Delete", "trash", () => remove(c));
    if (asset.guide) act(acts, asset.name, "How to make it", "info", () => enter(asset.path));
    open.setAttribute("aria-label", `Open ${asset.name}`);
    open.onclick = name.onclick = about.onclick = () => o.open(asset.path, c.asset, c.canvas);
    el.onpointerenter = open.onfocus = () => turn(c);
    el.onpointerleave = open.onblur = () => settle(c);
    return c;
  };
  // The last place in the grid takes files, and so does the whole page while something is dragged over it.
  const slot = document.createElement("button"), slotName = document.createElement("strong"), slotAbout = document.createElement("span");
  slot.className = "slot"; slotName.textContent = "Drop models here"; slotAbout.textContent = "or choose a file. STL, 3MF, OBJ or STEP";
  slot.append(icon("upload", 28), slotName, slotAbout); slot.onclick = o.choose;
  const over = (on: boolean) => { host.classList.toggle("over", on); slotName.textContent = on ? "Drop to add" : "Drop models here"; };
  host.ondragover = (e) => { if (!e.dataTransfer?.types.includes("Files")) return; e.preventDefault(); over(true); };
  host.ondragleave = (e) => { if (!host.contains(e.relatedTarget as Node)) over(false); };
  host.ondrop = async (e) => {
    e.preventDefault(); over(false);
    const files = [...e.dataTransfer?.files ?? []], bad: string[] = [];
    if (!files.length) return;
    slot.classList.add("busy");
    for (const [i, f] of files.entries()) {
      const label = files.length > 1 ? `Adding ${i + 1} of ${files.length}` : "Adding";
      slotName.textContent = `${label}…`;
      try { const path = await o.add(f, (t) => { slotName.textContent = t; }); const old = cards.get(path); if (old) { drop(old); (old.mesh?.material as THREE.Material | undefined)?.dispose(); cards.delete(path); } } catch (x) { bad.push(`${f.name}: ${(x as Error).message}`); }
    }
    slot.classList.remove("busy"); over(false);
    if (bad.length < files.length) change(o.list());
    if (bad.length) tell(bad.join("\n"));
  };
  const leave = () => { const was = inside; inside = ""; void fill(all); (folders.get(was)?.el ?? cards.get(was)?.el)?.querySelector("button")?.focus(); };
  const enter = (id: string) => { inside = id; part = "print"; void fill(all); host.querySelector(".page")!.scrollTo(0, 0); host.querySelector<HTMLElement>(".back button")?.focus(); };
  /** What stands above the cards: the categories, or the way back and what the folder holds. */
  function top(kinds: string[], parts: Asset[]) {
    const tab = (label: string, on: boolean, pick: () => void) => { const b = document.createElement("button"); b.textContent = label; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(on)); b.onclick = () => { pick(); void fill(all); tabs.querySelector<HTMLElement>("[aria-selected=true]")?.focus(); }; return b; };
    const page = inside ? parts[0].set?.id === inside ? parts[0].set : { ...parts[0].guide, name: parts[0].name } : undefined;
    title.textContent = page ? page.name : "Your models";
    const back = document.createElement("button"); back.append(icon("undo"), "All models"); back.onclick = leave;
    host.querySelector(".back")!.replaceChildren(...(page ? [back] : []));
    const buy = page?.needs ?? [], build = page?.assembly ?? [];
    if (!page || (part === "buy" && !buy.length) || (part === "build" && !build.length)) part = "print";
    const views: [typeof part, string, number][] = [["print", "Parts to print", parts.length], ["buy", "What to buy", buy.length], ["build", "Build steps", build.length]];
    tabs.hidden = page ? !buy.length && !build.length : kinds.length < 2;
    tabs.setAttribute("aria-label", page ? "What to see" : "Categories");
    tabs.replaceChildren(...(page ? views.filter(([, , n]) => n).map(([v, label, n]) => tab(`${label} (${n})`, part === v, () => { part = v; host.querySelector(".page")!.scrollTo(0, 0); })) : [tab("All", !kind, () => { kind = ""; }), ...kinds.map((k) => tab(k, kind === k, () => { kind = k; }))]));
    leaflet.hidden = !page;
    grid.hidden = part !== "print";
    if (page) { hero.replaceChildren(); intro(page, parts); }
    sheet.replaceChildren(...(part === "buy" ? shopping(buy) : part === "build" ? [checklist("Steps done", build.map((text) => { const [head, ...more] = text.split(/(?<=\.) (?=[A-Z])/); return { text, head, more: more.join(" ") }; }), true)] : []));
  }
  /** What the finished thing looks like, and what it takes. */
  function intro(page: Guide, parts: Asset[]) {
    const words = document.createElement("div"), about = document.createElement("p"), folder = folders.get(inside), facts = document.createElement("dl");
    about.textContent = page.about ?? "";
    const pieces = parts.reduce((n, p) => n + (p.copies ?? 1), 0), done = parts.filter((p) => p.last), fact = (name: string, value: string) => { const d = document.createElement("div"), t = document.createElement("dt"), v = document.createElement("dd"); t.textContent = name; v.textContent = value; d.append(t, v); facts.append(d); };
    fact("Pieces to print", String(pieces));
    // What to print it in first, and why under it.
    const [best, why] = (parts[0].tips?.material ?? "").split(/(?:, |\. )(.*)/s);
    if (best) { fact("Best in", best); if (why) { const more = document.createElement("span"); more.className = "quiet"; more.textContent = why.charAt(0).toUpperCase() + why.slice(1); facts.lastElementChild!.classList.add("long"); facts.lastElementChild!.append(more); } }
    if (parts.length > 1) fact("Sliced", `${done.length} of ${parts.length}`);
    words.className = "words"; words.append(...(page.about ? [about] : []), ...fitting(), ...plates(parts, title.textContent!), facts);
    if (page.whole && !wholes.get(page.whole)?.failed) hero.append(wholeOf(page.whole).el);
    else if (folder) { const box = document.createElement("div"), c = Object.assign(document.createElement("canvas"), { width: W, height: H }); box.className = "whole parts waiting"; c.setAttribute("aria-hidden", "true"); box.append(c); hero.append(box); collage(folder); }
    hero.append(words);
  }
  /** Which size to print, where a folder has several. */
  function fitting(): HTMLElement[] {
    const parts = all.filter((a) => a.set?.id === inside), names = sizesIn(parts);
    if (names.length < 2) return [];
    const one = parts.find((p) => p.size)!, buds = one.sizes === "Your earbuds", makers = [...new Set(names.map((n) => n.split(" ")[0]))], l = document.createElement("label"), t = document.createElement("span");
    t.textContent = one.sizes!; l.className = "fitting";
    l.append(t, o.choice(buds ? makers.map((group) => ({ group, values: names.filter((n) => n.startsWith(`${group} `)).map((n): [string, string] => [n, n.slice(group.length + 1)]) })) : names.map((n): [string, string] => [n, n]), sized(parts), (v) => { chosen.set(keyOf(one), v); try { localStorage.setItem(keyOf(one), v); } catch { /* no storage here: it lasts as long as the page */ } void fill(all); leaflet.querySelector("select")?.focus(); }, one.sizes!));
    return [l];
  }
  /** The finished thing, or its first part if there is no picture of that. */
  const pictureOf = (parts: Asset[]) => { const w = wholes.get(parts[0].set?.whole ?? ""); return w?.mesh ? w.canvas : cards.get(parts[0].path)?.canvas; };
  /** The pieces an object is made of, if its parts fall into more than one. */
  const sectionsOf = (parts: Asset[]): Section[] => {
    const by = new Map<string, Section & { nth: number }>();
    for (const p of parts) { const s = p.section; if (!s) return []; by.set(s.name, { name: s.name, nth: s.nth, parts: [...by.get(s.name)?.parts ?? [], p] }); }
    return by.size > 1 ? [...by.values()].sort((a, b) => a.nth - b.nth) : [];
  };
  const countOf = (parts: Asset[]) => parts.reduce((s, p) => s + (p.copies ?? 1), 0), plain = (name: string) => name.replace(/ \(.*\)$/s, "");
  /** The parts under the section they belong to, each with a button of its own. */
  function sectioned(sections: Section[]): HTMLElement[] {
    return sections.map((s, i) => {
      const box = document.createElement("section"), head = document.createElement("header"), words = document.createElement("div"), h = document.createElement("h2"), about = document.createElement("span"), b = document.createElement("button"), n = countOf(s.parts), list = document.createElement("div");
      box.className = "part-of"; box.dataset.n = String(s.parts.length); h.id = `section-${i}`; h.textContent = s.name; box.setAttribute("aria-labelledby", h.id); about.className = "quiet"; about.textContent = `${n} ${n === 1 ? "part" : "parts"}`; words.append(h, about);
      b.append(icon("layers"), "Print section"); b.setAttribute("aria-label", `Print section ${s.name}`); b.onclick = () => o.together(s.parts, `${title.textContent}, ${s.name}`, undefined, pictureOf(s.parts));
      list.className = "cards"; list.append(...shelf(s.parts)); head.append(words, b); box.append(head, list); return box;
    });
  }
  /** A section is as wide as its cards, so that small ones stand side by side. */
  const widths = () => { const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").length; for (const b of grid.querySelectorAll<HTMLElement>(".part-of")) { const n = Math.min(+b.dataset.n!, cols), wide = n; b.style.gridColumn = `span ${wide}`; b.style.setProperty("--n", String(wide)); } };
  new ResizeObserver(widths).observe(grid);
  /** One button for the whole object, whatever colours its parts are. A test ring is printed first, and extras only if wanted, so those stay out. */
  function plates(parts: Asset[], name: string): HTMLElement[] {
    const all = parts.filter((p) => !/^(test|fit) ring|, if you like$/i.test(p.name) && p.section?.name !== "Lock test to try first"), n = countOf(all), sections = sectionsOf(parts);
    if (n < 2) return [];
    const box = document.createElement("div"), make = (label: string, i: IconName, main: boolean, about: string, run: () => void) => { const b = document.createElement("button"), what = document.createElement("span"); b.className = main ? "main wide" : "wide"; b.append(icon(i), label); b.onclick = run; what.className = "quiet"; what.textContent = about; box.append(b, what); };
    const names = all.map((p) => `${(p.copies ?? 1) > 1 ? `${p.copies} × ` : ""}${plain(p.name).split(", ")[0]}`), said = (l: string[]) => l.length > 1 ? `${l.slice(0, -1).join(", ")} and ${l.at(-1)}` : l[0], left = parts.filter((p) => !all.includes(p));
    box.className = "together"; make("Print all together", "grid", true, `${n === 2 ? "Both parts" : `All ${n} parts`}${names.length > 6 ? "" : `: ${said(names)}`}. ${left.length ? `Without ${said([...new Set(left.map((p) => p.section?.name === "Lock test to try first" ? "the lock test" : plain(p.name).split(",")[0].toLowerCase()))])}.` : "They fill as many plates as they need."}`, () => o.together(all, name, undefined, pictureOf(all)));
    if (sections.length) make("Print section by section", "layers", false, sections.length > 4 ? `${sections.length} sections, ${sections[0].name} to ${sections.at(-1)!.name}, one after the other.` : `${said(sections.map((s, i) => i ? s.name.charAt(0).toLowerCase() + s.name.slice(1) : s.name))}, one after the other.`, () => o.together(sections.flatMap((s) => s.parts), name, sections, pictureOf(all)));
    return [box];
  }
  /** Things to tick off. What is ticked is remembered. */
  function checklist(done: string, items: { text: string; n?: string; head: string; more: string }[], numbered = false, all = items) {
    const box = document.createElement("section"), list = document.createElement(numbered ? "ol" : "ul"), count = document.createElement("p"), bar = document.createElement("progress"), key = `ticks:${inside}`;
    let ticked = new Set<string>(kept.get(key) ?? []);
    try { ticked = new Set(JSON.parse(localStorage.getItem(key) ?? "[]")); } catch { /* no storage here: ticks last as long as the page */ }
    const tell = () => { const n = all.filter((i) => ticked.has(i.text)).length; count.textContent = numbered ? `${n} of ${all.length} done` : `You have ${n} of ${all.length}`; bar.max = all.length; bar.value = n; };
    list.append(...items.map((i, at) => {
      const li = document.createElement("li"), l = document.createElement("label"), tick = document.createElement("input"), n = document.createElement("span"), t = document.createElement("span"), head = document.createElement("strong"), more = document.createElement("span");
      tick.type = "checkbox"; tick.className = "tick"; tick.checked = ticked.has(i.text);
      tick.onchange = () => { if (tick.checked) ticked.add(i.text); else ticked.delete(i.text); kept.set(key, [...ticked]); try { localStorage.setItem(key, JSON.stringify([...ticked])); } catch { /* as above */ } tell(); };
      n.className = "n"; n.textContent = numbered ? String(at + 1) : i.n ? `${i.n}×` : ""; head.textContent = i.head; more.textContent = i.more; t.append(head, ...(i.more ? [more] : []));
      l.append(n, t, tick); li.append(l); return li;
    }));
    tell(); box.className = numbered ? "build" : "buys";
    const top = document.createElement("div"); top.className = "tally"; bar.setAttribute("aria-label", done); top.append(count, bar);
    box.append(top, list); return box;
  }
  /** "4 screws M2 x 6 for the lid" is four of something, its name, and the rest. */
  function shopping(needs: string[]) {
    const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    const items = needs.map((text) => {
      const [, n, rest] = /^(?:(\d+) )?(.*)$/s.exec(text.replace(/^Optional: /, ""))!, cut = rest.search(/[,:] |\. | \(| for /), more = cut < 0 ? "" : upper(rest.slice(cut).replace(/^(?:[,:.] | )/, ""));
      return { text, n, head: upper(cut < 0 ? rest : rest.slice(0, cut)), more: /^Optional: /.test(text) ? `Optional. ${more}`.trim() : more };
    });
    return [checklist("Things you have", items)];
  }
  const sizesIn = (parts: Asset[]) => [...new Set(parts.flatMap((a) => a.size ?? []))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const sized = (parts: Asset[]) => { const names = sizesIn(parts), was = choiceOf(keyOf(parts.find((p) => p.size)!)); return names.includes(was) ? was : names.includes("Apple AirPods Pro 3") ? "Apple AirPods Pro 3" : [...parts].filter((p) => p.size).sort((a, b) => (a.nth ?? 0) - (b.nth ?? 0))[0]?.size ?? names[0]; };
  /** The parts to show in a folder: of those that come in sizes, only the chosen one. */
  const mine = (all: Asset[]) => { const parts = [...all].sort((a, b) => (a.nth ?? 0) - (b.nth ?? 0)); if (sizesIn(parts).length < 2) return parts; const now = sized(parts); return parts.filter((a) => !a.size || a.size === now).sort((a, b) => Number(/^Test ring/.test(b.name)) - Number(/^Test ring/.test(a.name))); };
  /** Stands where a card will be while the list is on its way. */
  const blankCard = () => { const c = document.createElement("div"), line = (w: string) => { const g = document.createElement("div"); g.className = "ghost"; g.style.cssText = `--w:${w};--h:12px`; return g; }, f = document.createElement("div"); c.className = "card blank"; c.ariaHidden = "true"; f.className = "frame"; c.append(f, line("58%"), line("38%")); return c; };
  /** One card for each model or folder, in the order they come. */
  const shelf = (assets: Asset[]) => [...new Set(assets.map((a) => a.set && a.set.id !== inside && a.path !== inside ? folders.get(a.set.id)!.el : cards.get(a.path)!.el))];
  const word = (c: Card) => { c.last.textContent = `${c.asset.size && /^Test ring/.test(c.asset.name) || /to try first$/.test(c.asset.section?.name ?? "") ? "Print this first. " : ""}${c.asset.copies ? `Print ${c.asset.copies}. ` : ""}${o.about(c.asset)}`; };
  async function fill(assets: Asset[]) {
      const now = ++visit;
      all = assets;
      const wanted = new Set(assets.map((a) => a.path));
      for (const [path, c] of cards) if (!wanted.has(path) || assets.find((a) => a.path === path)!.added !== c.asset.added) { drop(c); (c.mesh?.material as THREE.Material | undefined)?.dispose(); cards.delete(path); }
      for (const a of assets) if (!cards.has(a.path)) cards.set(a.path, make(a));
      for (const a of assets) { const c = cards.get(a.path)!; c.asset = a; if (c.mesh && c.worn !== worn(c) + o.color()) draw(c, START); if (!c.name.isConnected || c.name.textContent !== a.name) c.name.textContent = a.name; word(c); }
      for (const c of wholes.values()) if (c.mesh && c.worn !== worn(c) + o.color()) draw(c, START);
      const sets = new Map<string, Asset[]>();
      for (const a of assets) if (a.set) sets.set(a.set.id, [...sets.get(a.set.id) ?? [], a]);
      for (const id of folders.keys()) if (!sets.has(id)) folders.delete(id);
      for (const [id, parts] of sets) {
        let f = folders.get(id); if (!f) folders.set(id, f = makeFolder(id));
        const own = mine(parts), kinds = sizesIn(parts).length, n = own.reduce((s, p) => s + (p.copies ?? 1), 0), done = own.filter((p) => p.last).length; f.parts = parts;
        const whole = parts[0].set!.whole; f.whole = whole ? wholeOf(whole) : undefined;
        if (!f.name.isConnected || f.name.textContent !== parts[0].set!.name) f.name.textContent = parts[0].set!.name;
        f.el.querySelector(".open")!.setAttribute("aria-label", `Open the folder ${parts[0].set!.name}`);
        f.about.replaceChildren(kinds > 1 && parts.every((p) => p.size) ? parts[0].sizes === "Your earbuds" ? `For ${kinds} kinds of earbuds` : `${kinds} sizes to choose from` : `${own.length} ${own.length === 1 ? "file" : "files"}${n > own.length ? `, ${n} parts in all` : ""}`, document.createElement("br"), done ? `${done} of ${own.length} sliced` : "Not sliced yet"); collage(f);
      }
      for (const a of assets) if (a.guide) sets.set(a.path, [a]);
      if (inside && !sets.has(inside)) inside = "";
      // Categories with the newest models first; what came from the person leads.
      const kinds = [...new Set(assets.map((a) => a.category))].sort((a, b) => Number(b === "New models") - Number(a === "New models") || a.localeCompare(b));
      if (kind && !kinds.includes(kind)) kind = "";
      top(kinds, inside ? mine(sets.get(inside)!) : assets);
      const heading = (k: string) => { const h = document.createElement("h2"); h.textContent = k; return h; };
      const own = inside ? mine(sets.get(inside)!) : [], sections = sectionsOf(own);
      grid.replaceChildren(...(sections.length ? sectioned(sections) : inside ? shelf(own) : kind ? shelf(assets.filter((a) => a.category === kind)) : kinds.length < 2 ? shelf(assets) : kinds.flatMap((k) => [heading(k), ...shelf(assets.filter((a) => a.category === k))])), ...(inside ? [] : [slot])); widths();
      // One at a time, newest first, and only while the page is on screen.
      const near = (a: Asset) => inside ? a.set?.id === inside && mine(sets.get(inside)!).includes(a) : !kind || a.category === kind;
      const still = () => now === visit, first = [...assets.filter(near), ...assets.filter((a) => !near(a))], seen = new Set<string>();
      for (const a of first) {
        if (!still()) return;
        const c = cards.get(a.path)!, w = (a.set ?? a.guide)?.whole;
        if (w && !seen.has(w)) { seen.add(w); const f = wholeOf(w); if (!f.mesh && !f.failed) { await load(f); if (f.failed && inside && still()) top(kinds, mine(sets.get(inside)!)); } }
        const shown = !a.set || a.set.id === inside && near(a) || (!w || wholes.get(w)!.failed) && faces(sets.get(a.set.id)!).includes(a);
        if (shown && !c.mesh && c.el.classList.contains("waiting")) await load(c);
      }
  }
  return {
    async show() {
      host.hidden = false;
      if (!all.length) { tabs.hidden = true; grid.replaceChildren(...Array.from({ length: 15 }, blankCard)); widths(); }
      const now = ++visit, assets = await o.list();
      if (now === visit) await fill(assets);
    },
    hide() { visit++; toast.hidden = true; cancelAnimationFrame(turning); host.hidden = true; },
    /** the currency or its rate changed */
    reword() { for (const c of cards.values()) word(c); },
    repaint() { for (const c of [...cards.values(), ...wholes.values()]) if (c.mesh) draw(c, c.mesh.rotation.z); for (const f of folders.values()) collage(f); },
  };
}
