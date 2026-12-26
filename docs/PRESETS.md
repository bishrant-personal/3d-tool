# Where the presets come from

Each preset in `src/looks.ts` starts from the printer maker's own process and changes only what is listed there. The numbers were gathered from the sources below in December 2026. "Official" is a printer or slicer maker, "measured" is a published test, and the rest are people's experience.

The numbers follow the nozzle and the filament. Walls and tops are counted by thickness, support gaps by layer height, and each filament family has its own limits. A preset the current pair can't print says what to load or fit instead.

Every preset offered was sliced on a Prusa MK4S 0.4 with TPU, a Bambu Lab P1S 0.8 with PLA and 0.4 with PETG, and an Anycubic Kobra S1 Max 0.25. None has been printed yet.

## Smooth

- [official](https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/main/resources/profiles/BBL/process/0.16mm%20High%20Quality%20@BBL%20X1C.json): 0.16 mm profile with 60 mm/s outer wall, 150 inner wall, 4000 acceleration and gyroid.
- [official](https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4/resources/profiles/Anycubic/process): Kobra 3 V2 and Kobra X High Quality use 60 outer, 150 inner, 4000 default and 2000 outer acceleration.

## Miniature

- [official](https://raw.githubusercontent.com/SoftFever/OrcaSlicer/v2.5.4/resources/profiles/BBL/process/0.08mm%20High%20Quality%20%40BBL%20X1C.json): 0.08 mm preset with 60 mm/s outer wall at 2000 acceleration and gyroid.
- [measured](https://hci.rwth-aachen.de/miniatures): The same figure took 3 h 40 min on a 0.4 nozzle at 0.08 mm and 5 h 50 min on a 0.2 nozzle at 0.06 mm. Support removal took about 2 and 8 minutes.
- [one opinion](https://bestiarumgames.com/blogs/news/printing-detailed-miniatures-with-fdm): A miniature maker prefers organic trees with a 2 to 3 layer gap, 3 to 5 walls and gyroid.

## Fast Draft

- [official](https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/v2.5.4/resources/profiles/BBL/process/fdm_process_single_0.28.json): Bambu's 0.28 mm base uses 4 top layers.
- [official](https://raw.githubusercontent.com/SoftFever/OrcaSlicer/main/resources/profiles/Anycubic/process/0.28mm%20Standard%20%40Anycubic%20Kobra%20S1%20Max%200.4%20nozzle.json): Anycubic's 0.28 mm profile uses 4 top layers and a support angle of 40.
- [official](https://help.prusa3d.com/article/layers-and-perimeters_1748): Keep layer height under 80% of the nozzle.

## Save Plastic

- [official](https://www.orcaslicer.com/wiki/print_settings/strength/strength_settings_patterns): Lightning is rated lowest for material and time, and low for strength.
- [measured](https://slicerguide-com.pages.dev/posts/lightning-infill-explained): Repeats Prusa's comparison at 15%: infill fell 60% against gyroid, but a small model's total only from 6.8 g to 6.0 g.
- [official](https://help.prusa3d.com/article/infill-patterns_177130): Lightning supports top surfaces and saves more than support cubic.

## Strong

- [official](https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/v2.5.4/resources/profiles/BBL/process/0.20mm%20Strength%20@BBL%20X1C.json): Six walls and 25% infill.
- [official](https://help.prusa3d.com/article/layers-and-perimeters_1748): Strength comes mostly from the number of walls, not infill.
- [official](https://docs.vorondesign.com/sourcing.html): Machine parts use 4 walls, 5 top and bottom layers and 40% infill.
- [official](https://www.orcaslicer.com/wiki/print_settings/strength/strength_settings_patterns.html): Cubic is rated high along and across layers with low to normal print time.

## Exact Fit

- [official](https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_wall_and_surfaces.html): Inner/outer/inner is best for finish and size, needs 3 walls and weakens overhangs.
- [official](https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_precision): Polyholes make round holes more accurate.
- [official](https://help.prusa3d.com/article/elephant-foot-compensation_114487): About 0.2 mm usually works with a 0.4 nozzle.

## Costume Helmet

- [one opinion](https://qidi3d.com/blogs/news/how-to-3d-print-cosplay-helmet): 3 to 4 walls, 10 to 15% gyroid, tree support from the plate only, 5 to 8 mm brim.
- [one opinion](https://forum.bambulab.com/t/how-to-prevent-this-hump-and-stair-stepping-on-crown-of-a-helmet/258767): One maker used 3 walls, build-plate-only trees and a 6 mm brim; the crown still had a hump.
- [official](https://help.prusa3d.com/article/infill-patterns_177134): Gyroid does not cross itself within a layer.

## Vase

- [official](https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/v2.5.4/src/libslic3r/PrintConfig.cpp): Spiral mode means 1 wall, no top layers and no infill, and rejects supports.
- [official](https://www.orcaslicer.com/wiki/print_settings/others/others_settings_special_mode): Smooth spiral hides seams on slopes but may fail with absolute extrusion.
- [official](https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_line_width): Suggests 105 to 120% of the nozzle for outer walls.

## Watertight

- [measured](https://blog.prusa3d.com/watertight-3d-printing-pt1-vases-cups-and-other-open-models_48949/): PLA and PETG cylinders needed 4 walls. Advises 0.15 mm layers, 105 to 110% flow and 5 or more solid layers.
- [official](https://help.prusa3d.com/article/watertight-prints_112324): 3 to 4 walls, 5 to 10% more flow, 0.15 or 0.2 mm layers. Not the same as food safe.

## Lithophane

- [one opinion](https://itslitho.com/?p=3848): A lithophane maker's guide: standing up, 0.10 to 0.12 mm layers, solid walls, slow even speeds by printer type, overhang slowdown off, 5 to 10 mm brim.
- [official](https://www.orcaslicer.com/wiki/material_settings/cooling/material_cooling): Constant outer wall speed avoids bands and uneven shine.
- [one opinion](https://forum.bambulab.com/t/lithophane-issue/24853): One user gets clean upright plates with 999 walls at 0.20 mm and normal speed, so the slow speeds are cautious.

## Soft Flex

- [official](https://help.prusa3d.com/article/flexible-materials-tpu-tpe_2057): Fewer walls and solid layers keep a part flexible.
- [official](https://wiki.polymaker.com/the-basics/3d-printing-materials/tpu): 10 to 20% infill for softer parts.
- [measured](https://arxiv.org/pdf/2011.06749): Tested gyroid in 95A TPU; solid skins significantly reduce flexibility.

## Warp Guard

- [many users agree](https://forum.bambulab.com/t/no-fuss-abs-asa-tips-and-tricks-to-minimize-warping/148751): Several users warm the chamber and keep the door shut. One advises a zero-gap brim and 2 to 3 walls.
- [official](https://help.prusa3d.com/article/warping_2011): Suggests a tall skirt and a brim for ASA and ABS, with 10 to 20% fan.
- [official](https://wiki.polymaker.com/printing-tips/common-printing-issues/warping): High-shrink materials need a brim and warm surrounding air.
- [official](https://wiki.bambulab.com/en/a1-mini/manual/faq): The A1 mini bed stops at 80 C, and ABS and ASA are not recommended on it.

## Silk Shine

- [official](https://raw.githubusercontent.com/OrcaSlicer/OrcaSlicer/v2.5.4/resources/profiles/BBL/filament/Bambu%20PLA%20Silk%20%40base.json): Asks for a 40 to 60 mm/s outer wall for higher gloss.
- [official](https://www.orcaslicer.com/wiki/material_settings/cooling/material_cooling): Not slowing outer walls avoids shine changes on glossy filament.
- [one opinion](https://forum.bambulab.com/t/silk-pla-temp-towers-print-speed-question/41710): Two users mention a 7.5 mm3/s limit.

## Flat Top

- [official](https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_ironing): Explains the types and warns that slow flow raises clog risk.
- [official](https://help.prusa3d.com/article/ironing_177488): Use a monotonic top and slow speed; topmost suits raised text.

## Fuzzy Grip

- [official](https://help.prusa3d.com/article/fuzzy-skin_246186): Good for tool handles. Shows 0.1 and 0.3 thickness with 0.5 and 1.0 distance.
- [official](https://www.orcaslicer.com/wiki/print_settings/others/others_settings_fuzzy_skin): Keep thickness near or below the wall width; affects size, strength and time.
- [one opinion](https://www.snapmaker.com/blog/fuzzy-skin-3d-print/): 0.3 thickness and up suits grips, at about 200 mm/s.

## Easy Supports

- [official](https://help.prusa3d.com/article/organic-supports_480131): Organic supports are easy to remove and don't scar the surface.
- [official](https://github.com/OrcaSlicer/OrcaSlicer/blob/v2.5.4/src/libslic3r/Support/SupportCommon.cpp): Organic branches stay hollow only with the default or hollow base pattern.
- [official](https://github.com/OrcaSlicer/OrcaSlicer/blob/v2.5.4/src/libslic3r/Support/TreeModelVolumes.cpp): The top gap is rounded to whole layers.
- [one opinion](https://forum.bambulab.com/t/difficulty-removing-supports/46447): One user finds 3 interface layers come off more easily than 2.

## Nozzle and filament rules

How each preset changes with the nozzle and the filament.

- <https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_layer_height>
- <https://help.prusa3d.com/article/flexible-materials-tpu-tpe_2057>
- <https://help.prusa3d.com/article/composite-materials-filled-with-carbon-kevlar-or-glass_167387>
- <https://help.prusa3d.com/article/prusa-nozzle-types-for-nextruder-printers_928993>
- <https://help.prusa3d.com/article/petg_2059>
- <https://wiki.bambulab.com/en/knowledge-sharing/02-mm-nozzle-FAQ>
- <https://hci.rwth-aachen.de/miniatures>
- <https://help.prusa3d.com/article/layers-and-perimeters_1748>
- <https://help.prusa3d.com/article/polycarbonate-pc_165812>
- <https://wiki.polymaker.com/polymaker-products/polymaker-filaments/panchroma-tm/panchroma-tm-silk-pla>
- <https://forum.bambulab.com/t/bl-pla-matte-black-really-weak-layer-bonding/112806>
- <https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_precision>
- <https://github.com/OrcaSlicer/OrcaSlicer/blob/v2.5.4/src/libslic3r/Support/TreeModelVolumes.cpp>
- <https://blog.prusa3d.com/watertight-3d-printing-pt1-vases-cups-and-other-open-models_48949/>
- <https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_line_width>
- <https://help.prusa3d.com/article/watertight-prints_112324>
- <https://itslitho.com/?p=3848>
- <https://wiki.polymaker.com/the-basics/3d-printing-materials/tpu>
- <https://wiki.bambulab.com/en/knowledge-sharing/tpu-printing-guide>
- <https://help.prusa3d.com/article/asa_1809>
- <https://help.prusa3d.com/article/support-material_1698>
- <https://help.prusa3d.com/article/ironing_177488>
- <https://www.orcaslicer.com/wiki/print_settings/quality/quality_settings_ironing>
- <https://forum.bambulab.com/t/how-can-i-get-a-shine-on-the-surface/151068/4>
- <https://www.orcaslicer.com/wiki/print_settings/others/others_settings_fuzzy_skin>
- <https://help.prusa3d.com/article/prusament-petg-ultraglow-troubleshooting_1043965>
- <https://help.prusa3d.com/article/prusament-woodfill_1049459>
- <https://help.prusa3d.com/article/e3d-v6-nozzles_920168>
- <https://help.prusa3d.com/article/water-soluble-bvoh-pva_167012>

## Nozzle sizes, materials and flow

What each printer ships with, its highest temperature, and which filaments wear or block a nozzle.

- <https://github.com/OrcaSlicer/OrcaSlicer/blob/v2.5.4/src/OrcaSlicer.cpp>
- <https://3dprinterfits.com/blog/bambu-lab-hotends-explained>
- <https://e3d-online.com/pages/bambu-high-flow-slicing-guide>
- <https://help.prusa3d.com/article/prusa-nozzle-types-for-nextruder-printers_928993>
- <https://github.com/OrcaSlicer/OrcaSlicer/blob/v2.5.4/src/libslic3r/Print.cpp>
- <https://bambulab.com/hu/a1-mini/tech-specs>
- <https://cdn.shopify.com/s/files/1/0635/8247/0318/files/A1_Spec_EN_1.pdf>
- <https://wiki.bambulab.com/en/p1/manual/p1s-extruder-upgrade>
- <https://www.ifixit.com/Device/X1_Carbon>
- <https://bambulab.com/en-in/x1e>
- <https://wiki.bambulab.com/en/p2s/manual/p2s-faq>
- <https://www.solidprint3d.co.uk/wp-content/uploads/2026/04/Bambu-Lab-X2D-3d-printer-specification.pdf>
- <https://bambulab.com/en-us/h2s/tech-specs>
- <https://m3.tuc.gr/media/xgxnc4i3/>
- <https://prusa3d.com/product/prusa-core-one>
- <https://www.ifixit.com/Device/Prusa_Core_One_L>
- <https://www.bondtech.se/2026/07/29/indx-hardened-nozzles-update/>
- <https://www.prusa3d.com/product/original-prusa-mk4s-3d-printer/>
- <https://stacksheriff.com/3d-printing/prusa-buyers-guide-2/>
- <https://store.anycubic.com/blogs/3d-printing-guides/anycubic-kobra-2-series-specs-and-features-comparison>
- <https://store.anycubic.com/products/kobra-3-v2>
- <https://www.tomshardware.com/3d-printing/anycubic-kobra-3-v2-review>
- <https://store.anycubic.com/products/kobra-3-max>
- <https://eu.anycubic.com/pages/kobra-3-max-v2-combo-new-launch>
- <https://store.anycubic.com/collections/3d-printers/products/kobra-s1>
- <https://eu.anycubic.com/products/kobra-s1-max>
- <https://www.3djake.com/anycubic-3d-printer-and-accessories/hardened-steel-nozzle-for-kobra-x-kobra-3-max-v2?sai=48088>

Checked again in December 2026, with these:

- <https://3dprintergear.com.au/assets/brochures/BL_X1E.pdf>
- <https://github.com/prusa3d/Prusa-Firmware-Buddy/tree/master/src/common/tool/printer>
- <https://cdn.shopify.com/s/files/1/0245/5519/2380/files/Anycubic_Vyper_User_Manual_V0.1.1.pdf>
- <https://simplyprint.io/compatibility/anycubic-chiron.md>
- <https://simplyprint.io/compatibility/anycubic-predator.md>
- <https://simplyprint.io/compatibility/anycubic-4max-pro.md>
- <https://www.3djake.com/qidi-tech/bimetal-nozzle-for-q2-plus5-set-of-2>

### Drying, and values of OrcaSlicer's presets that were corrected

`CORRECT` in `src/profiles.ts` lists every corrected value.

- <https://wiki.bambulab.com/en/filament-acc/filament/dry-filament>
- <https://help.prusa3d.com/article/drying-filament_332086>
- <https://wiki.creality.com/en/filament-drying>
- <https://www.3dfuel.com/blogs/news/how-to-get-the-best-printing-experience-with-pro-pctg>
- <https://fiberon.polymaker.com/wp-content/uploads/TDS_FIBERON-PET-CF17_V1.0_EN.pdf>
- <https://wiki.polymaker.com/polymaker-products/polymaker-filaments/fiberon-tm/fiberon-tm-petg-esd.md>
- <https://www.esun3d.com/media/esun/catalog/certification/product/PETG/eSUN_PETG_Filament_TDS_1.pdf>
- <https://www.additive-x.com/shop/mpattachments/file/viewonline/id/916/product_id/2729>
- <https://wiki.flashforge.com/en/Filaments_and_Accessories/PLA>
- <https://wiki.anycubic.com/en/filament-and-resin/filament-guide>

### Creality, Elegoo, Sovol, Qidi, Flashforge, Artillery and Voron

`src/makers.ts` has the page behind each printer's limits, enclosure and number of filaments. They are maker pages where one was found, otherwise a shop's or a reviewer's specification. Connections and some enclosures come from SimplyPrint's compatibility list; its temperatures are used only where they are lower than the cautious limit. The machine, process and filament presets are OrcaSlicer's own.

- <https://github.com/OrcaSlicer/OrcaSlicer/tree/v2.5.4/resources/profiles>
- <https://simplyprint.io/compatibility>
- <https://forum.creality.com/t/creality-s-k1-series-cfs-upgrade-kit-everything-you-need-to-know/37102> (16 filaments with 4 CFS units)
- <https://qidi3d.com/collections/3d-printers/products/qidi-box> (16 filaments with 4 boxes)
- <https://sw3defy.github.io/Creality-Helper-Script-Wiki-K2-Plus/helper-script/moonraker-k2plus/> (Fluidd on port 4408)
- <https://raspberry.tips/en/3d-druck/3d-printer-home-assistant-moonraker> (Neptune 4 on port 80)
- <https://github.com/xblax/flashforge_ad5m_klipper_mod>

## Resin presets and settings

Resin presets change layer height, supports, pad and hollowing. Exposure always comes from the resin's own figures, listed with their sources in `src/exposures.json`.

- <https://formlabs.com/support/Model-Orientation/>
- <https://dreaming3d.net/blogs/news/the-complete-guide-to-resin-print-orientation-master-the-45-degree-rule-and-when-to-break-it>
- <https://formlabs.com/global/support/Printing-directly-on-the-build-platform-in-PreForm/>
- <https://formlabs.com/support/Preventing-suction-cups-in-PreForm/>
- <https://formlabs.com/global/support/Understanding-print-speed-Form-4-generation/>
- <https://liqcreate.com/supportarticles/3d-resin-shrinkage-compensation-database>
- <https://formlabs.com/support/Build-platform-flashing-or-elephant-foot/>
- <https://siraya.tech/pages/craft-ultra-clear-user-guide>
- <https://formlabs.com/blog/watertight-3d-printing/>
- <https://formlabs.com/support/Form-Wash-Time-Settings/>
- <https://siraya.tech/pages/flexible-resin-tenacious-flex-black-user-guide>
- <https://wiki.anycubic.com/en/resin-3d-printer/common/wash-models>
- <https://formlabs.com/blog/sla-3d-printing-pixel-size/>
- <https://raw.githubusercontent.com/prusa3d/PrusaSlicer/version_2.9.4/src/libslic3r/PrintConfig.cpp>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/UVtools.Core/FileFormats/SL1File.cs>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/UVtools.Core/FileFormats/AnycubicZipFile.cs>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/UVtools.Core/FileFormats/GooFile.cs>
- <https://raw.githubusercontent.com/prusa3d/PrusaSlicer/version_2.9.4/src/libslic3r/SLAPrint.cpp>
- <https://wiki.bitraf.no/w/images/1/1b/Formlabs-white-paper_Engineering-Fit.pdf>
- <https://formlabs.com/support/Design-Specs/>
- <https://store.anycubic.com/blogs/3d-printing-guides/best-glue-for-resin-prints>
- <https://blog.prusa3d.com/the-ultimate-guide-to-gluing-and-joining-3d-prints_44908/>
- <https://www.architecture.yale.edu/advanced-technology/tutorials/148-preparing-a-3d-print-for-the-mono-x-resin-printer>
- <https://help.prusa3d.com/en/article/hollowing_117285>
- <https://formlabs.com/blog/how-to-hollow-out-3d-models/>
- <https://www.elegoo.com/blogs/3d-printer-user-guide/mastering-hollowing-and-adding-holes-in-elegoo-satellite>
- <https://siraya.tech/pages/blu-user-guide>
- <https://stacks.cdc.gov/view/cdc/120004/cdc_120004_DS1.pdf>
- <https://www.torontomu.ca/content/dam/facilities-management-development/environmental-health-safety/docs/sla-printing-safety.pdf>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/UVtools.Cmd/Symbols/PrintIssuesCommand.cs>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/PrusaSlicer/sla_print/Universal%200.05%20-%20Heavy%20Supports.ini>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/PrusaSlicer/sla_print/Universal%200.05%20-%20Medium%20Supports.ini>
- <https://i.materialise.com/3d-printing-materials/standard-resin/design-guide>
- <https://blog.prusa3d.com/how-and-what-to-print-with-prusament-resin-flex80_83433/>
- <https://liqcreate.com/?p=19057>
- <https://ameralabs.com/blog/town-calibration-part/>
- <https://store.anycubic.com/blogs/3d-printing-guides/how-long-to-cure-resin-prints>
- <https://cdn.shopify.com/s/files/1/0245/5519/2380/files/Anycubic_ABS-Like_Resin_User_Manual_V1.0-EN_1.pdf>
- <https://formlabs.com/support/Form-Cure-Time-and-Temperature-Settings/>
- <https://store.anycubic.com/products/water-wash-resin>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/UVtools.Core/FileFormats/FileFormat.cs>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/UVtools.Core/Suggestions/SuggestionTransitionLayerCount.cs>
- <https://raw.githubusercontent.com/sn4k3/UVtools/master/UVtools.Core/Suggestions/SuggestionBottomLayerCount.cs>
- <https://ameralabs.com/blog/light-off-delay-blooming/>
- <https://ameralabs.com/blog/default-3d-printing-raft-settings>

## How resin settings depend on each other

The rules are in `fit()` and `needsOf()` in `src/resin-rules.ts`. The panel and the slicer both use them. Only values the person left alone are moved. Where two of their own clash, the panel says what would work and the slice is refused.

| When | Then |
|---|---|
| A strength is picked | It sets tip, tip depth and post for the layer height (UVtools' own support profiles). A size of one's own ends the strength |
| Supports are off | Their sizes do nothing and aren't sent. A pad only goes around the part. Red areas stay marked |
| The tip is wider than the post | The post grows to it, or the tip shrinks |
| The tip goes in deeper than it is long | The depth is cut to the length |
| The foot is thinner than the post | The foot grows |
| The part is raised less than tip + tip length + post - depth | It is raised to that, rounded up to 0.1 mm. PrusaSlicer refuses the exact sum |
| The pad goes around the part | The part stays on the plate, and posts keep out of the gap |
| The pad is thicker or more sloped | Its edge is at least thickness / tan(slope) |
| The part is hollowed | Drain holes are made, unless they are turned off |
| A second lift is set | It gets 3 times the first speed, up to 300 mm/min |
| A slow return is set | It stays within the whole lift, at a third of the return speed |
| The layer height changes | Strength sizes, exposure, bottom layers in mm and printing time follow |
| The printer changes | Settings its file can't hold are taken off, and the panel says how many |

What each file type keeps is the table `HOLDS` in the same file, found by slicing a part for 55 file types and reading it back with UVtools 7.2.3. Only what a file keeps is offered. Whether the printer then obeys it was not tested on a printer.

Not offered, because PrusaSlicer 2.9.8 did the same with any value: `support_points_minimal_distance`, and for straight supports `support_max_weight_on_model`, `support_pillar_widening_factor` and `support_small_pillar_diameter_percent`. `slice_closing_radius` changed a few pixels but didn't close a 0.3 mm gap, even at 1 mm. A pad rim (`pad_wall_height`) is refused: without its window PrusaSlicer cuts off the floor of the pad.

- <https://github.com/prusa3d/PrusaSlicer/tree/version_2.9.8/src/libslic3r>
- <https://github.com/sn4k3/UVtools/tree/master/UVtools.Core/Operations>
- <https://docs.chitubox.com/en-US/chitubox-basic/latest/ui-and-features/configure-print-parameters>
- <https://wiki.anycubic.com/mono4/anycubic_photon_workshop-en-v0.2.0-a.pdf>
- <https://support.mango3d.io/support/solutions/articles/79000151875>
- <https://wiki.creality.com/en/halot-series/halot-sky-2025/FAQ>

## Resin costs

Prices are typical December 2026 shop prices in US dollars.

- <https://us.elegoo.com/products/standard-resin-v2-0-white-12kg>
- <https://us.elegoo.com/collections/resin/new.oembed>
- <https://www.gamesradar.com/get-the-lowest-price-on-3d-printer-resin-to-fill-up-your-machine-with-these-deals>
- <https://us.elegoo.com/collections/material-clearance.oembed>
- <https://us.elegoo.com/collections/tiered-bulk-sale-resin>
- <https://printpal.io/tools/resin-print-cost-calculator>
- <https://us.elegoo.com/collections/all/products/elegoo-tough-resin>
- <https://store.anycubic.com/collections/materials/products/tough-resin-2>
- <https://www.newegg.com/p/2AR-00D4-001E7>
- <https://matterhackers.com/store/l/liqcreate-resin-for-sla-dlp-3d-printers-clear-impact/sk/MNKF9QY9>
- <https://us.elegoo.com/collections/j2/products/elegoo-water-washable-abs-like-resin>
- <https://siraya.tech/products/tenacious-by-siraya-tech-for-lcd-resin-printers-1kg>
- <https://www.matterhackers.com/store/l/photocentric-3d-flexible-uv-resin-for-dlp-3d-printers-clear-1kg/sk/M1GPZ8XS>
- <https://siraya.tech/products/cast-castable-resin>
- <https://3djake.com/phrozen/tr250lv-resin-grey>
- <https://ultimate3dprintingstore.com/a/s/products/phrozen-dental-study-model-resin-white-1kg>
- <https://matterhackers.com/store/l/liqcreate-resin-for-sla-dlp-3d-printers-dental-model-pro/sk/M575TV6A>
- <https://ca.anycubic.com/products/standard-resin-v2>
- <https://creative3dptools.pages.dev/tools/resin-cost-calculator>
- <https://store.anycubic.com/products/abs-like-resin-2-0>
- <https://all3dp.com/2/anycubic-resin-guide/>
- <https://cdn.shopify.com/s/files/1/0245/5519/2380/files/Anycubic_Tough_Resin_User_Manual_V1.0-EN_2.pdf>
- <https://www.tradeinn.com/techinn/en/siraya-tech-blu-1kg-filament/141771806/p>
- <https://formlabs.com/global/support/Density-of-selected-Formlabs-SLA-resins/>
- <https://manuals.plus/asin/B0FCLRTQM3>
- <https://cdn.shopify.com/s/files/1/0086/6736/5473/files/MPT_Flex_Tech.pdf>
- <https://cdn.shopify.com/s/files/1/0624/6101/8366/files/formfutura-tds-engineerlcdflex63a.pdf>
- <https://3dpartnershop.com/product/siraya-cast-true-blue-1kg/>
- <https://forum.formlabs.com/t/how-much-part-volume-are-you-getting-from-a-liter-of-resin/897>
- <https://pasteur.epa.gov/uploads/10.23719/1529746/documents/Chea%20et%20al%20-%20GS%20AM%20EoL%20Analysis_SupportingInfo.docx>
- <https://forum.formlabs.com/t/how-much-resin-is-wasted/8977>
- <https://www.walmart.com/ip/319740193>
- <https://www.acehardware.com/departments/home-and-decor/health-and-beauty/first-aid/9066085>
- <https://www.hisco.com/Product/AS-99IPA-1G>
- <https://www.zoro.com/techspray-isopropyl-alcohol-1-gal-998-1610-g4/i/G3552884/>
- <https://formlabs.com/blog/alternate-wash-solutions/>
- <https://formlabs.com/global/support/Isopropyl-Alcohol-IPA/>
- <https://www.staples.com/ammex-x3-nitrile-gloves-medium-blue-100-box-x344100/product_24556341>
- <https://www.staples.com/gloveworks-gpnb-nitrile-industrial-grade-gloves-medium-black-100-box-gpnb44100/product_24462856>
- <https://www.3djake.com/3d-basics/disposable-nitrile-gloves-pack-of-100>
- <https://wiki.polymaker.com/the-basics/3d-printers/resin-printing>
- <https://www.staples.com/scott-tripple-roll-paper-towels-1-ply-162-sheets-roll-6-rolls-pack-56677/product_24607654>
- <https://www.walmart.com/ip/6964903577>
- <https://tcpglobal.com/products/dev-802351_5>
- <https://www.3djake.com/elegoo/fep-film-set-of-5>
- <https://www.3djake.com/3djake/fep-film-set-of-5-1>
- <https://us.elegoo.com/collections/elegoo-release-liner-film-for-resin-3d-printers/products/acf-film-for-mars-4-ultra-5-pcs>
- <https://www.3djake.com/3djake/fep-film-set-of-5-1?sai=10171>
- <https://www.3djake.com/uniformation/nfep-film-set-of-3?sai=15754>
- <https://wiki.anycubic.com/en/resin-3d-printer/common/the-fep-film-is-damaged-or-the-end-of-expected-usage-life>
- <https://printer-hub.com/posts/elegoo-saturn-4-ultra-known-issues>
- <https://us.elegoo.com/collections/elegoo-lcd-screen-replacements-for-resin-3d-printers/products/lcd-screen-for-mars-5>
- <https://www.3djake.com/elegoo/lcd-display-2?sai=24739>
- <https://us.elegoo.com/products/lcd-screen-for-saturn-4-saturn-4-ultra>
- <https://www.elegoo.com/collections/elegoo-lcd-screen-replacements-for-resin-3d-printers/products/lcd-screen-for-saturn-4-ultra-16k>
- <https://3djake.com/anycubic-3d-printer-and-accessories/lcd-display-1?sai=29125>
- <https://elegoo.com/collections/filaments/products/mars-5-ultra-9k-7inch-monochrome-lcd-resin-3d-printer>
- <https://www.elegoo.com/collections/fdm-printers/products/saturn-4-ultra-12k-10inch-monochrome-lcd-resin-3d-printer>
- <https://store.anycubic.com/products/photon-mono-m7-pro>
- <https://us.elegoo.com/products/jupiter-se>
- <https://store.anycubic.com/collections/3d-printers/products/photon-mono-m7-max>
- <https://us.elegoo.com/collections/all/products/elegoo-jupiter-2>
- <https://elegoo.com/en-gb/products/elegoo-wash-and-cure-station-3-0-for-resin-3d-printers>
- <https://us.elegoo.com/collections/for-just-1/products/elegoo-wash-and-cure-station-3-0-for-resin-3d-printers>
- <https://qidi3d.com/blogs/news/3d-printer-electricity-cost-per-hour>
- <https://www.snapmaker.com/blog/how-much-electricity-does-a-3d-printer-use/>
- <https://store.anycubic.com:443/products/photon-mono-4-ultra>
- <https://filamino.com/blog/3d-printer-electricity-cost>
- <https://3dprintcalcs.net/guides/3d-printer-electricity-usage/>
- <https://3dprinters.blog/how-much-electricity-does-a-3d-printer-use-complete-guide/>
- <https://uk.anycubic.com/products/anycubic-wash-cure-machine-2-0>
- <https://www.tomshardware.com/3d-printing/elegoo-saturn-4-ultra-review>
- <https://formlabs-media.formlabs.com/rs/060-UIG-504/images/WP-EN-uncovering-the-hidden-costs-of-low-cost-resin-3d-printers.pdf>
- <https://formlabs.com/white-papers/independently-tested-reliability-form-4/>
- <https://www.liqcreate.com/supportarticles/parameters-resin-elegoo-saturn3-12k-ultra/>
- <https://device.report/manual/14588077>
- <https://www.elegoo.com/en-gb/blogs/3d-printer-user-guide/saturn-4-series-frequently-asked-questions>
- <https://us.elegoo.com/pages/elegoo-saturn-4-ultra>
- <https://phrozen3d.com/en/pages/resin-elegoo-saturn-4-ultra-16k>
- <https://suitewebtools.pages.dev/3dprinting/resin-calculator>
- <https://forums.sketchup.com/t/the-new-elegoo-saturn-4-ultra-another-step-change-in-resin-printer-development/285339>
- <https://pea3d.com/en/3d-resin-printing-cost-calculator/>
