# Audit, December 2026

What stood between version 0.1 and something people can rely on. Findings marked *measured* were reproduced by running the tool.

## Fixed in 0.2

| Problem | Effect | Now |
|---|---|---|
| Scaled parts were cut off *(measured)* | At 200% the test bracket lost its bottom quarter, 390 layers instead of 520, with no warning | Parts are put on the bed, and a result of the wrong height is refused |
| STEP files were refused *(measured)* | Most mechanical CAD files needed converting first | STEP is converted automatically |
| The AMS slot was sent in the wrong format | By the community notes, the printer pauses instead of printing | Sent as the notes describe |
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
| 3 | One colour, one material, one kind of part per plate | No AMS or MMU colour prints, no mixed plates | Large |
| 4 | No camera picture or alert when a print ends or fails | People want to check from the chat | Medium |
| 5 | No support painting, seams, cutting or modifiers | Still needs the OrcaSlicer app | Large |
| 6 | No calibration help (flow, pressure advance, temperature) | Print quality depends on it | Medium |
| 7 | No filament stock or print history | No real spend, only estimates | Medium |
| 8 | No quote document | Selling prints needs something to send | Small |
| 9 | Not on npm or in an extension directory | Installing means building it | Small |
| 10 | Only Bambu Lab and Prusa | Klipper (Moonraker) and OctoPrint would cover most others | Medium each |
| 11 | Panel is English only, and its 3D view has no keyboard control | Reach and accessibility | Medium |

## Edges to know about

- Filament checks only work when a Bambu printer reports its spools. PrusaLink doesn't report the loaded material, so you confirm it.
- Bambu's Developer Mode can change with any firmware update.
- PrusaLink sends files over unencrypted HTTP.
- Print times come from the slicer.
- The slicer says nothing about strength. More infill isn't proof that a part will hold.
- With automatic orientation the height check doesn't apply, because OrcaSlicer chooses the angle.
- Very dense meshes, over 400,000 triangles, aren't checked for being watertight.
