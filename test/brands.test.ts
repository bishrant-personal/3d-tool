import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cleanName } from "../src/makers.ts";
import { bedLimit, enclosed, highFlowTwin, shipped } from "../src/nozzles.ts";
import { filamentSlots, sameButNozzle } from "../src/orca.ts";
import { waysFor } from "../src/printers.ts";
import { VENDORS, Profiles, loadProfiles, news } from "../src/profiles.ts";

const at = (name: string) => `${name} 0.4 nozzle`;
test("printers of every brand go by one pattern of names", () => {
  for (const [from, to] of [["Creality K1 Max (0.4 nozzle)", "Creality K1 Max 0.4 nozzle"], ["Creality K1 SE_CFS-C 0.4 nozzle", "Creality K1 SE with CFS 0.4 nozzle"], ["Flashforge Adventurer 5M 0.25 Nozzle", "Flashforge Adventurer 5M 0.25 nozzle"],
    ["Flashforge Guider4 Pro 0.6 HF nozzle", "Flashforge Guider 4 Pro HF 0.6 nozzle"], ["Flashforge Adventurer 4 Series HS Nozzle", "Flashforge Adventurer 4 Series HS 0.4 nozzle"], ["Sovol Zero 0.2 Hardened Steel nozzle", "Sovol Zero Hardened Steel 0.2 nozzle"],
    ["Voron 2.4 350 0.4 nozzle", "Voron 2.4 350 0.4 nozzle"], ["Bambu Lab P1S 0.4 nozzle", "Bambu Lab P1S 0.4 nozzle"]]) assert.equal(cleanName(from), to);
  assert.ok(sameButNozzle("Voron 2.4 350 0.4 nozzle", "Voron 2.4 350 0.15 nozzle"));
  assert.ok(highFlowTwin("Flashforge Guider 4 0.4 nozzle").includes("Flashforge Guider 4 HF 0.4 nozzle"));
});

test("a cleaned name still leads to OrcaSlicer's own", () => {
  const area = "0x0,220x0,220x220,0x220", kinds = () => ({ machine: {}, process: {}, filament: {} });
  const p = new Profiles({ BBL: kinds(), OrcaFilamentLibrary: kinds(), Creality: {
    machine: { "Creality K1 (0.4 nozzle)": { type: "machine", instantiation: "true", nozzle_diameter: ["0.4"], printable_area: area }, "Creality K1 0.6 nozzle": { type: "machine", instantiation: "true", inherits: "Creality K1 (0.4 nozzle)", nozzle_diameter: ["0.6"], default_bed_type: "4" } },
    process: { A: { instantiation: "true", compatible_printers: ["Creality K1 (0.4 nozzle)"] } }, filament: { "Generic PLA": { instantiation: "true", compatible_printers: ["Creality K1 (0.4 nozzle)"] } },
  } } as never);
  p.setUser({ stamp: "1", presets: { machine: { Mine: { inherits: "Creality K1 (0.4 nozzle)" } }, process: {}, filament: {} } } as never);
  assert.deepEqual(p.printers().map((x) => x.name), ["Creality K1 0.4 nozzle", "Creality K1 0.6 nozzle", "Mine"]);
  assert.equal(p.withNozzle(at("Creality K1"), 0.6), "Creality K1 0.6 nozzle");
  assert.deepEqual([p.systemPrinter(at("Creality K1")), p.systemPrinter("Mine"), p.cleanPrinter("Mine")], ["Creality K1 (0.4 nozzle)", "Creality K1 (0.4 nozzle)", at("Creality K1")]);
  assert.deepEqual([p.defaults("Mine").process, p.defaultBed("Creality K1 0.6 nozzle")], ["A", "Textured PEI Plate"]);
  assert.deepEqual(p.resolve("Creality", "machine", "Creality K1 0.6 nozzle").printable_area, area.split(","));
  assert.ok(p.missing.includes("Voron") && !p.missing.includes("Creality"));
});

test("a small nozzle doesn't start with layers too thick for it", () => {
  const to = ["Creality Ender-3 0.2 nozzle"], process = (h: string) => ({ instantiation: "true", layer_height: h, compatible_printers: to });
  const p = new Profiles({ OrcaFilamentLibrary: { machine: {}, process: {}, filament: {} }, Creality: { machine: { [to[0]]: { type: "machine", instantiation: "true", max_layer_height: ["0.16"], default_print_profile: "0.20mm" } },
    process: { "0.12mm": process("0.12"), "0.16mm": process("0.16"), "0.20mm": process("0.2") }, filament: { "Generic PLA": { instantiation: "true", compatible_printers: to } } } } as never);
  assert.equal(p.defaults(to[0]).process, "0.16mm");
});

