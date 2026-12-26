// The colours our own models come in. Home, the plate and the finished pictures all read them from here.

/** Colours by the words used for them in part names, and here. The panel takes the closest one a filament or resin is sold in. */
export const NAMED: Record<string, string> = {
  "orange red": "#E8472B", "dark blue": "#1F3A78", "light blue": "#7FB2E0", "dark green": "#2F6B45", "dark brown": "#4E3527", "dark red": "#7E2A26", "light grey": "#C9CDD0", "slate grey": "#4C555D",
  white: "#F7F7F4", ivory: "#EADFC4", cream: "#F1E6CF", beige: "#DEC9A6", sand: "#D9BE8C", ochre: "#C98A2B", terracotta: "#C4623F", brick: "#A34A35", ginger: "#D97F2E", yellow: "#F4C81E", orange: "#EE7B22", red: "#C8312E", pink: "#E58AAE", lavender: "#9A86C8", purple: "#6E43A6", blue: "#2F6FC4", teal: "#1E8C98", sage: "#8FA685", lime: "#9CCB3B", green: "#3E9A56", brown: "#7A4A2B", gold: "#C9A24B", silver: "#B4B8BC", grey: "#8C9196", gray: "#8C9196", charcoal: "#3A3F44", black: "#151617",
};
export type Look = { name: string; color: string };
export const look = (word: string): Look => ({ name: word.charAt(0).toUpperCase() + word.slice(1), color: NAMED[word] });

