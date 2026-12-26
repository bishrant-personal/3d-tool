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
| Gap between two squares | 0.3 mm |

All four sides of a plate are the same, and the places under a block are square. So plates and blocks can be turned, a block can bridge two plates, and squares of 100, 150, 200 and 250 mm mix.

## The locks

- **Key**, plate to plate. A bow-tie that drops in from above. Four small ribs on its slanted sides are squeezed as it goes in, so the plates are pulled together without play. The blocks cover it, so it can't come out while the landscape is together. A slot at its end takes a small screwdriver.
- **Stud**, block to plate. A spring clip pushed up through the plate from below. Its foot is wider than its hole, so it stays when a block is pulled off, and its foot is held in the plate, so it doesn't drop out. It is printed lying down so that the legs bend along the layers. A worn one is replaced for under a gram of plastic.
- **Bars** on the plate stop a block from sliding, so the clip only has to hold it down. They are wider at the foot: a block goes on easily and sits tight once it is down, with 0.06 mm of room.

By calculation the clip bends 1.4 percent when a block goes on and 1.6 percent on its way into the plate, and holds about 23 N in PETG. `node scripts/models/land-check.mjs` repeats the sums and measures the play. Nothing has been test printed yet, so print one plate, a key and a stud first.

Gridfinity, OpenLOCK and DragonLock were looked at first. Nothing was taken from their files. They hold drawer bins or dungeon tiles, and none of them has both a loose key under the block and a clip that stays in the plate.

## Making a set

Ask for it, or call `make_land`:

- `circuit`: one of 40 Formula One circuits, by name or place.
- `land`: the middle of any place on earth and its width in km.
- `square`: the side of a square in mm. Choose what fits the printer.
- `squares`: how many from west to east and from south to north.
- `steeper`: how many times steeper than real life. Left out, it is chosen.
- `meets`: true lets the outer edges come down to 12 mm so other sets join. False cuts the land off.
- `fit`: room on each side of a lock. Default 0.08 mm. Try 0.12 if they are too tight.

For a scene of your own, start from the plain block in Land plates.

## Where the shapes come from

- Heights: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles) by Mapzen on AWS Open Data, built from SRTM, GMTED2010 and 3DEP (courtesy of the U.S. Geological Survey), EU-DEM (produced using Copernicus data and information funded by the European Union), ETOPO1 (NOAA) and [others](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). They need this credit wherever a model made from them is shared.
- Track lines: [f1-circuits](https://github.com/bacinger/f1-circuits) by Tomislav Bacinger, MIT. Not official, and not approved by Formula One.
- Nyatapola: drawn from pictures and descriptions, not from a survey.
