# Test manifest (commands actually run, V1.2 state)

| # | Command | Environment | Result |
| --- | --- | --- | --- |
| 1 | `npm run typecheck` | Node 26.15, TS 5.7.2 | **PASS** (0 errors) |
| 2 | `npm test` | Node 26.15 | **PASS — 54/54** (+10 new tests: Code 128, CSV parser/export, product visuals, AZERTY HID) |
| 3 | `cargo check --manifest-path rust/Cargo.toml --all-targets` | Rust 1.100.1 (`x86_64-pc-windows-gnu`) | **PASS** (0 errors, 0 warnings) |
| 4 | `cargo test --manifest-path rust/Cargo.toml` | Rust 1.100.1 | **PASS — 7/7** (`barcode-core` 3, `cutting-engine` 2, `inventory-core` 2) |
| 5 | `cargo build --manifest-path rust/Cargo.toml -p concorde-wasm --target wasm32-unknown-unknown --release` | Rust 1.100.1 (`wasm32-unknown-unknown`) | **PASS** (42.7 kB release `.wasm`) |
| 6 | `node scripts/bench-compute.mjs` | Node 26.15 | **PASS** (see benchmark-report.md §2) |
| 7 | `node scripts/bench-hybrid.mjs` | Node 26.15 + `concorde_wasm.wasm` | **PASS** (100% TS↔Wasm parity verified; see benchmark-report.md §1) |
| 8 | `npm run build` | Next.js 15.5.29 | **PASS** (42/42 routes, shared First Load JS 103 kB) |
| 9 | `node --env-file=.env.local scripts/ui-interactions.mjs http://localhost:3123` | Edge 158, 3 roles, FR & AR, reduced motion | **PASS — 36/36** (0 regressions) |
| 10 | `node --env-file=.env.local scripts/verify-v12.mjs http://localhost:3123` | Edge 158, manager & admin, 320/390/1440 px, FR & AR | **PASS — 19/19** (0 page errors, 0 overflow) |
| 11 | `npm audit --json` | npm 11.21.3 | 1 high, 1 moderate (both pre-existing via Next.js; 0 new dependencies added) |

## Not run / blocked (and why)

| Check | Reason | Status |
| --- | --- | --- |
| `cargo fmt --check` and `cargo clippy` locally | Minimal rustup profile on this PC does not include `rustfmt`/`clippy` components (wired in `.github/workflows/ci.yml` for GitHub Actions) | **BLOCKED locally** (automated in CI) |
| `npm run db:push` / staged migration execution | Live DB is shared production; no isolated staging Supabase project exists yet | **BLOCKED (awaiting staging DB)** |
| End-to-end write tests (`createItemType`, `updateItemType`, `createCategory`, `importItemTypes`, `scripts/walkthrough.mjs`) | Would write real records to live production Supabase DB | **BLOCKED (awaiting staging DB / explicit approval)** |
| Physical hardware scan tests (YHD-1100LB 1D laser, real Android Chrome, real iPhone Safari on dual labels) | Physical devices not attached to this session | **BLOCKED (manual physical device matrix)** |
| Vercel Preview deployment & hosted latency measurement | Remote push and preview deploy require explicit authorization and isolated preview env vars | **BLOCKED (awaiting push authorization)** |
| Independent second-agent / human code review | Single-agent sequential execution (disclosed per RHE §9) | **OPEN** |
| Manual screen reader (VoiceOver/NVDA) & 200% zoom pass | Manual assistive-tech testing not available in headless Playwright | **OPEN** |
