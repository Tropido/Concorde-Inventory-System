# Benchmark report

All figures are lab measurements on one Windows 11 PC (Node 26.15, Microsoft Edge 158, Rust 1.100.1), synthetic or demo data, no production telemetry.

## 1. V1.2 Hybrid Compute Benchmarks — TypeScript vs Rust/Wasm (`node scripts/bench-hybrid.mjs`)

Wasm artifact: `rust/target/wasm32-unknown-unknown/release/concorde_wasm.wasm` (**42.7 kB**, release LTO, zero dependencies). All Wasm timings include **full JS↔Wasm bridge overhead** (`alloc_bytes`, typed-array copies in, execution, typed-array slice out, `free_bytes`). Output parity verified 100% (`assert.deepEqual`) before timing.

| Workload | Implementation | p50 (ms) | p95 (ms) | p99 (ms) | max (ms) | Delta (p95) | RHE Decision |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Availability (1,000 types × 5,000 bookings) | TS (`lib/availability.ts`) | 0.371 | 0.821 | 0.884 | 0.884 | baseline | **Active in prod** |
| Availability (1,000 types × 5,000 bookings) | Rust/Wasm + full copy | 0.114 | 0.194 | 0.203 | 0.203 | **−76.4%** | Retained in workspace (ADR-8: <1 ms absolute saving vs DB RTT) |
| Offcut matching (10,000 pieces) | TS | 0.145 | 0.188 | 0.281 | 0.281 | baseline | **Active in prod** |
| Offcut matching (10,000 pieces) | Rust/Wasm + full copy | 0.091 | 0.132 | 0.192 | 0.192 | **−29.8%** | Retained in workspace (ADR-9: sub-ms in both) |
| Code 128 SVG batch (200 labels) | TS (`lib/barcode.ts`) | 0.860 | 1.013 | 1.369 | 1.369 | — | **Keep TS** (ADR-10) |
| Catalogue CSV parse + validate (1,000 rows) | TS (`lib/catalog-csv.ts`) | 1.065 | 2.087 | 2.194 | 2.194 | — | **Keep TS** (ADR-10) |

## 2. Prior Browser Compute Benchmarks (`node scripts/bench-compute.mjs`, re-verified 15/12/2026)

| Case | Operation | p50 | p95 | max (ms) |
| --- | --- | --- | --- | --- |
| mirror 1200×800, 3 damages | autoPlan (one tap) | 0.733 | 1.088 | 1.478 |
| mirror 1200×800, 3 damages | plan per render | 0.062 | 0.140 | 0.601 |
| panel 2440×1220, 6 damages | autoPlan | 0.735 | 1.225 | 1.611 |
| panel 2440×1220, 6 damages | plan per render | 0.151 | 0.318 | 0.725 |
| photo 1280×853 from 1600×1200 | warp (original) | 44.376 | 50.998 | 53.985 |
| photo 1280×853 from 1600×1200 | warp (optimized TS) | 32.235 | 38.164 | 42.050 |

Prior ADR-2 Rust/Wasm warp experiment (12/12/2026, Edge 158 4× CPU): identical bytes, +24–27% slower end-to-end → rejected and kept isolated in `rust/warp/`.

## 3. Server rendering & round trips

- Baseline (11/12/2026): parallelized queries on `/racks` (−20%), `/units/[code]` (−27%), `/w` (−23%).
- V1.2 `/catalog`: all 4 reads (`item_type`, `item_stock`, `item_category`, `location` slots) execute in **one** `Promise.all` round trip (no added waterfall).
- V1.2 `/units/[code]`: signs up to 2 inspection photos only when `lastPhotos` exists.

## 4. Bundle and layout (`next build` before → after V1.2)

| Metric | Baseline (`29aeda6`) | V1.2 (`feature/v1.2-catalog-barcode-rust`) | Notes |
| --- | --- | --- | --- |
| Shared First Load JS | **103 kB** | **103 kB** (+0 kB) | Zero shared bundle growth; zero new npm dependencies |
| `/[locale]/catalog` | 187 B (131 kB total) | 11 kB (145 kB total) | Full Catalogue V2 CRUD, Grid/Table, CSV import/export, visual library |
| `/[locale]/labels` | 188 B (131 kB total) | 186 B (134 kB total) | Server-rendered QR + Code 128 dual-format labels |
| `/[locale]/settings` | 186 B (131 kB total) | 5.72 kB (140 kB total) | Users admin + Hardware Scanner diagnostics & Code 128 test strip |
| `/[locale]/w/scan` | 182 B (136 kB total) | 182 B (141 kB total) | Added `code_128`/`code_39` formats + AZERTY HID normalizer + prefs |
| Page-level overflow (320 / 390 / 1440 px, FR & AR) | 0 | **0** | Verified via Playwright (`verify-v12.mjs` + `ui-interactions.mjs`) |
| Route render modes | 42 routes | 42 routes (identical) | Zero route removals or rendering regressions |
