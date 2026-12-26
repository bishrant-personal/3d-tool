// Putting objects together: the data fits the models, and the way there and back ends where it should.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as THREE from "three";
import { Assembly, fall, stepsFor, type Lying, type Step } from "../ui/assemble.ts";

const root = join(import.meta.dirname, ".."), all = JSON.parse(readFileSync(join(root, "src/assembly.json"), "utf8")) as Record<string, Step[]>;
const box = (file: string) => { const b = readFileSync(join(root, "models/ready", `${file}.stl`)), l = [Infinity, Infinity, Infinity], h = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < b.readUInt32LE(80); i++) for (let c = 0; c < 9; c++) { const v = b.readFloatLE(96 + i * 50 + c * 4); l[c % 3] = Math.min(l[c % 3], v); h[c % 3] = Math.max(h[c % 3], v); } return { min: l, size: h.map((v, k) => v - l[k]) }; };
/** The parts of an object, side by side as on a plate. */
function laid(steps: Step[], boxes = new Map(steps.map((s) => [s.file, box(s.file)]))): Lying[] {
  let x = 0;
  return steps.map((s) => { const { min, size } = boxes.get(s.file)!, group = new THREE.Group(); group.matrixAutoUpdate = false; group.matrix.makeTranslation(x, 0, 0); x += size[0] + 5; group.add(new THREE.Mesh(new THREE.BoxGeometry(...size as [number, number, number]).toNonIndexed(), new THREE.MeshBasicMaterial())); return { file: s.file, group, min, size, here: true }; });
}

test("every part that is put together is there, and is only turned and moved", () => {
  for (const [name, steps] of Object.entries(all)) {
    assert(steps.length > 1, name);
    for (const s of steps) {
      assert(existsSync(join(root, "models/ready", `${s.file}.stl`)), s.file);
      const turn = new THREE.Matrix3().fromArray(s.m.slice(0, 9));
      assert.equal(s.m.length, 12); assert(Math.abs(turn.determinant() - 1) < 1e-3, `${s.file} is mirrored or stretched`);
    }
    assert.equal(stepsFor(steps.map((s) => s.file))?.length, steps.length, name);
  }
});

test("a lone part has nothing to go together with", () => { assert.equal(stepsFor(["pebble-clock-body"]), undefined); assert.equal(stepsFor([]), undefined); });

test("parts end in their places on the plate, and go back to exactly where they lay", () => {
  for (const name of ["pebble-clock", "phone-tripod-clamp", "fox-lamp", "bauhaus-desk-clock"]) {
    const steps = all[name], lying = laid(steps), before = lying.map((l) => l.group.matrix.clone()), a = new Assembly(lying, steps, new THREE.Vector3(100, 60, 0));
    let last: THREE.Matrix4[] | undefined;
    for (let t = 0; t <= a.total; t += 1 / 60) {
      a.show(t, false);
      const now = lying.map((l) => l.group.matrix.clone());
      if (last) now.forEach((m, i) => { const d = new THREE.Vector3().setFromMatrixPosition(m).distanceTo(new THREE.Vector3().setFromMatrixPosition(last![i])); assert(d < 60, `${name}: part ${i} jumps ${d.toFixed(0)} mm at ${t.toFixed(2)} s`); });
      last = now;
    }
    a.show(a.total, false);
    const whole = new THREE.Box3(); lying.forEach((l) => whole.union(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3(...l.size as [number, number, number])).applyMatrix4(l.group.matrix)));
    assert(Math.abs(whole.min.z - a.done.min.z) < 0.01 && whole.min.z > -8, `${name} stands at ${whole.min.z}`);
    a.show(0, true);
    lying.forEach((l, i) => l.group.matrix.elements.forEach((v, k) => assert(Math.abs(v - before[i].elements[k]) < 1e-3, `${name}: part ${i} is not back`)));
  }
});

test("no part passes through another or the plate on its way, in any object", () => {
  const read = (file: string) => { const b = readFileSync(join(root, "models/ready", `${file}.stl`)), { min, size } = box(file), at = new Float32Array(b.readUInt32LE(80) * 9); for (let i = 0; i < at.length; i++) at[i] = b.readFloatLE(96 + Math.floor(i / 9) * 50 + i % 9 * 4) - min[i % 3]; return { file, min, size, at }; };
  for (const [name, steps] of Object.entries(all)) {
    const parts = steps.map((s) => read(s.file)), wide = 20 + Math.max(...parts.map((q) => q.size[0])), deep = 20 + Math.max(...parts.map((q) => q.size[1])), row = Math.ceil(Math.sqrt(parts.length));
    const lying = parts.map((q, i): Lying => { const group = new THREE.Group(); group.matrixAutoUpdate = false; group.matrix.makeTranslation(i % row * wide, Math.floor(i / row) * deep, 0); group.add(new THREE.Mesh(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(q.at, 3)), new THREE.MeshBasicMaterial())); return { ...q, group, here: true }; });
    assert.deepEqual(new Assembly(lying, steps, new THREE.Vector3(wide, deep, 0)).stuck, [], name);
  }
});

test("a dropped part falls, bounces lower each time, and comes to rest", () => {
  assert.equal(fall(14, 0), 14); assert.equal(fall(14, 9), 0);
  const heights = Array.from({ length: 400 }, (_, i) => fall(14, i / 100)), first = heights.findIndex((h, i) => i > 0 && h > heights[i - 1]);
  assert(first > 0); assert(Math.max(...heights.slice(first)) < 14 * 0.32 ** 2 + 0.2); assert(heights.every((h) => h >= 0));
});

test("land blocks put together are as large as their picture", () => {
  const root = join(import.meta.dirname, "..", "models"), all = JSON.parse(readFileSync(join(root, "..", "src", "assembly.json"), "utf8")) as Record<string, { file: string; m: number[] }[]>;
  const box = (path: string, m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], into = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]) => {
    const b = readFileSync(path);
    for (let i = 0, n = b.readUInt32LE(80); i < n; i++) for (let j = 0; j < 3; j++) {
      const v = [0, 1, 2].map((c) => b.readFloatLE(96 + i * 50 + j * 12 + c * 4));
      for (let c = 0; c < 3; c++) { const w = m[c] * v[0] + m[3 + c] * v[1] + m[6 + c] * v[2] + m[9 + c]; into[c] = Math.min(into[c], w); into[3 + c] = Math.max(into[3 + c], w); }
    }
    return into;
  };
  for (const [key, picture] of [["land-lock-test", "land-lock-test"], ["land-plates~150", "land-plates"], ["land-nyatapola", "land-nyatapola"], ["land-everest", "land-everest"]]) {
    const built = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]; for (const s of all[key]) box(join(root, "ready", `${s.file}.stl`), s.m, built);
    const seen = box(join(root, "whole", `${picture}.stl`));
    for (const c of [0, 1, 2]) assert.ok(Math.abs(built[3 + c] - built[c] - (seen[3 + c] - seen[c])) < 0.2, `${key}: ${"xyz"[c]} is ${(built[3 + c] - built[c]).toFixed(1)} mm put together and ${(seen[3 + c] - seen[c]).toFixed(1)} mm in the picture`);
  }
});
