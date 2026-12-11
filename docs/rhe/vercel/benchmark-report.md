# Benchmark report

All figures are lab measurements on one Windows PC (Node 26.15, Edge 158), synthetic or demo data, no production telemetry. "p95" is over the stated number of runs. Raw outputs were kept in the session scratchpad; the scripts below reproduce them.

## 1. Browser compute: Rust candidates

### Cut geometry (`lib/cut.ts`) — `node scripts/bench-compute.mjs`

| Case | Operation | p50 | p95 | max (ms) |
| --- | --- | --- | --- | --- |
| mirror 1200×800, 3 damages | autoPlan (one tap) | 0.57 | 1.04 | 1.38 |
| mirror 1200×800, 3 damages | plan per render | 0.06 | 0.11 | 0.79 |
| panel 2440×1220, 6 damages | autoPlan | 0.75 | 1.13 | 1.46 |
| panel 2440×1220, 6 damages | plan per render | 0.17 | 0.37 | 0.93 |
| panel 3050×2050, 20 damages | autoPlan | 0.10 | 0.24 | 0.42 |

Every case is far below one 16.7 ms frame. Even a Rust version taking zero time could not reach the 20% end-to-end threshold of a tap whose cost is rendering. **Rejected** (ADR-1).

### Photo straightening (`lib/homography.ts` warp, used by `components/photo-align.tsx`)

Node, 1280×853 output from a 1600×1200 photo, 25 runs:

| Implementation | p50 | p95 | p99 (ms) |
| --- | --- | --- | --- |
| original loop (one `apply()` array per pixel) | 38.4 | 54.8 | 59.8 |
| optimized TypeScript `warp()` (same arithmetic, no allocation) | 27.9 | 29.1 | 30.4 |

Whole action in Edge — `node scripts/bench-straighten.mjs` (median of 7; 4× CPU throttling stands in for a phone):

| CPU | read pixels | warp before → after | write | JPEG | whole action before → after |
| --- | --- | --- | --- | --- | --- |
| ×1 | 9 | 47 → 38 | 1 | 24 | 101 → 92 ms (−9%) |
| ×4 | 25 | 265 → 160 | 3 | 63 | **376 → 271 ms (−28%)** |

Parity: `lib/homography.test.ts` checks that `warp` writes exactly the same bytes as the original loop (`warpReference`, kept) for three quads, including corners dragged past the photo edge.

**Rust experiment, run 12/12/2026 with your approval.** Rust 1.100.1 (`x86_64-pc-windows-gnu` host, `wasm32-unknown-unknown` target, minimal profile, user-level, PATH unchanged). Crate `rust/warp`: no dependencies and no wasm-bindgen; the same arithmetic and the same Uint8ClampedArray rounding. Built scalar and with `+simd128` (21 kB each). `node scripts/bench-straighten.mjs`, Edge 158, median of 7; Wasm timings include copying the photo in and the result out:

| CPU | TS `warp()` | Rust/Wasm scalar | Rust/Wasm SIMD | whole action, Wasm vs TS | bytes differing from TS |
| --- | --- | --- | --- | --- | --- |
| ×1 | 37 ms | 44 ms | 46 ms | +9% / +11% | 0 / 0 |
| ×4 | 161 ms | 233 ms | 225 ms | +27% / +24% | 0 / 0 |

**Rejected:** the output is identical, but Wasm is slower than the optimized TypeScript (V8 compiles the allocation-free loop well, and Wasm adds about 12 MB of copies). The TS `warp()` stays. Rust Anything was not pinned or run: with a measured negative result on the one real candidate, there is no unit left for it to port. The crate stays in `rust/warp` as evidence; it is not built by `npm run build` or Vercel.

What could still help this action, without Rust: a Web Worker (keeps the screen responsive, same total time) or a WebGL warp on the GPU (ADR-2).

## 2. Server rendering: sequential round trips

Interleaved A/B: baseline build (`0e7ab89`, port 3124) and this branch without route skeletons (port 3123), probed in alternation by `scripts/ui-probe.mjs`, **3 rounds × 5 loads**. "Ready" = navigation start until the content is in the page. Medians in ms:

| Route | Ready before → after | LCP before → after | Change |
| --- | --- | --- | --- |
| /fr/racks | 838 → 671 | 820 → 660 | −20% (two chains in parallel) |
| /fr/units/CE-CHR-000377 | 522 → 380 | 508 → 368 | −27% (cut plans in the same round trip) |
| /fr/w | 492 → 381 | 480 → 384 | −23% (reception count by join) |
| /ar/w | 488 → 374 | 476 → 360 | −23% |
| /fr/w/scan | 298 → 227 | 296 → 236 | noise (page not changed) |
| /fr/dashboard | 292 → 320 | 276 → 288 | within noise |
| /fr/materials | 412 → 468 | 400 → 440 | within noise (page not changed) |
| other 13 routes | within ±10% | within ±10% | — |

The three targeted pages improve by 20–27%. On the first, slower network of the evening (330–470 ms per query), the same pages took 2–3.7 s, and removing one sequential round trip saved about one query time each. In production, Vercel and Supabase are probably closer together, so the absolute saving will be smaller and the proportion similar; this is not measured (no preview).

## 3. Route skeletons: tried, measured, reverted

`loading.tsx` skeletons for the desktop group, the dashboard and the worker group were built (M18) and measured with the same probe. With fast responses they made real content appear **~150–200 ms later** (dashboard, catalogue, events, settings each went from ~300 to ~520 ms ready). Once React has shown a fallback, it holds it on screen for a moment before revealing the content. The skill forbids imposing a minimum loading time, so the files were removed. Clicks are still acknowledged at once: the sidebar highlight moves on the click (M02), and `LinkPending` shows the real navigation state (Next `useLinkStatus`) after 150 ms.

## 4. Bundle and layout

| | before | after |
| --- | --- | --- |
| Shared first-load JS | 103 kB | 103 kB |
| Route first-load JS | 120–140 kB | +1–3 kB on most routes (motion components); design-system board +8 kB (new specimen section) |
| Page-level overflow at 320/390/1024/1440 | 6 routes | 0 routes |
| CLS (all routes) | 0 (scan 0.0015–0.0042) | 0 (scan 0.0042) |
| Route render modes | — | identical (`next build` route list diffed) |

The CSS file size was not recorded for the baseline build and is not compared.
