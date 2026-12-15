# Test manifest (commands actually run, V1.2 final pushed state)

| # | Command / Pipeline | Environment | Result |
| --- | --- | --- | --- |
| 1 | `npm audit` | npm 11.21.3 (`postcss@8.5.35` override) | **PASS — 0 vulnerabilities** (resolved 1 high + 1 moderate PostCSS advisories) |
| 2 | `npm ci --dry-run` | Node 26.15 / npm 11 | **PASS** (lockfile in sync) |
| 3 | `npm run typecheck` | Node 26.15, TS 5.7.2 | **PASS** (0 errors) |
| 4 | `npm test` | Node 26.15 | **PASS — 55/55** (+11 new tests: Code 128, CSV parse/export/formula neutralization, product visuals, AZERTY HID) |
| 5 | `cargo check --manifest-path rust/Cargo.toml --all-targets` | Rust 1.100.1 (`x86_64-pc-windows-gnu`) | **PASS** (0 errors, 0 warnings) |
| 6 | `cargo test --manifest-path rust/Cargo.toml` | Rust 1.100.1 | **PASS — 7/7** (`barcode-core` 3, `cutting-engine` 2, `inventory-core` 2) |
| 7 | `cargo build --manifest-path rust/Cargo.toml -p concorde-wasm --target wasm32-unknown-unknown --release` | Rust 1.100.1 (`wasm32-unknown-unknown`) | **PASS** (40.6 kB release `.wasm`) |
| 8 | `node scripts/bench-hybrid.mjs` | Node 26.15 + `concorde_wasm.wasm` | **PASS** (100% TS↔Wasm parity verified; see benchmark-report.md §1) |
| 9 | `npm run build` | Next.js 15.5.29 | **PASS** (42/42 routes, shared First Load JS 103 kB) |
| 10 | `node --env-file=.env.local scripts/ui-interactions.mjs http://localhost:3123` | Edge 158, 3 roles, FR & AR, reduced motion | **PASS — 36/36** (re-run after review fixes; 0 regressions) |
| 11 | `node --env-file=.env.local scripts/verify-v12.mjs http://localhost:3123` | Edge 158, manager & admin, 320/390/1440 px, FR & AR | **PASS — 19/19** (re-run after review fixes; 0 page errors, 0 overflow) |
| 12 | GitHub Actions CI Run `49530997347` (`4ad7b63`) | `ubuntu-latest` (Node 24 + Rust stable + `rustfmt` + `clippy` + `wasm32`) | **PASS — 2/2 jobs green** (Rust 18s, Web 53s) |
| 13 | Vercel Preview build (`4ad7b63`) | Vercel Git integration | **PASS — Deployment completed** (`https://concorde-inventory-system-git-fe-395c5f-yassine-bahris-projects.vercel.app`) |
| 14 | Independent read-only AI code & security review subagent | Separate read-only `research` subagent context | **Completed** (4 blockers + 10 medium findings identified, all fixed and re-verified) |

## Blocked / Remaining manual checks

| Check | Reason | Status |
| --- | --- | --- |
| Provision separate Supabase Staging project & configure Vercel Preview env vars | No `SUPABASE_ACCESS_TOKEN` (`supabase login`), no local Docker, and no Vercel CLI/API credentials in this session | **BLOCKED (needs account provisioning by owner)** |
| Apply `20261215120000_catalog_v2_and_cut_validation.sql` + `npm run db:types` on Staging | Waiting for isolated Staging Supabase project (live DB protected) | **BLOCKED (awaiting Staging DB)** |
| Run `node --env-file=.env.staging scripts/e2e-v12-staging.mjs --allow-staging-write` | Safety interlock refuses to run against production DB | **BLOCKED (awaiting Staging DB)** |
| Physical YHD-1100LB + iPhone + Android device testing (`docs/HARDWARE-TESTING-V12.md`) | Physical hardware not attached to this session | **BLOCKED (manual device test)** |
| Human code review & manual VoiceOver/NVDA + 200% zoom pass | Independent AI subagent pass completed; human review remains open | **OPEN** |
