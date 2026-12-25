# Prices, failures and waste

The figures in `src/prices.ts`, looked up on 25 December 2026. All in USD.

## How they were read

- Nearly all store pages refuse automated reading, so most figures come from a search engine's copy of the page, not the live page. Some copies are months old and a few older than a year. MatterHackers was read directly. Check the page before relying on a figure.
- The price is the store's regular price for one spool or bottle, before a sale. Where that was more than 1.6 times the price asked and nothing else confirmed it, the price asked is used. This applies to some Anycubic and Creality products.
- Where a page showed only one price, that one is used. It may be a sale price.
- Smaller and larger spools are scaled to 1 kg. Where the page gave no size, 1 kg is assumed: QIDI's PET-CF, PAHT-CF, UltraPA and PPS-CF, and Siraya Tech Magna Durable.
- Bambu Lab's are with a spool. A refill is about 3 USD less.
- Prusa's own shop showed prices at 15% off. PLA, PETG and rPLA here are worked back from that: 25.49 / 0.85 = 29.99.
- 3DJake's prices are without VAT.
- For the same product a shop can ask far more than the maker. MatterHackers asks 35.99 for Bambu PLA Basic.

## Where no price was found

The usual price of the type is used and marked "kind". It is a judgement from the middle of the lists below. If the slicer profile has a price that isn't a template's (20, 25.4, 27.82, 30, 34.65, 35.28) and is between half and twice the usual one, that is used instead, marked "kind" with `own`. Profiles give no date or currency for it.

Not found: all Power Resins but Gingiva, the dental and castable resins of Elegoo and Creality, and small brands such as FilAr, BETA, Goofoo and add:north. Voron sells no filament, and OrcaSlicer has no Sovol filament.

| Filament type | Usual per kg |
| --- | --- |
| PEEK / PEI / PEKK | 350 |
| PPS | 160 |
| PPA | 120 |
| PA CF | 90 |
| PA GF | 60 |
| PA | 60 |
| PC CF / GF | 60 |
| PC | 38 |
| PET-CF / GF | 55 |
| PETG / PCTG CF / GF | 30 |
| PVA / BVOH | 80 |
| HIPS | 23 |
| PEBA | 70 |
| TPU / TPE / TPS / FLEX / EVA / PLA FLEX | 38 |
| PP / PE CF / GF | 65 |
| PP / PE | 38 |
| AERO / -LW | 45 |
| ABS / ASA CF / GF | 30 |
| ASA | 30 |
| PLA CF / GF | 32 |
| PCTG | 30 |
| PVB | 60 |
| PHA | 28 |
| PET | 21 |
| PLA / ABS | 22 |
| Support material | 60 |
| PLA with an effect: silk, glow, metal, wood | 26 |

| Resin kind | Usual per kg |
| --- | --- |
| standard | 27 |
| abs-like | 27 |
| high-speed | 30 |
| plant-based | 33 |
| tough | 46 |
| water-wash | 29 |
| clear | 40 |
| flexible | 69 |
| castable | 130 |
| dental | 130 |
| other | 70 |

## Failed prints

| Material | Share of attempts that fail | Based on |
| --- | --- | --- |
| PLA | 10% | judgement, kept generous |
| PETG, PCTG, PET and anything else with fibres | 15% | judgement |
| ABS, ASA, HIPS, flexible, PVA, foaming | 20% | measured for ABS, the rest judgement |
| Nylon, PC, PP, PE, PPA, PPS, PEEK | 25% | judgement |
| Resin | 20% | measured on two printers |
| Flexible and castable resin | 25% | judgement |

