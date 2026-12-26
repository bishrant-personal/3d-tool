# Land blocks

Square pieces of landscape on plates that lock together. A set can always be joined to another set, and grown on any side.

## The grid

| | |
|---|---|
| Distance between locks | 50 mm, the first one 25 mm from the edge |
| Square | any multiple of 50 mm. 150 mm is the default and fits a bed of 180 mm |
| Plate | 8 mm thick, 11 mm with the bars |
| Ground height at an open edge | 12 mm above the plate |
| Least land over a lock | 10 mm above the plate |
| Gap between two blocks | 0.3 mm |
| Gap between two plates | 0.2 mm, which the keys pull shut |

All four sides of a plate are the same, and the places under a block are square. So plates and blocks can be turned, a block can bridge two plates, and squares of 100, 150, 200 and 250 mm mix.

## The locks

- **Key**, plate to plate. A bow-tie that drops in from above. Four small ribs on its slanted sides are squeezed 0.07 mm as it goes in, so the plates are pulled together. The blocks cover it, so it can't come out while the landscape is together. A slot at its end takes a small screwdriver.
- **Stud**, block to plate. A spring clip pushed up through the plate from below. Its foot is wider than its hole, so it stays when a block is pulled off, and its foot is held in the plate, so it doesn't drop out. It is printed lying down so that the legs bend along the layers. A worn one is replaced for under a gram of plastic.
- **Bars** on the plate stop a block from sliding, so the clip only has to hold it down. Their sides have 0.15 mm of room and only narrow ribs come closer, to 0.05 mm, so a print that comes out a little fat still goes on.

By calculation the clip bends 1.4 percent when a block goes on and 1.6 to 1.9 percent on its way into the plate, and holds about 20 N in PETG. `node scripts/models/land-check.mjs` repeats the sums and measures the finished files: plates, locks, every seam, summits and the temple. Nothing has been test printed yet.

## Finding the fit

Print the **lock test** first, the first section of Land plates on Home: two strips, a key, a stud and a small block, about 2 hours and 37 g. Each lock is there three times, marked with pits.

| Pits | Room on each side | What to do |
|---|---|---|
| 1 | 0.1 mm | ask `make_land` for plates with `fit` 0.1 |
| 2 | 0.15 mm | use the Land plates as they are |
| 3 | 0.22 mm | ask `make_land` for plates with `fit` 0.22 |

Only the plate changes with the fit. Keys, studs and blocks are the same for all three. Without a `circuit` or `land`, `make_land` writes only plates, locks and a plain block.

Plates, keys and studs from files of 26 December 2026 or earlier don't fit the present ones: the room was 0.08 mm, less than printed holes shrink. Blocks from those files still fit, but their edges can stand up to a few tenths of a mm off beside a new block of the same landscape.

## Many plates

- A key closes the 0.2 mm between two plates, so plates always touch or nearly touch, and a block over two or four of them keeps 0.1 mm to spare.
- PLA shrinks about 0.3 percent: 10 plates of 150 mm come out about 4.5 mm short. That does no harm while all plates shrink alike. Print all plates of one landscape in one filament on one printer.

Gridfinity, OpenLOCK and DragonLock were looked at first. Nothing was taken from their files. They hold drawer bins or dungeon tiles, and none of them has both a loose key under the block and a clip that stays in the plate.

## Making a set

Ask for it, or call `make_land`:

- `circuit`: one of 40 Formula One circuits, by name or place.
- `land`: the middle of any place on earth and its width in km.
- `square`: the side of a square in mm. Choose what fits the printer.
- `squares`: how many from west to east and from south to north.
- `steeper`: how many times steeper than real life. Left out, it is chosen.
- `meets`: true lets the outer edges come down to 12 mm so other sets join. False cuts the land off.
- `fit`: room on each side of a lock. Default 0.15 mm. See Finding the fit.

For a scene of your own, start from the plain block in Land plates.

## Where the shapes come from

- Heights: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles) by Mapzen on AWS Open Data, built from SRTM, GMTED2010 and 3DEP (courtesy of the U.S. Geological Survey), EU-DEM (produced using Copernicus data and information funded by the European Union), ETOPO1 (NOAA) and [others](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). They need this credit wherever a model made from them is shared.
- Track lines: [f1-circuits](https://github.com/bacinger/f1-circuits) by Tomislav Bacinger, MIT. Not official, and not approved by Formula One.
- Summits: the map has a point about every 30 m, which cuts sharp tops off by 50 to 150 m. 19 Himalayan and Karakoram summits are raised to their published heights when the map is fine enough. Other peaks read a little low.
- The bed of the sea counts as land, so an island in deep water stands on its slope. West of the date line near Fiji the finer maps have a hole and read 0 m.
- Nyatapola: sizes read off the laser-scanned section and plans in [ISPRS Annals IV-2/W2, 2017, 243](https://isprs-annals.copernicus.org/articles/IV-2-W2/243/2017/), scale 1 to 250. The guardians and small shrines are drawn by eye.
