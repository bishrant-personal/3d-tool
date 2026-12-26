// What is known about the printers of the brands that came after Bambu Lab, Prusa and Anycubic. Each figure is from the page named beside it.
// A limit nobody gives is left out, and then the cautious ones below count and the slice says so. Nozzle materials are those in OrcaSlicer's own presets.
import type { Material } from "./nozzles.ts";

/** `hot` and `bed` are the hottest the nozzle and the plate get. */
type Made = { hot?: number; bed?: number; /** only a third party's list says so: it counts where it is lower than the cautious limit */ said?: { hot?: number; bed?: number }; tip?: Material; closed?: true; /** how many filaments it swaps by itself, with every unit it takes */ colours?: number; /** answers over Klipper's Moonraker, and what its owner has to know for that */ klipper?: string; url?: string };
export const CAUTIOUS = { hot: 240, bed: 100 };

const list = (name: string) => `https://simplyprint.io/compatibility/${name}`, shop = "https://store.creality.com/", CR = `${shop}ca/blogs/all/cr-series-3d-printers-parameter-comparison`, K1 = "https://www.creality.com/pages/compare-k1-flagship-series", K2 = `${shop}blogs/buying-guides/creality-k2-plus-vs-k2-pro-vs-k2`, ENDER = `${shop}blogs/all/ender-series-3d-printers-parameter-comparison`, ENDER3 = `${shop}blogs/all/creality-ender-3-pro-v2-s1-s1-pro-v3-ke-detailed-comparative-analysis`;
const AD5M = "https://wiki.flashforge.com/en/adventurer-series/manual/intro-ad5m";
const QIDI = "https://qidi3d.com/pages/product-comparison-1", CFS = 16, WEB = "Copy the address you open Mainsail or Fluidd with, port and all.";
const CREALITY = "Creality leaves Moonraker closed or without a web page on some models. Where it needs root access, set that up first. If Fluidd opens on port 4408, add :4408 to the address.";
const NEPTUNE = "Moonraker is on port 80 here: add :80 to the address.", MOD = "This needs the community's Klipper Mod in place of Flashforge's own firmware.";

