# Concorde Stock V1.2 — Engineering Handoff

**Last updated:** 2026-12-22  
**Branch:** `feature/v1.2-catalog-barcode-rust`  
**Pull Request:** https://github.com/Tropido/Concorde-Inventory-System/pull/1 (`OPEN`, `MERGEABLE`, CI green)  
**Preview URL:** https://concorde-inventory-system-git-fe-395c5f-yassine-bahris-projects.vercel.app  
**Latest Preview Deployment:** https://vercel.com/yassine-bahris-projects/concorde-inventory-system/A6q6mkBDtCMkCuUkRtUHdS7JVibr  
**Production (`main`):** **UNTOUCHED** (`origin/main` at `9cb7d9e`, local `main` at `0e7ab89`; no production migrations, writes, or deploys performed)

> **Security note:** This handoff intentionally contains **zero secrets, keys, or passwords**. All staging credentials stay in git-ignored `.env.staging.local`, and demo passwords stay in git-ignored `guides/accounts.local.md`.

---

## 1. What Has Been Completed & Verified

### A. Commits Pushed on `feature/v1.2-catalog-barcode-rust`
| Commit | Summary |
|---|---|
| `c6aaabc` | V1.2 implementation: Catalogue V2, dual QR + Code 128 labels, YHD-1100LB HID scanner, Rust workspace, staged SQL migration, 0-vuln PostCSS override, and fixes for all 14 independent AI review findings |
| `4ad7b63` | CI fixes: `rustfmt` formatting in `cutting-engine` and Node 24 / `package-lock.json` alignment |
| `c4b63af` | Updated RHE reports (`docs/rhe/**`) with green CI evidence, Preview URL, security audit, and review audit |
| `ab60d66` | Fixed PL/pgSQL reserved keyword `by` → `p1x/p1y/p2x/p2y` in `20261215120000_catalog_v2_and_cut_validation.sql` (caught by first Staging `db push`) |
| `78ba916` | Regenerated `lib/supabase/database.types.ts` against Staging V1.2 schema (`item_type.description`, `archived`, `images`) |

*(Note: Uncommitted user files `AGENTS.md` and `docs/PROJECT-DOSSIER.md` were intentionally left untouched in the working tree.)*

### B. Features Delivered in V1.2
- **Catalogue V2 & Visual Inventory** (`app/[locale]/(manage)/catalog/page.tsx`, `components/catalog-manager.tsx`, `lib/actions.ts`, `lib/catalog-csv.ts`, `lib/product-visual.ts`, `components/product-visual.tsx`):
  - Full item-type create, edit, duplicate, archive, and optional initial stock receiving (preserving `item_type` vs. physical `unit` separation).
  - Category creation/editing (including cutting margin & kerf settings).
  - Search (synced with TopBar `?q=`), category/mode/stock filters, sorting, Grid/Table toggle, KPI strip.
  - RFC-4180 CSV import (comma/semicolon auto-detect, 2 MB cap, 500-row batch guard, preview/validation) & formula-injection-safe CSV export.
  - 22-variant studio-neutral visual library integrated across Catalogue, UnitCard, RackView, and Unit Detail (real signed inspection photos preserved separately via `photoUrls()`).
- **Dual-Format Labels & Universal Scanner / YHD-1100LB HID** (`lib/barcode.ts`, `components/label-preview.tsx`, `app/[locale]/(manage)/labels/page.tsx`, `lib/decoder.ts`, `lib/scan.ts`, `lib/scanner-prefs.ts`, `lib/feedback.ts`, `components/scanner.tsx`, `components/scanner-settings.tsx`, `app/[locale]/(manage)/settings/page.tsx`):
  - Zero-dependency ISO/IEC 15417 Code 128B SVG encoder (mod-103 checksum, ≥10-module quiet zones).
  - Dual label templates: `dual-70x35`, `dual-50x25`, and legacy `qr-50x25` (QR URL + bare Code 128 code + printed reference all resolve to the same `unit.code`).
  - Camera decoder (`qr_code`, `code_128`, `code_39`) on native `BarcodeDetector` + self-hosted `zxing-wasm`.
  - French AZERTY → QWERTY normalization scoped strictly to `source === "hid"` (never mutates camera/manual input), truthful HID burst detection, independent sound/vibrate toggles, and Settings live scanner test bench + printable Code 128 test strip.
  - 100% localized in `messages/fr.json` and `messages/ar.json` (zero hardcoded strings, RTL-safe logical CSS).
- **Rust Hybrid Foundation & Benchmarks** (`rust/Cargo.toml`, `rust/crates/{barcode-core,inventory-core,cutting-engine}`, `rust/wasm/concorde-wasm`, `scripts/bench-hybrid.mjs`):
  - Release `.wasm` builds to **40.6 kB** with 4-byte aligned `alloc_u32`/`free_u32` and bounds checks.
  - 100% TS ↔ Rust/Wasm parity verified. Per ADR-8..10, TypeScript remains active in production because <5 ms compute savings are negligible vs. 300–500 ms DB RTT; the validated Rust workspace stays ready for heavier Roadmap workloads.
- **SQL Migration & Security** (`supabase/migrations/20261215120000_catalog_v2_and_cut_validation.sql`, `package.json`):
  - Additive columns (`description`, `archived`, `images`) on `public.item_type`, `product-images` bucket (5 MB + MIME allowlist + RLS), extended `label_print_job` templates, and independent server-side `public.cut_unit()` damage intersection enforcement (`line`, `polygon`, `circle`) with rollback SQL documented in the header.
  - `npm audit`: **0 vulnerabilities** (`"overrides": { "postcss": "^8.5.35" }` on Next `^15.5.29`).

