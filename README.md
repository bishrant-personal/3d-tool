# 3D Tool (SliceBridge)

Slice, cost and print 3D models from a conversation with Claude. SliceBridge is an [MCP](https://modelcontextprotocol.io) server that runs on your computer, so it also works with other AI apps. It drives [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) with its own presets for Bambu Lab, Prusa, Anycubic, Creality, Elegoo, Sovol, Qidi, Flashforge, Artillery and Voron, and adds an interactive panel to Claude.

![A big bracket cut into four numbered pieces](docs/panel.png)

- [**Ready models**](docs/home.png): more than 180 to print, by category, with what to buy and how to build them. Earbud cases come in nine sizes, and all parts of a model can go on one plate.
- **3D view**: move, turn, scale and copy parts on the plate, then see the real toolpaths by layer, feature or filament. Supports update while you change settings.
- **Play**: drop the part, load it, tip it over or move its joints, and see where it would break. [docs/PLAY.md](docs/PLAY.md) says how it is worked out and how far to trust it.
- **Resin printers**: Anycubic, Elegoo, Creality, Phrozen, Prusa and others, with their own resins, exposure times, presets, supports, hollowing, drain holes and costs. The sliced file is checked for trapped resin and loose spots.
- [**Colours**](docs/colours.png): up to 16 filaments, given to separate solids or changed by height, or as painted in a 3MF. Shows how much each change purges.
- **Big parts**: cut into pieces that fit your printer, held together by pins, flat keys, moulded knobs, bow-tie keys, snap clips or screws, with matching joint numbers and an assembly guide. Each piece is its own file, already turned the way it prints best.
- **Nozzle**: size, material, high flow, temperatures, flow and retraction, and heating now on a Bambu printer in Developer Mode.
- **Slicer settings**: Quality, Strength, Speed, Support, Others and Filament, with search. Most other OrcaSlicer settings can be added by name. Changes are marked and can be undone.
- **Cost**: filament at its own price, waste, electricity, machine time, failed prints, labour and markup, for your own cost and for quotes, in US dollars or Nepali rupees at the latest rate. [docs/PRICES.md](docs/PRICES.md) lists where the prices come from.
- **Printing over Wi-Fi**: PrusaLink, Bambu Connect, Bambu LAN Developer Mode (experimental), OctoPrint, Moonraker and Elegoo resin printers, found on your network, with a log of what happened.

Try: *"Slice ~/parts/bracket.stl for my P1S in PETG with 4 walls. What does it cost, and is it quicker on the CORE One?"* Or: *"This helmet stand is 400 mm tall. Cut it for my P1S and tell me what all the pieces cost."*

## Install

You need [OrcaSlicer 2.5 or later](https://github.com/OrcaSlicer/OrcaSlicer/releases) and Node.js 22 or later to build.

```sh
npm install
npm run pack     # makes slicebridge.mcpb
```

**Claude Desktop**: open `slicebridge.mcpb`.

**Without an AI app**: `node dist/server.js ui` opens the panel in your browser. Add a model's path to open it straight away. Only your own computer can reach it.

**Other AI apps**: run this in the project folder, then restart the app.

```sh
node dist/server.js setup cursor     # or claude-code, codex, gemini, vscode, windsurf, claude-desktop
node dist/server.js doctor           # checks the slicer, presets and printers
```

`setup` on its own prints the settings for any other app that runs local MCP servers. Apps that support MCP Apps show the panel. In the rest everything works as text, and you add printers with `node dist/server.js add-printer`. Apps that only accept a web address, such as ChatGPT's website, can't reach it: your printer isn't on the internet, and shouldn't be.

For resin printers, also install [PrusaSlicer 2.9 or later](https://github.com/prusa3d/PrusaSlicer/releases) and [UVtools 7 or later](https://github.com/sn4k3/UVtools/releases). Resin files are saved for USB. No resin file has been tried on a real printer yet.

If OrcaSlicer isn't in its usual place, set `ORCA_SLICER` to its program file. The first slice downloads about 130 MB of source from OrcaSlicer's repository and keeps only the presets that match your version.

## Models

SliceBridge reads STL, 3MF, OBJ and STEP. It warns about parts that aren't watertight or look like the wrong units, and refuses a result that is shorter than the part should be. The models that come with it are made by the scripts in `scripts/models`. Their fits, strength and limits are calculated, not test printed, so print a small part first.

To design a part, ask Claude for a 3D Builds artifact, which can also stress test it, then use Share > Export and drop the file on the panel.

Presets you saved in the OrcaSlicer app appear first in the lists, if they are based on one of OrcaSlicer's presets for the brands above.

Dense models are fine: a model of 2 million triangles was opened, simplified for the 3D view only, and sliced in full.

### Presets

The Presets tab sets everything for a kind of result: Smooth, Miniature, Fast Draft, Save Plastic, Strong, Exact Fit, Costume Helmet, Vase, Watertight, Lithophane, Soft Flex and Warp Guard, with Easy Supports, Flat Top, Fuzzy Grip and Silk Shine to add on top. The numbers are worked out from the maker's own settings for your printer and filament, and each preset shows what it changes. [docs/PRESETS.md](docs/PRESETS.md) lists the sources.

### Several colours

Name the filaments, then say where each goes. Colouring by height wastes little. Solids that share layers make the printer swap filament on every layer, and can purge more than the part weighs, so print several copies at once.

Bambu Lab printers need an AMS, and Anycubic printers a preset with a filament changer. Creality's K2, Hi and Ender-3 V4 take up to 16 with CFS units, and so does the K1 with its upgrade kit and the "with CFS" preset. Qidi's Q2, X-Plus 4 and 5 and X-Max 4 take 16 with QIDI Boxes. The SPARKX i7, Elegoo's Centauri 2 and Centauri Carbon and Flashforge's AD5X and Creator 5 take 4. Others print one. Among Prusa printers only the MMU3, XL and INDX presets can change filament; a plain MK4S or CORE One prints one filament at a time.

### Land blocks

![Spa-Francorchamps, land plates, Nyatapola temple, the land lock test and the Everest range](docs/land.png)

Real landscape as square blocks on plates that lock together and can always grow. Spa-Francorchamps, the Everest range and Nyatapola temple come with the tool. `make_land` makes any of 40 Formula One circuits or any place on earth, in squares that fit your printer. Print one plate, a key and a stud first to see how the locks fit. [docs/LAND.md](docs/LAND.md) has the measurements and the sources.

### Cutting big parts

`cut_model` picks the fewest pieces that fit, and shifts cuts to places where the joint is small but still has room for a pin or key. You can also choose the number of pieces or the exact cuts. `slice_pieces` then slices each piece with the support, brim and walls it needs, and adds up time, filament and cost.

Each joint gets what suits it, or you choose with `connector`:

- `dowels`: loose round pins. `deep`: longer ones that resist bending.
- `pegs`: knobs moulded onto one piece, with nothing extra to print. The usual choice in resin.
- `dovetail`: bow-tie keys that drop in from outside and stop the pieces pulling apart.
- `snap`: clips that let go again, for tough filament. `bolts`: M3 to M5 screws and nuts.
- `none`: flat faces to glue.

Thin walls get flat keys. If a kind has no room, the next best is used and the result says so. Each joint is marked strong, fair or weak from its size, not from a load test. [docs/JOINTS.md](docs/JOINTS.md) has the sizes and sources.

Print one pin or key and one piece first to check the fit, and change `clearance` if it is tight or loose. The model must be a closed solid. A glued joint is usually weaker than the part around it.

## Printers

Add printers in the panel's Printers tab or with `add-printer`. Passwords and access codes go there, never in the chat. They are stored unencrypted in `~/.slicebridge/config.json`, readable only by your user account.

| Connection | Can do | Based on |
|---|---|---|
| PrusaLink | upload, start, pause, resume, stop, status | Prusa's [OpenAPI description](https://github.com/prusa3d/Prusa-Link-Web/blob/master/spec/openapi.yaml) |
| Bambu Connect | opens the sliced file in Bambu's app, where you start it | Bambu's [documented link](https://wiki.bambulab.com/en/software/third-party-integration) |
| Bambu LAN Developer Mode | upload, start with a slot for each filament, pause, resume, stop, status, heat | the community's [OpenBambuAPI](https://github.com/Doridian/OpenBambuAPI) notes and OrcaSlicer's own source; not supported by Bambu Lab |

**The printer connections have only been tested against simulated printers.** Stay beside a real printer the first few times, and please [report](../../issues) what happens.

## Safety

- Claude can't start or resume a print, or heat a printer, by itself. You confirm in the panel or in a prompt from your Claude app.
- A job only goes to a printer with the preset it was sliced for, and is only started if that printer is idle. If the printer reports its nozzle size or loaded filament, those must match too, for every filament in the job.
- Settings that run commands (`post_process`) or inject G-code are refused, and nozzle temperatures stay within the filament preset's range.
- The build plate is always set from the printer's own preset. OrcaSlicer's command line would otherwise assume a Cool Plate.
- A Bambu printer's certificate must match its serial number, and the one seen when you added it, before the access code is sent.
- PrusaLink uses unencrypted HTTP, so keep it on a network you trust.

Which connection each brand has:

| Brand | Connection |
|---|---|
| Creality with Klipper (K1, K2, Hi, SPARKX i7, Ender-3 V3, V3 KE, V3 Plus and V4, Ender-5 Max, CR-10 SE) | Moonraker, which some models only open with root access |
| Elegoo Neptune 4 and OrangeStorm Giga; Sovol Zero, SV07, SV08 and the ACE models; Artillery Sidewinder X4; Voron | Moonraker |
| Qidi X-3 and X-4 series, X-Plus 5, Q1 Pro, Q2 and Q2C | Moonraker |
| Flashforge Adventurer 5M and 5M Pro | Moonraker, only with the community's Klipper Mod |
| Anycubic Kobra | Moonraker with the community's Rinkhals, or OctoPrint |
| Older Creality, Elegoo, Sovol and Artillery printers with Marlin | OctoPrint |
| Elegoo Centauri, other Flashforge and Qidi printers, Creality Sermoon, Artillery M1 Pro | none: download the G-code |

Prints in several colours can be sent to these, but are started on the printer, where the filaments are matched.

Where no source gives the hottest a nozzle or plate gets, a cautious 240 °C and 100 °C are used and the slice says "not confirmed". That is so for every Voron, because it depends on the parts it was built with. [docs/PRESETS.md](docs/PRESETS.md) lists the sources.

Slicing says nothing about strength, and the Play tab only estimates it. Neither is a safety test. Times, weights and costs are estimates.

## Develop

```sh
npm test            # unit tests, no slicer needed
npm run test:e2e    # needs OrcaSlicer, OpenSSL and Playwright's Chromium
npm run stress      # dense, broken, oversize and many at once; takes several minutes
```

`src/orca.ts` runs the slicer, `src/profiles.ts` resolves presets the way OrcaSlicer does, `src/split.ts` cuts parts, `src/connect.ts` makes the joints, `src/server.ts` defines the tools, and `ui/` is the panel. [docs/AUDIT.md](docs/AUDIT.md) lists known gaps in order of impact. To add a kind of printer, implement `Connection` in `src/printers.ts`. To add a brand, add its OrcaSlicer folder to `VENDORS` in `src/profiles.ts` and its printers to `src/makers.ts`. People with older presets get the new ones downloaded in the background.

## Licence

MIT. OrcaSlicer, PrusaSlicer and UVtools are separate AGPL-3.0 programs: SliceBridge runs them but doesn't include them or their presets. The STEP converter in `dist/occt` is LGPL-2.1 and can be replaced. Cutting uses [Manifold](https://github.com/elalish/manifold) (Apache-2.0), and the icons are [Lucide](https://lucide.dev) (ISC). Not affiliated with Anthropic, OrcaSlicer or any printer maker.

Filament colours come from [SpoolmanDB](https://github.com/Donkie/SpoolmanDB) (MIT), filament data from [Open Filament Database](https://openfilamentdatabase.org) (MIT), the [OpenPrintTag database](https://github.com/OpenPrintTag/openprinttag-database) (MIT), measured swatches from [filamentcolors.xyz](https://filamentcolors.xyz) (CC BY 4.0), and makers' own pages. `src/colours.json` says which is which.