/** First match wins. */
const MADE: [RegExp, Made][] = [
  // Creality
  [/^Creality K1 SE/, { hot: 300, bed: 100, tip: "hardened", klipper: CREALITY, url: K1 }], [/^Creality K1C/, { hot: 300, bed: 100, tip: "hardened", closed: true, klipper: CREALITY, url: "https://www.creality.com/products/k1c-carbon-3d-printer" }],
  [/^Creality K1 Max/, { hot: 300, bed: 100, tip: "hardened", closed: true, klipper: CREALITY, url: "https://www.creality.com/products/creality-k1-max-3d-printer" }], [/^Creality K1/, { hot: 300, bed: 100, closed: true, klipper: CREALITY, url: K1 }],
  [/^Creality K2 Plus/, { hot: 350, bed: 120, tip: "hardened", closed: true, colours: CFS, klipper: CREALITY, url: K2 }], [/^Creality K2 Pro/, { hot: 300, bed: 110, tip: "hardened", closed: true, colours: CFS, klipper: CREALITY, url: K2 }],
  [/^Creality K2 SE/, { hot: 300, bed: 100, tip: "hardened", colours: CFS, klipper: CREALITY, url: "https://www.creality.com/support/k2-se" }], [/^Creality K2/, { hot: 300, bed: 100, tip: "hardened", closed: true, colours: CFS, klipper: CREALITY, url: K2 }],
  [/^Creality Hi/, { hot: 300, bed: 100, tip: "hardened", colours: CFS, klipper: CREALITY, url: `${shop}ca/pages/compare` }],
  [/^Creality SPARKX i7/, { hot: 300, bed: 100, tip: "hardened", colours: 4, klipper: CREALITY, url: `${shop}products/sparkx-i7-3d-printer` }],
  [/^Creality Ender-3 V4/, { hot: 300, bed: 100, tip: "hardened", colours: CFS, klipper: CREALITY, url: "https://www.creality.com/support/ender-3-v4-3d-printer" }],
  [/^Creality Ender-3 V3 SE/, { hot: 260, bed: 100, url: `${shop}ca/blogs/all/ender-3-v3-se-vs-ke` }], [/^Creality Ender-3 V3 KE/, { hot: 300, bed: 100, klipper: CREALITY, url: `${shop}ca/blogs/all/ender-3-v3-se-vs-ke` }],
  [/^Creality Ender-3 V3 Plus/, { hot: 300, tip: "hardened", klipper: CREALITY, url: "https://www.creality.com/products/creality-ender-3-v3-plus" }], [/^Creality Ender-3 V3/, { hot: 300, bed: 110, tip: "hardened", klipper: CREALITY, url: "https://www.creality.com/products/creality-ender-3-v3" }],
  [/^Creality Ender-3 (V2 Neo|V2|Neo)/, { hot: 260, bed: 100, url: `${shop}blogs/all/ender-3-v2-3-neo-3-v2-neo-comparison-guide` }],
  [/^Creality Ender-3 S1 Pro/, { hot: 300, bed: 110, url: ENDER3 }], [/^Creality Ender-3 S1 \d/, { hot: 260, url: ENDER3 }], [/^Creality Ender-3 S1 Plus/, { hot: 260, bed: 100, url: "https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2378/Ender-3%20S1%20Plus%20Datasheet.pdf" }], [/^Creality Ender-3 Pro/, { hot: 260, bed: 110, url: ENDER3 }],
  [/^Creality Ender-2 Pro/, { hot: 260, said: { bed: 80 }, url: "https://www.creality.com/products/ender-2-pro-3d-printer" }],
  [/^Creality Ender-(5 \d|6)/, { hot: 260, url: "https://www.creality.com/blog/ender-5-vs-ender-6-what-are-the-differences-between-the-two-creality-cubic-3d-printers" }], [/^Creality Ender-5 Plus/, { hot: 260, bed: 110, url: "https://www.creality.com/products/ender-5-plus-3d-printer" }],
  [/^Creality Ender-5 S1 \d/, { hot: 300, bed: 110, url: "https://www.farnell.com/datasheets/3996626.pdf" }],
  [/^Creality Ender-5 Max/, { hot: 300, bed: 100, klipper: CREALITY, url: "https://www.creality.com/support/creality-ender-5-max" }],
  [/^Creality CR-6 Max/, { hot: 260, bed: 90, url: CR }], [/^Creality CR-6 SE/, { hot: 260, bed: 110, url: CR }], [/^Creality CR-10 (V3|Max)|^Creality CR-10S Pro/, { hot: 250, bed: 100, url: CR }],
  [/^Creality CR-10 Smart Pro|^Creality CR-M4 \d/, { hot: 300, bed: 100, url: CR }], [/^Creality CR-10 Smart/, { hot: 260, bed: 100, url: CR }],
  [/^Creality CR-10 SE/, { hot: 300, bed: 110, tip: "hardened", klipper: CREALITY, url: `${shop}blogs/all/creality-cr-10-se-printing-parameter-settings` }],
  [/^Creality Sermoon D3 Pro/, { hot: 300, bed: 120, closed: true, colours: 2, url: `${shop}products/sermoon-d3-pro-3d-printer` }], [/^Creality Sermoon D3/, { hot: 300, bed: 110, closed: true, url: `${shop}blogs/all/sermoon-d3-vs-d3-pro` }],
  [/^Creality Sermoon M300/, { hot: 300, bed: 100, url: "https://wiki.creality.com/products/fully-enclosed/sermoonm300/sermoon_m300_sm-001_%E8%AF%B4%E6%98%8E%E4%B9%A6(%E4%B8%AD%E6%96%87%EF%BC%89.pdf" }], [/^Creality Sermoon V1/, { hot: 250, bed: 80, closed: true, url: `${shop}blogs/all/creality-sermoon-v1-series-3d-printers-press-review-differences-and` }],
  // Elegoo. The Centauris speak Elegoo's own language, which isn't built in here.
  [/^Elegoo Centauri Carbon 2/, { hot: 350, bed: 110, tip: "hardened", closed: true, colours: 4, url: "https://www.matterhackers.com/store/l/elegoo-centauri-carbon-2-combo-3d-printer/sk/M6AN7MQE" }],
  [/^Elegoo Centauri Carbon/, { hot: 320, bed: 110, tip: "hardened", closed: true, colours: 4, url: "https://all3dp.com/1/the-elegoo-centauri-carbon-is-a-lot-of-3d-printer-for-300/" }],
  [/^Elegoo Centauri 2/, { hot: 350, bed: 110, tip: "hardened", colours: 4, url: "https://elegoo-downloads.oss-us-west-1.aliyuncs.com/tutorials/Centauri%202/Centauri%202%20User%20Manual%20English-V2.0.pdf" }], [/^Elegoo Centauri/, { hot: 320, bed: 100, tip: "hardened", url: "https://www.manualslib.de/manual/1348698/Elegoo-Centauri.html" }],
  [/^Elegoo Neptune 4 Max/, { hot: 300, bed: 85, klipper: NEPTUNE, url: "https://wiki.elegoo.com/faq/neptune-4-max-faq" }], [/^Elegoo Neptune 4/, { hot: 300, bed: 110, klipper: NEPTUNE, url: "https://www.matterhackers.com/store/l/elegoo-neptune-4-max-3d-printer/sk/MA708MT0" }],
  [/^Elegoo Neptune 3 (Pro|Plus|Max)/, { hot: 260, bed: 100, url: "https://www.elegoo.com/blogs/3d-printer-user-guide/neptune-3-series-comparison-pro-vs-plus-vs-max" }],
  [/^Elegoo OrangeStorm Giga/, { hot: 300, bed: 100, klipper: WEB, url: "https://download.elegoo.com/06%20FDM%20Printer/03%20OrangeStorm%20Giga/1.User%20Manual/OrangeStorm%20Giga-User%20Manual-V1.5-20240604.pdf" }],
  // Sovol
  [/^Sovol Zero/, { hot: 350, bed: 120, tip: "hardened", closed: true, klipper: WEB, url: "https://sovol3d.com/it/products/sovol-zero-3d-printer" }],
  [/^Sovol SV08 MAX/i, { hot: 300, bed: 100, klipper: WEB, url: "https://www.sovol3d.com/products/sovol-sv08-max-3d-printer" }], [/^Sovol SV08/, { hot: 300, bed: 100, klipper: WEB, url: "https://www.sovol3d.com/blogs/news/sovol-sv08-klipper-corexy-features-guide-3d-printing" }],
  [/^Sovol SV06 (Plus )?ACE/, { hot: 300, bed: 100, klipper: WEB, url: "https://www.sovol3d.com/products/sovol-sv06-ace" }], [/^Sovol SV07/, { hot: 300, bed: 100, klipper: WEB, url: "https://3dpros.com/printers/sovol-sv07" }],
  [/^Sovol SV06 (\d|High)/, { hot: 300, bed: 100, url: "https://clevercreations.org/sovol-sv06-3d-printer-review-specs/" }], [/^Sovol SV05/, { hot: 260, bed: 110, url: "https://all3dp.com/1/sovol-sv05-review-3d-printer-specs/" }],
  // Qidi
  [/^Qidi Q2/, { hot: 370, bed: 120, tip: "hardened", closed: true, colours: 16, klipper: WEB, url: QIDI }], [/^Qidi X-(Plus|Max) 4/, { hot: 370, bed: 120, tip: "hardened", closed: true, colours: 16, klipper: WEB, url: QIDI }],
  [/^Qidi X-Plus 5/, { hot: 370, bed: 120, tip: "hardened", closed: true, colours: 16, klipper: WEB, url: "https://qidi3d.com/pages/qidi-plus5-techspecs" }],
  [/^Qidi (Q1 Pro|X-Plus 3|X-Max 3)/, { hot: 350, bed: 120, tip: "hardened", closed: true, klipper: WEB, url: QIDI }], [/^Qidi X-Smart 3/, { hot: 300, bed: 120, tip: "hardened", closed: true, klipper: WEB, url: "https://qidi3d.com/pages/product-comparison-1" }],
  [/^Qidi X-Smart 5/, { hot: 300, bed: 80, tip: "hardened", url: "https://qidi3d.com/pages/makebuddy-smart5-techspecs" }], [/^Qidi X-(Max|Plus) \d\./, { tip: "hardened", closed: true, url: list("qidi-x-max") }], [/^Qidi X-CF Pro/, { tip: "hardened", closed: true, url: "https://www.3djake.com/qidi-tech/x-cf-pro" }], [/^Qidi/, { tip: "hardened" }],
  // Flashforge. Its own network language isn't built in here.
  // The two bigger nozzles are Flashforge's high-strength steel.
  [/^Flashforge Adventurer 5M Pro .*0\.[68]/, { hot: 280, bed: 110, tip: "hardened", closed: true, klipper: MOD, url: AD5M }], [/^Flashforge Adventurer 5M Pro/, { hot: 280, bed: 110, tip: "stainless", closed: true, klipper: MOD, url: AD5M }],
  [/^Flashforge Adventurer 5M .*0\.[68]/, { hot: 280, bed: 110, tip: "hardened", klipper: MOD, url: AD5M }], [/^Flashforge Adventurer 5M/, { hot: 280, bed: 110, tip: "stainless", klipper: MOD, url: AD5M }],
  [/^Flashforge AD5X/, { hot: 300, bed: 110, tip: "hardened", colours: 4, url: "https://www.flashforge.com/products/ad5x-3d-printer" }],
  [/^Flashforge Creator 5 Pro/, { hot: 320, bed: 120, tip: "hardened", closed: true, colours: 4, url: "https://www.flashforge.com/collections/all-products/products/flashforge-creator-5-pro" }], [/^Flashforge Creator 5/, { hot: 320, bed: 120, tip: "hardened", colours: 4, url: "https://wiki.flashforge.com/resource/pictures/creator5_en/quick_start_guide/260819-user_guide_for_c5-standard_version-fx.pdf" }],
  // It takes 300 °C with its high-temperature extruder only, so the limit stays the cautious one.
  [/^Flashforge Guider 2s/, { bed: 120, closed: true, url: "https://cdn.shopify.com/s/files/1/1745/6181/files/Guider_IIs-brochure.pdf" }],
  [/^Flashforge Guider 3 Ultra/, { hot: 350, bed: 120, tip: "hardened", closed: true, url: "https://cdn.shopify.com/s/files/1/0380/5149/files/Guider_3_Ultra_brochure_0818.pdf" }], [/^Flashforge Guider 4 Pro/, { closed: true, url: "https://all3dp.com/4/flashforge-reveals-the-guider-4-and-guider-4-pro-3d-printers/" }],
  [/^Flashforge Adventurer 4 .*HS/, { hot: 265, bed: 110, tip: "hardened", closed: true, url: "https://www.farnell.com/datasheets/3962579.pdf" }], [/^Flashforge Adventurer 4/, { hot: 265, bed: 110, closed: true, url: "https://www.farnell.com/datasheets/3962579.pdf" }],
  [/^Flashforge Adventurer 3/, { tip: "stainless", closed: true, url: list("flashforge-adventurer-3") }],
  // Artillery
  [/^Artillery Sidewinder X4/, { hot: 300, bed: 100, klipper: WEB, url: "https://3dwithus.com/?p=29773" }], [/^Artillery Sidewinder X3/, { hot: 300, bed: 100, url: "https://www.3djake.com/artillery/sidewinder-x3-plus" }],
  [/^Artillery M1 Pro/, { hot: 320, tip: "hardened", closed: true, url: "https://artillery3d.com/pages/m1" }],
  // Voron. Everyone builds their own, so the limits are those of the parts they chose.
  [/^Voron (0|2|Trident)/, { closed: true, klipper: WEB }], [/^Voron/, { klipper: WEB }],
];
const NEW = /^(Creality|Elegoo|Sovol|Qidi|Flashforge|Artillery|Voron) /;
/** What is known about a printer, or undefined for the brands kept in nozzles.ts. `colours` is 1 unless a source and its preset both say more. */
export function madeBy(printer: string): (Made & { colours: number }) | undefined {
  if (!NEW.test(printer)) return;
  const made = MADE.find(([r]) => r.test(printer))?.[1] ?? {};
  // The K1 swaps filament only with Creality's upgrade kit, which has presets of its own.
  return { ...made, colours: / with CFS /.test(printer) ? CFS : made.colours ?? 1 };
}
export type Part = "heater" | "side fan" | "exhaust fan";
const HEAT60 = /^(Bambu Lab X1E|Qidi Q1 Pro|Artillery M1 Pro|Creality K2 (Plus|Pro)) /;
/** What OrcaSlicer's preset says a printer has, and its maker says it hasn't. The preset itself stays as it is: the K2 runs its exhaust with the chamber command, and the Ender-3 V3 a second fan on the head with the one for a side fan. */
const HASNT: [RegExp, Part[], string][] = [
  [/^Anycubic Kobra (2 )?Neo /, ["heater", "exhaust fan"], "https://store.anycubic.com/products/kobra-2-neo"], [/^Anycubic Kobra 3 (V2 )?\d/, ["heater", "exhaust fan"], "https://wiki.anycubic.com/en/fdm-3d-printer/kobra-3-combo/introduction"],
  [/^Artillery Sidewinder X[34] /, ["heater", "exhaust fan"], "https://www.artillery3d.com/blogs/projects/artillery-sidewinder-x4-plus-in-depth-hands-on-review"],
  [/^Creality CR-10 SE /, ["heater", "exhaust fan"], "https://wiki.creality.com/en/cr-series/cr-10-se/parts-list"], [/^Creality Ender-3 V3 (Plus )?\d/, ["heater"], "https://www.creality.com/support/creality-ender-3-v3"],
  [/^Creality Hi /, ["heater"], "https://wiki.creality.com/en/cr-series/creality-hi/parts-list"], [/^Creality K2 \d/, ["heater"], "https://www.creality.com/products/k2-series"],
  [/^Flashforge AD5X /, ["heater", "side fan", "exhaust fan"], "https://wiki.flashforge.com/en/ad5x/manual/intro"], [/^Flashforge Creator 5 \d/, ["side fan"], "https://www.matterhackers.com/store/l/flashforge-creator-5-4-toolheads-multi-color-3d-printer/sk/MP0QQM94"],
  [/^Flashforge (Guider 4 \d|Adventurer A5 )/, ["heater"], "https://all3dp.com/4/flashforge-reveals-the-guider-4-and-guider-4-pro-3d-printers"], // open frames
  [/^Qidi X-Smart 3 /, ["heater", "side fan"], "https://qidi3d.com/pages/product-comparison"], [/^Elegoo Centauri 2 /, ["side fan"], "https://all3dp.com/4/elegoos-centauri-2-drops-the-enclosure-to-make-fast-four-color-printing-more-affordable"],
  [/^Bambu Lab P2S /, ["exhaust fan"], "https://wiki.bambulab.com/en/p2s/manual/p2s-faq"],
];
export const hasnt = (printer: string, part: Part) => HASNT.some(([r, parts]) => r.test(cleanName(printer)) && parts.includes(part));
/** The hottest the chamber gets, from the makers' pages: Bambu Lab for the X1E and its H2 printers, Creality for the K2 Plus and Pro, Artillery for the M1 Pro, Qidi, Anycubic for the S1 Max, Flashforge for the Creator 5 Pro. */
export const chamberMax = (printer: string) => HEAT60.test(cleanName(printer)) ? 60 : 65;
/** Its limits, and whether a source gives them. */
export const limits = (m: Made) => ({ hot: m.hot ?? Math.min(CAUTIOUS.hot, m.said?.hot ?? Infinity), bed: m.bed ?? Math.min(CAUTIOUS.bed, m.said?.bed ?? Infinity), sureHot: m.hot !== undefined, sureBed: m.bed !== undefined });

/** Names in OrcaSlicer's presets that don't follow its own pattern, made to: brand, model, kind of nozzle, size, "nozzle". */
export const cleanName = (name: string): string => NEW.test(name) ? name
  .replace(/_CFS-C/, " with CFS").replace(/ \((\d\.\d+ nozzle)\)$/i, " $1").replace("Guider4", "Guider 4").replace(/ HS Nozzle$/, " HS 0.4 nozzle")
  .replace(/ (\d\.\d+) (HF|High-Speed|Hardened Steel) nozzle$/i, " $2 $1 nozzle").replace(/ Nozzle$/, " nozzle") : name;
