// The kinds of joint a cut can have, in plain words, and which one suits a part. No Node here: the panel uses this too.
export type Connector = "auto" | "dowels" | "deep" | "pegs" | "dovetail" | "snap" | "bolts" | "none";
/** What a joint ended up with. A key is a flat pin that lies in the wall. */
export type Kind = Exclude<Connector, "auto"> | "key";
/** A loose thing to print (it has a file) or to buy, other than the round pins, which are in `dowels`. */
export type Extra = { name: string; file?: string; count: number; note?: string; /** as printed, mm */ size?: number[] };

export const JOINTS: { id: Connector; name: string; about: string; best: string }[] = [
  { id: "auto", name: "Best for each joint", about: "Looks at the size, the wall and the load of every joint and picks one.", best: "Most parts" },
  { id: "dowels", name: "Round pins", about: "Loose pins in holes on both sides. Quick to print and easy to glue.", best: "Thick parts that mostly press down on the joint" },
  { id: "deep", name: "Long pins", about: "Loose pins that go 3 to 4 times their width into each side, so the joint resists bending.", best: "Arms, shelves and other parts that carry weight sideways" },
  { id: "pegs", name: "Moulded knobs", about: "Knobs on one piece fit sockets in the next. No loose pins to print.", best: "Resin prints, and quick assembly" },
  { id: "dovetail", name: "Bow-tie keys", about: "A key with wide ends drops in from outside and stops the pieces pulling apart.", best: "Flat outer faces and parts that get pulled" },
  { id: "snap", name: "Snap clips", about: "Loose clips with springy ends click in, and pull out again.", best: "Parts that must come apart, in PETG or another tough filament" },
  { id: "bolts", name: "Screws and nuts", about: "Screws go in at a slant from outside and pull the pieces onto a nut.", best: "Heavy loads, thick parts, and parts that must come apart" },
  { id: "none", name: "Flat faces", about: "Nothing but matching faces to glue.", best: "Small light parts that you line up by hand" },
];
export const jointName = (k: Kind) => k === "key" ? "Flat keys" : JOINTS.find((j) => j.id === k)!.name;

/** What a joint looks like to the chooser: mm² of face, mm of wall, and whether weight bends it. */
export type Look = { area: number; thick: number; side: boolean };
export const isThin = (l: Look) => l.thick < 10 || l.area > 5 * l.thick ** 2 && l.thick < 16;

/** One sentence on which joint suits this part. */
export function suggest(looks: Look[], resin: boolean): { connector: Connector; why: string } {
  const all = looks.reduce((a, l) => a + l.area, 0) || 1, share = (f: (l: Look) => boolean) => looks.filter(f).reduce((a, l) => a + l.area, 0) / all;
  const wall = Math.min(...looks.map((l) => l.thick)), thin = share(isThin) > 0.5;
  if (resin) return { connector: "pegs", why: thin ? `The walls are thin (about ${wall.toFixed(0)} mm) and resin is brittle, so flat knobs moulded onto the pieces hold best and leave no small pins to lose.` : "Resin is equally strong in every direction, so knobs moulded onto the pieces hold well and leave no pins to print." };
  if (thin) return { connector: "auto", why: `The walls are thin (about ${wall.toFixed(0)} mm), so flat keys that lie in the wall hold better than round pins.` };
  if (share((l) => l.side) > 0.4) return { connector: "deep", why: "Weight can bend these joints, so long pins that go deep into both sides hold best." };
  return { connector: "dowels", why: "The joints are thick and mostly pressed together, so short round pins are enough to line them up for glue." };
}
