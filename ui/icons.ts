// Every icon in the panel comes from Lucide (https://lucide.dev, ISC licence).
import { createElement, type IconNode, Box, Check, ChevronDown, ChevronLeft, ChevronRight, Focus, Clock, Coins, Copy, Crosshair, Cylinder, Download, Droplet, Fence, Flame, FolderOpen, House, Info, Layers, LayoutGrid, LoaderCircle, Maximize, Minimize, Minus, Move, Palette, Pause, Pencil, Play, Plus, Printer, Puzzle, Recycle, RotateCcw, Rotate3d, RotateCw, Route, Scaling, Scissors, Search, SlidersHorizontal, Square, SquareSquare, SwatchBook, Tag, Thermometer, Trash2, TriangleAlert, Undo2, Upload, WandSparkles, Weight, Wifi, X } from "lucide";

const ICONS = { alert: TriangleAlert, box: Box, brim: SquareSquare, check: Check, clock: Clock, coins: Coins, copy: Copy, cylinder: Cylinder, down: ChevronDown, next: ChevronRight, fit: Focus, prev: ChevronLeft, download: Download, drop: Droplet, flame: Flame, grid: LayoutGrid, home: House, info: Info, layers: Layers, loader: LoaderCircle, maximize: Maximize, minimize: Minimize, minus: Minus, move: Move, open: FolderOpen, palette: Palette, pause: Pause, pencil: Pencil, play: Play, plus: Plus, printer: Printer, puzzle: Puzzle, recycle: Recycle, reset: RotateCcw, rotate: Rotate3d, route: Route, scale: Scaling, scissors: Scissors, search: Search, sliders: SlidersHorizontal, stop: Square, support: Fence, swatches: SwatchBook, tag: Tag, target: Crosshair, thermometer: Thermometer, trash: Trash2, turn: RotateCw, undo: Undo2, upload: Upload, wand: WandSparkles, weight: Weight, wifi: Wifi, x: X } satisfies Record<string, IconNode>;
export type IconName = keyof typeof ICONS;

/** Decorative: whatever holds it carries the name. */
export function icon(name: IconName, size = 16): SVGElement {
  const e = createElement(ICONS[name], { width: size, height: size, "stroke-width": 1.75, "aria-hidden": "true" });
  e.classList.add("i", `i-${name}`);
  return e;
}
