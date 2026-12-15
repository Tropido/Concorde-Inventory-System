# Decision log

| Date | Decision | By | Basis |
| --- | --- | --- | --- |
| 11/12/2026 | Order: design refresh and RHE together on one branch, RHE measurements first | agent | keeps baseline clean |
| 11/12/2026 | Supabase profile in OPTIMIZE mode, no provider migration | agent | app already runs on Supabase PostgreSQL |
| 11/12/2026 | No Rust for cut geometry (ADR-1) or photo warp (ADR-2) | agent | measured sub-ms (cut) and +24–27% slower (warp Wasm) |
| 11/12/2026 | Route skeletons reverted (ADR-4) | agent | +150–200 ms regression on fast responses |
| 12/12/2026 | Production release of `9cb7d9e` | **user** | approved after walkthrough EVT-2026-009 passed |
| 15/12/2026 | Isolated branch `feature/v1.2-catalog-barcode-rust` preserving dirty user files (`package.json`, `package-lock.json`, `AGENTS.md`, `docs/PROJECT-DOSSIER.md`) | agent | RHE Phase 0 repository protection |
| 15/12/2026 | Keep Catalogue V2 100% compatible with live DB columns today; stage additive V2 schema + server-side cut damage intersection check in `supabase/migrations/20261215120000_catalog_v2_and_cut_validation.sql` without pushing | agent | zero live DB mutations authorized; prevents PostgREST column errors before staging DB exists |
| 15/12/2026 | Zero-dependency ISO/IEC 15417 Code 128B SVG encoder + studio-neutral SVG product visual library + RFC-4180 CSV parser in pure TypeScript | agent | +0 kB shared JS bloat, zero new npm dependencies, sub-2 ms execution, works in Server & Client Components |
| 15/12/2026 | Add French AZERTY → QWERTY HID keyboard normalizer (auto mode) & truthful HID burst detection | agent | solves real-world Tunisia/France AZERTY PC + US-HID YHD-1100LB barcode scanner mismatch; avoids fabricating Bluetooth connection state |
| 15/12/2026 | Create Rust workspace (`rust/Cargo.toml`) with `barcode-core`, `inventory-core`, `cutting-engine`, `concorde-wasm` (42.7 kB), benchmark honestly, keep TS active in prod (ADR-8/9/10) | agent | 100% parity proven; Rust/Wasm wins 30–76% on synthetic 1k–10k batches but saves <1 ms vs 300–500 ms DB RTT; ready for Phase 6/10 scale |
| 15/12/2026 | Fix signed shortage parity bug in `rust/crates/inventory-core` caught by `bench-hybrid.mjs` | agent | `lib/availability.ts` returns negative numbers for overbookings (`rentable - peak`), never clamped to 0 |