### C. Environments, CI & Verification Status
- **GitHub Branch Protection:** `Protect main` ruleset (`id: 29594263`) is active on `main` — blocks deletion/force-push, requires PR, requires both CI jobs (`TypeScript, Tests & Next.js Build` and `Rust Hybrid Workspace (fmt, clippy, test, wasm32)`).
- **GitHub Actions CI (`.github/workflows/ci.yml`):** **GREEN** on HEAD `78ba916` (Rust `fmt`/`clippy -D warnings`/`test`/`wasm32` + Web `npm ci`/`tsc`/`55/55` unit tests/`next build` 42 routes, 103 kB Shared First Load JS).
- **Local Playwright Checks (read-only against prod build `:3123`):**
  - `scripts/ui-interactions.mjs`: **36/36 PASS** (Motion Typography Dashboard tokens, reduced motion, RTL).
  - `scripts/verify-v12.mjs`: **19/19 PASS** (0 page errors, 0 overflow at 320/390/1440 px in FR & AR).
- **Independent Code Review Pass:** Performed by a separate read-only AI review subagent (disclosure: **not a human reviewer**; human PR review of PR #1 remains open). Found 4 blockers + 10 medium issues — all 14 fixed prior to CI green.
- **Supabase Staging (`kqafoalgsioypgkxlowo`, Free org):**
  - All 6 migrations (including `20261215120000_catalog_v2_and_cut_validation.sql`) + `supabase/seed.sql` applied cleanly (25 seeded `item_type` rows, `e2e_items: 0`).
  - All 5 `@concorde-stock.test` accounts from `guides/accounts.local.md` exist, are confirmed & active, and direct `signInWithPassword` against Staging succeeded (`OK user=admin@concorde-stock.test`).
  - Local `.env.staging.local` is configured and git-ignored.

---

## 2. Open Items — Exact Resume Checklist

Pick up right here in the next session:

### Step 1 — Confirm Vercel Preview Login (In Progress)
Last reported issue: signing in on the Vercel Preview URL returned `"E-mail ou mot de passe incorrect."`, even though direct sign-in against Staging Supabase (`admin@concorde-stock.test`) succeeded.
- **Why:** `lib/actions.ts` (`signIn`) maps *any* Supabase auth error (including `404` from a trailing `/rest/v1/` or `401` from a bad key) to `"E-mail ou mot de passe incorrect."`.
- **Action:**
  1. In **Vercel → Project Settings → Environment Variables**, check the **Preview**-scoped values:
     - `NEXT_PUBLIC_SUPABASE_URL` = `https://kqafoalgsioypgkxlowo.supabase.co` (**no `/rest/v1/`**, no trailing `/`, no spaces)
     - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = Staging `sb_publishable_...`
     - `SUPABASE_SECRET_KEY` = Staging `sb_secret_...`
  2. Verify Production-scoped variables remain **Production only**.
  3. If any Preview var was edited, redeploy the latest Preview deployment with **Use existing Build Cache unchecked**, then log in with `admin@concorde-stock.test` (password from `guides/accounts.local.md`).

### Step 2 — Run the Automated Staging Write-Path E2E Suite
Has **not been executed yet** (`e2e_items = 0` on Staging). Run:
```powershell
node --env-file=.env.staging.local scripts/e2e-v12-staging.mjs --allow-staging-write
```
Verifies: category CRUD, product create/edit/duplicate, CSV import, stock receive, dual QR + Code 128 resolution, RLS denial for `worker`/`viewer`, and server-side SQL damage-intersection rejection.

### Step 3 — Physical Hardware & Mobile Device Validation
Follow `docs/HARDWARE-TESTING-V12.md` against the Staging-backed Vercel Preview URL:
- iPhone Safari + PWA (camera QR/Code 128 + DB write integrity)
- Android Chrome + PWA (native `BarcodeDetector` / WASM fallback)
- YHD-1100LB 1D laser scanner (USB receiver & Bluetooth HID on Windows/iPhone/Android, French AZERTY test bench in `/settings`)
- Printed `dual-70x35` and `dual-50x25` labels readability

### Step 4 — Human PR Review & Final Production Release (Requires Explicit User Authorization)
Do **not** execute until Steps 1–3 pass and the owner explicitly approves release:
1. Back up **Production** Supabase database.
2. Verify `.env.local` points to Production, then apply the additive V1.2 migration to Production (**never** run `db:seed` on Production):
   ```powershell
   npm run db:push
   ```
3. Merge PR #1 into `main` on GitHub → Vercel auto-deploys Production (`https://concorde-inventory-system.vercel.app`).
4. Smoke-test Production (login, catalogue, dual labels, dashboard, FR/AR).
5. Rotate the Staging DB password / Staging `SUPABASE_SECRET_KEY` in Supabase Dashboard (good hygiene, since staging credentials were pasted during setup troubleshooting).
6. Sync local `main` (`git checkout main; git pull origin main`).

---

## 3. Standing Rules & Boundaries for Next Session

- **Never** merge into `main`, run `npm run db:push` against Production, or promote Preview to Production without explicit owner authorization.
- **Do not** start Roadmap Phases 4–10 (Warehouse V2, Offline Sync, Cut V3, Kits/Repairs/Consumables/Counts, Events, Rent for Events) until V1.2 is signed off and released.
- Always target Staging explicitly with `node --env-file=.env.staging.local ...` (remember `npm run db:push` in `package.json` uses `.env.local`!).
- Keep `AGENTS.md` and `docs/PROJECT-DOSSIER.md` untouched unless asked.
- Key reference docs: `CLAUDE.md`, `docs/BLUEPRINT.md`, `docs/DESIGN.md`, `docs/HARDWARE-TESTING-V12.md`, `docs/rhe/README.md`, `docs/rhe/vercel/release-report.md`, `docs/rhe/supabase/release-report.md`.
