import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultCosts, loadConfig } from "../src/config.ts";
import { powerNote, powerOf } from "../src/power.ts";
import { checkHeat } from "../src/printers.ts";

test("average power comes from the person, then the printer, then a usual figure", () => {
  const w = (printer: string, type = "PLA", costs: Parameters<typeof powerOf>[2] = defaultCosts, own?: number) => powerOf(`${printer} 0.4 nozzle`, type, costs, own);
  const of = (p: string, type?: string) => w(p, type).watts;
  assert.deepEqual([of("Bambu Lab A1 mini"), of("Bambu Lab A1"), of("Bambu Lab X1 Carbon"), of("Bambu Lab H2S", "PC"), of("Prusa CORE One HF"), of("Prusa CORE One L", "ASA"), of("Prusa MK4S HF", "ABS"), of("Bambu Lab X1E"), of("Bambu Lab H2D", "PC"), of("Bambu Lab H2C"), of("Bambu Lab X2D"), of("Bambu Lab A2L"), of("Bambu Lab P1P")], [80, 95, 105, 330, 90, 215, 120, 185, 395, 200, 250, 145, 110]);
  for (const p of ["Bambu Lab H2D Pro", "Prusa CORE One INDX 4T HF", "Anycubic Kobra 3 V2", "Anycubic Kobra 3 Max"]) assert.equal(w(p).from, "usual", p);
  assert.equal(powerNote(w("Bambu Lab P1S", "TPU")), "105 W average power, the maker's figure for PLA");
  assert.match(powerNote(w("Prusa XL")), /measured by a user$/);
  assert.equal(w("Bambu Lab P1S", "PLA", { ...defaultCosts, averageWatts: 120 }).from, "yours", "a figure that is the usual one still counts");
  assert.deepEqual(w("Bambu Lab P1S", "PLA", { ...defaultCosts, averageWatts: 90 }, 0), { watts: 0, from: "yours" });
});

test("a printer is only heated as far as it goes", () => {
  const p = (name: string) => `Bambu Lab ${name} 0.4 nozzle`;
  checkHeat(p("X1 Carbon"), { bed: 110 }); checkHeat(p("A1 mini"), { bed: 80, nozzle: 300 }); checkHeat(p("P1S"), { nozzle: 0 });
  for (const [name, t] of [["A1 mini", { bed: 81 }], ["P1S", { bed: 101 }], ["P2S", { bed: 111 }], ["X1 Carbon", { bed: 111 }], ["P1S", { nozzle: 301 }], ["P1S", { bed: -1 }], ["P1S", { nozzle: NaN }]] as const) assert.throws(() => checkHeat(p(name), t), /can go from 0/, name);
});

test("a price given in rupees stays the same when the dollar moves", () => {
  const before = process.env.SLICEBRIDGE_HOME, home = process.env.SLICEBRIDGE_HOME = mkdtempSync(join(tmpdir(), "rupees-"));
  try {
    const rate = (nprPerUsd: number) => writeFileSync(join(home, "rate.json"), JSON.stringify({ at: 0, rate: { nprPerUsd } })), of = () => { const { costs } = loadConfig(); return [costs.electricityPerKwh, costs.filamentPerKg.Mine]; };
    writeFileSync(join(home, "config.json"), JSON.stringify({ costs: { ...defaultCosts, rupees: { electricityPerKwh: 12, "kg Mine": 1500, showIn: 5 } } }));
    assert.deepEqual(of(), [defaultCosts.electricityPerKwh, undefined], "nothing to go by yet");
    for (const r of [120, 150]) { rate(r); assert.deepEqual(of(), [12 / r, 1500 / r]); }
    assert.equal(loadConfig().costs.showIn, "NPR");
  } finally { if (before === undefined) delete process.env.SLICEBRIDGE_HOME; else process.env.SLICEBRIDGE_HOME = before; rmSync(home, { recursive: true, force: true }); }
});
