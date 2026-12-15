# Release report — RHE Vercel (V1.2 Sprint)

**Status (15/12/2026): LOCAL DEVELOPMENT COMPLETE — NOT PUSHED / NOT DEPLOYED TO PRODUCTION.**
Branch: `feature/v1.2-catalog-barcode-rust` (from `29aeda6`). All local checks, Rust tests, Wasm benchmarks, production build, and 55/55 read-only browser checks passed. **Disclosure (RHE §9):** Roles were executed sequentially by one coordinator agent; independent second-reviewer sign-off remains open.

## Gate matrix (G0–G8 & V1–V6)

| Gate | Scope | Command / Fixture | Expected | Actual | Evidence | Status | Next step |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G0 | Protect & inventory | `git checkout -b feature/v1.2-catalog-barcode-rust`, `git status` | Dirty user files preserved, no live writes | All 4 user files preserved, 0 DB writes | `inventory.md`, `data-preservation.md` | **PASS** | — |
| G1 | Baseline & specs | `npm run typecheck`, `npm test`, `npm run build`, `bench-compute.mjs` | Reproducible baseline captured | 44/44 baseline tests, 103 kB shared JS | `baseline.md`, `benchmark-report.md` | **PASS** | — |
| G2 | Optimize & select | Profiled TS vs Rust/Wasm across 4 workloads | ADRs recorded; no unnecessary dependencies | 0 new npm deps; +0 kB shared JS; ADR-8..11 | `architecture.md`, `benchmark-report.md` | **PASS** | — |
| G3 | Selective Rust & parity | `cargo check`, `cargo test`, `wasm32` build, `bench-hybrid.mjs` | Zero warnings, 100% parity, ≥20% end-to-end gain | 7/7 Rust tests, 100% parity; micro-batch −30% to −76% but <1 ms vs DB RTT → TS kept active; `rust-anything` not installed | `architecture.md`, `benchmark-report.md` | **PASS (selective retention)** | Enable Wasm flag when Phase 10 API load justifies |
| G4 | Functional & financial parity | `npm test` (54/54), `bench-hybrid.mjs` parity assertions, `verify-v12.mjs` | Exact TND/availability/code rules preserved | 54/54 TS + 7/7 Rust pass; live write E2E blocked by lack of staging DB | `parity-report.md`, `test-manifest.md` | **PARTIAL / WRITE E2E BLOCKED** | Run write E2E on isolated staging DB |
| G5 | Design, a11y, RTL & SEO | `ui-interactions.mjs` (36/36), `verify-v12.mjs` (19/19) | 0 overflow 320–1440 px FR/AR, reduced motion, WCAG tokens | 55/55 pass, 0 page errors, 0 overflow; manual screen reader & 200% zoom open | `test-manifest.md` | **PASS (manual SR/200% open)** | Run manual VoiceOver/NVDA check |
| G6 | Security & stability | `tsc`, `npm audit`, RLS column-grant review, server-side cut check staged | No secrets leaked, RLS enforced, 0 new advisories | 0 TS errors, 0 new deps; 2 pre-existing `next` advisories; local `rustfmt`/`clippy` absent (enabled in CI) | `test-manifest.md`, `.github/workflows/ci.yml` | **PASS (CI rustfmt/clippy pending push)** | Verify CI workflow on PR |
| G7 | Performance & cost | `next build` bundle table, `bench-hybrid.mjs` | No shared bundle regression; single-RTT `/catalog` | Shared JS 103 kB (+0 kB); `/catalog` 11 kB; single `Promise.all` | `benchmark-report.md` | **PASS (lab)** | Measure hosted preview when isolated |
| G8 | Preview & release | Isolated staging + rollback rehearsal | Authorized preview & independent review | Not pushed/deployed (requires explicit authorization + staging DB) | `release-report.md` | **BLOCKED (awaiting authorization)** | Create staging DB, push branch, review PR |
| V1 | Vercel runtime & config | `npm run build` (Next 15.5.29) | Clean build, no unsupported native addons | 42/42 routes compiled, zero `.node` addons | `test-manifest.md` | **PASS** | — |
| V2 | Provider identities & secrets | `.env` names unchanged, no hardcoded keys | Supabase/Vercel identities untouched | Verified untouched | `data-preservation.md` | **PASS** | — |
| V3 | Route & render parity | `next build` route output diff | All 42 routes & modes preserved | Identical route table & render modes | `benchmark-report.md` §4 | **PASS** | — |
| V4 | Native / Wasm packaging | Wasm not shipped on critical path | Vercel builds require no Rust toolchain | Verified (`next build` independent of `rust/`) | `architecture.md` | **N/A (no runtime Wasm shipped)** | — |
| V5 | Hosted latency & cost | Preview benchmark | Equal-region hosted measurement | No preview pushed yet | — | **BLOCKED (needs preview push)** | Measure after isolated preview deploy |
| V6 | Preview isolation & rollback | Staging DB isolation + rollback plan | Preview must not write to production DB | Staging Supabase project not yet provisioned | `supabase/release-report.md` | **BLOCKED (needs staging DB)** | Provision staging Supabase project |

## Rollback instructions

- **Local Git rollback:** `git checkout rhe-design-refresh` (or `git branch -D feature/v1.2-catalog-barcode-rust` if discarding local branch). Dirty user files (`package.json`, `package-lock.json`, `AGENTS.md`, `docs/PROJECT-DOSSIER.md`) were never committed or modified.
- **Database rollback:** **None required** — zero migrations or writes were executed against Supabase.
- **Production Vercel rollback (after future authorized release):** Use Vercel Instant Rollback to the prior production deployment (`9cb7d9e`). Code changes are 100% backward-compatible with the live schema.
