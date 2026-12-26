import assert from "node:assert/strict";
import { test } from "node:test";
import { unmet, misfit } from "../src/fields.ts";
import { fit, holds, moving, needsOf, roomFor, sizesFor, STRENGTHS, strengthFor } from "../src/resin-rules.ts";
import { resinPrinters } from "../src/resin.ts";
import { resinState } from "../src/resins.ts";

/** A printer's own values at 0.05 mm. */
const base = { layer_height: "0.05", supports_enable: "1", support_tree_type: "default", support_strength: "medium", ...sizesFor("medium", 0.05), support_head_width: "3", support_base_diameter: "3", support_base_safety_distance: "1", support_object_elevation: "5", pad_enable: "1", pad_around_object: "0", pad_around_object_everywhere: "0", pad_wall_thickness: "0.15", pad_wall_slope: "90", pad_brim_size: "1.6", pad_object_gap: "1", hollowing_enable: "0", drain_holes: "0", LiftHeight: "8", LiftSpeed: "120", RetractSpeed: "120", LiftHeight2: "0", RetractHeight2: "0", exposure_time: "2", initial_exposure_time: "30", faded_layers: "5" };

test("the printer's own settings need nothing changed", () => { const f = fit(base, {}); assert.deepEqual([f.set, f.wrong, f.strength], [{}, {}, "medium"]); assert.equal(f.say.faded_layers, "0.25 mm in all"); });

test("a strength sets the sizes for the layer height, and gives way to a size of one's own", () => {
  assert.deepEqual(fit(base, { support_strength: "heavy" }).set, { support_head_front_diameter: "1", support_head_penetration: "0.6", support_pillar_diameter: "1.5" });
  assert.equal(fit({ ...base, layer_height: "0.1" }, { support_strength: "light" }).set.support_pillar_diameter, "1.3");
  const mine = { support_strength: "heavy", support_pillar_diameter: "2.2" }, own = fit(base, mine);
  assert.deepEqual([{ ...own.set, ...mine }.support_pillar_diameter, own.strength], ["2.2", undefined]);
  for (const s of STRENGTHS) for (const l of [0.03, 0.05, 0.1, 0.2]) { const f = fit({ ...base, layer_height: String(l) }, { support_strength: s }); assert.equal(f.strength, s); assert.deepEqual(f.wrong, {}); }
});

test("bigger supports raise the part, and a height of one's own is only questioned", () => {
  const big = { support_head_front_diameter: "1.2", support_pillar_diameter: "3", support_head_width: "4" };
  assert.equal(fit(base, big).set.support_object_elevation, String(roomFor(1.2, 4, 3, 0.4)));
  const low = fit(base, { ...big, support_object_elevation: "5" });
  assert.deepEqual([low.set.support_object_elevation, low.wrong.support_object_elevation], [undefined, "These supports need at least 7.9 mm"]);
  assert.deepEqual(fit(base, { ...big, support_object_elevation: "5", pad_around_object: "1" }).wrong, {}, "a pad around the part keeps it on the plate");
});

test("tip, post, depth and foot follow each other, and the one the person set wins", () => {
  assert.equal(fit(base, { support_head_front_diameter: "1.2", support_pillar_diameter: "1.2" }).wrong.support_head_front_diameter, undefined);
  assert.equal(fit(base, { support_head_front_diameter: "1.2" }).set.support_pillar_diameter, undefined);
  assert.equal(fit({ ...base, support_pillar_diameter: "1" }, { support_head_front_diameter: "1.2" }).set.support_pillar_diameter, "1.2");
  assert.equal(fit(base, { support_pillar_diameter: "0.6" }).set.support_head_front_diameter, "0.6");
  assert.match(fit(base, { support_head_front_diameter: "1.2", support_pillar_diameter: "0.6" }).wrong.support_head_front_diameter, /wider than the post/);
  assert.equal(fit(base, { support_base_diameter: undefined as never, support_pillar_diameter: "3", support_head_width: "1" }).set.support_base_diameter, undefined);
  assert.equal(fit({ ...base, support_base_diameter: "1" }, {}).set.support_base_diameter, "1.2");
  assert.equal(fit({ ...base, support_head_width: "0.3" }, {}).set.support_head_penetration, "0.3");
});

