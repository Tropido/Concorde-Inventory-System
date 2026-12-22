# Decision log

| Date | Decision | By | Basis |
| --- | --- | --- | --- |
| 11/12/2026 | Order: design refresh and RHE together on one branch, RHE measurements first | agent | keeps baseline clean |
| 11/12/2026 | Supabase profile in OPTIMIZE mode, no provider migration | agent | app already runs on Supabase PostgreSQL |
| 11/12/2026 | No Rust for cut geometry (ADR-1) or photo warp (ADR-2) | agent | measured sub-ms (cut) and +24–27% slower (warp Wasm) |
| 11/12/2026 | Route skeletons reverted (ADR-4) | agent | +150–200 ms regression on fast responses |
| 12/12/2026 | Production release of `9cb7d9e` | **user** | approved after walkthrough EVT-2026-009 passed |
| 15/12/2026 | Isolated branch `feature/v1.2-catalog-barcode-rust` preserving user untracked files (`AGENTS.md`, `docs/PROJECT-DOSSIER.md`) and user's `"next": "^15.5.29"` bump | agent | RHE Phase 0 repository protection |
| 15/12/2026 | Resolve 1 high + 1 moderate PostCSS advisories via `package.json` `overrides.postcss: "^8.5.35"` instead of breaking upgrade to `next@16` | agent (authorized) | `npm audit` drops to `0 vulnerabilities` while keeping Next 15.5.29 and passing all 55 TS + 55 browser checks |
| 15/12/2026 | Keep Catalogue V2 live-schema compatible; stage additive migration `20261215120000_catalog_v2_and_cut_validation.sql` with full `line`/`polygon`/`circle` damage checks in `cut_unit()` and bucket MIME/size limits | agent | zero live DB mutations until Staging Supabase project exists |
| 15/12/2026 | Create Rust workspace (`rust/Cargo.toml`) with `barcode-core`, `inventory-core`, `cutting-engine`, `concorde-wasm` (40.6 kB); keep TS active in prod (ADR-8..10) | agent | 100% parity proven; micro-batch speedup is <5 ms vs 300–500 ms DB RTT |
| 15/12/2026 | Separate read-only AI code & security review subagent audit before push; fixed all 4 blockers (Wasm 4-byte `alloc_u32` alignment, HID-only AZERTY remapping, SQL NULL-sheet/polygon-division guards, 5 hardcoded i18n strings) + 10 medium findings (sound/vibrate separation, CSV formula injection neutralization, CSV 500-row cap warning, `field("search")`, `inventory-core` `i64` & inverted-booking guards, `cut_margin_mm = 0` fix, TopBar `?q=` sync) | independent subagent + coordinator | RHE §9 independent review gate |
| 15/12/2026 | Align GitHub Actions CI Node version to `24` (matching lockfile npm 11) and fix 2 `rustfmt` lines in `cutting-engine` (`4ad7b63`) | agent | First CI run `49530502050` caught `npm ci` lockfile peer-dep check on Node 22 and 2-line `rustfmt` diff; second run `49530997347` passed 100% |
