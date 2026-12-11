// RHE Rust-candidate benchmark: times the pure TypeScript compute that runs on the phone.
// Usage: node scripts/bench-compute.mjs   (Node >= 22.18 runs the .ts modules directly)
// Synthetic fixtures only (sheet sizes, damage and catalogue sizes like the test pieces); no database.
import { performance } from "node:perf_hooks";
import {
  autoPlan, buildPlan, cornerDamage, crackDamage, edgeDamage, freeDamage, holeDamage, marksToCuts, planRects, summary,
} from "../lib/cut.ts";
import { homography, apply } from "../lib/homography.ts";

const SIZES = [
  { id: "1200x800", l: 1200, w: 800 },
  { id: "600x400", l: 600, w: 400 },
  { id: "400x300", l: 400, w: 300 },
  { id: "300x300", l: 300, w: 300 },
  { id: "200x150", l: 200, w: 150 },
];

function damageFor(sheet, n) {
  const d = [cornerDamage(sheet, "tl"), edgeDamage(sheet, [sheet.l / 2, 0]), crackDamage(sheet, [0, sheet.w * 0.7], [sheet.l * 0.4, sheet.w])];
  for (let i = 0; d.length < n; i++) {
    const x = ((i * 397) % 1000) / 1000, y = ((i * 613) % 1000) / 1000;
    d.push(i % 2 ? holeDamage([sheet.l * x, sheet.w * y]) : freeDamage([[sheet.l * x, sheet.w * y], [sheet.l * x + 60, sheet.w * y + 40], [sheet.l * x + 120, sheet.w * y + 10]]));
  }
  return d;
}

const CASES = [
  { name: "mirror 1200×800, 3 damages (typical)", sheet: { l: 1200, w: 800 }, damage: 3 },
  { name: "panel 2440×1220, 6 damages", sheet: { l: 2440, w: 1220 }, damage: 6 },
  { name: "panel 3050×2050, 20 damages (worst case)", sheet: { l: 3050, w: 2050 }, damage: 20 },
];

function time(fn, runs) {
  for (let i = 0; i < Math.min(20, runs); i++) fn(); // warm-up (JIT)
  const ms = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    ms.push(performance.now() - t0);
  }
  ms.sort((a, b) => a - b);
  const q = (p) => ms[Math.min(ms.length - 1, Math.floor(p * ms.length))];
  return { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: ms[ms.length - 1] };
}
const f = (x) => x.toFixed(3).padStart(8);

console.log(`node ${process.version} · ${process.platform}/${process.arch}`);
console.log("case".padEnd(46), "op".padEnd(22), "    p50", "    p95", "    p99", "    max (ms)");
for (const c of CASES) {
  const damage = damageFor(c.sheet, c.damage);
  const marks = autoPlan(c.sheet, damage, 20, 3, SIZES);
  const rows = [
    ["autoPlan (button tap)", () => autoPlan(c.sheet, damage, 20, 3, SIZES), 300],
    ["plan per render", () => {
      const { leaves } = buildPlan(c.sheet, marksToCuts(marks), 3);
      summary(c.sheet, planRects(leaves, damage, 20, SIZES, {}));
    }, 2000],
  ];
  for (const [op, fn, runs] of rows) {
    const r = time(fn, runs);
    console.log(c.name.padEnd(46), op.padEnd(22), f(r.p50), f(r.p95), f(r.p99), f(r.max));
  }
}
// Photo straightening: solving the 3×3 matrix once, then one apply() per output pixel row sample.
const H = homography([[12, 9], [1180, 30], [1160, 790], [20, 770]], [[0, 0], [1200, 0], [1200, 800], [0, 800]]);
const r1 = time(() => homography([[12, 9], [1180, 30], [1160, 790], [20, 770]], [[0, 0], [1200, 0], [1200, 800], [0, 800]]), 5000);
const r2 = time(() => { for (let i = 0; i < 1280 * 853; i += 64) apply(H, [i % 1280, i / 1280]); }, 500);
console.log("photo".padEnd(46), "homography solve".padEnd(22), f(r1.p50), f(r1.p95), f(r1.p99), f(r1.max));
console.log("photo".padEnd(46), "17k point maps".padEnd(22), f(r2.p50), f(r2.p95), f(r2.p99), f(r2.max));

// Full photo straightening loop (1280×853 output from a 1600×1200 photo), original vs optimized TS.
{
  const { warp, warpReference } = await import("../lib/homography.ts");
  const sw = 1600, sh = 1200, W = 1280, Hh = 853;
  const src = new Uint8ClampedArray(sw * sh * 4).map((_, i) => (i * 7919) % 256);
  const out = new Uint8ClampedArray(W * Hh * 4);
  const hw = homography([[0, 0], [W, 0], [W, Hh], [0, Hh]], [[190, 140], [1420, 120], [1460, 1080], [150, 1050]]);
  const a = time(() => warpReference(src, sw, sh, out, W, Hh, hw), 25);
  const b = time(() => warp(src, sw, sh, out, W, Hh, hw), 25);
  console.log("photo 1280×853 from 1600×1200".padEnd(46), "warp (original)".padEnd(22), f(a.p50), f(a.p95), f(a.p99), f(a.max));
  console.log("photo 1280×853 from 1600×1200".padEnd(46), "warp (optimized TS)".padEnd(22), f(b.p50), f(b.p95), f(b.p99), f(b.max));
}
