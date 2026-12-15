# RHE and design refresh — evidence index

## Active sprint — V1.2 Catalogue, Dual-Format Barcodes & Rust Hybrid Foundation (15/12/2026)

Branch `feature/v1.2-catalog-barcode-rust`, branched from `29aeda6` (`rhe-design-refresh`), preserving all uncommitted user changes (`package.json`, `package-lock.json`, `AGENTS.md`, `docs/PROJECT-DOSSIER.md`). All live Supabase checks were **strictly read-only**. Nothing was pushed, deployed to production, or migrated against the live database.

### Profiles loaded & selected

- **Loaded (full folder read):** `rhe-platform-skills/INVOKE.md` (v3.0), `README.md` (v2.1), `rhe-vercel` (v2.0), `rhe-supabase` (v2.1), `rhe-firebase` (v2.0), `rhe-cloudflare` (v2.0), plus `motion-typography-dashboard` (v2.0).
- **Selected:** `rhe-vercel` (OPTIMIZE — Vercel hosting, Next.js 15.5.29 App Router) + `rhe-supabase` (OPTIMIZE — existing Supabase PostgreSQL, Auth, Storage, RLS). `rhe-firebase` and `rhe-cloudflare` are N/A (no Firebase; Cloudflare is used solely for the dev HTTPS tunnel).

### Outcome in one table

| Area | Result | Evidence |
| --- | --- | --- |
| Catalogue V2 & Visual Library | Full CRUD (Create/Edit/Duplicate item types, Categories + cut margin/kerf editor, CSV import preview + export, Grid/Table views, KPI strip, 22-variant studio-neutral product visual library integrated into Catalogue, Rack View, Unit Detail, UnitCard; signed inspection photos wired on Unit Detail) | `components/catalog-manager.tsx`, `components/product-visual.tsx`, `lib/catalog-csv.ts`, `lib/actions.ts` |
| Dual-Format Labels & Hardware Scanner | Zero-dependency ISO/IEC 15417 Code 128B encoder + dual-format printable labels (`70×35` & `50×25` QR+Code128 + `50×25` QR), upgraded camera decoder (`qr_code`, `code_128`, `code_39`), French AZERTY HID keyboard compensation, truthful HID detection, Settings Scanner Diagnostics & printable test strip for YHD-1100LB | `lib/barcode.ts`, `lib/scan.ts`, `lib/decoder.ts`, `components/label-preview.tsx`, `components/scanner-settings.tsx` |
| Rust Hybrid Architecture | Cargo workspace (`rust/Cargo.toml`: `barcode-core`, `inventory-core`, `cutting-engine`, `concorde-wasm` 42.7 kB `wasm32`), 0 warnings, 7/7 Rust tests pass, 100% parity with TS. End-to-end benchmarks measured (ADR-8/9/10): Rust/Wasm beats TS by 69–76% on 1,000-type batch availability (0.82 → 0.19 ms) and 30–37% on 10,000 offcuts (0.19 → 0.13 ms), but absolute savings (<1 ms) are negligible vs 300–500 ms DB RTT, so TS stays active in production while the verified Rust workspace is ready for high-scale workloads | [vercel/benchmark-report.md](vercel/benchmark-report.md), [vercel/architecture.md](vercel/architecture.md) |
| Database & CI | Live Supabase DB **untouched** (0 writes, 0 `db:push`). Staged additive migration (`20261215120000_catalog_v2_and_cut_validation.sql`) adds `description`, `archived`, `images`, `product-images` bucket, dual label templates, and server-side cut damage intersection validation for isolated staging first. GitHub Actions CI workflow added (`.github/workflows/ci.yml`) | [supabase/release-report.md](supabase/release-report.md) |
| Verification | `tsc --noEmit` PASS; `npm test` **54/54**; `cargo test` **7/7**; `next build` PASS (42/42 routes, shared JS 103 kB); Playwright `ui-interactions.mjs` **36/36**; Playwright `verify-v12.mjs` **19/19** (0 page errors, 0 overflow 320–1440 px FR & AR RTL) | [vercel/test-manifest.md](vercel/test-manifest.md), [vercel/release-report.md](vercel/release-report.md) |
| Release | **Local branch only** (`feature/v1.2-catalog-barcode-rust`). Push, staging DB setup, staging migration push, and production deploy require separate explicit authorization. | [vercel/release-report.md](vercel/release-report.md) |

## Reproduce

```sh
npm run typecheck
npm test
npm run build
cargo check --manifest-path rust/Cargo.toml --all-targets
cargo test --manifest-path rust/Cargo.toml
cargo build --manifest-path rust/Cargo.toml -p concorde-wasm --target wasm32-unknown-unknown --release
node scripts/bench-compute.mjs
node scripts/bench-hybrid.mjs
npx next start -p 3123   # then in a second terminal (read-only):
node --env-file=.env.local scripts/ui-interactions.mjs http://localhost:3123
node --env-file=.env.local scripts/verify-v12.mjs http://localhost:3123
```

---

## Prior baseline — RHE & Design Refresh (11–12/12/2026, `main` = `9cb7d9e`)

- Photo warp optimized in TypeScript (−40% warp, −28% whole action at 4× CPU); Rust/Wasm warp rejected (ADR-2, +24–27% slower).
- Parallel DB round trips on racks (−20%), unit detail (−27%), worker home (−23%) (ADR-3).
- Centralized motion/typography design system in `app/globals.css`, `components/motion.tsx`, `lib/motion.ts` ([design/implementation-report.md](design/implementation-report.md)).
