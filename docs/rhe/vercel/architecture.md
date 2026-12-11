# Architecture and decisions (ADRs)

The architecture is unchanged: Next.js App Router on Vercel; Supabase for data, auth and storage; TypeScript everywhere. No new runtime, service, dependency or provider. Candidates are ranked by measured impact (benchmark-report.md).

| # | Candidate | Decision | Why |
| --- | --- | --- | --- |
| ADR-1 | Cut geometry `lib/cut.ts` → Rust/Wasm | **Rejected** | p95 1.1 ms for auto-plan, 0.4 ms per render; nothing to win end to end |
| ADR-2 | Photo warp `lib/homography.ts` → Rust/Wasm | **TypeScript optimized (kept); Rust measured and rejected** | TS fix: warp −40%, action −28% on throttled CPU, byte-identical. Rust/Wasm, also byte-identical, was 24–27% slower for the whole action on the throttled CPU (benchmark-report.md §1) |
| ADR-3 | Sequential database round trips on racks, unit, worker home | **Accepted** | −20%, −27%, −23% ready time; same queries and results, run in parallel or joined |
| ADR-4 | Route `loading.tsx` skeletons | **Reverted** | +150–200 ms to content on fast responses (React keeps a shown fallback briefly); replaced by real link pending state |
| ADR-5 | Barcode decoding → Rust | **Rejected** | already WebAssembly (zxing-wasm, self-hosted) |
| ADR-6 | Python | **N/A** | no AI, extraction or automation workload in scope |
| ADR-7 | Database RLS/policy tuning (per-row function calls) | **Not done (out of OPTIMIZE scope)** | would be a schema change; queries measured at 330–1000 ms were dominated by network, not by the database. Revisit only with server-side timing (EXPLAIN on a staging copy) |

## ADR-2 detail — photo warp

- **Context.** The cut wizard straightens the worker's photo with a homography. Each of ~1.1 M output pixels is mapped and blended bilinearly in a JavaScript loop. The original loop allocated two arrays per pixel (`apply()` returns a tuple).
- **Change.** `warp()` in `lib/homography.ts`: the same expressions in the same evaluation order, with the matrix in locals and no per-pixel allocation. The original is kept as `warpReference()` for parity and rollback. `components/photo-align.tsx` calls `warp()`.
- **Parity.** `lib/homography.test.ts` "the fast warp writes exactly the same bytes as the original loop": 3 quads, odd image sizes, corners outside the photo.
- **Rust path (run 12/12/2026, rejected; see benchmark-report.md §1).** As planned below, except that a dependency-free cdylib without wasm-bindgen was used. Original plan: A `warp` crate built for `wasm32-unknown-unknown` with `wasm-bindgen` and SIMD, loaded lazily on the cut page only, behind the same `warp(src, sw, sh, out, W, H, h)` contract. Keep `warp()` in TypeScript as the fallback. Byte parity against `warpReference` plus a tolerance test (Wasm SIMD float order may differ by ±1 per channel; agree the tolerance before accepting). Bench with `scripts/bench-straighten.mjs` on a real mid-range Android and an iPhone, not only throttled Edge. Commit the built `.wasm` (Vercel's build image has no Rust) or add a pinned build step. Keep it only if the whole action improves ≥20% on the phones.
- **Cheaper alternatives to compare first.** (a) Run the warp in a Web Worker: the screen stays responsive, total time unchanged. (b) A WebGL warp on the GPU: likely the fastest; adds a fallback path for devices without WebGL2.

## ADR-3 detail — round trips

- `w/page.tsx`: reception units counted with `location:location_id!inner(code)` filtered on `location.code = 'LOC-RECEPTION'`, in the same `Promise.all` as the other three counts (was: look up the location, then count). Same count and same rows for manager, worker and viewer (checked read-only against the live project: 27/27/27, row ids identical).
- `racks/page.tsx`: two independent chains run together, rack → levels → slots → units and activity, and reception units → groups → `suggest_slot`. The rack list runs alongside. Was: five steps in a row. Reception is found by the same join. `notFound()` is unchanged for an unknown rack.
- `units/[code]/page.tsx`: the cut plans (`transformation`) query joins the existing `Promise.all`, since it only needs the unit row.