- ABS: in an open university workshop, 19.0% of 106 kg of ABS went into failed prints, and 34.6% was wasted with supports. That is a share of mass, not of prints, from 2016. [Song and Telenko](https://utw10945.utweb.utexas.edu/sites/default/files/2016/099-Song.pdf)
- Resin: two low-cost printers failed 13.8% and 25.3% of 225 prints each. The test was paid for and designed by Formlabs, a competitor. [Formlabs](https://formlabs.com/white-papers/independently-tested-reliability-form-4/)
- Five UK organisations threw away 14 to 53% of their filament as failed or discarded prints, 33% in the middle. [Filamentive](https://www.filamentive.com/how-much-plastic-waste-does-3d-printing-really-generate/)
- No measured figures by filament type were found. A tuned recent printer with PLA likely fails less than 10%.

## Waste

| Material | On top of the slicer's grams | What it is |
| --- | --- | --- |
| Most filament | 5% | spool ends, loading and changing, strings, trimmings |
| Flexible, nylon, PC, PP, PVA | 8% | the same, plus more purging and spools spoilt by damp |
| Resin | 15% | left on the part and plate, in the vat and filter |
| Flexible resin | 20% | thicker, so more clings |

All four are judgements. No measurements were found. Resin calculators [assume 5 to 15%](https://print-calcs.pages.dev/resin-volume-calculator/).

The slicer's grams already include skirt, brim, prime tower and the start line. This was checked in 46 sliced jobs: these features appear in the list, and in the jobs compared the features added up to the total. None of those jobs had supports, so those were not checked. For resin, the volume includes supports and pad.

## Filaments

| Product | Price, USD | For | Per kg | Source |
| --- | --- | --- | --- | --- |
| Bambu PLA Basic | 19.99 | 1 kg | 19.99 | [maker](https://us.store.bambulab.com/collections/filament-sale/products/pla-basic-filament) |
| Bambu PLA Matte | 18.99 | 1 kg | 18.99 | [maker](https://us.store.bambulab.com/products/p1s) |
| Bambu PLA Silk+ | 18.99 | 1 kg | 18.99 | [maker](https://us.store.bambulab.com/products/pla-silk-upgrade) |
| Bambu PLA Tough+ | 23.99 | 1 kg | 23.99 | [maker](https://us.store.bambulab.com/products/pla-tough-upgrade) |
| Bambu PLA Pure | 19.99 | 1 kg | 19.99 | [maker](https://us.store.bambulab.com/products/pla-pure) |
| Bambu PLA Sparkle / Metal / Marble / Glow / Galaxy | 24.99 | 1 kg | 24.99 | [maker](https://us.store.bambulab.com/collections/all-filaments) |
| Bambu PLA Aero | 44.99 | 1 kg | 44.99 | [maker](https://us.store.bambulab.com/collections/all-filaments) |
| Bambu PLA-CF | 34.99 | 1 kg | 34.99 | [maker](https://us.store.bambulab.com/products/pla-cf) |
| Bambu PETG-CF | 34.99 | 1 kg | 34.99 | [maker](https://us.store.bambulab.com/products/petg-cf) |
| Bambu PETG HF | 18.99 | 1 kg | 18.99 | [maker](https://us.store.bambulab.com/products/petg-hf) |
| Bambu ABS | 18.99 | 1 kg | 18.99 | [maker](https://us.store.bambulab.com/products/abs-filament) |
| Bambu ABS-GF | 29.99 | 1 kg | 29.99 | [maker](https://us.store.bambulab.com/collections/engineering-filament) |
| Bambu ASA | 29.99 | 1 kg | 29.99 | [maker](https://us.store.bambulab.com/products/asa-filament) |
| Bambu ASA-Aero | 49.99 | 1 kg | 49.99 | [maker](https://us.store.bambulab.com/collections/asa-abs) |
| Bambu ASA-CF | 36.99 | 1 kg | 36.99 | [maker](https://us.store.bambulab.com/collections/asa-abs) |
| Bambu PC | 39.99 | 1 kg | 39.99 | [maker](https://us.store.bambulab.com/collections/pc-tpu) |
| Bambu PC FR | 54.99 | 1 kg | 54.99 | [maker](https://us.store.bambulab.com/collections/pc-tpu) |
| Bambu TPU 85A / 90A | 41.99 | 1 kg | 41.99 | [maker](https://us.store.bambulab.com/products/tpu-85a-tpu-90a) |
| Bambu TPU 95A HF | 41.99 | 1 kg | 41.99 | [maker](https://us.store.bambulab.com/collections/tpu) |
| Bambu TPU for AMS | 38.99 | 1 kg | 38.99 | [maker](https://us.store.bambulab.com/products/tpu-for-ams) |
| Bambu PAHT-CF | 94.99 | 1 kg | 94.99 | [maker](https://us.store.bambulab.com/products/paht-cf) |
| Bambu PA6-CF | 79.99 | 1 kg | 79.99 | [maker](https://us.store.bambulab.com/products/pa6-cf) |
| Bambu PA6-GF | 59.99 | 1 kg | 59.99 | [maker](https://us.store.bambulab.com/collections/pa-pet) |
| Bambu PET-CF | 44.99 | 0.5 kg | 89.98 | [maker](https://us.store.bambulab.com/collections/pa-pet) |
| Bambu PPA-CF | 149.99 | 0.75 kg | 199.99 | [maker](https://us.store.bambulab.com/products/ppa-cf) |
| Bambu PPS-CF | 129.99 | 0.75 kg | 173.32 | [maker](https://us.store.bambulab.com/products/pps-cf) |
| Bambu PVA | 39.99 | 0.5 kg | 79.98 | [maker](https://us.store.bambulab.com/products/pva) |
| Bambu Support For PLA/PETG / W | 34.99 | 0.5 kg | 69.98 | [maker](https://us.store.bambulab.com/products/support-for-pla-petg) |
| Bambu Support For PLA | 22.99 | 0.5 kg | 45.98 | [maker](https://us.store.bambulab.com/products/support-for-pla-new) |
| Bambu Support For PA/PET / G | 39.99 | 0.5 kg | 79.98 | [maker](https://us.store.bambulab.com/collections/support) |
| Bambu Support for ABS | 14.99 | 0.5 kg | 29.98 | [maker](https://us.store.bambulab.com/products/support-for-abs) |
| Prusament PLA | 29.99 | 1 kg | 29.99 | [maker](https://www.prusa3d.com/category/prusament-pla/) |
| Prusament PETG | 29.99 | 1 kg | 29.99 | [maker](https://www.prusa3d.com/category/prusament/) |
| Prusament rPLA | 30.99 | 1 kg | 30.99 | [maker](https://www.prusa3d.com/category/prusament-pla/) |
| Prusament PA11 Carbon Fiber | 155.55 | 0.8 kg | 194.44 | [maker](https://www.prusa3d.com/product/prusament-pa11-carbon-fiber-black-800g-nfc/) |
| Prusament ASA | 32.99 | 0.8 kg | 41.24 | [shop](https://www.printedsolid.com/collections/prusament) |
| Prusament PC Blend Carbon Fiber | 74.99 | 0.8 kg | 93.74 | [shop](https://www.printedsolid.com/products/prusament-pc-blend-carbon-fiber-black-800g-nfc) |
| Prusament PC Blend | 52.99 | 0.9 kg | 58.88 | [shop](https://www.printedsolid.com/products/prusament-pc-blend-jet-black-900g-nfc) |
| Prusament PVB | 30.99 | 0.5 kg | 61.98 | [shop](https://www.printedsolid.com/products/prusament-pvb-1-75mm-500g-dark-blue-transparent-1) |
| PolyLite PLA | 19.99 | 1 kg | 19.99 | [maker](https://shop.polymaker.com/products/polylite-pla) |
| PolyLite ABS | 19.99 | 1 kg | 19.99 | [maker](https://shop.polymaker.com/pages/polymaker-bundle-builder) |
| PolyLite / Polymaker PETG | 18.99 | 1 kg | 18.99 | [maker](https://shop.polymaker.com/collections/best-sellers) |
| PolyLite ASA | 25.99 | 1 kg | 25.99 | [maker](https://shop.polymaker.com/collections/polymaker-3d-printer-filament) |
| PolyLite / Polymaker PLA Pro | 26.99 | 1 kg | 26.99 | [maker](https://shop.polymaker.com/products/polymaker-pla-pro) |
| Polymaker PLA Pro Metallic | 25.99 | 1 kg | 25.99 | [maker](https://shop.polymaker.com/products/polylite-metallic-pla-pro) |
| Polymaker HT-PLA / PLA-HT | 25.99 | 1 kg | 25.99 | [maker](https://shop.polymaker.com/collections/pla-filament) |
| Polymaker HT-PLA-GF | 30.99 | 1 kg | 30.99 | [maker](https://shop.polymaker.com/pages/bfcm-sale-2026) |
| PolySonic PLA | 19.99 | 1 kg | 19.99 | [maker](https://shop.polymaker.com/products/polysonic-pla) |
| Polymaker CoPA | 49.99 | 0.75 kg | 66.65 | [maker](https://shop.polymaker.com/products/polymide-copa/) |
| Panchroma PLA Matte / PolyTerra PLA | 18.99 | 1 kg | 18.99 | [maker](https://us.polymaker.com/products/panchroma-matte) |
| PolyTerra Dual PLA | 22.99 | 1 kg | 22.99 | [maker](https://us.polymaker.com/collections/in-stock) |
| Panchroma / PolyTerra PLA Marble | 20.99 | 1 kg | 20.99 | [maker](https://shop.polymaker.com/pages/bfcm-sale-2026) |
| Panchroma PLA Silk | 19.99 | 1 kg | 19.99 | [maker](https://us.polymaker.com/collections/pla) |
| Panchroma PLA Satin | 19.99 | 1 kg | 19.99 | [maker](https://shop.polymaker.com/pages/polymaker-bundle-builder) |
| Panchroma PLA | 18.99 | 1 kg | 18.99 | [maker](https://us.polymaker.com/collections/pla) |
| Panchroma / PolyLite PLA Galaxy | 24.99 | 1 kg | 24.99 | [maker](https://shop.polymaker.com/products/panchroma-galaxy) |
| Panchroma / PolyLite PLA Starlight | 29.99 | 1 kg | 29.99 | [maker](https://us.polymaker.com/products/panchroma-starlight) |
| Panchroma / PolyLite PLA Neon | 24.99 | 1 kg | 24.99 | [maker](https://shop.polymaker.com/products/panchroma-neon) |
| Panchroma / PolyLite PLA Glow / Panchroma PLA Metallic / UV Shift | 24.99 | 1 kg | 24.99 | [maker](https://shop.polymaker.com/pages/polymaker-bundle-builder) |
| Fiberon PA6-CF | 52.99 | 1 kg | 52.99 | [maker](https://shop.polymaker.com/products/fiberon-pa6-cf20) |
| Fiberon PA12-CF | 69.99 | 0.5 kg | 139.98 | [maker](https://shop.polymaker.com/products/fiberon-pa12-cf10) |
| Fiberon PET-CF | 44.99 | 1 kg | 44.99 | [maker](https://shop.polymaker.com/products/fiberon-pet-cf17) |
| Fiberon PETG-rCF | 19.99 | 0.5 kg | 39.98 | [maker](https://shop.polymaker.com/products/fiberon-petg-rcf08) |
| Fiberon PETG-ESD | 59.99 | 1 kg | 59.99 | [shop](https://www.matterhackers.com/store/c/polymaker-fiberon-filament) |
| Fiberon PA612-CF | 49.99 | 1 kg | 49.99 | [shop](https://www.matterhackers.com/store/c/polymaker-fiberon-filament) |
| Fiberon PA6-GF | 29.99 | 0.5 kg | 59.98 | [shop](https://wargameportal.com/products/polymaker-fiberon-engineering-filament-pa6-gf25-500g) |
| Elegoo PLA / PLA Basic | 13.99 | 1 kg | 13.99 | [maker](https://us.elegoo.com/products/pla-filament-1-75mm-colored-1kg) |
| Elegoo PLA+ | 14.99 | 1 kg | 14.99 | [maker](https://us.elegoo.com/collections/filaments) |
| Elegoo Rapid PLA+ | 15.99 | 1 kg | 15.99 | [maker](https://us.elegoo.com/collections/filaments) |
| Elegoo PLA Silk / Matte | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/pages/elegoo-filaments) |
| Elegoo PLA Wood / Marble | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/collections/1kg-filament) |
| Elegoo PLA Galaxy | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/products/galaxy-pla-filament-1-75mm-colored-1kg) |
| Elegoo PLA Glow | 19.99 | 1 kg | 19.99 | [maker](https://us.elegoo.com/collections/1kg-filament) |
| Elegoo PLA Sparkle | 20.99 | 1 kg | 20.99 | [maker](https://us.elegoo.com/collections/tiered-bulk-sale-filament) |
| Elegoo PLA-CF | 21.99 | 1 kg | 21.99 | [maker](https://us.elegoo.com/collections/filaments) |
| Elegoo PETG PRO / Rapid PETG / PETG Translucent | 13.99 | 1 kg | 13.99 | [maker](https://us.elegoo.com/collections/petg-filaments) |
| Elegoo PETG-CF | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/products/petg-cf-filament-1-75mm-colored-1kg) |
| Elegoo PETG-GF | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/products/petg-gf-filament-1-75mm-colored-1kg) |
| Elegoo ABS | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/collections/1kg-filament) |
| Elegoo ASA | 16.99 | 1 kg | 16.99 | [maker](https://us.elegoo.com/collections/filaments) |
| Elegoo ASA-CF | 22.99 | 1 kg | 22.99 | [maker](https://us.elegoo.com/pages/elegoo-filaments) |
| Elegoo Rapid TPU 95A | 22.99 | 1 kg | 22.99 | [maker](https://us.elegoo.com/pages/elegoo-filaments) |
| Elegoo TPU 95A | 17.99 | 1 kg | 17.99 | [maker](https://us.elegoo.com/products/tpu-filament-1-75mm-colored-1kg) |
| Elegoo PC | 29.99 | 1 kg | 29.99 | [maker](https://us.elegoo.com/pages/elegoo-filaments) |
| Elegoo PC-FR | 34.99 | 1 kg | 34.99 | [maker](https://us.elegoo.com/products/pc-fr) |
| Elegoo PET-CF | 36 | 1 kg | 36 | [maker](https://us.elegoo.com/collections/filaments) |
| Elegoo PAHT-CF | 55.99 | 1 kg | 55.99 | [maker](https://us.elegoo.com/products/paht-cf-filament-1-75mm-colored-1kg) |
| Anycubic PLA | 22.99 | 1 kg | 22.99 | [maker](https://store.anycubic.com/collections/filaments) |
| Anycubic PLA High Speed | 22 | 1 kg | 22 | [maker](https://store.anycubic.com/collections/filaments) |
| Anycubic PLA+ | 23.99 | 1 kg | 23.99 | [maker](https://store.anycubic.com/products/pla-plus-filament) |
| Anycubic PLA Matte | 29.99 | 1 kg | 29.99 | [maker](https://store.anycubic.com/products/matte-pla-filament) |
| Anycubic PLA Silk / Slik | 29.99 | 1 kg | 29.99 | [maker](https://store.anycubic.com/collections/materials/products/silk-pla-filament) |
| Anycubic PLA Glow | 23.99 | 1 kg | 23.99 | [maker](https://store.anycubic.com/products/pla-glow) |
| Anycubic PLA-CF | 35.09 | 1 kg | 35.09 | [maker](https://store.anycubic.com/products/pla-cf-filament) |
| Anycubic PETG | 24.99 | 1 kg | 24.99 | [maker](https://store.anycubic.com/products/petg-filament) |
| Anycubic ASA | 23.99 | 1 kg | 23.99 | [maker](https://store.anycubic.com/products/asa-filament) |
| Anycubic ABS | 19.99 | 1 kg | 19.99 | [maker](https://store.anycubic.com/collections/filaments) |
| Anycubic TPU[ 95A] | 23.99 | 1 kg | 23.99 | [maker](https://store.anycubic.com/products/tpu-filament) |
| [Creality ]Hyper PLA | 19.99 | 1 kg | 19.99 | [maker](https://store.creality.com/products/hyper-series-pla-3d-printing-filament-1kg) |
| [Creality ]Hyper PLA-CF | 34.25 | 1 kg | 34.25 | [maker](https://store.creality.com/collections/materials) |
| [Creality ]Hyper ABS | 29.99 | 1 kg | 29.99 | [maker](https://store.creality.com/products/hyper-abs) |
| Hyper PETG | 25.99 | 1 kg | 25.99 | [maker](https://store.creality.com/collections/filament) |
| Hyper PETG-CF | 29.9 | 1 kg | 29.9 | [maker](https://store.creality.com/products/hyper-petg-cf-3d-printing-filament-1kg) |
| Hyper PC | 22.99 | 1 kg | 22.99 | [maker](https://store.creality.com/collections/hyper-series) |
| Hyper PPA-CF | 89.99 | 1 kg | 89.99 | [maker](https://store.creality.com/products/ppa-cf-filament-1-75mm-1kg) |
| Hyper L-W PLA | 22.99 | 1 kg | 22.99 | [maker](https://store.creality.com/products/hyper-lightweight-pla-3d-printing-filament-1kg) |
| Hyper Luminous | 28.9 | 1 kg | 28.9 | [maker](https://store.creality.com/collections/pla) |
| Hyper Stardust | 26.9 | 1 kg | 26.9 | [maker](https://store.creality.com/collections/pla) |
| HP-ASA | 29.99 | 1 kg | 29.99 | [maker](https://store.creality.com/collections/filament) |
| HP-TPU | 35.99 | 1 kg | 35.99 | [maker](https://store.creality.com/collections/filament) |
| CR-PLA Carbon | 28.99 | 1 kg | 28.99 | [maker](https://store.creality.com/products/cr-pla-carbon-3d-printing-filament-1kg) |
| CR-Silk / Creality Silk PLA | 28.99 | 1 kg | 28.99 | [maker](https://store.creality.com/collections/filament) |
| CR-Wood | 30.99 | 1 kg | 30.99 | [maker](https://store.creality.com/products/cr-wood-printing-filament-1-75mm-1kg) |
| CR-PETG | 15.99 | 1 kg | 15.99 | [maker](https://store.creality.com/collections/filament) |
| Ender-PLA | 16.99 | 1 kg | 16.99 | [maker](https://store.creality.com/collections/ender-pla-filament) |
| Soleyin Ultra PLA | 16.99 | 1 kg | 16.99 | [maker](https://store.creality.com/collections/pla) |
| QIDI PLA Rapido | 17.99 | 1 kg | 17.99 | [maker](https://us.qidi3d.com/products/qidi-tech-pla-filament) |
| QIDI PLA Basic | 16.99 | 1 kg | 16.99 | [maker](https://us.qidi3d.com/collections/common-filaments) |
| QIDI PLA [Rapido ]Silk | 27.99 | 1 kg | 27.99 | [maker](https://us.qidi3d.com/products/silk-pla-rapido-filament) |
| QIDI PLA Rapido Metal | 27.99 | 1 kg | 27.99 | [maker](https://us.qidi3d.com/collections/on-sale) |
| QIDI PLA Rapido Matte | 17.99 | 1 kg | 17.99 | [maker](https://us.qidi3d.com/pages/filament-bulk-sale) |
| QIDI WOOD Rapido | 29.99 | 1 kg | 29.99 | [maker](https://us.qidi3d.com/collections/common-filaments) |
| QIDI PETG Basic / Translucent | 16.99 | 1 kg | 16.99 | [maker](https://us.qidi3d.com/collections/common-filaments) |
| QIDI PETG Rapido | 17.99 | 1 kg | 17.99 | [maker](https://us.qidi3d.com/collections/common-filaments) |
| QIDI PETG Tough | 29.99 | 1 kg | 29.99 | [maker](https://us.qidi3d.com/collections/common-filaments) |
| QIDI ABS Rapido | 17.99 | 1 kg | 17.99 | [maker](https://us.qidi3d.com/collections/common-filaments) |
| QIDI ABS Odorless | 29.99 | 1 kg | 29.99 | [maker](https://us.qidi3d.com/collections/common-filaments) |
| QIDI ABS-GF25 | 23.99 | 0.5 kg | 47.98 | [maker](https://us.qidi3d.com/collections/special-price-filament-1) |
| QIDI ASA | 29.99 | 1 kg | 29.99 | [maker](https://us.qidi3d.com/collections/common-filaments/products/qidi-asa-filament) |
| QIDI ASA-Aero | 49.99 | 1 kg | 49.99 | [maker](https://us.qidi3d.com/collections/on-sale) |
| QIDI PC[-/]ABS-FR | 39.99 | 1 kg | 39.99 | [maker](https://us.qidi3d.com/collections/industrial-grade-composites) |
| QIDI TPU 95A-HF | 41.99 | 1 kg | 41.99 | [maker](https://us.qidi3d.com/products/qidi-tpu95a-hf-filament) |
| QIDI PET-CF | 62.99 | 1 kg | 62.99 | [maker](https://us.qidi3d.com/collections/special-price-filament-1) |
| QIDI PAHT-CF | 94.99 | 1 kg | 94.99 | [maker](https://us.qidi3d.com/collections/special-price-filament-1) |
| QIDI PA12-CF | 99.99 | 1 kg | 99.99 | [maker](https://us.qidi3d.com/collections/high-performance-filaments) |
| QIDI UltraPA-CF25 | 129.99 | 1 kg | 129.99 | [maker](https://us.qidi3d.com/products/ultrapa-cf25-filament) |
| QIDI UltraPA | 69.99 | 1 kg | 69.99 | [maker](https://us.qidi3d.com/products/qidi-nylon-filament-ultrapa) |
| QIDI PPS-CF | 129.99 | 1 kg | 129.99 | [maker](https://us.qidi3d.com/collections/industrial-grade-composites) |
| Flashforge HS PLA | 26.99 | 1 kg | 26.99 | [maker](https://www.flashforge.com/products/hs-pla) |
| Flashforge PLA Basic | 25.99 | 1 kg | 25.99 | [maker](https://www.flashforge.com/products/pla-basic) |
| Flashforge PLA Pro | 24.99 | 1 kg | 24.99 | [maker](https://www.flashforge.com/products/pla-pro) |
| Flashforge PLA[ -]Silk | 26.99 | 1 kg | 26.99 | [maker](https://www.flashforge.com/collections/filament) |
| Flashforge PLA-CF | 25.99 | 1 kg | 25.99 | [maker](https://www.flashforge.com/products/pla-cf) |
| Flashforge HS PETG | 22.99 | 1 kg | 22.99 | [maker](https://www.flashforge.com/products/hs-petg) |
| Flashforge PETG-CF | 25.99 | 1 kg | 25.99 | [maker](https://www.flashforge.com/products/flashforge-petg-cf) |
| Flashforge ASA[ Basic] | 29.99 | 1 kg | 29.99 | [maker](https://www.flashforge.com/products/asa) |
| Flashforge ASA-CF | 25.99 | 1 kg | 25.99 | [maker](https://www.flashforge.com/collections/asa) |
| Flashforge PLA | 21.99 | 1 kg | 21.99 | [shop](https://www.flashforgeshop.com/product-category/890) |
| Flashforge PLA Matte | 19.99 | 1 kg | 19.99 | [shop](https://www.flashforgeshop.com/product-category/890) |
| Flashforge PLA Galaxy | 27.99 | 1 kg | 27.99 | [shop](https://www.flashforgeshop.com/product-category/890) |
| Flashforge PETG | 18.99 | 1 kg | 18.99 | [shop](https://www.flashforgeshop.com/product-category/890) |
| Flashforge PETG Pro | 20.99 | 1 kg | 20.99 | [shop](https://www.flashforgeshop.com/product-category/890) |
| Flashforge ABS | 18.99 | 1 kg | 18.99 | [shop](https://www.flashforgeshop.com/product-category/890) |
| Artillery PLA Basic | 15.99 | 1 kg | 15.99 | [maker](https://www.artillery3d.com/pages/filament-sale) |
| Artillery PLA Silk | 19.99 | 1 kg | 19.99 | [maker](https://www.artillery3d.com/pages/filament-sale) |
| Artillery PLA Matte | 17.99 | 1 kg | 17.99 | [maker](https://www.artillery3d.com/products/pla-matte) |
| Artillery PLA-CF | 29.99 | 1 kg | 29.99 | [maker](https://www.artillery3d.com/collections/3d-printed-filament) |
| Artillery PETG Basic | 17.99 | 1 kg | 17.99 | [maker](https://www.artillery3d.com/collections/3d-printed-filament) |
| Artillery ABS | 17.99 | 1 kg | 17.99 | [maker](https://www.artillery3d.com/collections/3d-printed-filament) |
| Overture PLA | 22.99 | 1 kg | 22.99 | [maker](https://overture3d.com/products/overture-pla) |
| Overture Matte PLA | 23.99 | 1 kg | 23.99 | [maker](https://overture3d.com/products/overture-matte-pla) |
| Overture Rock PLA | 26.99 | 1 kg | 26.99 | [maker](https://overture3d.com/collections/rock-pla) |
| Overture Super PLA+ | 31.99 | 1 kg | 31.99 | [maker](https://overture3d.com/products/overture-super-pla-3d-printer-filament-1-75mm) |
| Overture Easy PLA | 20.99 | 1 kg | 20.99 | [maker](https://overture3d.com/collections/pla-series) |
| Overture ASA | 30.99 | 1 kg | 30.99 | [maker](https://overture3d.com/products/overture-asa-filament-1-75mm) |
| Overture TPU | 31.99 | 1 kg | 31.99 | [maker](https://overture3d.com/products/overture-tpu) |
| SUNLU PLA+[ 2.0] | 18.99 | 1 kg | 18.99 | [maker](https://store.sunlu.com/products/moq-6kg-pla-2-0-upgraded-pla-pla-plus-3d-printer-filament-1kg) |
| SUNLU PETG | 18.99 | 1 kg | 18.99 | [maker](https://store.sunlu.com/products/petg-v2-3d-printer-filament-1kg) |
| SUNLU PLA Matte | 18.99 | 1 kg | 18.99 | [maker](https://store.sunlu.com/collections/sunlu-basic-filaments) |
| SUNLU Silk PLA+ | 29.99 | 1 kg | 29.99 | [maker](https://store.sunlu.com/pages/sunlu-spring-sale-3d-printing-deals) |
| SUNLU PLA Marble | 31.99 | 1 kg | 31.99 | [maker](https://store.sunlu.com/pages/sunlu-daily-deals) |
| eSUN PLA+ | 22.99 | 1 kg | 22.99 | [maker](https://esun3dstore.com/products/esun-pla-1-75mm-3d-filament-1kg-all-colors) |
| eSUN PLA-Basic | 18.99 | 1 kg | 18.99 | [maker](https://esun3dstore.com/products/epla) |
| eSUN PLA-Matte | 21.99 | 1 kg | 21.99 | [maker](https://esun3dstore.com/collections/pla-series-1) |
| eSUN PLA-Marble | 28.99 | 1 kg | 28.99 | [maker](https://esun3dstore.com/products/epla-marble) |
| eSUN ePLA / PLA-LW | 36.99 | 1 kg | 36.99 | [maker](https://esun3dstore.com/collections/3d-filament) |
| eSUN PLA-Silk | 21.99 | 1 kg | 21.99 | [maker](https://esun3dstore.com/collections/pla-series-1) |
| eSUN PLA-Lite | 17.99 | 1 kg | 17.99 | [maker](https://esun3dstore.com/collections/hot-sales) |
| eSUN PLA-CF | 31.99 | 1 kg | 31.99 | [maker](https://esun3dstore.com/collections/engineering-filament) |
| eSUN PETG | 22.99 | 1 kg | 22.99 | [maker](https://esun3dstore.com/collections/3d-filament) |
| eSUN PETG-Basic | 18.99 | 1 kg | 18.99 | [maker](https://esun3dstore.com/collections/petg) |
| eSUN PETG+HS | 21.99 | 1 kg | 21.99 | [maker](https://esun3dstore.com/collections/petg) |
| eSUN ABS+ | 22.99 | 1 kg | 22.99 | [maker](https://esun3dstore.com/collections/hot-sales) |
| eSUN ASA+ | 24.99 | 1 kg | 24.99 | [maker](https://esun3dstore.com/collections/engineering-filament) |
| 3D-Fuel Standard PLA | 22.95 | 1 kg | 22.95 | [maker](https://www.3dfuel.com/shop) |
| 3D-Fuel Tough Pro PLA | 28.95 | 1 kg | 28.95 | [maker](https://www.3dfuel.com/shop) |
| 3D-Fuel Pro PETG | 24.95 | 1 kg | 24.95 | [maker](https://www.3dfuel.com/collections/1-75mm-petg) |
| 3D-Fuel Pro PCTG | 28.95 | 1 kg | 28.95 | [maker](https://www.3dfuel.com/collections/1-75mm-pro-pctg) |
| 3D-Fuel Pro PETG Refuel | 21.9 | 1 kg | 21.9 | [maker](https://www.3dfuel.com/products/refuel-3d-fuel-recycled-petg-filament-1-75mm) |
| 3D-Fuel Standard PLA Refuel | 19.9 | 1 kg | 19.9 | [maker](https://www.3dfuel.com/products/refuel-pla-recycled-filament) |
| 3D-Fuel Tough Pro Refuel | 22.9 | 1 kg | 22.9 | [maker](https://www.3dfuel.com/products/refuel-pla-recycled-filament) |
| COEX PLA | 22 | 1 kg | 22 | [maker](https://coex3d.com/collections/3d-filaments) |
| COEX PLA PRIME | 21 | 1 kg | 21 | [maker](https://coex3d.com/collections/pla-filament) |
| COEX PETG | 30 | 1 kg | 30 | [maker](https://coex3d.com/collections/petg-filament) |
| COEX ABS | 28 | 1 kg | 28 | [maker](https://coex3d.com/collections/abs-filament) |
| COEX ABS PRIME | 32 | 1 kg | 32 | [maker](https://coex3d.com/collections/abs-filament) |
| COEX ASA PRIME | 30 | 1 kg | 30 | [maker](https://coex3d.com/collections/3d-filaments) |
| COEX TPE 30 / 40 / 60D | 80 | 1 kg | 80 | [maker](https://coex3d.com/collections/coexflex) |
| Numakers PLA+ | 20.99 | 1 kg | 20.99 | [maker](https://numakers.com/products/pla-filament) |
| JAYO PLA Classic / PETG | 17.69 | 1.1 kg | 16.08 | [shop](https://www.ebay.com/str/jayoofficialstore) |
| Recycling Fabrik rPLA | 28.19 | 1 kg | 28.19 | [shop](https://www.3djake.com/recycling-fabrik/rpla-premium) |

## Resins

| Product | Price, USD | For | Per kg | Source |
| --- | --- | --- | --- | --- |
| Elegoo Standard Resin 1.0 | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/collections/resin/products/elegoo-standard-resin) |
| Elegoo Standard Resin 2.0 | 19.99 | 1 kg | 19.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo 8K Standard | 21.99 | 1 kg | 21.99 | [maker](https://us.elegoo.com/collections/3d-printing/8k-resin) |
| Elegoo 8K ABS-Like [Resin ]3.0 | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/collections/tiered-bulk-sale-resin) |
| Elegoo ABS-Like Resin 3.0 Pro | 19.99 | 1 kg | 19.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo ABS-Like Resin 3.0 + | 18.99 | 1 kg | 18.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo ABS-Like Resin 3.0 | 17.99 | 1 kg | 17.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo ABS-Like Ultra | 21.99 | 1 kg | 21.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo 8K Water Washable 2.0 | 25.99 | 1 kg | 25.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo Water Washable 2.0 | 22.99 | 1 kg | 22.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo Water Washable Resin | 24.99 | 1 kg | 24.99 | [maker](https://us.elegoo.com/products/elegoo-water-washable-resin) |
| Elegoo Standard Plant-based | 24.99 | 1 kg | 24.99 | [maker](https://us.elegoo.com/collections/resin/resin%20new) |
| Elegoo Tough | 28.99 | 1 kg | 28.99 | [maker](https://us.elegoo.com/pages/elegoo-resins) |
| Elegoo Rapid Standard | 21.99 | 1 kg | 21.99 | [maker](https://us.elegoo.com/products/rapid-standard-resin-grey-1kg) |
| Anycubic Standard Resin | 29 | 1 kg | 29 | [maker](https://store.anycubic.com/products/colored-uv-resin-for-photon-series) |
| Anycubic 16K Standard | 23.99 | 1 kg | 23.99 | [maker](https://store.anycubic.com/products/16k-standard-resin) |
| Anycubic High Clear | 45.99 | 1 kg | 45.99 | [maker](https://store.anycubic.com/products/high-clear-resin) |
| Anycubic Plant-Based Resin 2.0 | 35.99 | 1 kg | 35.99 | [maker](https://store.anycubic.com/products/plant-based-uv-resin) |
| Anycubic Plant-Based Resin+ | 44 | 1 kg | 44 | [maker](https://store.anycubic.com/products/anycubic-plant-based-uv-resin) |
| Anycubic Rigid 100 | 29.15 | 1 kg | 29.15 | [maker](https://store.anycubic.com/products/rigid-100-resin) |
| Anycubic Bio | 29.99 | 1 kg | 29.99 | [maker](https://store.anycubic.com/products/bio-resin) |
| Anycubic ABS-Like Resin Pro 2 | 38.99 | 1 kg | 38.99 | [maker](https://store.anycubic.com/products/abs-like-resin-pro-2) |
| Anycubic ABS-Like Resin 2.0 | 32.99 | 1 kg | 32.99 | [maker](https://store.anycubic.com/products/abs-like-resin-2-0) |
| Anycubic Tough Resin 2.0 | 49.99 | 1 kg | 49.99 | [maker](https://store.anycubic.com/products/tough-resin-2) |
| Anycubic Tough Resin Ultra | 31.99 | 1 kg | 31.99 | [maker](https://store.anycubic.com/products/tough-resin-ultra) |
| Anycubic Water-Wash Resin | 35.99 | 1 kg | 35.99 | [maker](https://store.anycubic.com/products/water-wash-resin) |
| Siraya Tech Fast Tough | 45.99 | 1 kg | 45.99 | [maker](https://siraya.tech/products/siraya-tech-fast-tough-abs-like-resin) |
| Siraya Tech Fast | 36.99 | 1 kg | 36.99 | [maker](https://siraya.tech/products/fast-abs-like) |
| Siraya Tech Blu | 45.99 | 1 kg | 45.99 | [maker](https://siraya.tech/) |
| Siraya Tech Tenacious | 65 | 1 kg | 65 | [maker](https://siraya.tech/products/tenacious-resin-flexible-resin) |
| Siraya Tech Simple | 35.99 | 1 kg | 35.99 | [maker](https://siraya.tech/collections/all-products) |
| Siraya Tech Sculpt | 41.99 | 1 kg | 41.99 | [maker](https://siraya.tech/collections/engineering-resin) |
| Siraya Tech Cast | 75 | 1 kg | 75 | [maker](https://siraya.tech/products/cast-castable-resin) |
| Siraya Tech Rebound | 65 | 1 kg | 65 | [maker](https://siraya.tech/products/rebound-55a-fast-rebound-resin) |
| Siraya Tech Magna | 36.99 | 1 kg | 36.99 | [maker](https://siraya.tech/) |
| Phrozen Aqua 8K / Resin Gray -8k | 33 | 1 kg | 33 | [maker](https://us.phrozen3d.com/collections/outlet) |
| Phrozen Aqua Hyperfine | 36 | 1 kg | 36 | [maker](https://us.phrozen3d.com/collections/outlet) |
| Phrozen Aqua Macaroon | 25 | 1 kg | 25 | [maker](https://us.phrozen3d.com/products/phrozen-standard-aqua-macaroon-resin) |
| Phrozen Aqua Clear Plus | 32 | 1 kg | 32 | [maker](https://global.phrozen3d.com/products/phrozen-standard-aqua-clear-plus-resin) |
| Phrozen Aqua Resin[ - Clear] | 31.99 | 1 kg | 31.99 | [maker](https://global.phrozen3d.com/products/aqua-resin) |
| Phrozen Aqua 4K | 37.99 | 1 kg | 37.99 | [shop](https://www.matterhackers.com/store/l/phrozen-aqua-4k-resin-gray-1kg/sk/M3QR2FY9) |
| Phrozen RPG | 41 | 1 kg | 41 | [maker](https://us.phrozen3d.com/products/phrozen-high-resolution-rpg-resin-beige-1kg) |
| Phrozen Speed Plus | 33 | 1 kg | 33 | [maker](https://us.phrozen3d.com/collections/outlet) |
| Phrozen Speed Resin | 29 | 1 kg | 29 | [maker](https://us.phrozen3d.com/collections/outlet) |
| Phrozen ABS-Like Resin | 25 | 1 kg | 25 | [maker](https://us.phrozen3d.com/products/abs-like-resin) |
| Phrozen Water-Washable Resin | 29 | 1 kg | 29 | [maker](https://us.phrozen3d.com/products/water-washable-resin) |
| Phrozen Water Washable Tough | 33 | 1 kg | 33 | [maker](https://us.phrozen3d.com/products/water-washable-tough-resin) |
| Phrozen Protowhite | 115 | 1 kg | 115 | [maker](https://global.phrozen3d.com/products/protowhite-tough-resin) |
| Phrozen SC-801 | 164.99 | 1 kg | 164.99 | [shop](https://top3dshop.com/3d-printer-resins/phrozen-resins/) |
| Phrozen Beige Low-Irritation | 99.99 | 1 kg | 99.99 | [shop](https://top3dshop.com/3d-printer-resins/phrozen-resins/) |
| Phrozen Nylon-Green | 179.99 | 1 kg | 179.99 | [shop](https://top3dshop.com/3d-printer-resins/phrozen-resins/) |
| Phrozen Wax-like Green | 90.95 | 0.5 kg | 181.9 | [shop](https://top3dshop.com/3d-printer-resins/phrozen-resins/) |
| BlueCast Phrozen Wax | 99 | 0.5 kg | 198 | [shop](https://top3dshop.com/product/phrozen-wax-blue-castable-resin-500g) |
| Creality-HALOT Fast | 35.99 | 1 kg | 35.99 | [maker](https://store.creality.com/products/fast-resin-uv-curable-resin-1kg) |
| Creality Standard Rigid Resin | 25.99 | 1 kg | 25.99 | [maker](https://store.creality.com/collections/standard-rigid-resin) |
| Sunlu Standard | 15.99 | 1 kg | 15.99 | [maker](https://store.sunlu.com/collections/standard-resin) |
| Prusament Resin Model Solid | 69 | 1 kg | 69 | [maker](https://www.prusa3d.com/product/prusament-resin-model-solid-grey-1-kg/) |
| Prusament Resin Flex80 | 69 | 1 kg | 69 | [maker](https://www.prusa3d.com/product/prusament-resin-flex80-black-1kg/) |
| Prusament Resin Impact65 | 69 | 1 kg | 69 | [maker](https://www.prusa3d.com/product/prusament-resin-impact65-black-1kg/) |
| Prusament Resin Basic | 32.99 | 1 kg | 32.99 | [maker](https://www.prusa3d.com/product/prusament-resin-basic-grey-1kg/) |
| Prusament Resin BioBased60 | 79.99 | 1 kg | 79.99 | [shop](https://www.printedsolid.com/products/prusament-resin-biobased60-ivory-white-1kg) |
| Liqcreate Rigid Pro | 115 | 1 kg | 115 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-engineering-resins) |
| Liqcreate Flame Retardant | 150 | 1 kg | 150 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-engineering-resins) |
| Liqcreate Strong-X / Dental Model Pro / Gingiva Mask | 175 | 1 kg | 175 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-engineering-resins) |
| Liqcreate ESD / Flexible-X / Clear Impact / Tough-X / Elastomer-X | 155 | 1 kg | 155 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-engineering-resins) |
| Liqcreate Composite-X | 205 | 1.5 kg | 136.67 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-engineering-resins) |
| Liqcreate Premium Tough / White / Black | 110 | 1 kg | 110 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-premium-resins) |
| Liqcreate Premium Model | 115 | 1 kg | 115 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-premium-resins) |
| Liqcreate Separation Model | 133 | 1 kg | 133 | [shop](https://www.matterhackers.com/store/c/3d-printer-resins/liqcreate-premium-resins) |
| Liqcreate Wax Castable / Bio-Med Clear | 125 | 1 kg | 125 | [shop](https://www.matterhackers.com/store/c/1kg-of-3d-printer-photopolymer-resins) |
| Liqcreate Premium Flex | 83.61 | 1 kg | 83.61 | [shop](https://www.3djake.com/liqcreate/premium-flex) |
| Liqcreate Bio-Med Flex | 126.32 | 1 kg | 126.32 | [shop](https://www.3djake.com/liqcreate/bio-med-flex) |
| Liqcreate Tray | 150.93 | 1 kg | 150.93 | [shop](https://www.3djake.com/liqcreate/tray) |
| Liqcreate Hazard Glow | 166.94 | 1 kg | 166.94 | [shop](https://www.3djake.com/offers/resins) |
| Liqcreate Stone Coal | 99.73 | 1 kg | 99.73 | [shop](https://www.3djake.com/liqcreate) |
| Power Resins Gingiva | 210 | 1 kg | 210 | [shop](https://www.dentrealstore.com/products/3d-printer-resin-powerresins-gingiva-1000-gr) |