/** One colour, or several where the part can really be printed so: by height, or by its loose solids. The first is the main one. */
export type Dress = { looks: Look[]; /** height in mm from which each further colour starts */ from?: number[]; /** the colour of each solid */ solids?: number[]; /** the one it is best in when it can have only one; the first otherwise */ main?: number };
type Said = string | { looks: string[]; from?: number[]; solids?: number[]; main?: number };
/** Tells which part a spot of the finished picture belongs to. x, y and z are in mm from its lowest corner, and y runs from the front to the back. */
type Where = (x: number, y: number, z: number, solid: number) => string;
const FOOT = 10.6;
/** The middle of the drones, from the corner of the picture. */
const SWIFT = 92.1, HALO = [87.35, 93.35];
/** Parts are the ends of their file names; "" is a model of one part. What a part name says itself, as in "Cap (black)", is not repeated. */
const SETS: Record<string, { parts?: Record<string, Said>; whole?: Where }> = {
  "bagh-chal": { parts: { box: "dark brown", board: "sand", tiger: "orange", goat: "ivory" }, whole: (x, y, z, s) => !s ? z > 13.39 ? "board" : "box" : Math.abs(x - 73) > 48 && Math.abs(y - 73) > 48 ? "tiger" : "goat" },
  "balance-swift": { parts: { stand: "sand", bird: "slate grey" }, whole: (_x, _y, _z, s) => s ? "bird" : "stand" },
  "band-racer": { parts: { body: "red", "rear-axle": "charcoal", "front-axle": "charcoal", "rear-wheel": "cream", "front-wheel": "cream", tyre: "charcoal" }, whole: (_x, _y, _z, s) => ["body", "rear-wheel", "rear-wheel", "front-wheel", "front-wheel", "tyre", "tyre", "rear-axle", "front-axle"][s] },
  "cap-key": { parts: { "": "sage" } },
  "carry-handle": { parts: { "": "terracotta" } },
  "clover-slots": { parts: { flower: "yellow", leaf: "green" } },
  "curtain-buckle": { parts: { ring: "brown", pin: "brown" }, whole: (_x, _y, _z, s) => s ? "pin" : "ring" },
  "door-hush": { parts: { 35: "slate grey", 40: "slate grey", 45: "slate grey" } },
  "dune-tray": { parts: { "": "sand" } },
  "flexi-koi": { parts: { "": { looks: ["white", "orange red"], solids: [1, 0, 1, 1, 0, 1, 0, 0] } } },
  "gyro-bloom": { parts: { "": { looks: ["yellow", "orange", "pink", "lavender", "dark blue"], solids: [0, 1, 2, 3, 4] } } },
  "hanger-link": { parts: { "": "white" } },
  "honey-puzzle": { parts: { tray: "dark brown", 1: "yellow", 2: "ochre", 3: "cream", 4: "orange", 5: "gold", 6: "ginger", 7: "sand", 8: "terracotta", 9: "ivory", 10: "brown" }, whole: (_x, _y, _z, s) => s ? `${s}` : "tray" },
  // Storeys stand on each other. The upper end of a channel reaches past the foot of the next storey.
  "marble-tower": { parts: { foot: "teal", spiral: "cream", stairs: "orange", start: "teal" }, whole: (x, y, z, s) => {
    const r = Math.hypot(x - 74.4, y - 74.4), a = Math.atan2(y - 74.4, x - 74.4), up = (z - 11) % 52; if (s) return "start"; if (z < 11 || r > 45) return "foot";
    return Math.floor((z - 11) / 52) - (z > 63 && r > 13.3 && a > -0.02 && up < 18 - 8.16 * a ? 1 : 0) === 1 ? "stairs" : "spiral";
  } },
  "oval-gears": { parts: { base: "charcoal", gear: "lime" }, whole: (_x, _y, _z, s) => s ? "gear" : "base" },
  "over-door-hook": { parts: { 35: "white", 40: "white", 45: "white" } },
  "page-perch": { parts: { 19: "ginger", 21: "ginger", 23: "ginger", 25: "ginger" } },
  "petal-lantern": { parts: { base: "sand", shade: "ivory" }, whole: (_x, _y, _z, s) => s ? "base" : "shade" },
  "puff-boat": { parts: { "": "light blue" } },
  "reed-door-wedge": { parts: { "": "terracotta" } },
  "ring-copter": { parts: { rotor: "orange", stick: "charcoal" }, whole: (_x, _y, _z, s) => s ? "stick" : "rotor" },
  "ripple-coasters": { parts: { stand: "dark brown", coaster: "sand" }, whole: (_x, _y, _z, s) => s ? "coaster" : "stand" },
  "six-burr": { parts: { 1: "dark red", 2: "sand", 3: "brown", 4: "ochre", 5: "dark brown", 6: "beige" }, whole: (_x, _y, _z, s) => ["1", "4", "3", "2", "5", "6"][s] },
  "sponge-rill": { parts: { "": "white" } },
  "step-shims": { parts: { "": "sand" } },
  "sunflower-stem-grid": { parts: { "": "sage" } },
  "swan-coat-hook": { parts: { "": "white" } },
  "tippe-top": { parts: { body: "blue", stem: "yellow" }, whole: (_x, _y, _z, s) => s ? "stem" : "body" },
  "towel-bloom": { parts: { cup: "cream", flower: "terracotta" }, whole: (_x, _y, _z, s) => s ? "flower" : "cup" },
  "twist-drop": { parts: { sleeve: "purple", star: "gold" }, whole: (_x, _y, _z, s) => s ? "star" : "sleeve" },
  "well-herb-pot": { parts: { pot: "terracotta", insert: "terracotta" }, whole: (_x, _y, _z, s) => s ? "insert" : "pot" },
  "arca-plate": { parts: { "": "charcoal" }, whole: () => "" },
  "backdrop-stand": { parts: { foot: "charcoal", elbow: "charcoal" }, whole: (_x, _y, _z, s) => ["foot", "foot", "elbow", "elbow"][s] ?? "clip" },
  "bansuri-rest": { parts: { "": "brown" } },
  "battery-bend": { parts: { "": "orange" } },
  "battery-tray": { parts: Object.fromEntries(["fz100", "lpe6", "enel15", "npf"].flatMap((n) => [[n, "charcoal"], [`${n}-ring`, "grey"]])), whole: (_x, _y, _z, s) => s ? "flag" : "fz100" },
  "bauhaus-desk-clock": { whole: (x, y, z, s) => s === 1 ? y > 38 ? "backing" : "drum" : s === 2 ? Math.hypot(x - 98, z - 69) < 6 && y < 3 ? "cap" : "minute-hand" : s === 3 ? "hour-hand" : z < 10.2 ? "bar" : x < 100 ? "square" : "triangle" },
  bottle: { parts: { bottle: "blue", cap: "white" } },
  "cable-saddle": { parts: { "": "charcoal" }, whole: () => "" },
  "card-battery-case": { parts: { base: "charcoal", spacer: "grey" }, whole: (_x, _y, _z, s) => ["base", "lid"][s] ?? "spacer" },
  "clapper-slate": { whole: (x, _y, z, s) => s === 0 ? "board" : s === 1 ? "stick" : z < 149 ? "stripe-dark" : "stripe-light" },
  "click-trays": { parts: { square: "cream", long: "light blue", small: "yellow" }, whole: (x, y) => x > 149.8 && y < 74.8 ? "small" : x < 149.8 && y > 74.8 ? "square" : "long" },
  "color-card-holder": { parts: { "": "grey" }, whole: () => "" },
  "cord-winder": { parts: { small: "orange", large: "charcoal" }, whole: () => "large" },
  // It steps down from the rim to the middle, so each height is one ring.
  "crater-wall-clock": { parts: { dial: { looks: ["dark blue", "blue", "light blue", "white"], from: [4.6, 7.8, 11] }, ring: "dark blue" }, whole: (x, y, z, s) => s === 1 ? Math.hypot(x - 104, z - 104) < 6 && y < 3 ? "cap" : "minute-hand" : s === 2 ? "hour-hand" : y > 21.3 ? "ring" : "dial" },
  "desk-edge-shelf": { parts: { body: "white", screw: "orange", nut: "charcoal", pad: "charcoal" }, whole: (_x, _y, z, s) => s > 2 ? "nut" : s ? z > 121 ? "pad" : "screw" : "body" },
  "drive-kit": { parts: { base: "charcoal" }, whole: (_x, _y, _z, s) => s ? "lid" : "base" },
  "drop-hook-rail": { parts: { rail: "sand" }, whole: (_x, _y, _z, s) => s ? "hook" : "rail" },
  "drumstick-quiver": { parts: { "": "charcoal" } },
  "feather-drone": { parts: { frame: "charcoal", canopy: "orange", "camera-cradle": "charcoal", "battery-tray": "charcoal", foot: "orange", "prop-key": "orange" }, whole: (x, y, z, s) => s === 1 ? "camera-cradle" : z > 27 && Math.hypot(x - 54.6, y - 54.6) < 30 ? "canopy" : z < 11 && Math.abs(Math.abs(x - 54.6) - 32) < 9 && Math.abs(Math.abs(y - 54.6) - 32) < 9 ? "foot" : "frame" },
  "film-roll-case": { parts: { 3: "ochre", 5: "ochre", gauge: "grey" }, whole: () => "3" },
  "film-scan-holder": { parts: { base: "charcoal", lid: "charcoal" }, whole: () => "base" },
  "flash-grid": { parts: { 68: "charcoal", 74: "charcoal", 80: "charcoal" }, whole: () => "74" },
  "flexi-gecko": { parts: { "": { looks: ["green", "lime"], solids: [0, 0, 1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1] } } },
  "folded-planter": { parts: { pot: "terracotta", saucer: "terracotta" }, whole: () => "pot" },
  "fox-lamp": { parts: { fox: "orange", stand: "dark brown" }, whole: (x, y, z) => z < 14 && Math.hypot(x - 65, y - 53) < 37 ? "stand" : Math.abs(Math.hypot(x - 66, y - 53, z - 101) - 24) < 0.8 ? "ball" : y < 14.5 && Math.abs(x - 65.5) < 6 && Math.abs(z - 158) < 7 ? "nose" : "fox" },
  "gear-bearing": { parts: { "": { looks: ["dark blue", "yellow", "orange"], solids: [0, 1, 2, 2, 2, 2, 2, 2] } } },
  "guitar-hanger": { parts: { "": "brown", wide: "brown" } },
  // Seen from the middle: the rings round the motors, then what stands over them.
  "halo-drone": { parts: { frame: "charcoal", guard: "light grey", spine: "slate grey", nose: "orange" }, whole: (x0, y0, z) => { const x = x0 - HALO[0], y = HALO[1] - y0, u = Math.abs(x), v = Math.abs(y), dx = u - 46, dy = v - 52, r = Math.hypot(dx, dy), arm = r > 9.6 && Math.abs(u * 0.749 - v * 0.6626) < 6 && u < 46; return z > 48 || (z > 26 && y > 22.3 && u > 9.65) ? "nose" : r > 39.5 && r < 43 && z > 3.9 && z < 23.6 && !(arm && z < 12.6) ? "guard" : z > 20.4 || (z > 2.99 && u > 17.6 && v < 12 && r > 43) ? "spine" : z > 3.99 && r < 43 && !arm ? "guard" : "frame"; } },
  "headphone-bloom": { parts: { "": "sage" } },
  "headphone-desk-hook": { parts: { frame: "charcoal", foot: "slate grey" }, whole: (_x, _y, _z, s) => ["frame", "knob", "foot", "cap"][s] },
  // Every land block stands on a dark foot, as high as the lowest land, so sets from all over look like one.
  "land-everest": { parts: Object.fromEntries([1, 2, 3, 4].map((n) => [n, { looks: ["charcoal", "slate grey", "grey", "white"], from: [FOOT, 26, 46], main: 2 }])), whole: () => "1" },
  "land-lock-test": { parts: { strip: "charcoal", block: "green", key: "orange", stud: "orange" }, whole: (x, y, z, s) => s ? "stud" : z > 8.01 && x < 25.1 && y > 47 ? "block" : z > 7.6 && z < 7.75 && Math.abs(x - 39) < 7.2 && Math.abs(y - 39.9) < 11.2 ? "key" : "strip" },
  "land-nyatapola": { parts: { base: { looks: ["charcoal", "sand", "brick"], from: [FOOT, 12.2], main: 1 }, hall: "brown", ...Object.fromEntries([9.7, 9, 7.2, 5.4].map((z, i) => [`roof-${i + 1}`, { looks: ["dark red", "brown"], from: [z] }])), "roof-5": { looks: ["dark red", "gold"], from: [5.2] } },
    whole: (_x, _y, z) => z < 47.99 ? "base" : z < 69.79 ? "hall" : z < 88.59 ? "roof-1" : z < 105.59 ? "roof-2" : z < 119.59 ? "roof-3" : z < 131.79 ? "roof-4" : "roof-5" },
  // In the picture a block is on one plate, and the top of a key is just under the top of a plate.
  "land-plates": { parts: { key: "orange", stud: "orange", cap: "charcoal", ...Object.fromEntries(["", "-100", "-200", "-250"].flatMap((n): [string, Said][] => [[`plate${n}`, "charcoal"], [`plain${n}`, { looks: ["charcoal", "green"], from: [FOOT], main: 1 }]])) }, whole: (x, y, z, s) => s ? "stud" : z > 8.01 && x < 149.8 && y > 149.8 ? "plain" : z > 7.6 && z < 7.75 && [[x, y], [y, x]].some(([a, b]) => Math.abs(a - 149.9) < 11.2 && [24.9, 124.9, 174.9, 274.9].some((k) => Math.abs(b - k) < 7.2)) ? "key" : "plate" },
  "land-spa": { parts: Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, { looks: ["charcoal", "sage", "green", "dark green"], from: [FOOT, 19, 31], main: 2 }])), whole: (_x, _y, _z, s) => s > 5 ? "road-1" : "1" },
  "lens-cap": { parts: Object.fromEntries(["49", "52", "55", "58", "62", "67", "72", "77", "82"].flatMap((n) => [[`${n}-body`, "charcoal"], [`${n}-jaw`, "orange"], [`${n}-spring`, "slate grey"], [`${n}-back`, "charcoal"]])), whole: (_x, _y, _z, s) => ["67-body", "67-back", "67-jaw", "67-jaw", "67-spring"][s] },
  "lens-gear-ring": { parts: Object.fromEntries([60, 66, 72, 78].flatMap((n) => [[n, "charcoal"], [`${n}-grip`, "slate grey"]])), whole: (_x, _y, _z, s) => s ? "72" : "72-grip" },
  "lens-hood": { parts: Object.fromEntries(["49", "52", "55", "58", "62", "67", "72", "77", "82"].flatMap((n) => [[n, "charcoal"], [`${n}-ring`, "orange"]])), whole: (_x, _y, _z, s) => s ? "67-ring" : "67" },
  "loop-bag-clip": { parts: { "": "red" } },
  "mic-grip": { parts: { handle: "charcoal" }, whole: (_x, _y, _z, s) => s ? "mic2" : "handle" },
  "mic-shock-mount": { parts: { cradle: "charcoal", 19: "slate grey", 21: "slate grey", 23: "slate grey" }, whole: (_x, _y, _z, s) => s ? "21" : "cradle" },
  "pebble-clock": { whole: (x, y, z, s) => s === 1 ? Math.hypot(x - 77, z - 57) < 5.5 && y < 3 ? "cap" : "minute-hand" : s === 2 ? "hour-hand" : y < 18.3 && y > 11 && Math.hypot(x - 77, z - 57) < 40.9 ? "dial" : "stone" },
  "pebble-soap-dish": { whole: (x, y, z) => z > 11.2 && Math.hypot(Math.max(0, Math.abs(x - 67) - 19), y - 46) < 42.8 ? "rest" : "tray" },
  "phone-prompter": { parts: { floor: "charcoal", left: "charcoal", right: "charcoal", lid: "charcoal" }, whole: () => "floor" },
  "phone-stand": { parts: { "": "dark blue" } },
  "phone-tripod-clamp": { parts: { body: "charcoal", jaw: "charcoal", "nut-test": "grey" }, whole: (_x, _y, _z, s) => ["body", "jaw", "knob"][s] },
  "pick-sunrise": { parts: { stand: "dark blue" }, whole: (_x, _y, _z, s) => s ? "sun" : "stand" },
  "port-cable-clamp": { parts: Object.fromEntries(["34", "4", "55"].flatMap((n) => [[`${n}-base`, "charcoal"], [`${n}-top`, "orange"], [`${n}-sleeve`, "slate grey"]])), whole: (_x, _y, _z, s) => ["55-base", "55-top", "55-sleeve"][s] },
  "ray-wall-clock": { whole: (x, y, z, s) => s === 1 ? "hour-hand" : s === 2 ? Math.hypot(x - 150, z - 150) < 7 && y < 3 ? "cap" : "minute-hand" : y > 16.3 ? "ring" : "face" },
  "reeded-table-clock": { whole: (x, y, z, s) => s === 2 ? Math.hypot(x - 69.3, z - 54) < 5.5 && y < 3 ? "cap" : "minute-hand" : s === 3 ? "hour-hand" : s === 1 ? y > 13.25 && y < 13.7 ? "marks" : "dial" : "block" },
  "ribbed-mushroom-lamp": { parts: { stem: "terracotta", "gill-ring": "white", base: "terracotta", "ballast-lid": "terracotta", "e14-plate": "terracotta", "puck-tray": "terracotta" }, whole: (_x, _y, z, s) => s || z > 177 ? "shade" : "stem" },
  "ribbon-book-stand": { parts: { "": "ochre" } },
  "ribbon-cat": { parts: { "": "ginger" } },
  "rig-cable-clip": { parts: { 15: "charcoal", 22: "charcoal", 25: "charcoal", 28: "charcoal" }, whole: () => "15" },
  "rod-clamp": { parts: { "": "charcoal" }, whole: () => "" },
  "roller-calendar": { parts: { axle: "charcoal" }, whole: (_x, _y, _z, s) => ["month", "weekday", "body", "ones", "tens", "axle"][s] },
  "shape-cups": { whole: (x, _y, z) => z < 15.05 ? "base" : x < 72 ? "round" : x < 130 ? "square" : "triangle" },
  "shoe-cover": { parts: { 100: "charcoal", 102: "charcoal", 104: "charcoal" }, whole: () => "100" },
  "shoe-stud": { parts: { "": "charcoal" }, whole: () => "" },
  "slide-whistle": { parts: { pipe: "blue", block: "yellow", piston: "red" }, whole: (_x, _y, _z, s) => ["pipe", "rod", "cap", "block"][s] },
  "ssd-shoe-holder": { parts: { "": "charcoal" }, whole: () => "" },
  "stand-cable-clip": { parts: { 16: "orange", 20: "teal", 25: "charcoal" }, whole: (_x, _y, _z, s) => ["25", "20", "16"][s] },
  "stand-foot": { parts: Object.fromEntries([19, 22, 25].flatMap((n) => [[`${n}-core`, "charcoal"], [`${n}-boot`, "slate grey"]])), whole: (_x, _y, _z, s) => s ? "22-core" : "22-boot" },
  "stand-pad": { parts: Object.fromEntries([16, 19, 22, 25, 28, 30, 35].flatMap((n) => [[n, "charcoal"], [`${n}-back`, "charcoal"], [`${n}-liner`, "slate grey"]])), whole: (_x, _y, _z, s) => ["25", "25-back", "25-liner"][s] },
  "star-focus-mask": { parts: Object.fromEntries(["52-85", "58-85", "62-135", "67-85", "67-135", "67-200", "72-135", "72-200", "77-135", "77-200", "77-300", "82-135", "82-200"].map((n) => [n, "charcoal"])), whole: () => "77-200" },
  "star-knob": { parts: Object.fromEntries(["quarter", "m6", "m5", "m4"].map((n) => [n, "charcoal"])), whole: (_x, _y, _z, s) => s ? "quarter-cap" : "quarter" },
  "strap-cap-holder": { parts: Object.fromEntries(["49", "52", "55", "58", "62", "67", "72", "77", "82"].map((n) => [n, "charcoal"])), whole: () => "67" },
  "swift-drone": { parts: { arm: "charcoal", base: "slate grey", deck: "slate grey", canopy: "teal" }, whole: (x, y, z) => { const u = Math.abs(x - SWIFT), v = Math.abs(y - SWIFT); return u > 40 ? "arm" : z > 29.99 ? "canopy" : z > 25.51 ? "deck" : z > 4.49 && (u + v > 56.7 || (Math.abs(u - v) < 12.8 && u + v > 17)) ? "arm" : "base"; } },
  "tabletop-tripod": { parts: { leg: "charcoal", hub: "charcoal" }, whole: (_x, _y, _z, s) => ["hub", "cap", "leg", "leg", "leg"][s] },
  "tape-hanger": { parts: { "": "charcoal" }, whole: () => "" },
  "true-scoop": { parts: { "": "ivory" } },
  "tube-light-cradle": { parts: { 38: "charcoal", 42: "charcoal" }, whole: () => "38" },
  "tube-winder": { parts: { stand: "white" }, whole: (_x, _y, _z, s) => s ? "key" : "stand" },
  "twist-vase": { parts: { "": "teal" } },
  "under-desk-anchor": { parts: { "": "charcoal" } },
  // Phone stands. In their finished pictures the screen looks to the front.
  "moon-bridge-stand": { parts: { "": "slate grey" }, whole: () => "" },
  "elephant-stand": { parts: { "": "light blue" }, whole: () => "" },
  "snail-stand": { parts: { "": "sage" } },
  "fin-wave-stand": { parts: { "": "ivory" } },
  "stair-house-stand": { parts: { "": "terracotta" } },
  "lotus-stand": { parts: { "": { looks: ["green", "pink"], from: [5.3], main: 1 } } },
  "cut-peak-stand": { parts: { "": { looks: ["slate grey", "grey", "white"], from: [34, 84], main: 1 } } },
  "cairn-stand": { parts: { "": "light grey" } },
  "heron-easel": { parts: { head: "ochre", "leg-left": "white", "leg-right": "white", "leg-back": "white" }, whole: (_x, _y, _z, s) => ["head", "leg-right", "leg-left", "leg-back"][s] },
  "pocket-stand": { parts: { "": "orange" }, whole: () => "" },
  "card-stand": { parts: { "": "yellow" }, whole: () => "" },
  "conch-stand": { parts: { "": "lavender" }, whole: () => "" },
  "call-tower": { parts: { foot: "dark green", section: "gold", head: "dark green" }, whole: (_x, _y, z) => z < 28 ? "foot" : z < 155 ? "section" : "head" },
  "click-angle-stand": { parts: { base: "charcoal", cradle: "light grey", knob: "orange" }, whole: (x, _y, z, s) => s ? "knob" : x > 17.7 && x < 81.9 && z > 26.9 ? "cradle" : "base" },
  "night-dock": { parts: { "": { looks: ["brown", "cream"], from: [15] } } },
  "tablet-crescent": { parts: { "foot-left": "dark blue", "foot-right": "dark blue", "bar-tablet": "ginger", "bar-phone": "ginger" }, whole: (x, y) => x < 16.1 ? "foot-right" : x > 165.9 ? "foot-left" : "bar-tablet" },
  "window-easel": { parts: { window: "brown", bracket: "dark brown", "bracket-mirrored": "dark brown" }, whole: (_x, _y, _z, s) => ["window", "bracket", "bracket-mirrored"][s] },
  "halo-charger": { parts: { "board-56": "light grey", "board-60": "light grey", lip: "teal" }, whole: (_x, _y, _z, s) => s ? "lip" : "board-56" },
  "harbour-stand": { parts: { "": "teal" } },
  // Organisers.
  "cable-keel": { parts: { "": "dark blue" } },
  "bit-theatre": { parts: { "": "beige" } },
  "peacock-keys": { parts: { "": "teal" } },
  "tiny-library": { parts: { "": "brick" } },
  "spice-wave": { parts: { "": "ginger" } },
  "lid-rake": { parts: { rail: "white", fin: "lime" }, whole: (_x, _y, _z, s) => s < 2 ? "rail" : "fin" },
  "rain-cloud": { parts: { pond: "light blue", rod: "blue", cloud: "white" }, whole: (_x, _y, _z, s) => s > 1 ? "rod" : s ? "pond" : "cloud" },
  "rice-terrace": { parts: { "": { looks: ["dark green", "green", "lime", "gold", "yellow"], from: [5, 10, 15, 20], main: 1 } } },
  "bobbin-bloom": { parts: { "": "pink" } },
  "little-sofa": { parts: { "": "ochre" } },
  "plier-comb": { parts: { narrow: "red", wide: "charcoal" }, whole: (x) => x > 94 ? "narrow" : "wide" },
  "coin-cell-tin": { parts: { tin: "dark brown", lid: "gold" }, whole: (_x, _y, _z, s) => s ? "lid" : "tin" },
  "stretch-divider": { parts: { sleeve: "sand", blade: "cream", foot: "sand", peg: "orange" }, whole: (x, _y, z, s) => s === 2 ? "foot" : s ? "blade" : Math.hypot(x - 189, z - 16) < 6.5 ? "peg" : "sleeve" },
  "cable-fish": { parts: { small: "yellow", medium: "orange", large: "blue" } },
};
/** Cases for earbuds, for each design: the lower case and the lid. A resin print has one colour for each part. */
const CASE: Record<string, [string, string]> = { carved: ["lavender", "lavender"], dragon: ["dark green", "dark green"], himalaya: ["blue", "white"], newar: ["brick", "dark brown"], skull: ["ivory", "ivory"], teeth: ["ivory", "ivory"] };

