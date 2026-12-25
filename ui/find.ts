/** A dropdown with a long list opens as one that can be searched. The select itself stays, and keeps the value. */
import { icon } from "./icons.ts";

const LONG = 7;
const plain = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const words = (q: string) => plain(q).split(/\s+/).filter(Boolean);
export const matches = (text: string, q: string) => { const t = plain(text); return words(q).every((w) => t.includes(w)); };

/** The text, with the parts that were searched for marked. */
export function marked(text: string, q: string): Node[] {
  // Letter by letter, so an accent that is taken off doesn't move the marks.
  const letters = [...text], bare = letters.map(plain), at: number[] = [], on = letters.map(() => false);
  bare.forEach((b, i) => { for (let k = 0; k < b.length; k++) at.push(i); });
  const t = bare.join("");
  for (const w of words(q)) for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) for (let k = i; k < i + w.length; k++) on[at[k]] = true;
  const out: Node[] = [];
  for (let i = 0; i < letters.length;) { let j = i; while (j < letters.length && on[j] === on[i]) j++; const part = letters.slice(i, j).join(""); if (on[i]) { const m = document.createElement("mark"); m.textContent = part; out.push(m); } else out.push(document.createTextNode(part)); i = j; }
  return out;
}

let open: { select: HTMLSelectElement; box: HTMLElement; close: (back?: boolean) => void } | undefined;

