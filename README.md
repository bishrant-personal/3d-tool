# 3D Tool (SliceBridge)

Slice, cost and print 3D models from a conversation with Claude. SliceBridge is an [MCP](https://modelcontextprotocol.io) server that runs on your computer, so it also works with other AI apps. It drives [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) with the official Bambu Lab and Prusa presets, and adds an interactive panel to Claude.

![A big bracket cut into four numbered pieces](docs/panel.png)

- **3D view**: the part, then its real toolpaths by layer, feature or filament.
- [**Colours**](docs/colours.png): up to 16 filaments, given to separate solids or changed by height, or as painted in a 3MF. Shows how much each change purges.
- **Big parts**: cut into pieces that fit your printer, with dowel holes, dowels, matching joint numbers and an assembly guide. Each piece is its own file, already turned the way it prints best.
- **Nozzle**: size, temperatures, flow and retraction, and heating now on a Bambu printer in Developer Mode.
- **Slicer settings**: Quality, Strength, Speed, Support, Others and Filament, with search. Any other OrcaSlicer setting can be added by name. Changes are marked and can be undone.
- **Cost**: filament, electricity, machine time, failures, labour and markup, for your own cost and for quotes.
- **Printing**: PrusaLink, Bambu Connect, and Bambu LAN Developer Mode (experimental).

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

If OrcaSlicer isn't in its usual place, set `ORCA_SLICER` to its program file. The first slice downloads about 130 MB of source from OrcaSlicer's repository and keeps only the presets that match your version.

## Models

SliceBridge reads STL, 3MF, OBJ and STEP. It warns about parts that aren't watertight or look like the wrong units, and refuses a result that is shorter than the part should be. To design a part, ask Claude for a 3D Builds artifact, which can also stress test it, then use Share > Export and drop the file on the panel.

Presets you saved in the OrcaSlicer app appear first in the lists, if they are based on an official Bambu Lab or Prusa preset.

Dense models are fine: a model of 2 million triangles was opened, simplified for the 3D view only, and sliced in full.

### Several colours

Name the filaments, then say where each goes. Colouring by height wastes little. Solids that share layers make the printer swap filament on every layer, and can purge more than the part weighs, so print several copies at once.

Bambu Lab printers need an AMS. Among Prusa printers only the MMU3, XL and INDX presets can change filament; a plain MK4S or CORE One prints one filament at a time.

### Cutting big parts

`cut_model` picks the fewest pieces that fit, and shifts cuts to places where the joint is small but still has room for dowels. You can also choose the number of pieces or the exact cuts. `slice_pieces` then slices each piece with the support, brim and walls it needs, and adds up time, filament and cost.

Print one dowel and one piece first to check the fit, and change `clearance` if it is tight or loose. The model must be a closed solid. A glued joint is usually weaker than the part around it.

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

Slicing says nothing about strength. Times, weights and costs are estimates.

## Develop

```sh
npm test            # unit tests, no slicer needed
npm run test:e2e    # needs OrcaSlicer, OpenSSL and Playwright's Chromium
npm run stress      # dense, broken, oversize and many at once; takes several minutes
```

`src/orca.ts` runs the slicer, `src/profiles.ts` resolves presets the way OrcaSlicer does, `src/split.ts` cuts parts, `src/server.ts` defines the tools, and `ui/` is the panel. [docs/AUDIT.md](docs/AUDIT.md) lists known gaps in order of impact. To add a kind of printer, implement `Connection` in `src/printers.ts`. To add a brand, add its OrcaSlicer folder to `VENDORS` in `src/profiles.ts`.

## Licence

MIT. OrcaSlicer is a separate AGPL-3.0 program: SliceBridge runs it but doesn't include it or its presets. The STEP converter in `dist/occt` is LGPL-2.1 and can be replaced. Cutting uses [Manifold](https://github.com/elalish/manifold) (Apache-2.0), and the icons are [Lucide](https://lucide.dev) (ISC). Not affiliated with Anthropic, Bambu Lab, Prusa Research or OrcaSlicer.