const clothe = (s: Said): Dress => typeof s === "string" ? { looks: [look(s)] } : { ...s, looks: s.looks.map(look) };
const stem = (path: string) => path.split(/[\\/]/).pop()!.replace(/\.[^.]+$/, "");
/** The set a file of ours belongs to and which part of it, the longest names first. */
const IDS = Object.keys(SETS).sort((a, b) => b.length - a.length);
function whose(path: string): [string, string] | undefined {
  const s = stem(path), id = /[\\/]bottle[\\/]/.test(path) ? "bottle" : IDS.find((k) => s === k || s.startsWith(`${k}-`));
  return id === undefined ? undefined : [id, id === "bottle" ? s : s.slice(id.length + 1)];
}
/** The colours one of our parts comes in, by its file. */
export function dressOf(path: string): Dress | undefined {
  const c = /^([a-z]+)-case-(?:.+-)?(body|lid|ring)$/.exec(stem(path));
  if (c && CASE[c[1]]) return { looks: [look(c[2] === "ring" ? "grey" : CASE[c[1]][c[2] === "lid" ? 1 : 0])] };
  const [id, part] = whose(path) ?? [], said = id && SETS[id].parts?.[part!];
  return said ? clothe(said) : undefined;
}
/** Which colour each triangle has: by height, by solid, or all the same. `at` holds nine numbers a triangle, from 0 up. */
export function tones(d: Dress | undefined, at: ArrayLike<number>, counts: number[]): Uint8Array {
  const out = new Uint8Array(at.length / 9);
  if (d?.solids) { let i = 0; counts.forEach((n, k) => { out.fill(d.solids![k] ?? 0, i, i += n); }); }
  else if (d?.from) for (let i = 0; i < out.length; i++) { const z = (at[i * 9 + 2] + at[i * 9 + 5] + at[i * 9 + 8]) / 3; for (const f of d.from) if (z >= f) out[i]++; }
  return out;
}
/** The finished picture, by triangle: the part each belongs to and how high it is in that part, or nothing where the picture has one colour. */
export function partsOf(whole: string, at: ArrayLike<number>, counts: number[]): { names: string[]; of: Uint8Array } | undefined {
  const s = stem(whole), c = /^([a-z]+)-case$/.exec(s), where = c && CASE[c[1]] ? (_x: number, _y: number, _z: number, solid: number) => solid ? "lid" : "body" : SETS[s]?.whole;
  if (!where) return;
  const names: string[] = [], of = new Uint8Array(at.length / 9);
  let solid = 0, end = counts[0];
  for (let i = 0; i < of.length; i++) {
    while (i >= end && solid < counts.length - 1) end += counts[++solid];
    const mid = [0, 1, 2].map((k) => (at[i * 9 + k] + at[i * 9 + 3 + k] + at[i * 9 + 6 + k]) / 3), name = where(mid[0], mid[1], mid[2], solid);
    let n = names.indexOf(name); if (n < 0) n = names.push(name) - 1;
    of[i] = n;
  }
  return { names, of };
}
/** How a part with colours by height stands in the finished picture: the height its own zero is at, or the depth for a face that looks to the front. */
export const LIFT: Record<string, { z: number } | { y: number }> = { "crater-wall-clock-dial": { y: 21.2 }, "land-plates-plain": { z: 8 }, "land-nyatapola-roof-1": { z: 69.8 }, "land-nyatapola-roof-2": { z: 88.6 }, "land-nyatapola-roof-3": { z: 105.6 }, "land-nyatapola-roof-4": { z: 119.6 }, "land-nyatapola-roof-5": { z: 131.8 } };
/** The part of a finished picture as a file name without its ending. */
export const partFile = (whole: string, name: string) => name ? `${stem(whole)}-${name}` : stem(whole);