function show(select: HTMLSelectElement, typed = "") {
  open?.close();
  const box = document.createElement("div"), find = document.createElement("div"), input = document.createElement("input"), list = document.createElement("div");
  box.className = "picker"; box.setAttribute("popover", "manual");
  find.className = "find"; list.className = "options"; list.id = "picker-options"; list.setAttribute("role", "listbox");
  const name = select.getAttribute("aria-label") ?? select.labels?.[0]?.querySelector("span")?.textContent ?? select.labels?.[0]?.textContent ?? "options";
  Object.assign(input, { type: "text", value: typed, placeholder: "Search", autocomplete: "off", spellcheck: false });
  for (const [k, v] of Object.entries({ role: "combobox", "aria-expanded": "true", "aria-autocomplete": "list", "aria-controls": list.id, "aria-label": `Search ${name}` })) input.setAttribute(k, v);
  list.setAttribute("aria-label", name);
  find.append(icon("search"), input); box.append(find, list);
  let rows: HTMLElement[] = [], at = -1;
  const go = (i: number, scroll = true) => {
    rows[at]?.classList.remove("at"); at = i; const r = rows[at];
    if (r) { r.classList.add("at"); input.setAttribute("aria-activedescendant", r.id); if (scroll) r.scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
  };
  const pick = (o: HTMLOptionElement) => {
    close(); if (o.selected) return;
    select.value = o.value;
    select.dispatchEvent(new Event("input", { bubbles: true })); select.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const fill = () => {
    const q = input.value; rows = []; at = -1;
    const one = (o: HTMLOptionElement, group = "") => {
      if (!matches(`${group} ${o.text}`, q)) return;
      const r = document.createElement("div"), label = document.createElement("span"), i = rows.length;
      r.className = "opt"; r.id = `picker-${i}`; r.setAttribute("role", "option"); r.setAttribute("aria-selected", String(o.selected));
      if (o.disabled) r.setAttribute("aria-disabled", "true");
      label.className = "name"; label.append(...marked(o.text, q));
      const dot = o.querySelector(".dot"); if (dot) r.append(dot.cloneNode());
      r.append(label); if (o.selected) r.append(icon("check"));
      r.onclick = () => { if (!o.disabled) pick(o); };
      r.onpointermove = () => { if (at !== i) go(i, false); };
      rows.push(r); return r;
    };
    const all: Node[] = [];
    for (const x of select.children) {
      if (x instanceof HTMLOptionElement) { const r = one(x); if (r) all.push(r); }
      else if (x instanceof HTMLOptGroupElement) {
        const inside = [...x.querySelectorAll("option")].map((o) => one(o, x.label)).filter((r) => !!r);
        if (inside.length) { const g = document.createElement("div"), h = document.createElement("div"); g.setAttribute("role", "group"); g.setAttribute("aria-label", x.label); h.className = "kind"; h.append(...marked(x.label, q)); g.append(h, ...inside); all.push(g); }
      }
    }
    if (!all.length) { const none = document.createElement("p"); none.className = "note"; none.setAttribute("role", "status"); none.textContent = "Nothing by that name."; all.push(none); }
    list.replaceChildren(...all); list.scrollTop = 0;
    place(); // its height decides what is in sight
    const now = rows.findIndex((r) => r.ariaSelected === "true"); go(q ? rows.length ? 0 : -1 : Math.max(0, now));
  };
  /** Under the dropdown, or over it where there is more room. */
  const place = () => {
    if (!select.isConnected) return close();
    const r = select.getBoundingClientRect(), H = innerHeight, W = document.documentElement.clientWidth, under = H - r.bottom - 12, over = r.top - 12, up = under < 260 && over > under;
    const width = Math.min(Math.max(r.width, 240), W - 16);
    box.style.width = `${width}px`; box.style.left = `${Math.max(8, Math.min(r.left, W - width - 8))}px`;
    box.style.maxHeight = `${Math.min(390, Math.max(140, up ? over : under))}px`;
    box.style.top = up ? "auto" : `${r.bottom + 5}px`; box.style.bottom = up ? `${H - r.top + 5}px` : "auto";
  };
  const away = (e: Event) => { const t = e.target as Node; if (!box.contains(t) && !(e.type === "pointerdown" && select.contains(t))) close(false); };
  const moved = (e: Event) => { if (!box.contains(e.target as Node)) place(); };
  const close = (back = true) => {
    if (open?.box !== box) return; open = undefined;
    document.removeEventListener("pointerdown", away, true); document.removeEventListener("scroll", moved, true); removeEventListener("resize", place); removeEventListener("blur", gone);
    select.classList.remove("searching"); box.remove(); if (back && select.isConnected) select.focus({ preventScroll: true });
  };
  const gone = () => close(false);
  input.oninput = fill;
  input.onkeydown = (e) => {
    const n = rows.length, to: Record<string, number> = { ArrowDown: (at + 1) % n, ArrowUp: (at - 1 + n) % n, PageDown: Math.min(n - 1, at + 8), PageUp: Math.max(0, at - 8) };
    if (e.key in to && n) go(to[e.key]);
    else if (e.key === "Enter") rows[at]?.click();
    else if (e.key === "Escape" || e.key === "Tab") { close(); if (e.key === "Tab") return; }
    else return e.stopPropagation();
    e.preventDefault(); e.stopPropagation();
  };
  // A dialog makes everything outside it unreachable, so the list goes inside.
  (select.closest("dialog") ?? document.body).append(box);
  open = { select, box, close };
  select.classList.add("searching"); box.showPopover(); fill();
  document.addEventListener("pointerdown", away, true); document.addEventListener("scroll", moved, true); addEventListener("resize", place); addEventListener("blur", gone);
  input.focus({ preventScroll: true });
}

/** Takes over the opening of every long dropdown on the page, now and later. */
export function searchable() {
  const long = (e: Event) => { const s = (e.target as Element).closest?.("select"); return s && !s.disabled && s.options.length > LONG ? s : undefined; };
  document.addEventListener("mousedown", (e) => { const s = long(e); if (!s || e.button) return; e.preventDefault(); if (open?.select === s) open.close(); else show(s); }, true);
  document.addEventListener("keydown", (e) => {
    const s = long(e); if (!s || e.ctrlKey || e.metaKey) return;
    const letter = e.key.length === 1 && e.key !== " ";
    if (!letter && !["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key) || letter && e.altKey) return;
    e.preventDefault(); e.stopPropagation(); show(s, letter ? e.key : "");
  }, true);
}
