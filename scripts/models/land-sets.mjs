// The land blocks that come with the tool. node scripts/models/land-sets.mjs [plates] [sizes] [test] [spa] [everest] [nyatapola]: these sets, or all, one process each.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { READY } from "./kit.mjs";
import { CREDIT, kit, LAND, makeLand, stlOf } from "../../src/land.ts";
import { geometry } from "../../src/solid.ts";

const g = await geometry(), k = kit(g), CATEGORY = "Land blocks", G = LAND.ground, S = LAND.square;
const put = (file, m) => { if (m.status() !== "NoError") throw new Error(`${file}: ${m.status()}`); writeFileSync(join(READY, `${file}.stl`), stlOf(m)); const b = m.boundingBox(); console.log(file, b.max.map((x, i) => (x - b.min[i]).toFixed(1)).join(" x "), `${(m.volume() / 1000).toFixed(0)} cm3, ${m.decompose().length} solid(s), ${m.numTri()} triangles`); return `${file}.stl`; };
const leaflet = (id, l) => writeFileSync(join(READY, `${id}.json`), JSON.stringify({ category: CATEGORY, ...l }, null, 2) + "\n");
// Only a picture, so it can be coarser.
const whole = (id, m) => { for (const mm of [0.05, 0.1, 0.15, 0.2, 0.3]) if (m.numTri() > 50_000) m = m.simplify(mm); put(`../whole/${id}`, m); };
const LOCKS = "The clip bends about 1.2 percent when a block goes on and 1.6 percent when it goes into its plate, by calculation. PETG takes that many times, PLA fewer. One clip holds about 23 N in PETG by calculation, four hold a block. Fit was checked on the computer, not in real life, so print the lock test first.";
const SOURCES = ["https://www.printables.com/model/417152-gridfinity-specification", "https://all3dp.com/2/dragonlock-3d-print-simply-explained/", "https://www.printablescenery.com/2025/07/21/creating-magnetic-dungeon-tiles-with-openlock/"];
const need = (c, r) => `Land plates: ${c * r} plates of 150 mm, ${2 * ((c - 1) * r + (r - 1) * c)} keys and ${4 * c * r} studs`;
const GROW = "To add more later, lift the blocks at the edge, put the next plate against it, press two keys in and set the blocks back.";
const lay = (s, list) => g.Manifold.union(list.map((b) => b.m.translate([(b.col - (s.squares[0] - 1) / 2) * S, (b.row - (s.squares[1] - 1) / 2) * S, 0])));