test("limits come from a source, or are cautious and say so", () => {
  assert.deepEqual([shipped(at("Creality K2 Plus")), bedLimit(at("Creality K2 Plus"))], [{ material: "hardened", maxTemp: 350 }, { max: 120 }]);
  assert.deepEqual([shipped(at("Voron 2.4 350")), bedLimit(at("Voron 2.4 350"))], [{ material: "brass", maxTemp: 240, unconfirmed: true }, { max: 100, unconfirmed: true }]);
  assert.deepEqual([shipped(at("Creality K1C")).material, shipped(at("Creality K1")).material, shipped("Flashforge Adventurer 5M Pro 0.6 nozzle").material, shipped("Flashforge Adventurer 5M Pro 0.4 nozzle").material], ["hardened", "brass", "hardened", "stainless"]);
  assert.deepEqual([bedLimit(at("Creality Sermoon V1 Pro")), shipped(at("Flashforge Guider 2s"))], [{ max: 80 }, { material: "brass", maxTemp: 240, unconfirmed: true }]);
  assert.deepEqual([bedLimit(at("Creality Ender-2 Pro")), bedLimit(at("Elegoo Neptune 4 Max")), bedLimit(at("Creality Ender-3 V3 Plus"))], [{ max: 80, unconfirmed: true }, { max: 85 }, { max: 100, unconfirmed: true }]);
  assert.deepEqual(["Creality K1", "Creality K1 SE", "Creality K2 SE", "Qidi Q2", "Voron Switchwire 250", "Bambu Lab P1S"].map((p) => enclosed(at(p))), [true, false, false, true, false, true]);
});

test("colours and connections are what a printer really has", () => {
  const slots = (p: string) => filamentSlots(at(p), p.split(" ")[0], 1, "T".repeat(200));
  assert.deepEqual(["Voron 2.4 350", "Creality K1", "Creality K1 Max with CFS", "Creality K2 Plus", "Elegoo Centauri Carbon 2", "Flashforge Creator 5", "Sovol SV08", "Qidi Q2", "Qidi Q1 Pro"].map(slots), [1, 1, 16, 16, 4, 4, 1, 16, 1]);
  const ways = (p: string, flavour = "klipper") => waysFor(p.split(" ")[0], undefined, at(p), flavour);
  for (const p of ["Voron 0.1", "Sovol SV08", "Qidi Q2", "Creality K1", "Elegoo Neptune 4"]) assert.deepEqual(ways(p), ["moonraker"], p);
  for (const p of ["Elegoo Centauri Carbon", "Flashforge AD5X", "Flashforge Creator 5"]) assert.deepEqual(ways(p), [], p);
  assert.deepEqual([ways("Creality Ender-3", "marlin"), ways("Flashforge Guider 2s", "marlin")], [["octoprint"], []]);
});

test("presets saved before the new brands keep working while the rest is fetched", async () => {
  const home = mkdtempSync(join(tmpdir(), "brands-")), from = join(home, "from"), was = { home: process.env.SLICEBRIDGE_HOME, from: process.env.SLICEBRIDGE_PROFILES };
  const machine = (name: string) => ({ name, type: "machine", instantiation: "true" });
  try {
    mkdirSync(join(home, "profiles"));
    writeFileSync(join(home, "profiles", "9.9.9-BBL-Prusa-Anycubic.json"), JSON.stringify({ BBL: { machine: { [at("Bambu Lab P1S")]: machine(at("Bambu Lab P1S")) }, process: {}, filament: {} } }));
    for (const [v, n] of [["BBL", "Bambu Lab P1S"], ["Voron", "Voron 0.1"]]) { mkdirSync(join(from, v, "machine"), { recursive: true }); writeFileSync(join(from, v, "machine", "a.json"), JSON.stringify(machine(at(n)))); }
    process.env.SLICEBRIDGE_HOME = home; process.env.SLICEBRIDGE_PROFILES = from;
    const p = await loadProfiles("9.9.9");
    assert.deepEqual([p.printers().length, p.missing.length], [1, VENDORS.length - 1]);
    assert.match(news(p)!, /Creality.*Voron: these brands are being downloaded/);
    let now = p;
    for (let i = 0; i < 100 && now.missing.length; i++) { await new Promise((r) => setTimeout(r, 50)); now = await loadProfiles("9.9.9"); }
    assert.deepEqual([now.printers().length, news(now)], [2, undefined]);
  } finally {
    for (const [k, v] of [["SLICEBRIDGE_HOME", was.home], ["SLICEBRIDGE_PROFILES", was.from]] as const) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(home, { recursive: true, force: true });
  }
});
