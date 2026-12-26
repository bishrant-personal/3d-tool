# Play: dropping, loading, tipping and moving a model

The Play tab tests the selected object as it stands on the plate, with its scale, filament, walls and infill. It is an estimate to compare choices with, not a safety test.

| File | What it does |
|---|---|
| `src/matter.ts` | Numbers for each plastic |
| `src/play.ts` | Mesh to cubes, the stress solver, weight and balance, falling |
| `src/trials.ts` | Drop, load and tip, cracks, advice |
| `src/shards.ts` | Cuts the real surface along a crack and closes both sides |
| `src/pile.ts` | Pieces that fall on each other and on the floor |
| `src/fall.ts` | The whole fall and the heap, worked out before the picture starts |
| `src/moves.ts` | Gears, joints, screws, lids |
| `src/bar.ts`, `src/bars.ts` | Your own test bar, and where its weights are kept |
| `src/play-worker.ts`, `ui/bench.ts` | Runs a test in a worker, or in slices of 8 ms on the page where a worker isn't allowed |
| `ui/stage.ts`, `ui/play.ts` | The picture and the tab |

One package was added: [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) (MIT) keeps the triangles in a tree, so that pieces can meet on their real surface. [Rapier](https://rapier.rs) weighs about 2 MB as WebAssembly and does not break things. [Voxelyze](https://github.com/jonhiller/Voxelyze) has the right idea, a lattice of cubes, but is C++ under the LGPL. No small browser library was found, so the solver is our own.

## How it works

**Cubes.** The part becomes about 7,000 cubes, sampled two or three times finer. Points closer to a side than the walls are solid, as are the top and bottom layers and spots of infill under 15 mm², which slicers fill. The rest has the infill's share of weight, and its stiffness is that share to the power 1.5, a middle value between 1 for walls in line with the load and 2 for open foams. Shells that overlap count as one solid, as in the slicer.

**Load.** Finite elements with 8-node cubes and Wilson's extra bending shapes, so a wall one cube thick still bends as it should. Plastic is softer and weaker between layers than along them. The foot is held, 1 N is applied, and the answer is scaled, because everything is linear. Something slender bows out sideways first, and that load is looked for too (Euler).

**Breaking.** A place breaks when one of these reaches its limit: the strongest pull, pull and sliding between layers, or pressing that crushes. A data sheet has two strengths, and bent plastic takes more than pulled plastic. So the limit lies between them, by how evenly the pull is spread through the wall. Stress is averaged over 4.6 mm, the critical length [measured for printed PLA](https://eprints.whiterose.ac.uk/123322/1/3D%20Printed%20PLA_TCD.pdf), or a sharp corner would always break at once. The crack runs straight through the weakest place across the pull. The rest is solved again, up to nine cracks, until something comes off. The surface is then cut there and both sides are closed.

**Drop.** The fall gives the speed and the point that hits. That point dents as Hertz worked out, `F = 4/3 E* a d`, until the plastic is crushed at its own strength. The rest of the energy bends the part, which gives the force: `m g h = work of the dent + F²/2k`. The floor is perfectly hard. The answer is a range, because it still hangs on the size of the cubes.

**Pieces.** They keep the mass and speed they had in the whole. They push on each other and the floor with impulses and friction, at 480 steps a second, and never move more than 1.5 mm in one. What is still inside another after a step is pushed out, and if it finds no way out it goes back to where it was. A piece that went back stays there for the rest of that step. Moving out never adds energy. All of it is worked out in the worker first, and the page only plays it back.

**Tip.** The middle of the weight against what touches the floor while it leans. On a slope it slides first if that angle is more than about 22°, for a friction of 0.4. Shaking is the sideways push at which it starts to rock, `g × tan(angle)`.

**Moves.** Parts are tried, a little at a time, against a map of 0.18 mm steps. Teeth are counted and turned through a whole tooth. A joint turns around the axis that its own round faces share, found from which way they face ([slippage analysis](https://diglib.eg.org/handle/10.2312/SGP.SGP04.219-228)), and stops where its triangles meet, to about 0.02°. Others are pulled out in six directions, past a small lip, or along a thread. A cut model uses its pieces, and a part from a folder uses the finished thing.

## Why trust it

`node --test test/play.test.ts test/proof.test.ts` works each of these out again and stops if one is off by more than it may be. Expected numbers come from a formula or a data sheet, never from Play itself.

| Check | Expected | Got | Off |
|---|---|---|---|
| Volume of a cylinder by its triangles, mm³ | 9425 | 9424 | 0.0% |
| Weight and inertia of box, cylinder, ball, hollow box and phone stand, cubes against triangles ([Mirtich](https://people.eecs.berkeley.edu/~jfc/mirtich/massProps.html)) | | | at most 1.6% |
| Fall from 1 m, time in s, `√(2h/g)` | 0.4515 | 0.4521 | 0.1% |
| Speed after 5 m in m/s, `√(2gh)` | 9.905 | 9.905 | 0.0% |
| First bounce from 1 m in mm, `e²h` | 122.5 | 122.5 | 0.0% |
| Ball that falls 5 and 10 mm, force in N (Hertz) | 73.5, 111.4 | 74.6, 107 | +1.5%, -3.9% |
| Held bar, sag in mm | 3.226 | 3.191 | -1.1% |
| Bar on two supports, stress in MPa | 5.00 | 5.00 | 0.0% |
| Square plate on its edges, sag in mm (Timoshenko, Mindlin) | 0.343 | 0.357 | +4.2% |
| Plate with a hole, stress against the pull (Kirsch, Peterson) | 3.27 | 3.18 | -2.7% |
| Square bar twisted, degrees (Saint-Venant) | 1.76 | 1.74 | -1.0% |
| Slender column, kg (Euler) | 33.5 | 33.5 | -0.1% |
| Data sheet bars of PLA, PETG, ABS, PC, PPA-CF, force that breaks them | | | -0.9 to -1.5% |
| Weight that breaks a bracket at its root, kg | 8.16 | 7.83 | -3.9% |
| Box 20 × 40 × 60, falls past degrees, `atan(d/2 / h/2)` | 18.43 | 18.43 | 0.0% |
| Mass and push before and after a break | | | 0.0% |
| Drawn hinges, degrees to each side | 18.26, 28.26, 38.26 | 18.19, 28.00, 38.11 | at most 0.3° |
| 13 joints of the flexi gecko, smallest range to one side, degrees | 16 | 15.94 | -0.4% |
| 7 joints of the flexi koi, the same | 17 | 16.98 | -0.1% |
| Your test bar in PLA, kg, cubes against the formula | 2.58 | 2.56 | -1.0% |

The bar, beam, plate, hole, twist and column were worked out with 2,000, 7,000 and 16,000 cubes, and all stayed within 5%. The plate drifts from +3.9% to +4.7% with more cubes, because its edges are only held up and down here, which is a little softer than in the formula.

**Nothing goes through anything.** 16 ready models were dropped, loaded from above or loaded from the side until they broke, 63 runs in all, at every other picture. The volume that two pieces share was measured by another library, [Manifold](https://github.com/elalish/manifold). It was never more than 0.035 mm³, in the gear bearing and the flexi koi, and 0 in the other 14. Pieces were at most 0.033 mm deep in the gear bearing. In two drops of the koi the film they share is up to 0.13 mm wide across its curve, over the 0.1 mm the proof allows elsewhere, but from skin to skin it is 0.022 mm. Nothing was more than 0.002 mm under the floor, and everything came to rest.

**Joints through their whole range.** Every joint of the gecko and the koi was turned from end to end, alone and all at once, and the gear bearing through a whole turn. Manifold found no shared volume. Both ends of every joint are within 0.2° of where Manifold says the solids meet.

**Weight against OrcaSlicer.** Same settings, without brim and purge. Play uses the density on the data sheet, 1.24 g/cm³. The OrcaSlicer preset uses 1.26.

| Model | OrcaSlicer, g | Play, g | Off | Off at the same density |
|---|---|---|---|---|
| 40 mm cube | 20.28 | 20.09 | -0.9% | +0.7% |
| Gear bearing | 25.66 | 25.53 | -0.5% | +1.1% |
| Phone stand | 82.78 | 83.55 | +0.9% | +2.6% |
| Rod clamp | 20.32 | 19.15 | -5.8% | -4.3% |
| Flexi koi | 28.44 | 26.63 | -6.3% | -4.8% |
| Flexi gecko | 27.70 | 25.61 | -7.5% | -6.0% |

Rounded models come out lighter in Play because OrcaSlicer adds solid layers under slopes to keep the shell closed. With that setting off, the gecko weighs 24.83 g there.

These compare the sums with formulas, data sheets and the slicer. No strength here was checked against a real print or a real drop.

**Try it yourself.** Print a flat bar of 100 × 10 × 4 mm with 100% infill. Clamp 20 mm of it to a table and hang weight from the other end, a little at a time, until it snaps. Type that weight in Play, under Load or Drop, in "Test bar". Play then scales the strength of that filament by it and says so in the result. The stiffness stays as on the data sheet. It is kept for each filament, and Reset goes back to the data sheet. Weights under a quarter or over twice of what the data sheet gives are refused, because then something else went wrong.

## Limits

- A print can be far weaker or stronger than its data sheet: wet filament, cooling, speed. Heat, wear and loads that come back again and again are not in it either.
- Sharp inner corners are rounded off by the cubes, so real notches are worse.
- Walls much thinner than a cube are averaged. The result says when walls are too thin to work out exactly.
- Bending is treated as small. The result says when it isn't. Creep is left out.
- Drops are the roughest. The height hangs on the size of the cubes by up to three times, so it is a range. No published drop of a printed part gives a height and a shape to compare with. Plastic gets stiffer and more brittle when hit fast, and real floors give. The bounce and grip of the floor are chosen, not measured.
- In a load test, loose parts of one model don't press on each other. A load is carried only by the part it touches.
- A heap of many toothed pieces, like a broken gear bearing, takes 15 seconds or more to work out before it plays.
- Joints are tried around X, Y and Z only. Ball joints show one of their ways to move.

## Numbers for the plastics

Along the layers / between them. MPa, except density in g/cm³.

| Plastic | Density | Stiffness | Tensile | Bending | Source |
|---|---|---|---|---|---|
| PLA | 1.24 | 2580 / 2060 | 35 / 31 | 76 / 59 | [Bambu PLA Basic V3.0](https://wiki.bambulab.com/filament-acc/abs-asa-pc/bambu_pla_basic_technical_data_sheet.pdf) |
| PLA-CF | 1.22 | 2790 / 2160 | 38 / 26 | 96 / 49 | [Bambu PLA-CF](https://cdn.shopify.com/s/files/1/0584/7236/6216/files/Bambu_PLA-CF_Technical_Data_Sheet.pdf) |
| PETG | 1.28 | 1810 / 1540 | 34 / 23 | 64 / 48 | [Bambu PETG HF V1.0](https://store.bblcdn.com/3a230e260a3a47c2b0db0156e07eef91.pdf) |
| PETG-CF | 1.25 | 2460 / 1340 | 59 / 38 | 83 / 62 | [Bambu PETG-CF](https://cdn.shopify.com/s/files/1/0584/7236/6216/files/Bambu_PETG-CF_Technical_Data_Sheet.pdf) |
| ABS | 1.05 | 2200 / 1960 | 41 / 32 | 68 / 45 | [Bambu ABS V2.0](https://cdn.shopify.com/s/files/1/0584/7236/6216/files/Bambu_ABS_Technical_Data_Sheet.pdf) |
| ASA | 1.05 | 2450 / 2120 | 52 / 35 | 74 / 42 | [Bambu ASA](https://cdn.shopify.com/s/files/1/0584/7236/6216/files/Bambu_ASA_Technical_Data_Sheet.pdf) |
| PC | 1.20 | 2110 / 1450 | 62 / 56 | 108 / 55 | [Bambu PC](https://cdn.shopify.com/s/files/1/0584/7236/6216/files/Bambu_PC_Technical_Data_Sheet.pdf) |
| PA-CF | 1.06 | 3860 / 2180 | 92 / 47 | 125 / 61 | [Bambu PAHT-CF V3.0](https://wiki.bambulab.com/filament-acc/asacf-pahtcf/65f1b18a6d6142d794a1a6a00f1496ef.pdf) |
| PPA-CF | 1.25 | 11800 / 4300 | 168 / 57 | 208 / 63 | [Bambu PPA-CF](https://www.additive-x.com/shop/mpattachments/file/viewonline/id/916/product_id/2729) |
| PPS-CF | 1.26 | 8230 / 2850 | 87 / 24 | 142 / 36 | [Bambu PPS-CF](https://www.additive-x.com/shop/mpattachments/file/viewonline/id/918/product_id/2730) |
| TPU | 1.22 | 9.8 / 7.4 | 27.3 / 22.3 | as tensile | [Bambu TPU 95A HF V3.0](https://store.bblcdn.com/s6/default/a6ca55f14aa54ddb92679d06df4700ae/Bambu_TPU_95A_HF_Technical_Data_Sheet.pdf) |
| Standard resin | 1.1 | 2750 | 60 | 105 | [Formlabs Clear V5](https://formlabs.com/products/clear-resin), from a search summary |
| Tough resin | 1.1 | 1800 | 40.4 | 67 | [Formlabs Tough 2000 V2](https://formlabs-media.formlabs.com/datasheets/251013-MS-TDS-Tough_2000_V2.pdf) |

Other makers' filaments use the numbers of the same plastic here. Where a plastic isn't in the table, the result names the one that stands in.
