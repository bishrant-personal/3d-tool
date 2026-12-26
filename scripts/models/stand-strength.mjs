// node scripts/models/stand-strength.mjs: the thinnest loaded places of the stands and racks as simple beams, with the heaviest phone and a hand that pushes with 10 N.
// Stress = bending moment / section modulus. Layers hold about 25 MPa across in PLA and PETG and 40 along (rounded down from makers' data sheets).
const PHONE = 0.32 * 9.81, HAND = 10, box = (w, h) => w * h * h / 6, round = (d) => Math.PI * d ** 3 / 32, tube = (a, t) => (a ** 4 - (a - 2 * t) ** 4) / (6 * a);
const L = [
  // name, N, arm in mm, section modulus in mm3, MPa it holds
  ["Heron Easel hook, one of two", (PHONE + HAND) / 2, 15, box(9, 8.5), 25], ["Heron Easel leg, pushed in the middle", HAND / 2, 50, box(8.8, 7), 40],
  ["Pocket Stand arm", HAND / 2, 40, box(6.5, 6), 40], ["Pocket Stand hinge cone", (PHONE + HAND) / 2, 2.1, round(5.2), 25],
  ["Card Stand hook", (PHONE + HAND) / 2, 16, box(3, 7.5), 40], ["Call Tower plug, shell only, pushed at the top until it tips (1 N)", 1, 255, tube(17, 0.87), 25],
  ["Halo lip pegs, two", PHONE + HAND, 9, 2 * box(5, 5), 25], ["Night Dock watch post, pushed at the top", HAND, 78, tube(20, 0.87), 25],
  ["Lid Rake fin, pushed 80 mm up", 5, 80, box(100, 2.6), 40], ["Bobbin Bloom peg, pushed at the top", HAND / 2, 22, round(5.6), 25],
];
let least = 99; for (const [n, f, arm, z, holds] of L) { const s = f * arm / z, k = holds / s; least = Math.min(least, k); console.log(`${n}: ${s.toFixed(1)} MPa of ${holds}, ${k.toFixed(1)} times safe`); }
console.log(`least ${least.toFixed(1)}`);