test("without supports a pad goes around the part or goes away", () => {
  assert.equal(fit(base, { supports_enable: "0" }).set.pad_enable, "0");
  const kept = fit(base, { supports_enable: "0", pad_enable: "1" });
  assert.deepEqual([kept.set.pad_around_object, kept.set.pad_around_object_everywhere], ["1", "1"]);
  assert.ok(fit(base, { supports_enable: "0", pad_enable: "1", pad_around_object: "0" }).wrong.pad_around_object);
  assert.match(fit(base, { supports_enable: "0" }).say.supports_enable, /Red areas have nothing under them/);
});

test("pad edge, slope and gap keep to what the slicer takes", () => {
  assert.equal(fit(base, { pad_wall_slope: "45", pad_wall_thickness: "2" }).set.pad_brim_size, "2.1");
  assert.equal(Number(fit(base, { pad_wall_slope: undefined as never, pad_wall_thickness: "3", pad_brim_size: "1" }).set.pad_wall_slope ?? 90) >= 72, true);
  assert.ok(fit(base, { pad_wall_slope: "45", pad_wall_thickness: "2", pad_brim_size: "1" }).wrong.pad_brim_size);
  assert.equal(fit(base, { pad_around_object: "1", pad_object_gap: "2" }).set.support_base_safety_distance, "2");
  assert.ok(fit(base, { pad_around_object: "1", pad_object_gap: "2", support_base_safety_distance: "1" }).wrong.pad_object_gap);
});

test("hollowing brings drain holes, unless they are turned off", () => {
  assert.equal(fit(base, { hollowing_enable: "1" }).set.drain_holes, "1");
  const shut = fit(base, { hollowing_enable: "1", drain_holes: "0" });
  assert.equal(shut.set.drain_holes, undefined); assert.match(shut.say.drain_holes, /stays inside/);
});

test("a second lift gets a speed, and a slow return stays within the lift", () => {
  const f = fit(base, { LiftHeight: "3", LiftSpeed: "60", LiftHeight2: "5" });
  assert.equal(f.set.LiftSpeed2, "180"); assert.match(f.say.LiftHeight, /^8 mm in all\. The plate moves 8\.7 s/);
  assert.equal(fit(base, { RetractHeight2: "2" }).set.RetractSpeed2, "40");
  assert.equal(fit(base, { RetractHeight2: "12" }).wrong.RetractHeight2, "Can't be more than the whole lift, 8 mm");
  const older = holds("pm3m", 516), low = { ...base, BottomLiftHeight: "8", BottomLiftSpeed: "120" };
  assert.match(fit(low, {}, older).say.BottomLiftHeight, /moves 8 s for each bottom/); assert.equal(fit(low, {}, older).set.BottomRetractSpeed, undefined); assert.equal(fit(low, { LiftHeight2: "4" }, older).set.BottomRetractSpeed, "120");
  assert.equal(moving({ BottomLiftHeight: "5", BottomLiftSpeed: "60", RetractSpeed: "150" }, "Bottom"), 7, "one return speed counts for the bottom layers too");
  assert.equal(fit(base, { LiftHeight2: "4" }, holds("pm3m", 516)).set.RetractSpeed2, "120", "Anycubic's files ask for one, though they hold no height for it");
});

test("what a printer's file has no place for is known", () => {
  const has = (f: string, k: string, v?: number) => holds(f, v).includes(k);
  assert.deepEqual([has("pm3m", "LiftHeight2", 516), has("pm3m", "RetractHeight2", 516), has("pm3m", "LightPWM", 516), has("pm3m", "BottomWaitTimeBeforeCure", 516)], [true, false, false, false]);
  assert.deepEqual([has("ctb", "LiftHeight2", 4), has("ctb", "LiftHeight2", 3), has("ctb", "LiftHeight2")], [true, false, true]);
  assert.deepEqual([has("pwsz", "BottomWaitTimeBeforeCure"), has("goo", "RetractHeight2"), has("cxdlp", "TransitionLayerCount"), holds("qdt").length], [true, true, false, 0]);
});

