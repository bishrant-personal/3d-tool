// Carved case: flowing ribs that part around the status light and run unbroken over the split. node scripts/models/carved-case.mjs [model]
import { spawnSync } from "node:child_process";
import { earbud, MODELS, step } from "./earbuds.mjs";

const TILT = Math.PI / 6, RIB = { every: 7, high: 2 }, clamp = (v, a) => Math.min(a, Math.max(-a, v)), soft = (t) => Math.sqrt(t * t + .08);

/** Degrees back from upright when it is printed, where the usual 25 leaves a loose bit of support. */
const LEAN = { "airpods-2": 21, "airpods-pro-1": 30, "airpods-pro-3": 21 };

/** Extra height of the ribs. On cases that lie flat the pattern climbs the front and goes on over the top. */
export function carve(c) {
  const light = c.holes[0].at[1], pool = c.flat ? c.h + c.d * .3 : light;
  return (x, y, z) => {
    const up = c.flat ? z + y + c.d / 2 : z, dx = c.flat ? x : x * (1 + .35 * step(-12, 14, y)), dz = up - pool, u = dx * Math.cos(TILT) + dz * Math.sin(TILT);
    const v = -dx * Math.sin(TILT) + dz * Math.cos(TILT) - 3.2 * Math.sin(u / 10.5) * step(0, 24, Math.abs(u)); // the ribs swing a little
    const psi = v * (1 - .5 * Math.exp(-((u / 15) ** 2) - (v / 9) ** 2)), wave = Math.cos(Math.PI * psi * (1 - .007 * clamp(psi, 26)) / RIB.every), crest = (soft(1) - soft(wave)) / (soft(1) - soft(0));
    const calm = c.flat ? step(-.5, 8, z) * (1 - step(c.d / 2 - 10, c.d / 2 - 1.5, y)) : (1 - step(1, 9.5, y)) * step(-.5, 8, z + .25 * Math.max(0, Math.abs(x) - 14));
    return crest * RIB.high * calm * (1 - .35 * step(16, 32, Math.hypot(dx, dz))) * step(.4, 2.8, c.keep(x, y, z));
  };
}

if (process.argv[1]?.endsWith("carved-case.mjs")) {
  const [key] = process.argv.slice(2);
  if (!key) for (const k of Object.keys(MODELS)) spawnSync(process.execPath, [process.argv[1], k], { stdio: "inherit" }); // one process each: the geometry engine never gives memory back
  else {
    const c = earbud(key), parts = c.cover(carve(c), { edge: .3, reach: 2.6 });
    c.export("carved", parts, LEAN[key]); if (c.ring) c.exportRing("carved");
    console.log(key, JSON.stringify(c.check(parts)));
  }
}
