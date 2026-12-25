# Joints between cut pieces

Every kind is made in `src/connect.ts` and chosen in `src/split.ts`. Sizes come from the guides below, not from load tests. No joint here has been printed and pulled yet.

| Kind | What it is | Sizes | Hold |
|---|---|---|---|
| `dowels` | Loose round pins | 2 to 12 mm wide, 2 widths into each side | Fair on side joints, strong where weight presses the joint together |
| `deep` | Long loose pins | 3 to 12 mm wide, 3 to 4 widths into each side | Strong |
| `key` | Flat loose pin that lies in the wall | 2 to 10 mm thick, up to 8 times as wide (40 mm at most), up to 3 times its thickness into each side | Strong in thin walls |
| `pegs` | Knobs moulded onto one piece, round or flat | Filament: round ones 1.5 widths long. Resin: up to 3 | Strong in resin, fair in filament, whose layers can snap across |
| `dovetail` | Bow-tie key that drops in from outside | 12 to 32 mm long, sides at 20° | Strong against pulling |
| `snap` | Flat clip with two springy arms at each end | 8 to 16 mm wide, each arm bends 0.5 mm, under 2% strain | Fair, and comes apart. Not offered for resin |
| `bolts` | Socket head screw at a slant, and a nut in a slot | M3 × 20, M4 × 25, M5 × 30, at 25° | Strong, and comes apart |

## Choices

- **auto** takes flat keys in thin walls, long pins where weight bends the joint (cuts across X or Y), short pins where it presses the joint together, and moulded knobs in resin.
- **Room is measured, not sampled.** Everything hollow within reach of a joint is projected onto its face, so a pin keeps its wall from any hole nearby.
- **Every joint in one cut closes the same way.** The guide undoes the cuts in reverse, so whole blocks move straight along one line. Adding pieces one at a time, as before, could ask for a piece to move two ways at once.
- **Bow-tie keys drop in** instead of sliding along the joint. A sliding tail needs all joints of a cut to slide the same way, which three-way cuts and pins don't allow.
- **Screws lie at a slant**, as pocket holes do in wood. A straight screw would need a tunnel through the whole piece. Nuts were chosen over heat-set inserts because they need no iron. An M3 insert usually wants a 4.0 mm hole.
- **Gap** all round: 0.15 mm for filament, 0.1 mm for resin. Bow-tie flanks get 60% of it.

## Sources

- OrcaSlicer's cut tool starts at 2.5 mm connectors with a depth ratio of 3, snaps with a 15% bulge and 30% slit, and dovetails with 60° flaps, 4 times as wide as deep, and 0.1 mm of play: [GLGizmoCut.hpp](https://github.com/OrcaSlicer/OrcaSlicer/blob/main/src/slic3r/GUI/Gizmos/GLGizmoCut.hpp), [CutUtils.hpp](https://github.com/OrcaSlicer/OrcaSlicer/blob/main/src/libslic3r/CutUtils.hpp)
- PrusaSlicer has plug, dowel, snap and dovetail: [Cut tool](https://help.prusa3d.com/article/cut-tool_1779). Bambu Studio has plug, dowel and snap: [Cut tool](https://cdn.shopify.com/s/files/1/0224/5205/files/Cut_Tool.pdf)
- LuBan sets a connector depth and a tolerance for each cut: [Fabbaloo](https://www.fabbaloo.com/2019/05/luban-3d-printing-very-large-objects)
- Wooden dowels are strongest at 4 to 6 widths deep: [thesis, Michigan State](https://d.lib.msu.edu/etd/7459). Nothing as solid was found for printed parts, so 3 to 4 is a compromise.
- Sliding fits in filament, 0.2 to 0.3 mm a side, firm ones 0.1 to 0.15 mm: [Sovol](https://www.sovol3d.com/blogs/news/fdm-3d-printing-tolerances-clearances-how-to-design-parts-that-fit)
- Resin fits turn from tight to free at about 0.06 mm: [Formlabs](https://formlabs.com/global/blog/3D-printing-tolerances-for-engineering-fit/). Formlabs also suggests 0.2 mm for assemblies: [interlocking joints](https://formlabs.com/blog/how-to-3d-print-interlocking-joints/)
- Snap fits: PETG, ABS or nylon rather than PLA or standard resin, and no arms that stand on their layers: [Hubs](https://www.hubs.com/knowledge-base/how-design-snap-fit-joints-3d-printing/). Allowable strain for PLA is given as 4 to 8% in one guide, and less in others: [Fictiv](https://www.fictiv.com/articles/how-to-design-snap-fit-components), [Hackaday](https://hackaday.com/2022/11/11/oh-snap-3d-printing-snapping-parts-without-breakage)
- Insert holes: [QIDI](https://qidi3d.com/blogs/guides/heat-set-inserts-3d-prints), [Accu](https://accu-components.com/us/p/488-threaded-insert-hole-size-charts-for-3d-printing-pla-petg-resin)
