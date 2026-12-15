# RHE Supabase — scope, security and release report (V1.2)

## Mode and scope (S0)

- **Mode:** `OPTIMIZE` (existing Supabase PostgreSQL + Auth + Storage + RLS; no provider migration).
- **Authoritative production database:** Existing production Supabase project — **completely untouched** (0 DDL executed, 0 `db:push`, 0 `db:seed`, 0 writes, 0 Storage uploads).
- **Staging provisioning status (BLOCKED):** `supabase projects list` returned `AccessTokenRequiredError` (no `SUPABASE_ACCESS_TOKEN` / `supabase login` session) and local Docker is not installed (`no-docker`), so an isolated Staging Supabase project could not be provisioned autonomously in this environment.
- **Live schema compatibility:** All V1.2 Catalogue Server Actions (`createItemType`, `updateItemType`, `createCategory`, `updateCategory`, `importItemTypes`) exclusively target columns that already exist and already have `can_manage()` RLS + column grants.
- **Staged additive migration (audited & hardened, NOT pushed):** `supabase/migrations/20261215120000_catalog_v2_and_cut_validation.sql`:
  1. `item_type.description` (<=2000 chars), `item_type.archived` (`default false`), `item_type.images` (`jsonb array < 32 kB`) + active partial index + `can_manage()` grants.
  2. Private `product-images` Storage bucket with `file_size_limit = 5242880` (5 MB), `allowed_mime_types = ['image/jpeg', 'image/png', 'image/webp', 'image/avif']`, `is_staff()` read and `can_manage()` write/update/delete policies.
  3. Extended `label_print_job.template` check constraint (`50x25`, `25x15`, `qr-50x25`, `dual-50x25`, `dual-70x35`).
  4. Independent server-side geometric cut damage validation wired into `public.cut_unit()` (`private.point_rect_dist_sq`, `private.point_segment_dist_sq`, `private.segment_hits_rect`, `private.point_in_polygon` with `nullif` zero-division protection, `private.rect_touches_damage` covering `line`, `polygon`, and `circle`, plus NULL-safe sheet bounds & `22P02` error handling mapped to `hint = 'badPlan'`).
- **Ready-to-run staging write-path E2E suite:** `scripts/e2e-v12-staging.mjs` (guarded by mandatory `--allow-staging-write` + `STAGING_SUPABASE_URL === NEXT_PUBLIC_SUPABASE_URL` interlock so it can never execute against production).

## Exact steps to unblock Staging (zero paid upgrades required on Free tier if a free project slot is open)

1. In Supabase Dashboard (or after `npx supabase login`), create a new free-tier project `concorde-stock-staging`.
2. Create `.env.staging` (git-ignored) with the staging project's `NEXT_PUBLIC_SUPABASE_URL`, `STAGING_SUPABASE_URL` (same value), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `SUPABASE_DB_URL`.
3. Apply migrations & seed on staging ONLY:
   ```sh
   node --env-file=.env.staging scripts/db.mjs db push --include-seed --yes
   node --env-file=.env.staging scripts/db.mjs gen types typescript --schema public > lib/supabase/database.types.ts
   ```
4. Create the 5 demo accounts on staging using `node --env-file=.env.staging scripts/create-user.mjs …`.
5. Run the write-path E2E suite on staging:
   ```sh
   node --env-file=.env.staging scripts/e2e-v12-staging.mjs --allow-staging-write
   ```
6. In Vercel Dashboard → Project Settings → Environment Variables, set **Preview**-scoped `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` to the staging project's values, then redeploy the Preview for `feature/v1.2-catalog-barcode-rust`.

## Gate matrix (S0–S9)

| Gate | Status | Reason or evidence |
| --- | --- | --- |
| S0 scope and resources | **PASS** | OPTIMIZE mode; production DB preserved; 0 live writes |
| S1 recovery | **BLOCKED (for future prod migration)** | Take verified backup & rehearse restore before pushing `20261215120000_*.sql` to production |
| S2 mapping and schema | **PASS (audited staged SQL)** | Reviewed by independent subagent; NULL-sheet, polygon-division, `22P02`, MIME/size limits, and rollback comments all verified |
| S3 ETL completeness | **N/A** | No provider database migration |
| S4 identity and security | **PASS** | RLS/grants preserved; new actions user-scoped under `can_manage()`; `e2e-v12-staging.mjs` tests `worker`/`viewer` denials |
| S5 behavioral parity | **PARTIAL (read-only PASS; write E2E BLOCKED)** | 55/55 read-only browser checks passed; `e2e-v12-staging.mjs` ready for Staging DB |
| S6 performance and runtime | **PASS (lab)** | `/catalog` executes 4 reads in 1 `Promise.all` round trip |
| S7 synchronization and rollback | **N/A** | No database cutover; live DB unchanged |
| S8 release | **BLOCKED** | Requires Staging DB provisioning, staged migration + `e2e-v12-staging.mjs` pass, physical hardware test, and explicit release authorization |
| S9 retention and retirement | **N/A** | No source database retirement |