test("what does nothing says why", () => {
  const why = (key: string, v: Record<string, string>) => unmet({ needs: needsOf(key) }, (k) => ({ ...base, ...v })[k])?.say;
  assert.equal(why("support_pillar_diameter", { supports_enable: "0" }), "Turn on Supports first"); assert.equal(why("support_pillar_diameter", {}), undefined);
  assert.match(why("support_object_elevation", { pad_around_object: "1" })!, /keeps it on the plate/);
  assert.match(why("support_max_bridges_on_pillar", { support_tree_type: "branching" })!, /Default style/); assert.match(why("branchingsupport_pillar_widening_factor", {})!, /Branching/);
  assert.match(why("pad_object_gap", {})!, /Around the part/); assert.match(why("hollowing_min_thickness", {})!, /Hollow/); assert.match(why("LiftSpeed2", {})!, /Second height/); assert.equal(why("LiftSpeed2", { LiftHeight2: "3" }), undefined);
});

test("any two choices together leave a whole that works", () => {
  const picks: Record<string, string[]> = { supports_enable: ["0", "1"], support_strength: ["light", "heavy"], support_tree_type: ["default", "branching"], support_head_front_diameter: ["0.2", "1.2"], support_pillar_diameter: ["0.5", "3"], support_head_width: ["1", "4"], support_head_penetration: ["0.1", "0.8"], support_object_elevation: ["5", "20"], pad_enable: ["0", "1"], pad_around_object: ["0", "1"], pad_wall_slope: ["45", "90"], pad_wall_thickness: ["0.1", "3"], pad_brim_size: ["0.1", "10"], pad_object_gap: ["0.1", "3"], hollowing_enable: ["0", "1"], LiftHeight2: ["0", "15"], RetractHeight2: ["0", "15"], layer_height: ["0.03", "0.1"] };
  const works = (v: Record<string, string>) => { const n = (k: string) => Number(v[k]), out: string[] = [];
    if (v.supports_enable === "1") { if (n("support_head_front_diameter") > n("support_pillar_diameter")) out.push("tip"); if (n("support_head_penetration") > n("support_head_width")) out.push("depth"); const around = v.pad_enable === "1" && v.pad_around_object === "1";
      if (!around && n("support_object_elevation") < roomFor(n("support_head_front_diameter"), n("support_head_width"), n("support_pillar_diameter"), n("support_head_penetration"))) out.push("raise"); if (around && n("support_base_safety_distance") < n("pad_object_gap")) out.push("gap"); }
    if (v.pad_enable === "1" && n("pad_brim_size") < n("pad_wall_thickness") / Math.tan(n("pad_wall_slope") * Math.PI / 180) - 1e-6) out.push("edge"); if (n("RetractHeight2") > n("LiftHeight") + n("LiftHeight2")) out.push("return"); return out; };
  let tried = 0, told = 0;
  for (const [i, a] of Object.keys(picks).entries()) for (const b of Object.keys(picks).slice(i + 1)) for (const x of picks[a]) for (const y of picks[b]) {
    const mine = { [a]: x, [b]: y }, f = fit(base, mine), bad = works({ ...base, ...f.set, ...mine }); tried++;
    if (bad.length) { assert.ok(Object.keys(f.wrong).length, `${JSON.stringify(mine)} leaves ${bad.join()} and says nothing`); told++; } else assert.deepEqual(Object.keys(f.wrong).filter((k) => k !== "pad_around_object"), [], JSON.stringify(mine));
    assert.deepEqual(fit({ ...base, ...f.set }, mine).set, {}, `settled in one go: ${JSON.stringify(mine)}`);
  }
  assert.ok(tried > 600 && told < 40, `${tried} tried, ${told} told`);
  console.log(`${tried} pairs, ${told} of them two of the person's own values that clash`);
});

test("every printer shows the number of every slicer setting, and starts out valid", () => {
  for (const { preset, holds: keeps } of resinPrinters()) {
    const s = resinState({ printer: preset }), v = s.rolls[0].values, f = fit(v, {}, keeps);
    assert.deepEqual(s.tabs.flatMap((t) => t.groups.flatMap((g) => g.fields)).filter((x) => v[x.key] === undefined && !x.needs?.length).map((x) => x.key).filter((k) => !/^(Bottom)?(Lift|Retract|Wait|Light)/.test(k)), [], preset);
    assert.deepEqual([f.set, f.wrong], [{}, {}], preset);
  }
});
test("weight suggests a strength", () => assert.deepEqual([4, 30, 200].map(strengthFor), ["light", "medium", "heavy"]));
test("a number is held to its range", () => assert.equal(misfit({ key: "x", label: "", type: "number", min: 1, max: 3, unit: "mm" }, "9"), "from 1 to 3 mm"));