const SETS = {
  plates() {
    const P = k.plate(), key = k.key(), stud = k.standing(), at = [-1, 1].flatMap((x) => [-1, 1].map((y) => [x * S / 2, y * S / 2, 0]));
    leaflet("land-plates", {
      name: "Land plates", about: "Plates that lock to each other on every side, and hold land blocks from below. Lay as many as you like, whenever you like.",
      parts: [
        { file: put("land-plates-plate", P), name: "Plate, 150 mm", copies: 4 }, { file: put("land-plates-key", key), name: "Key, joins two plates", copies: 8 }, { file: put("land-plates-stud", k.stud()), name: "Stud, holds a block", copies: 16 },
        { file: put("land-plates-plain", k.locked(k.ground(S, () => G, 10))), name: "Plain block for your own scene", copies: 1 }, { file: put("land-plates-cap", k.cap()), name: "Edge cap, if you like", copies: 24 },
      ],
      material: "PETG", settings: { wall_loops: "4", sparse_infill_density: "20%" }, supports: false,
      needs: ["A bed of 180 x 180 mm or more. Other plate sizes are in Land plates, other sizes"],
      assembly: ["Print the studs lying flat, the way the file lies, so their legs bend along the layers.", "Push four studs up through each plate from below, in the corner places, until they click.", "Put two plates side by side on a table and press two keys into the places that meet.", "Press a block down until it clicks. It covers the keys, so the plates can't come apart.", "To take a block off, lift it at one edge.", GROW, "To part two plates, take the blocks off and lift the keys with a small screwdriver at the slot."],
      limits: `All locks sit 50 mm apart and every side is the same, so blocks can be turned or can bridge two plates. ${LOCKS} Lay the plates on something flat.`, sources: SOURCES,
    });
    whole("land-plates", g.Manifold.union([...at.map((p) => P.translate(p)), ...at.flatMap((p) => [-50, 50].flatMap((x) => [-50, 50].map((y) => stud.translate([p[0] + x, p[1] + y, 0])))), ...[-125, -25, 25, 125].flatMap((y) => [key.translate([0, y, 2]), key.rotate([0, 0, 90]).translate([y, 0, 2])])]));
  },
  sizes() {
    leaflet("land-plates-sizes", {
      name: "Land plates, other sizes", about: "The same plates for small and large printers. They lock to the 150 mm plates too.", sizes: "Plate",
      parts: [100, 200, 250].flatMap((s) => [{ file: put(`land-plates-sizes-${s}`, k.plate(s)), name: `Plate, ${s} mm`, copies: 1, size: `${s} mm` }, { file: put(`land-plates-sizes-plain-${s}`, k.locked(k.ground(s, () => G, 10), s)), name: `Plain block, ${s} mm`, copies: 1, size: `${s} mm` }]),
      material: "PETG", settings: { wall_loops: "4", sparse_infill_density: "20%" }, supports: false, needs: ["Keys and studs from Land plates", "A bed at least 10 mm larger than the plate"],
      assembly: ["Choose the size that fits your bed.", "Join them like the 150 mm plates, with two keys on each side.", "Lay plates so that the places for the keys meet. Two plates of 100 mm are as long as one of 200 mm."], limits: LOCKS, sources: SOURCES,
    });
  },
  test() {
    const t = k.trial();
    leaflet("land-lock-test", {
      name: "Land lock test", about: "Two small plates, a small block, a key and a stud. Print this before a whole set to see if the locks fit on your printer.",
      parts: [{ file: put("land-lock-test-plate", t.plate), name: "Small plate", copies: 2 }, { file: put("land-lock-test-block", t.block), name: "Small block", copies: 1 }, { file: put("land-lock-test-key", k.key()), name: "Key", copies: 1 }, { file: put("land-lock-test-stud", k.stud()), name: "Stud", copies: 1 }],
      material: "PETG", settings: { wall_loops: "4", sparse_infill_density: "20%" }, supports: false,
      assembly: ["Use the same filament and settings as for the set.", "Push the stud up through one plate from below until it clicks.", "Join the two plates with the key. It should go in by hand.", "Press the block on. It should click, hold when you lift it, and come off when you pull one edge."],
      limits: "If a lock is too tight, ask for the set again with a fit of 0.18 instead of 0.12, or set the XY contour compensation of your printer. " + LOCKS, sources: SOURCES,
    });
    whole("land-lock-test", g.Manifold.union([t.plate.translate([-25, 0, 0]), t.plate.translate([25, 0, 0]), k.key().translate([0, 0, 2]), k.standing().translate([-25, 0, 0]), t.block.translate([-25, 0, 30])]));
  },
  async spa() {
    const s = await makeLand({ circuit: "spa" }), [c, r] = s.squares;
    leaflet("land-spa", {
      name: "Spa-Francorchamps", about: `The Formula One circuit in the Ardennes with its real hills, on ${c * r} squares.`,
      parts: s.blocks.flatMap((b) => [{ file: put(`land-spa-${b.number}`, b.land), name: `Square ${b.number}`, copies: 1 }, ...(b.road ? [{ file: put(`land-spa-road-${b.number}`, b.road), name: `Road for square ${b.number} (black)`, copies: 1 }] : [])]),
      material: "PLA", settings: { sparse_infill_density: "8%", wall_loops: "2", layer_height: "0.2" }, supports: false, needs: [need(c, r), "Black filament for the road", "A drop of glue at the ends of each road piece"],
      assembly: ["Every block has its number underneath. Number 1 is the north-west corner, and they go on as one reads.", "Print the road pieces flat in black.", "Join the plates, press the blocks on, then bend each road piece into its groove, starting at an end.", GROW],
      limits: `Scale 1 to ${s.scale.toLocaleString("en")}, ${c * S} x ${r * S} mm together, heights ${s.steeper === 1 ? "true to scale" : `${s.steeper} times steeper`}. The hills stand on contour steps of 1.2 mm. The road is about twice as wide as in real life so that it can be printed, and very tight corners are rounder. The outer edges come down to the common height so other sets join. Checked on the computer, not printed. Not made or approved by Formula One or the circuit.`,
      sources: [CREDIT.circuits, CREDIT.heights],
    });
    whole("land-spa", lay(s, s.blocks.flatMap((b) => [{ ...b, m: b.land }, ...(b.laid ? [{ ...b, m: b.laid.translate([0, 0, 1.6]) }] : [])])));
  },
  async everest() {
    const s = await makeLand({ land: { lat: 27.955, lon: 86.94, km: 24 } }), [c, r] = s.squares;
    leaflet("land-everest", {
      name: "Everest range", about: "Everest, Lhotse, Nuptse and the glaciers round them, from real heights, on four squares.",
      parts: s.blocks.map((b) => ({ file: put(`land-everest-${b.number}`, b.land), name: `Square ${b.number}`, copies: 1 })),
      material: "PLA", settings: { sparse_infill_density: "8%", wall_loops: "2", layer_height: "0.2" }, supports: false, needs: [need(c, r)],
      assembly: ["Every block has its number underneath. Number 1 is the north-west corner, and they go on as one reads.", "For snow, change to white filament from 40 mm up.", "Join the plates, then press the blocks on.", GROW],
      limits: `Scale 1 to ${s.scale.toLocaleString("en")}, 24 km across, heights ${s.steeper === 1 ? "true to scale" : `drawn ${s.steeper} times steeper`}. The heights are measured about every 30 m, so sharp tops are rounder and the highest point reads ${s.highest.toLocaleString("en")} m instead of 8,849 m. The outer 26 mm come down to the common height so other sets join. Checked on the computer, not printed.`,
      sources: [CREDIT.heights],
    });
    whole("land-everest", lay(s, s.blocks.map((b) => ({ ...b, m: b.land }))));
  },
  async nyatapola() {
    const { parts } = await import("./nyatapola.mjs"), P = parts();
    leaflet("land-nyatapola", {
      name: "Nyatapola temple", about: "The five-roofed temple of Bhaktapur on its five steps, with the guardians along the stairs. One square.",
      parts: P.map(([f, name, m]) => ({ file: put(`land-nyatapola-${f}`, m), name, copies: 1 })),
      material: "PLA", settings: { sparse_infill_density: "10%", wall_loops: "2", layer_height: "0.16" }, supports: false, needs: [need(1, 1).replace("1 plates", "1 plate").replace("0 keys", "no keys"), "Brick or sand colour for the square, dark red or brown for the storeys"],
      assembly: ["Press the square onto its plate.", "Set the hall on the peg at the top of the stairs.", "Stack the roofs from the largest to the smallest. Each has a peg and a place for the next.", "Leave the storeys loose to look inside, or fix them with a drop of glue."],
      limits: "Drawn from pictures and descriptions, not from a survey, so the proportions are close and not exact. The guardians are 8 mm tall and simple: wrestlers, elephants, lions, griffins and goddesses, from the bottom up. The pinnacle is thin, so handle it with care. Checked on the computer, not printed.",
      sources: ["https://en.wikipedia.org/wiki/Nyatapola_Temple"],
    });
    whole("land-nyatapola", g.Manifold.union(P.map(([, , m, z]) => m.translate([0, 0, z]))));
  },
};
const [first, ...more] = process.argv.slice(2);
if (!first || more.length) { for (const s of first ? [first, ...more] : Object.keys(SETS)) if (spawnSync(process.execPath, [fileURLToPath(import.meta.url), s], { stdio: "inherit" }).status) process.exitCode = 1; }
else await SETS[first]();