/** Cuts triangles where a colour starts above another, so a long one down a side doesn't take one colour all the way. */
export function cutAt(at: ArrayLike<number>, counts: number[], heights: number[]): { at: Float32Array; counts: number[] } {
  let now = Array.from(at), each = [...counts];
  for (const h of heights) {
    const out: number[] = [], next = each.map(() => 0);
    let solid = 0, end = each[0];
    for (let i = 0; i < now.length / 9; i++) {
      while (i >= end && solid < each.length - 1) end += each[++solid];
      const p = [0, 1, 2].map((k) => now.slice(i * 9 + k * 3, i * 9 + k * 3 + 3)), up = p.map((q) => q[2] > h + 0.01), n = up.filter(Boolean).length;
      if (!n || n === 3 || p.every((q) => up[p.indexOf(q)] || q[2] > h - 0.01)) { out.push(...p.flat()); next[solid]++; continue; }
      // One corner is alone on its side of the cut.
      const k = up.indexOf(n === 1), [a, b, c] = [p[k], p[(k + 1) % 3], p[(k + 2) % 3]], on = (q: number[]) => { const t = (h - a[2]) / (q[2] - a[2]); return a.map((v, j) => v + (q[j] - v) * t); }, u = on(b), v = on(c);
      out.push(...a, ...u, ...v, ...u, ...b, ...c, ...u, ...c, ...v); next[solid] += 3;
    }
    now = out; each = next;
  }
  return { at: Float32Array.from(now), counts: each };
}
/** The heights at which a finished picture changes colour all over. */
export const heightsIn = (whole: string) => ({ "land-everest": [FOOT, 26, 46], "land-spa": [FOOT, 19, 31], "land-nyatapola": [FOOT, 12.2], "land-plates": [8 + FOOT] } as Record<string, number[]>)[stem(whole)] ?? [];

/** Paints a finished picture: a colour for each triangle. `colour` gives the colours a part has now, by its file name. */
export function paintWhole(whole: string, at: ArrayLike<number>, counts: number[], colour: (file: string) => string[] | undefined): { colors: string[]; of: Uint8Array } | undefined {
  const p = partsOf(whole, at, counts);
  if (!p) return;
  const colors: string[] = [], add = (c: string) => { const i = colors.indexOf(c); return i < 0 ? colors.push(c) - 1 : i; };
  const parts = p.names.map((name) => { const file = partFile(whole, name), own = colour(file) ?? []; return { own: own.map(add), dress: dressOf(file), lift: LIFT[file] ?? { z: 0 } }; }), plain = add("");
  const of = p.of.map((n, i) => {
    const { own, dress, lift } = parts[n];
    if (own.length < 2 || !dress?.from) return own[0] ?? plain;
    const mid = (k: number) => (at[i * 9 + k] + at[i * 9 + 3 + k] + at[i * 9 + 6 + k]) / 3, h = "y" in lift ? lift.y - mid(1) : mid(2) - lift.z;
    return own[dress.from.filter((f) => h >= f - 0.02).length] ?? own[0];
  });
  return { colors, of };
}
