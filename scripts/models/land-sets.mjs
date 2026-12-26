// The land blocks that come with the tool. node scripts/models/land-sets.mjs [test] [plates] [spa] [everest] [nyatapola]: these sets, or all, one process each.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { READY } from "./kit.mjs";
import { CREDIT, FITS, kit, LAND, makeLand, stlOf } from "../../src/land.ts";
import { geometry } from "../../src/solid.ts";

const g = await geometry(), k = kit(g), CATEGORY = "Land blocks", G = LAND.ground, S = LAND.square;
const put = (file, m) => { if (m.status() !== "NoError") throw new Error(`${file}: ${m.status()}`); writeFileSync(join(READY, `${file}.stl`), stlOf(m)); const b = m.boundingBox(); console.log(file, b.max.map((x, i) => (x - b.min[i]).toFixed(1)).join(" x "), `${(m.volume() / 1000).toFixed(0)} cm3, ${m.decompose().length} solid(s), ${m.numTri()} triangles`); return `${file}.stl`; };
const leaflet = (id, l) => writeFileSync(join(READY, `${id}.json`), JSON.stringify({ category: CATEGORY, ...l }, null, 2) + "\n");
// Only a picture, so it can be coarser.
const whole = (id, m) => { for (const mm of [0.05, 0.1, 0.15, 0.2, 0.3]) if (m.numTri() > 50_000) m = m.simplify(mm); put(`../whole/${id}`, m); };
const LOCKS = "The clip bends about 1.4 percent when a block goes on and 1.6 to 1.9 percent when it goes into its plate, by calculation. PETG takes that many times, PLA fewer. One clip holds about 20 N in PETG by calculation, four hold a block. Nothing has been printed yet, so print the lock test first and use the fit it tells you.";
const SOURCES = ["https://www.printables.com/model/417152-gridfinity-specification", "https://all3dp.com/2/dragonlock-3d-print-simply-explained/", "https://www.printablescenery.com/2025/07/21/creating-magnetic-dungeon-tiles-with-openlock/", "https://fab.cba.mit.edu/classes/S62.12/people/vernelle.noel/Plastic_Snap_fit_design.pdf", "https://terrapinworks.umd.edu/sites/terrapinworks.umd.edu/files/P1P%20vs%20MK3%20Report%202023.pdf"];
const need = (c, r) => `Land plates: ${c * r} plates of 150 mm, ${2 * ((c - 1) * r + (r - 1) * c)} keys and ${4 * c * r} studs`;
const GROW = "To add more later, lift the blocks at the edge, put the next plate against it, press two keys in and set the blocks back.";
const lay = (s, list) => g.Manifold.union(list.map((b) => b.m.translate([(b.col - (s.squares[0] - 1) / 2) * S, (b.row - (s.squares[1] - 1) / 2) * S, 0])));

