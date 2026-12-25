# Play: dropping, loading, tipping and moving a model

The Play tab tests the selected object as it stands on the plate, with its scale, filament, walls and infill. It is an estimate to compare choices with, not a safety test.

| File | What it does |
|---|---|
| `src/matter.ts` | Numbers for each plastic |
| `src/play.ts` | Mesh to cubes, the stress solver, weight and balance, falling |
| `src/trials.ts` | Drop, load and tip, cracks, advice |
| `src/moves.ts` | Gears, joints, screws, lids |
| `src/play-worker.ts`, `ui/bench.ts` | Runs a test in a worker, or in slices of 8 ms on the page where a worker isn't allowed |
| `ui/stage.ts`, `ui/play.ts` | The picture and the tab |

No package was added. [Rapier](https://rapier.rs) weighs about 2 MB as WebAssembly and does not break things. [Voxelyze](https://github.com/jonhiller/Voxelyze) has the right idea, a lattice of cubes, but is C++ under the LGPL. No small browser library was found, so the solver is our own.

## How it works

**Cubes.** The part becomes about 7,000 cubes, sampled two or three times finer. Points closer to a side than the walls are solid, as are the top and bottom layers and spots of infill under 15 mm², which slicers fill. The rest has the infill's share of weight, and its stiffness is that share to the power 1.5, a middle value between 1 for walls in line with the load and 2 for open foams. Shells that overlap count as one solid, as in the slicer.

**Load.** Finite elements with 8-node cubes and Wilson's extra bending shapes, so a wall one cube thick still bends as it should. Plastic is softer and weaker between layers than along them. The foot is held, 1 N is applied, and the answer is scaled, because everything is linear.

**Breaking.** A place breaks when one of these reaches its limit: the strongest pull against tensile strength, pull and sliding between layers against the strength between layers, or total (von Mises) stress against bending strength. Places where the test takes hold, and the held foot, are left out. The crack runs straight through the weakest place across the pull. The rest is solved again, up to nine cracks, until something comes off. If nothing does, the first crack is drawn through the whole part.

**Drop.** The fall gives the speed and the point that hits. The part is then loaded there by the floor and everywhere by its own slowing down. All its energy goes into bending, which gives the force. The floor is perfectly hard, and the 2 cubes nearest the hit are left out.

**Tip.** The middle of the weight against the outline of the foot. Shaking is the sideways push at which it starts to rock, `g × tan(angle)`.

**Moves.** Parts are tried, a little at a time, against a map of 0.18 mm steps. Teeth are counted and turned through a whole tooth. Joints turn around the best place found until parts touch. Others are pulled out in six directions, past a small lip, or along a thread. A cut model uses its pieces, and a part from a folder uses the finished thing.

## How far off it is

`node --test test/play.test.ts` checks these:

| Check | Error |
|---|---|
| Held bar, deflection | -1.0% |
| Held bar, stress half way | 0.0% |
| Bar on two supports, deflection | +0.6% |
| Bar on two supports, stress | 0.0% |
| Weight of a printed cube, 1.2 mm walls, 15% infill | -0.2% |
| Time to fall and speed at the floor | +0.2% |
| Tipping angle | 0.0% |
| Weight that breaks a bracket at its root | +6.4% |

Weight against what OrcaSlicer says for the same settings: a 40 mm cube -1%, gear bearing +1%, flexi gecko -5%, phone stand +6%.

Separately measured: a bar that lies at an angle to the cubes bends 2 to 4% too little and its stress can be 12% too low.

These compare the sums with formulas and the slicer, not with broken prints. No strength here was checked against a real print or a real drop.

## Limits

- A print can be far weaker or stronger than its data sheet: wet filament, cooling, speed.
- Sharp inner corners are rounded off by the cubes, so real notches are worse.
- Walls much thinner than a cube are averaged. The result says when a part is thin or hollow.
- Bending is treated as small. The result says when it isn't. Creep, heat and repeated loads are left out.
- Drops are the roughest: plastic gets stiffer and more brittle when hit fast, and real floors give. The bounce and grip of the floor are chosen, not measured.
- Loose parts of one model don't press on each other. A load is carried only by the part it touches.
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
