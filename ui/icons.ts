// Every icon in the panel comes from Lucide (https://lucide.dev, ISC licence).
import { createElement, type IconNode, Box, Check, Clock, Coins, Cylinder, Flame, FolderOpen, Info, Layers, LoaderCircle, Maximize, Minimize, Palette, Pause, Play, Plus, Printer, Puzzle, Recycle, RotateCcw, RotateCw, Route, Scissors, Search, SlidersHorizontal, Square, Tag, Thermometer, Trash2, TriangleAlert, Upload, Weight, X } from "lucide";

const ICONS = { alert: TriangleAlert, box: Box, check: Check, clock: Clock, coins: Coins, cylinder: Cylinder, flame: Flame, info: Info, layers: Layers, loader: LoaderCircle, maximize: Maximize, minimize: Minimize, open: FolderOpen, palette: Palette, pause: Pause, play: Play, plus: Plus, printer: Printer, puzzle: Puzzle, recycle: Recycle, reset: RotateCcw, route: Route, scissors: Scissors, search: Search, sliders: SlidersHorizontal, stop: Square, tag: Tag, thermometer: Thermometer, trash: Trash2, turn: RotateCw, upload: Upload, weight: Weight, x: X } satisfies Record<string, IconNode>;
export type IconName = keyof typeof ICONS;

/** Decorative: whatever holds it carries the name. */
export function icon(name: IconName, size = 16): SVGElement {
  const e = createElement(ICONS[name], { width: size, height: size, "stroke-width": 1.75, "aria-hidden": "true" });
  e.classList.add("i", `i-${name}`);
  return e;
}
