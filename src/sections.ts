// The sections of an object: parts that belong to one piece of it, and so are printed and put together as one.
/** By model: the name of a section and which parts are in it, by their names. In the order to print them. */
const SECTIONS: Record<string, [string, RegExp][]> = {
  "bagh-chal": [["Box and board", /^(Box|Board)/], ["Pieces", /^(Tiger|Goat)/]],
  "band-racer": [["Body and axles", /^Body|axle$/], ["Wheels", /wheel|^Tyre/]],
  "honey-puzzle": [["Tray", /^Tray/], ["Pieces", /^Piece/]],
  "marble-tower": [["Foot and start", /^(Foot|Start)/], ["Storeys", /storey/]],
  "battery-tray": [["Ring to try first", /^Test ring/], ["Tray", /./]],
  "bauhaus-desk-clock": [["Clock face", /^(Dial|Disc|Bar|Square|Triangle)/], ["Hands", /hand|^Cap/]],
  "clapper-slate": [["Board and stick", /^(Board|Upper)/], ["Stripes", /^Stripe/]],
  "click-trays": [["Trays", /tray/], ["Clips", /^Clip/]],
  "crater-wall-clock": [["Clock face", /^(Face|Back)/], ["Hands", /hand|^Cap/]],
  "desk-edge-shelf": [["Shelf", /^Shelf/], ["Desk clamp", /screw|^Nut|^Pad/]],
  "drop-hook-rail": [["Rail", /^Rail/], ["Hooks", /^Hook/]],
  "feather-drone": [["Frame and feet", /^(Frame|Landing)/], ["Camera and battery", /^(Canopy|Camera|Battery)/], ["Tool", /key/]],
  "film-roll-case": [["Gauge to try first", /^Roll gauge/], ["Case", /./]],
  "fox-lamp": [["Fox", /^(Fox|Nose)/], ["Light", /^(Ball|Cup|Light)/]],
  "halo-drone": [["Frame and guards", /^(Frame|Propeller)/], ["Battery and cameras", /^(Battery|Camera)/]],
  "land-nyatapola": [["Square and hall", /^(Temple|Hall)/], ["Roofs", /^Roof/]],
  "land-plates": [["Lock test to try first", /^Test /], ["Plates and locks", /^(Plate|Key|Stud)/], ["Plain block", /^Plain/], ["Edge caps", /^Edge/]],
  "land-spa": Array.from({ length: 6 }, (_, i): [string, RegExp] => [`Square ${i + 1}`, new RegExp(`quare ${i + 1}\\b`)]),
  "call-tower": [["Foot and head", /^(Foot|Head)/], ["Sections", /^Section/]],
  "click-angle-stand": [["Stand", /^(Base|Cradle)/], ["Knobs", /^Knob/]],
  "halo-charger": [["Board", /^Board/], ["Lip", /^Lip/]],
  "heron-easel": [["Legs", /leg$/], ["Head", /^Head/]],
  "lid-rake": [["Rails", /^Rail/], ["Fins", /^Fin/]],
  "rain-cloud": [["Cloud", /^Cloud/], ["Pond and rods", /^(Pond|Rain)/]],
  "stretch-divider": [["Divider", /^(Sleeve|Blade|Foot)/], ["Pin", /^Pin/]],
  "tablet-crescent": [["Moons", /moon$/], ["Bar", /^Bar/]],
  "window-easel": [["Window", /^Window/], ["Brackets", /^Bracket/]],
  "pebble-clock": [["Clock body", /^(Stone|Dial)/], ["Hands", /hand|^Cap/]],
  "phone-tripod-clamp": [["Test piece to try first", /^Nut test/], ["Clamp", /./]],
  "ray-wall-clock": [["Clock face", /face/i], ["Back ring", /^Back/], ["Hands", /hand|^Cap/]],
  "reeded-table-clock": [["Clock body", /^(Block|Dial|Hour marks)/], ["Hands", /hand|^Cap/]],
  "ribbed-mushroom-lamp": [["Shade", /^(Shade|Gill)/], ["Stem and base", /^(Stem|Base|Ballast)/], ["Light holder", /^(E14|Puck)/]],
  "roller-calendar": [["Body", /^(Body|Axle)/], ["Rollers", /roller/]],
  "shape-cups": [["Base", /^Base/], ["Cups", /cup/]],
  "slide-whistle": [["Pipe", /^(Pipe|Mouthpiece|Cap)/], ["Slide", /^(Piston|Rod)/]],
  "swift-drone": [["Arms", /^Arm/], ["Body", /^(Base|Deck|Canopy)/]],
  "tabletop-tripod": [["Legs", /^Leg/], ["Head", /^(Hub|Cap)/]],
};
const RING = /^(Test|Fit) ring/;
/** The section a part is in, and its place among them. */
export function sectionOf(id: string, name: string): { name: string; nth: number } | undefined {
  const l = SECTIONS[id] ?? (id.endsWith("-case") || /-case-/.test(id) ? [["Ring to try first", RING], ["Case", /./]] as [string, RegExp][] : undefined), nth = l?.findIndex(([, of]) => of.test(name)) ?? -1;
  return nth < 0 ? undefined : { name: l![nth][0], nth };
}
