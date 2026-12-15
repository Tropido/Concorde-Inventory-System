# Architecture and decisions (ADRs)

The runtime architecture stays lean and Vercel/Supabase-native: Next.js 15.5.29 App Router on Vercel; Supabase PostgreSQL, Auth and Storage with RLS; strict TypeScript as the primary web language; plus a verified Cargo workspace (`rust/`) for selective, benchmark-driven compute engines.

| # | Candidate | Decision | Why |
| --- | --- | --- | --- |
| ADR-1 | Cut geometry `lib/cut.ts` → Rust/Wasm | **Rejected** | p95 1.1 ms for auto-plan, 0.4 ms per render; nothing to win end to end |
| ADR-2 | Photo warp `lib/homography.ts` → Rust/Wasm | **TypeScript optimized (kept); Rust measured and rejected** | TS fix: warp −40%, action −28% on throttled CPU, byte-identical. Rust/Wasm was 24–27% slower end to end |
| ADR-3 | Sequential database round trips on racks, unit, worker home | **Accepted** | −20%, −27%, −23% ready time; same queries and results, run in parallel or joined |
| ADR-4 | Route `loading.tsx` skeletons | **Reverted** | +150–200 ms to content on fast responses; replaced by real `LinkPending` state |
| ADR-5 | Barcode decoding → Rust | **Rejected** | already WebAssembly (`zxing-wasm`, self-hosted) + native `BarcodeDetector`; extended to `code_128` + `code_39` |
| ADR-6 | Python | **N/A** | no AI, OCR, or data-extraction workload in V1.2 scope |
| ADR-7 | Database RLS/policy tuning | **Deferred** | requires staging `EXPLAIN` and separate migration scope |
| ADR-8 | Batch Availability (`inventory-core` → `concorde-wasm`) | **Verified & retained in Cargo workspace; TS kept active at current scale** | 100% parity across 1,000 types × 5,000 bookings; Rust/Wasm+copy is 3.2×–4.2× faster (p95 0.821 → 0.194 ms, −76.4%), but ~0.6 ms saved is negligible vs 300–500 ms DB RTT. Ready to enable behind a feature flag for Phase 10 Rent for Events API v1 high-concurrency load |
| ADR-9 | Offcut matching (`cutting-engine` → `concorde-wasm`) | **Verified & retained in Cargo workspace; TS kept active** | 100% parity across 10,000 pieces; Rust/Wasm+copy is 30–37% faster (p95 0.188 → 0.132 ms), sub-millisecond in both. Foundation ready for Phase 6 multi-sheet/polygon optimization |
| ADR-10 | Code 128 SVG (`lib/barcode.ts`) & Catalogue CSV (`lib/catalog-csv.ts`) | **Kept in TypeScript (zero new npm dependencies)** | 200 Code 128 SVGs render in 1.01 ms p95; 1,000 CSV rows parse/validate in 2.09 ms p95. Shared `rust/crates/barcode-core` maintains exact parity for future native/CLI label services |
| ADR-11 | Catalogue V2 live schema compatibility & staged migration | **Accepted** | Catalogue V2 CRUD uses existing granted `item_type` & `item_category` columns so it works immediately on live schema with 0 DB changes. Additive extensions (`description`, `archived`, `images`, `product-images` bucket, dual label templates, server-side cut damage intersection check) are staged in `supabase/migrations/20261215120000_catalog_v2_and_cut_validation.sql` for isolated staging first |

## V1.2 Hybrid Workspace Contract (`rust/`)

```text
rust/
  Cargo.toml                      (workspace; excludes warp/ ADR-2 artifact)
  crates/
    barcode-core/                 ISO/IEC 15417 Code 128B + AZERTY HID normalizer
    inventory-core/               Batch availability sweep (exact signed parity with lib/availability.ts)
    cutting-engine/               Polyline/rect damage intersection + smallest-first offcut matching
  wasm/
    concorde-wasm/                Zero-dependency wasm32-unknown-unknown cdylib (42.7 kB release)
```

- **Fallback guarantee:** TypeScript implementations (`lib/availability.ts`, `lib/barcode.ts`, `lib/scan.ts`, `lib/cut.ts`, `lib/catalog-csv.ts`) remain authoritative and zero-Wasm-dependency for Vercel builds.
- **No external Rust crates:** Zero supply-chain dependencies in `Cargo.toml`, instant offline/CI compilation, deterministic 42.7 kB `.wasm` output.