const SETS = {
  test() {
    const { strip, block } = k.trial(), [tight, normal, loose] = FITS;
    leaflet("land-lock-test", {
      name: "Land lock test", about: "One small print that tells which fit your printer needs for the land plates. Three places for each lock: tight, normal and loose.",
      parts: [{ file: put("land-lock-test-strip", strip), name: "Test strip", copies: 2 }, { file: put("land-lock-test-block", block), name: "Small block", copies: 1 }, { file: put("land-lock-test-key", k.key()), name: "Key", copies: 1 }, { file: put("land-lock-test-stud", k.stud()), name: "Stud", copies: 1 }],
      material: "PETG", settings: { wall_loops: "4", sparse_infill_density: "20%" }, supports: false, needs: ["The same printer, filament and settings as for the plates"],
      assembly: ["Print everything in one go, the stud lying flat. Let it cool.", "Lay the two strips side by side, both with their pits facing you the same way.", "Key: press it into the places marked with one pit, then two, then three. Right is the first one it goes into with a firm thumb, until it lies just below the top.", "Stud: push it up from below into the same three places until it stays by itself, then press the small block on. Right is the first one where the block goes on with a click, sits flat and doesn't rattle.", "Take the looser of the two answers."],
      limits: `One pit is ${tight} mm of room on each side, two pits ${normal} mm, three pits ${loose} mm. Two pits: use the Land plates as they are. One or three pits: ask for land plates with a fit of ${tight} or ${loose} (make_land with only the fit and the size of the square). Keys, studs and blocks stay the same with every fit. If even three pits are too tight, the printer pushes out too much plastic: calibrate its flow first. Not printed yet.`, sources: SOURCES,
    });
    const loose3 = (m) => m.scale([0.95, 0.95, 1]);
    whole("land-lock-test", g.Manifold.union([strip.translate([0, -20, 0]), strip.translate([0, 20, 0]), loose3(k.key()).rotate([0, 0, 90]).translate([0, 0, 2]), loose3(k.standing()).translate([26, 20, 0]), block.translate([-26, 20, LAND.plate])]));
  },
  plates() {
    const P = k.plate(), key = k.key(), stud = k.standing(), plain = (s) => k.locked(k.ground(s, () => G, 10), s), at = [-1, 1].flatMap((x) => [-1, 1].map((y) => [x * S / 2, y * S / 2, 0]));
    const size = (s) => ({ size: `${s} mm` }), end = (s) => s === S ? "" : `-${s}`;
    leaflet("land-plates", {
      name: "Land plates", about: "Open plates that lock to each other on every side and hold land blocks from below. Lay as many as you like, whenever you like.", sizes: "Plate",
      parts: [
        ...[S, 100, 200, 250].flatMap((s) => [{ file: put(`land-plates-plate${end(s)}`, k.plate(s)), name: `Plate, ${s} mm`, copies: 4, ...size(s) }, { file: put(`land-plates-plain${end(s)}`, plain(s)), name: "Plain block for your own scene", copies: 1, ...size(s) }]),
        { file: put("land-plates-key", key), name: "Key, joins two plates", copies: 8 }, { file: put("land-plates-stud", k.stud()), name: "Stud, holds a block", copies: 16 }, { file: put("land-plates-cap", k.cap()), name: "Edge cap, if you like", copies: 24 },
      ],
      material: "PETG", settings: { wall_loops: "4", sparse_infill_density: "20%" }, supports: false,
      needs: ["A bed at least 10 mm larger than the plate. 250 mm does not fit a bed of 256 mm"],
      assembly: ["Print the lock test first, with the printer and filament you will use for the plates. Lay the two strips side by side and try the key, then the stud with the test block, in the places marked with one, two and three pits. Take the first that goes in firmly. Two pits: these plates fit. One or three pits: ask for plates with a fit of 0.1 or 0.22.", "Print the studs lying flat, the way the file lies, so their legs bend along the layers.", "Push four studs up through each plate from below, in the corner places, until they stay by themselves.", "Put two plates side by side on a table and press two keys down into the places that meet, with the smooth edge first.", "Press a block down until it clicks. It covers the keys, so the plates can't come apart.", "To take a block off, lift it at one edge.", GROW, "To part two plates, take the blocks off and lift the keys with a small screwdriver at the slot."],
      limits: `All locks sit 50 mm apart and every side is the same, so blocks can be turned or can bridge two plates, and plates of different sizes join. Two plates of 100 mm are as long as one of 200 mm. Print all plates of one landscape in the same filament: PLA and PETG shrink by different amounts, and 10 plates in a row can differ by 1 to 2 mm. Plates, keys and studs from files of 26 December 2026 or earlier do not fit these, blocks do. ${LOCKS} Lay the plates on something flat.`, sources: SOURCES,
    });
    // One block is on, so that one sees what the plates are for. The locks are a little smaller here: they are squeezed in real life, and would melt into one shape.
    const loose = (m) => m.scale([0.95, 0.95, 1]);
    whole("land-plates", g.Manifold.union([...at.map((p) => P.translate(p)), plain(S).translate([-S / 2, S / 2, LAND.plate]), ...at.flatMap((p) => [-50, 50].flatMap((x) => [-50, 50].map((y) => loose(stud).translate([p[0] + x, p[1] + y, 0])))), ...[-125, -25, 25, 125].flatMap((y) => [loose(key).translate([0, y, 2]), loose(key).rotate([0, 0, 90]).translate([y, 0, 2])])]));
  },
  async spa() {
    const s = await makeLand({ circuit: "spa", trees: true }), [c, r] = s.squares; console.log("track", s.track, "scale", s.scale);
    leaflet("land-spa", {
      name: "Spa-Francorchamps", about: `The Formula One circuit in the Ardennes with its real hills, on ${c * r} squares.`,
      parts: s.blocks.flatMap((b) => [{ file: put(`land-spa-${b.number}`, b.land), name: `Square ${b.number}`, copies: 1 }, ...(b.road ? [{ file: put(`land-spa-road-${b.number}`, b.road), name: `Road for square ${b.number} (black)`, copies: 1 }] : [])]),
      material: "PLA", settings: { sparse_infill_density: "8%", wall_loops: "2", layer_height: "0.2" }, supports: false, needs: [need(c, r), "Black filament for the road", "A drop of glue at the ends of each road piece"],
      assembly: ["Every block has its number underneath. Number 1 is the north-west corner, and they go on as one reads.", "Print the road pieces flat in black.", "Join the plates, press the blocks on, then bend each road piece into its groove, starting at an end.", GROW],
      limits: `Scale 1 to ${s.scale.toLocaleString("en")}, ${c * S} x ${r * S} mm together, heights ${s.steeper === 1 ? "true to scale" : `${s.steeper} times steeper`}. The track is ${s.track.length.toLocaleString("en")} m round against 7,004 m in real life, and rises ${s.track.rise} m against 102 m. The hills stand on contour steps of 1.2 mm. The trees are placed for looks, not from a map. The road is about twice as wide as in real life so that it can be printed, and very tight corners are rounder. The outer edges come down to the common height so other sets join. Checked on the computer, not printed. Not made or approved by Formula One or the circuit.`,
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
      assembly: ["Every block has its number underneath. Number 1 is the north-west corner, and they go on as one reads.", "For rock and snow, change filament at 10.6 mm, 26 mm and 46 mm.", "Join the plates, then press the blocks on.", GROW],
      limits: `Scale 1 to ${s.scale.toLocaleString("en")}, 24 km across, heights ${s.steeper === 1 ? "true to scale" : `drawn ${s.steeper} times steeper`}. The heights are measured about every 30 m, which cuts sharp tops off by 50 to 100 m, so Everest, Lhotse, Nuptse and four more summits are raised to their published heights. Everest reads ${s.highest.toLocaleString("en")} m. Layers of 0.12 mm instead of 0.2 show finer slopes and take about 1.4 times as long. The outer 17 mm come down to the common height so other sets join. Checked on the computer, not printed.`,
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
      limits: "Scale 1 to 250, 133 mm from the square to the tip for 33.2 m in real life. Widths, heights and roof slopes follow a laser-scanned section of the temple and are within about 3 percent of it. The undersides of the roofs are flat so they print without supports, and posts, struts and the pinnacle are thicker than in real life. The guardians are 8 to 9 mm tall and simple: wrestlers, elephants, lions, griffins and goddesses, from the bottom up. Handle the pinnacle with care. Checked on the computer, not printed.",
      sources: ["https://isprs-annals.copernicus.org/articles/IV-2-W2/243/2017/", "https://www.bhaktapur.com/discover/nyatapola/", "https://en.wikipedia.org/wiki/Nyatapola_Temple"],
    });
    whole("land-nyatapola", g.Manifold.union(P.map(([, , m, z]) => m.translate([0, 0, z]))));
  },
};
const [first, ...more] = process.argv.slice(2);
if (!first || more.length) { for (const s of first ? [first, ...more] : Object.keys(SETS)) if (spawnSync(process.execPath, [fileURLToPath(import.meta.url), s], { stdio: "inherit" }).status) process.exitCode = 1; }
else await SETS[first]();
