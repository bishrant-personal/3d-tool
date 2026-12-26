/** Little solids for the buttons over the plate, all drawn from the same corner. */
export type Solid = "3d" | "top" | "front" | "side" | "model" | "inside" | "paths" | "pieces" | "filaments" | "waiting" | "together" | "apart";

/** A box seen from a corner: its top, its front (left) and its side (right). */
const box = (x: number, y: number, w: number, h: number, lit: string[] = ["a", "b", "c"]) => {
  const d = w / 2, face = (points: number[][], shade: string) => `<polygon class="${shade}" points="${points.map((p) => p.join(",")).join(" ")}"/>`;
  return face([[x, y - d], [x + w, y], [x, y + d], [x - w, y]], lit[0]) + face([[x - w, y], [x, y + d], [x, y + d + h], [x - w, y + h]], lit[1]) + face([[x + w, y], [x, y + d], [x, y + d + h], [x + w, y + h]], lit[2]);
};
const cube = (...lit: string[]) => box(12, 7.5, 8.6, 9, lit);
const DRAWN: Record<Solid, string> = {
  "3d": cube("a", "b", "c"), top: cube("lit", "off", "off"), front: cube("off", "lit", "off"), side: cube("off", "off", "lit"),
  model: `${box(12, 12.5, 9, 4.6)}<path class="b" d="M8 5.6v6.4a4 2 0 0 0 4 2z"/><path class="c" d="M16 5.6v6.4a4 2 0 0 1-4 2V5.6z"/><ellipse class="a" cx="12" cy="5.6" rx="4" ry="2"/>`,
  inside: `${box(12, 9.5, 9, 7)}<path class="wire" d="M7.5 7.25l9 4.5M10.5 5.75l6 3M7.5 11.75l9-4.5M5.5 9l5-2.5M13.5 13l5-2.5"/>`,
  paths: [16, 11.6, 7.2].map((y) => box(12, y, 8.6, 1.9)).join(""),
  pieces: box(7, 9.5, 5, 6) + box(17, 9.5, 5, 6),
  together: box(12, 13, 8.6, 4) + box(12, 7, 5, 4.4),
  apart: box(12, 15.2, 8.6, 2.6) + box(12, 4, 5, 3.4) + `<path class="wire" d="M12 10.6v2.4"/>`,
  filaments: box(12, 12, 8.6, 4.6, ["off", "off", "off"]) + box(12, 7, 8.6, 4.4),
  waiting: `<path class="wire" d="M12 3.2 20.6 7.5v9L12 20.8 3.4 16.5v-9zM3.4 7.5 12 11.8l8.6-4.3M12 11.8v9"/>`,
};
export function solid(kind: Solid, size = 24): Element {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", String(size)); s.setAttribute("height", String(size)); s.setAttribute("aria-hidden", "true");
  s.classList.add("i", "solid"); s.innerHTML = DRAWN[kind];
  return s;
}
