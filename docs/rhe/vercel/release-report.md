# Release report — RHE Vercel (V1.2 Sprint)

**Status (15/12/2026): PUSHED TO FEATURE BRANCH, CI GREEN, VERCEL PREVIEW LIVE — NOT MERGED TO `main`, NOT PROMOTED TO PRODUCTION.**

- **Branch:** `feature/v1.2-catalog-barcode-rust` (commits `c6aaabc`, `4ad7b63`)
- **GitHub CI Run:** `49530997347` — **PASS** (`https://github.com/Tropido/Concorde-Inventory-System/actions/runs/49530997347`)
- **Vercel Preview URL:** `https://concorde-inventory-system-git-fe-395c5f-yassine-bahris-projects.vercel.app` ([Deployment](https://vercel.com/yassine-bahris-projects/concorde-inventory-system/4TojMvkShJs15HGyRSCqbSc3L37E))
- **Reviewer disclosure (RHE §9):** An **independent read-only AI code-review subagent** audited the entire V1.2 diff in a separate context (finding 4 blockers + 10 medium issues, all subsequently fixed and re-verified). A **human reviewer** has not yet reviewed the PR.

## Gate matrix (G0–G8 & V1–V6)

| Gate | Scope | Command / Fixture | Expected | Actual | Evidence | Status | Next step |
| --- | --- | --- | --- | --- | --- | --- | --- |
| G0 | Protect & inventory | `git checkout -b`, `git status` | User files preserved, 0 live DB writes | `AGENTS.md` & `docs/PROJECT-DOSSIER.md` untouched; 0 DB writes | `inventory.md`, `data-preservation.md` | **PASS** | — |
| G1 | Baseline & specs | `tsc`, `npm test`, `next build`, `bench-compute.mjs` | Reproducible baseline captured | 44/44 baseline tests, 103 kB shared JS | `baseline.md`, `benchmark-report.md` | **PASS** | — |
| G2 | Optimize & select | Profiled TS vs Rust/Wasm across 4 workloads | ADRs recorded; no unnecessary dependencies | 0 new npm deps; +0 kB shared JS; ADR-8..11 | `architecture.md`, `benchmark-report.md` | **PASS** | — |
| G3 | Selective Rust & parity | CI `fmt`, `clippy -D warnings`, `cargo test`, `wasm32`, `bench-hybrid.mjs` | Zero warnings, 100% parity, sound ABI | 7/7 Rust tests, CI `fmt`+`clippy` GREEN, 40.6 kB aligned `.wasm`, 100% parity; TS kept active in prod (ADR-8..10) | `architecture.md`, `benchmark-report.md`, CI `49530997347` | **PASS** | Enable Wasm flag when Phase 10 API load justifies |
| G4 | Functional & financial parity | `npm test` (55/55), `bench-hybrid.mjs`, `verify-v12.mjs`, `e2e-v12-staging.mjs` (authored) | Exact TND/availability/code/RLS rules preserved | 55/55 TS + 7/7 Rust + 55/55 browser checks pass; write-path E2E blocked awaiting Staging DB | `parity-report.md`, `test-manifest.md` | **PARTIAL (Write E2E BLOCKED)** | Run `e2e-v12-staging.mjs` on Staging DB |
| G5 | Design, a11y, RTL & SEO | `ui-interactions.mjs` (36/36), `verify-v12.mjs` (19/19) | 0 overflow 320–1440 px FR/AR, reduced motion, localized copy | 55/55 pass, 0 page errors, 0 overflow; manual VoiceOver/NVDA & 200% zoom open | `test-manifest.md` | **PASS (manual SR/200% open)** | Run manual screen reader pass |
| G6 | Security & stability | `npm audit`, secret scan, independent review subagent, CI `clippy -D warnings` | 0 audit vulns, 0 secrets, RLS enforced, review blockers fixed | **`npm audit`: 0 vulnerabilities** (`postcss@8.5.35`), 0 secrets, all 4 blockers + 10 medium findings fixed & re-tested | `test-manifest.md`, `decision-log.md`, CI `49530997347` | **PASS** | — |
| G7 | Performance & cost | `next build` bundle table, `bench-hybrid.mjs` | No shared bundle regression; single-RTT `/catalog` | Shared JS 103 kB (+0 kB); `/catalog` 11.5 kB; single `Promise.all` | `benchmark-report.md` | **PASS (lab)** | Measure hosted Preview after Staging DB hookup |
| G8 | Preview & release | Vercel Preview + staging DB isolation + human review | Isolated preview, write E2E passed, approval before prod | Preview built & live, **but Preview env vars still share prod DB until Staging DB is provisioned**; `main` untouched | `release-report.md` | **BLOCKED (awaiting Staging DB & human PR approval)** | Provision Staging DB, connect Preview env vars, run write E2E |
| V1 | Vercel runtime & config | CI + Vercel Preview build (`4ad7b63`) | Clean Next 15.5.29 build on Vercel | Build & Deployment succeeded | Vercel `4TojMvkShJs15HGyRSCqbSc3L37E` | **PASS** | — |
| V2 | Provider identities & secrets | `.env` names unchanged, 0 secrets in git diff | Supabase/Vercel identities untouched | Verified untouched | `data-preservation.md` | **PASS** | — |
| V3 | Route & render parity | `next build` route output diff | All 42 routes & modes preserved | Identical 42 routes & render modes | `benchmark-report.md` §3 | **PASS** | — |
| V4 | Native / Wasm packaging | Wasm not shipped on critical path | Vercel builds require no Rust toolchain | Verified on live Vercel Preview build | Vercel `4TojMvkShJs15HGyRSCqbSc3L37E` | **N/A (no runtime Wasm shipped)** | — |
| V5 | Hosted latency & cost | Preview benchmark | Equal-region hosted measurement | Preview behind Vercel Auth (not signed in from agent) | — | **BLOCKED (Vercel Auth on preview)** | Check signed-in on Preview |
| V6 | Preview isolation & rollback | Staging DB isolation + rollback plan | Preview must not write to production DB | Staging Supabase project not yet provisioned (no `SUPABASE_ACCESS_TOKEN` / Vercel CLI) | `supabase/release-report.md` | **BLOCKED (needs Staging DB + Preview env vars)** | Provision Staging DB and set Preview env vars in Vercel |

## Rollback instructions

- **Git rollback:** `git checkout rhe-design-refresh` (production `main` was never modified and remains at `9cb7d9e`).
- **Database rollback:** **None required** — zero migrations or writes were executed against the live Supabase database. Staged migration `20261215120000_catalog_v2_and_cut_validation.sql` includes explicit rollback SQL in its header.
- **Vercel rollback:** Production deployment (`9cb7d9e`) is untouched. After future authorized production merge, Vercel Instant Rollback reverts to `9cb7d9e` immediately.
