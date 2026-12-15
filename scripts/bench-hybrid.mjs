// RHE Hybrid Benchmark: TypeScript vs Rust/Wasm (including full JS↔Wasm bridge + copy costs).
// Usage: node scripts/bench-hybrid.mjs
// Verifies 100% output parity before timing each workload across realistic and large scales.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { addDays, available } from "../lib/availability.ts";
import { code128Svg } from "../lib/barcode.ts";
import { parseCatalogCsv } from "../lib/catalog-csv.ts";

const wasmPath = "rust/target/wasm32-unknown-unknown/release/concorde_wasm.wasm";
const wasmBytes = readFileSync(wasmPath);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const wasm = instance.exports;

function stats(fn, runs) {
  for (let i = 0; i < Math.min(10, runs); i++) fn();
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

const fmt = (n) => n.toFixed(3).padStart(8);

function dayToIso(epochDays) {
  return new Date(epochDays * 86_400_000).toISOString().slice(0, 10);
}

/* ---------------------------------------------------------------- 1. Batch availability (1,000 types × 5,000 bookings) */
const N_TYPES = 1000;
const N_BOOKINGS = 5000;
const BASE_DAY = 20_800; // ~2026-12-13
const WIN_FROM = BASE_DAY + 5;
const WIN_TO = BASE_DAY + 9;
const winFromIso = dayToIso(WIN_FROM);
const winToIso = dayToIso(WIN_TO);

const rentable = new Int32Array(N_TYPES);
const bufBefore = new Int32Array(N_TYPES);
const bufAfter = new Int32Array(N_TYPES);
for (let i = 0; i < N_TYPES; i++) {
  rentable[i] = 20 + ((i * 37) % 480);
  bufBefore[i] = i % 3;
  bufAfter[i] = (i + 1) % 3;
}

const bType = new Uint32Array(N_BOOKINGS);
const bFrom = new Int32Array(N_BOOKINGS);
const bTo = new Int32Array(N_BOOKINGS);
const bQty = new Int32Array(N_BOOKINGS);
const bookingsByTypeIso = Array.from({ length: N_TYPES }, () => []);

for (let k = 0; k < N_BOOKINGS; k++) {
  const t = (k * 73) % N_TYPES;
  const f = BASE_DAY + ((k * 13) % 15);
  const to = f + (k % 5);
  const q = 5 + ((k * 11) % 40);
  bType[k] = t;
  bFrom[k] = f;
  bTo[k] = to;
  bQty[k] = q;
  bookingsByTypeIso[t].push({
    from: addDays(dayToIso(f), -bufBefore[t]),
    to: addDays(dayToIso(to), bufAfter[t]),
    quantity: q,
  });
}

function runAvailabilityTs() {
  const out = new Int32Array(N_TYPES);
  for (let i = 0; i < N_TYPES; i++) {
    out[i] = available(rentable[i], bookingsByTypeIso[i], winFromIso, winToIso);
  }
  return out;
}

function runAvailabilityWasm() {
  const pRent = wasm.alloc_u32(N_TYPES);
  const pBufB = wasm.alloc_u32(N_TYPES);
  const pBufA = wasm.alloc_u32(N_TYPES);
  const pOut = wasm.alloc_u32(N_TYPES);
  const pBT = wasm.alloc_u32(N_BOOKINGS);
  const pBF = wasm.alloc_u32(N_BOOKINGS);
  const pBTo = wasm.alloc_u32(N_BOOKINGS);
  const pBQ = wasm.alloc_u32(N_BOOKINGS);

  const mem32 = new Int32Array(wasm.memory.buffer);
  const memU32 = new Uint32Array(wasm.memory.buffer);
  mem32.set(rentable, pRent >>> 2);
  mem32.set(bufBefore, pBufB >>> 2);
  mem32.set(bufAfter, pBufA >>> 2);
  memU32.set(bType, pBT >>> 2);
  mem32.set(bFrom, pBF >>> 2);
  mem32.set(bTo, pBTo >>> 2);
  mem32.set(bQty, pBQ >>> 2);

  wasm.wasm_available_batch(N_TYPES, N_BOOKINGS, pRent, pBufB, pBufA, pBT, pBF, pBTo, pBQ, WIN_FROM, WIN_TO, pOut);
  const out = new Int32Array(wasm.memory.buffer, pOut, N_TYPES).slice();

  wasm.free_u32(pRent, N_TYPES);
  wasm.free_u32(pBufB, N_TYPES);
  wasm.free_u32(pBufA, N_TYPES);
  wasm.free_u32(pOut, N_TYPES);
  wasm.free_u32(pBT, N_BOOKINGS);
  wasm.free_u32(pBF, N_BOOKINGS);
  wasm.free_u32(pBTo, N_BOOKINGS);
  wasm.free_u32(pBQ, N_BOOKINGS);
  return out;
}

const availTsOut = runAvailabilityTs();
const availWasmOut = runAvailabilityWasm();
assert.deepEqual(Array.from(availWasmOut), Array.from(availTsOut), "Availability TS vs Wasm parity mismatch!");

/* ---------------------------------------------------------------- 2. Offcut matching (10,000 stored material pieces) */
const N_OFFCUTS = 10_000;
const oIds = new Uint32Array(N_OFFCUTS);
const oLen = new Uint32Array(N_OFFCUTS);
const oWid = new Uint32Array(N_OFFCUTS);
const oThk = new Uint32Array(N_OFFCUTS);
const offcutsJs = [];
for (let i = 0; i < N_OFFCUTS; i++) {
  const l = 200 + ((i * 97) % 2400);
  const w = 150 + ((i * 61) % 1400);
  const thk = [4, 5, 6, 8, 10, 18][i % 6];
  oIds[i] = i + 1;
  oLen[i] = l;
  oWid[i] = w;
  oThk[i] = thk;
  offcutsJs.push({ id: i + 1, l, w, thk });
}

function runOffcutsTs() {
  const wantLong = 600, wantShort = 400, reqThk = 5;
  const hits = [];
  for (let i = 0; i < offcutsJs.length; i++) {
    const c = offcutsJs[i];
    if (c.thk !== reqThk) continue;
    const cLong = c.l >= c.w ? c.l : c.w;
    const cShort = c.l >= c.w ? c.w : c.l;
    if (cLong >= wantLong && cShort >= wantShort) hits.push({ area: c.l * c.w, id: c.id });
  }
  hits.sort((a, b) => a.area - b.area || a.id - b.id);
  return hits.map((h) => h.id);
}

function runOffcutsWasm() {
  const pId = wasm.alloc_u32(N_OFFCUTS);
  const pL = wasm.alloc_u32(N_OFFCUTS);
  const pW = wasm.alloc_u32(N_OFFCUTS);
  const pT = wasm.alloc_u32(N_OFFCUTS);
  const pOut = wasm.alloc_u32(N_OFFCUTS);
  const memU32 = new Uint32Array(wasm.memory.buffer);
  memU32.set(oIds, pId >>> 2);
  memU32.set(oLen, pL >>> 2);
  memU32.set(oWid, pW >>> 2);
  memU32.set(oThk, pT >>> 2);
  const count = wasm.wasm_match_offcuts(N_OFFCUTS, pId, pL, pW, pT, 600, 400, 5, pOut);
  const out = Array.from(new Uint32Array(wasm.memory.buffer, pOut, count));
  wasm.free_u32(pId, N_OFFCUTS);
  wasm.free_u32(pL, N_OFFCUTS);
  wasm.free_u32(pW, N_OFFCUTS);
  wasm.free_u32(pT, N_OFFCUTS);
  wasm.free_u32(pOut, N_OFFCUTS);
  return out;
}

const offTsOut = runOffcutsTs();
const offWasmOut = runOffcutsWasm();
assert.deepEqual(offWasmOut, offTsOut, "Offcut matching TS vs Wasm parity mismatch!");

/* ---------------------------------------------------------------- 3. TS-only V1.2 workloads (Code 128 + CSV) */
const codes200 = Array.from({ length: 200 }, (_, i) => `CE-CHR-${String(i + 1).padStart(6, "0")}`);
const csv1000 = [
  "category_prefix,name_fr,name_ar,tracking_mode,replacement_value_tnd,repair_cost_tnd,buffer_days_before,buffer_days_after",
  ...Array.from({ length: 1000 }, (_, i) => `CHR,"Chaise Modèle ${i}","كرسي ${i}",unit,${80 + (i % 90)},15,1,1`),
].join("\n");

console.log(`node ${process.version} · wasm artifact ${(wasmBytes.byteLength / 1024).toFixed(1)} kB · PARITY 100% VERIFIED`);
console.log("workload".padEnd(46), "impl".padEnd(18), "     p50", "     p95", "     p99", "     max (ms)");

const rows = [
  ["Availability (1,000 types × 5,000 bookings)", "TS (lib/avail)", () => runAvailabilityTs(), 40],
  ["Availability (1,000 types × 5,000 bookings)", "Rust/Wasm+copy", () => runAvailabilityWasm(), 40],
  ["Offcut matching (10,000 pieces)", "TS", () => runOffcutsTs(), 60],
  ["Offcut matching (10,000 pieces)", "Rust/Wasm+copy", () => runOffcutsWasm(), 60],
  ["Code 128 SVG batch (200 labels)", "TS (lib/barcode)", () => codes200.map((c) => code128Svg(c)), 60],
  ["Catalogue CSV parse + validate (1,000 rows)", "TS (lib/csv)", () => parseCatalogCsv(csv1000, ["CHR"]), 60],
];

for (const [name, impl, fn, runs] of rows) {
  const r = stats(fn, runs);
  console.log(name.padEnd(46), impl.padEnd(18), fmt(r.p50), fmt(r.p95), fmt(r.p99), fmt(r.max));
}
