# Audit, December 2026

What stands between SliceBridge and something people can rely on. Findings marked *measured* were reproduced by running the tool.

## Added or fixed in 0.3

| Problem | Effect | Now |
|---|---|---|
| **The AMS slots in 0.2 were probably still wrong** | 0.2 followed community notes that pad the list to five places. OrcaSlicer's own source sends one entry for each of the job's filaments. With the padded list a print could use the wrong spool or stop | Sent the way OrcaSlicer does it. Not yet tried on a real AMS |
| One filament per print | No colour prints | Up to 16, by solid, by height or as painted, on all 74 presets that can change filament |
| One kind of part per plate | No mixed plates | Up to 20 more models |
| Parts bigger than the plate | An error | Cut into pieces with pins, keys, knobs, clips or screws, numbers and a guide |
| Colours by height were ignored on files with several solids *(measured)* | One colour, with only a warning | The solids are joined first |
| Models over 400,000 triangles weren't checked for holes, and were slow to show | No warning | Checked at any size, and simplified for the view only. Measured with 2 million |
| Turning and scaling didn't show in the 3D view | You couldn't see what you were about to slice | The view turns, scales and measures the part |
| The nozzle size could only be changed by finding another preset | Easy to get wrong | A choice of the sizes made for the printer |

## Fixed in 0.2

| Problem | Effect | Now |
|---|---|---|
| Scaled parts were cut off *(measured)* | At 200% the test bracket lost its bottom quarter, 390 layers instead of 520, with no warning | Parts are put on the bed, and a result of the wrong height is refused |
| STEP files were refused *(measured)* | Most mechanical CAD files needed converting first | STEP is converted automatically |
| The AMS slot was sent in the wrong format | By the community notes, the printer pauses instead of printing | Sent as the notes describe. Corrected again in 0.3 |
| Loaded filament and nozzle weren't checked | A PETG job could start on PLA | Refused when the printer reports a mismatch |
| Only official presets | People's tuned profiles were missing | Presets saved in OrcaSlicer are listed first |
| Printers could only be added in the panel | Unusable in AI apps without panels | `add-printer` in a terminal |
| Setup was manual for each AI app | Hard to start | `setup <app>` and `doctor` |
| Wrong units and `~` paths gave unclear errors *(measured)* | A part drawn in inches failed with "empty first layer" | Clear hint with the scale to use; `~` works |
| Large parts could outlast a tool call | The app gives up and the result is lost | Long slices carry on as a job |
| "Largest face down" failed on open shapes *(measured)* | Error for ordinary brackets | Removed; use rotation or automatic orientation |

## Still missing, by impact

| # | Gap | Why it matters | Size |
|---|---|---|---|
| 1 | **Never run on a real printer** | Simulated printers can't show how firmware behaves. Nothing below matters more | Needs an owner |
| 2 | macOS and Windows are only built and unit tested, not sliced on | Most people use these | Small |
| 3 | Cut joints never printed | The gaps (0.15 mm filament, 0.1 mm resin) and hold ratings come from guides and sizes, not from tests | Needs an owner |
| 4 | No camera picture or alert when a print ends or fails | People want to check from the chat | Medium |
| 5 | No painting of colours, supports or seams, and no modifiers | Still needs the OrcaSlicer app | Large |
| 6 | No calibration help (flow, pressure advance, temperature) | Print quality depends on it | Medium |
| 7 | No filament stock or print history | No real spend, only estimates | Medium |
| 8 | No quote document | Selling prints needs something to send | Small |
| 9 | Not on npm or in an extension directory | Installing means building it | Small |
| 10 | Limits of some printers aren't confirmed, and Elegoo Centauri and most Flashforge printers have no connection | Check them against manuals. Add the two makers' own network languages | Medium each |
| 11 | Panel is English only, and its 3D view has only buttons for four fixed views without a mouse | Reach and accessibility | Medium |

## Edges to know about

- Filament checks only work when a Bambu printer reports its spools. PrusaLink doesn't report the loaded material, so you confirm it.
- Bambu's Developer Mode can change with any firmware update.
- PrusaLink sends files over unencrypted HTTP.
- Print times come from the slicer.
- The slicer says nothing about strength. More infill isn't proof that a part will hold.
- With automatic orientation the height check doesn't apply, because OrcaSlicer chooses the angle.
- Cutting needs a closed solid. Open or self-touching surfaces are refused with a hint to repair them.
- PrusaSlicer 2.9.8 can hang while placing resin supports under a rounded foot *(measured on the book stand, cut without joints too)*. Cut pieces lean 5° to avoid it. A whole model that gets stuck is stopped after 10 silent minutes, with advice to turn it 5°.
- Cuts are flat, along X, Y or Z. Bow-tie keys and screws need a flat outer face beside the joint, and screws a part at least about 16 mm thick.
- A manual filament swap in the middle of a print isn't offered: OrcaSlicer's command line accepted the setting but left the pause out of the G-code *(measured)*.
- PrusaLink has no way to set temperatures.
- Placing 100 copies of a detailed part takes OrcaSlicer about a minute *(measured)*.
