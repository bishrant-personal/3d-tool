// The wait while a machine starts: rings of turning solids, with light running out from the news at their centre.
import { calm } from "./calm.ts";

const TURN = Math.PI * 2, GROW = 1.46, AROUND = 14;
type Point = [number, number, number];
type Solid = { points: Point[]; edges: [number, number][] };
/** Joins the points that are nearest to each other, which gives the edges of any regular solid. */
const solid = (raw: Point[]): Solid => {
  const long = Math.hypot(...raw[0]), points = raw.map((p) => p.map((n) => n / long) as Point), far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const side = Math.min(...points.slice(1).map((p) => far(points[0], p))), edges: [number, number][] = [];
  points.forEach((a, i) => points.forEach((b, k) => { if (k > i && far(a, b) < side * 1.05) edges.push([i, k]); }));
  return { points, edges };
};
const G = (1 + Math.sqrt(5)) / 2;
const SOLIDS = [
  solid([-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z): Point => [x, y, z])))), // cube
  solid([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]), // octahedron
  solid([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]), // tetrahedron
  solid([-1, 1].flatMap((a) => [-G, G].flatMap((b): Point[] => [[0, a, b], [a, b, 0], [b, 0, a]]))), // icosahedron
];

/** Fills `host` until `stop` is called. `say` changes the news, and ends the motion when it is final. */
export function loader(host: HTMLElement, title: string, usually = "") {
  host.innerHTML = `<i class="glow"></i><canvas aria-hidden="true"></canvas><div class="halo"><strong role="status"></strong><span></span></div>`;
  // Drawn by the processor on purpose: this many lines on the graphics card can crash it, and then the 3D view can't start.
  const canvas = host.querySelector("canvas")!, c = canvas.getContext("2d", { willReadFrequently: true })!, words = host.querySelector("strong")!, clock = host.querySelector("span")!, halo = host.querySelector<HTMLElement>(".halo")!;
  const began = Date.now(), from = performance.now(), still = calm();
  let w = 0, h = 0, frame = 0, over = false;
  words.textContent = title;
  const tick = () => { const s = Math.floor((Date.now() - began) / 1000); clock.textContent = `${usually}, ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} so far`; };
  if (usually) tick();
  const timer = usually ? setInterval(tick, 1000) : 0;
  const draw = (now: number) => {
    const t = still || over ? 2.6 : (now - from) / 1000, reach = Math.hypot(w, h) / 2, style = getComputedStyle(host), tint = style.color, crest = style.getPropertyValue("--ink");
    c.clearRect(0, 0, w, h);
    c.lineJoin = c.lineCap = "round";
    // Every ring is the last one, larger: solids appear around the words and grow as they travel out to the corners.
    const flow = t * 0.17, born = Math.floor(flow), first = Math.max(60, Math.min(120, w * 0.3));
    for (let k = 0; k < 24; k++) {
      const r = first * GROW ** (k + flow - born);
      if (r > reach * 1.15) break;
      const id = k - born, way = id % 2 ? 1 : -1, shape = SOLIDS[((id % SOLIDS.length) + SOLIDS.length) % SOLIDS.length];
      const lit = Math.max(0, Math.sin(Math.log(r / first) * 3.4 - t * 1.7)) ** 3, arrive = Math.min(1, Math.max(0, r / first - 1) / 0.75);
      const seen = still || over ? 1 : Math.min(1, Math.max(0, t * 2 - k * 0.25)), fade = arrive * seen * (1 - 0.35 * Math.min(1, r / reach)), size = r * 0.092 * (0.85 + 0.3 * lit) * (0.5 + 0.5 * seen);
      for (let i = 0; i < AROUND; i++) {
        const a = (i + (id % 2 ? 0.5 : 0)) / AROUND * TURN + way * t * 0.035, x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
        if (x < -size || y < -size || x > w + size || y > h + size) continue;
        const u = t * 0.5 * way + i * 0.7, v = t * 0.38 + id + i * 0.35, [su, cu, sv, cv] = [Math.sin(u), Math.cos(u), Math.sin(v), Math.cos(v)];
        const at = shape.points.map(([p, q, s]) => { const px = p * cu + s * su, z = s * cu - p * su; return [x + px * size, y + (q * cv - z * sv) * size, q * sv + z * cv]; });
        // The near edges are brighter than the far ones, which is what makes it read as a solid.
        for (const near of [false, true]) {
          c.beginPath();
          for (const [m, n] of shape.edges) if (at[m][2] + at[n][2] > 0 === near) { c.moveTo(at[m][0], at[m][1]); c.lineTo(at[n][0], at[n][1]); }
          c.strokeStyle = tint; c.lineWidth = (near ? 1.1 : 0.8) + size / 60; c.globalAlpha = fade * (near ? 0.34 + 0.66 * lit : 0.13 + 0.25 * lit); c.stroke();
          if (near && lit > 0.35) { c.strokeStyle = crest; c.globalAlpha = fade * (lit - 0.35) * 0.55; c.stroke(); }
        }
      }
    }
    if (!still && !over) frame = requestAnimationFrame(draw);
  };
  const watch = new ResizeObserver(() => {
    const k = Math.min(devicePixelRatio, 2);
    w = host.clientWidth; h = host.clientHeight;
    canvas.width = w * k; canvas.height = h * k; c.setTransform(k, 0, 0, k, 0, 0);
    if (still || over) draw(0);
  });
  watch.observe(host);
  if (!still) frame = requestAnimationFrame(draw);
  const end = () => { over = true; cancelAnimationFrame(frame); clearInterval(timer); };
  return {
    /** Changes the news and goes on. */
    note(text: string) { words.textContent = text; },
    say(text: string) { end(); host.classList.add("over"); words.textContent = text; clock.remove(); },
    /** Puts something else in the middle, over the same field. `undefined` brings the news back. */
    show(card?: HTMLElement) { halo.hidden = !!card; host.querySelector(".setup")?.remove(); if (card) host.append(card); },
    async stop() {
      if (!still) await host.animate({ opacity: [1, 0] }, { duration: 260, easing: "ease-out", fill: "forwards" }).finished;
      end(); watch.disconnect(); host.remove();
    },
  };
}
