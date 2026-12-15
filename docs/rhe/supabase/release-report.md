# RHE Supabase — scope, security and release report (V1.2)

## Mode and scope (S0)

- **Mode:** `OPTIMIZE` (existing Supabase PostgreSQL + Auth + Storage + RLS; no provider migration).
- **Authoritative database:** Existing production Supabase project — **completely untouched** during this sprint (0 DDL executed, 0 `db:push`, 0 `db:seed`, 0 writes, 0 Storage uploads).
- **Live schema compatibility:** All V1.2 Catalogue Server Actions (`createItemType`, `updateItemType`, `createCategory`, `updateCategory`, `importItemTypes`) exclusively target columns that already exist and already have `can_manage()` RLS + column grants in `20261114004637_core_schema.sql` and `20261209160000_cut_plans.sql`.
- **Staged additive migration (NOT pushed):** `supabase/migrations/20261215120000_catalog_v2_and_cut_validation.sql` stages:
  1. `item_type.description`, `item_type.archived`, `item_type.images` (JSONB) with `can_manage()` grants
  2. Private `product-images` Storage bucket with `is_staff()` read and `can_manage()` write policies
  3. Extended `label_print_job.template` constraint (`dual-50x25`, `dual-70x35`)
  4. Server-side geometric damage intersection helpers (`private.point_rect_dist_sq`, `private.point_segment_dist_sq`, `private.rect_touches_damage`) closing the Roadmap Phase 6 security requirement.

> **Important:** Do NOT run `npm run db:push` against the live production database until a separate **Staging Supabase project** is provisioned, backed up, and verified with `npm run db:push` + `npm run db:types`.

## Security and auth (S4)

- Every new Server Action uses the user-scoped `createClient()` (`lib/supabase/server.ts`); no `service_role` key is used in any catalogue action.
- `updateCategory` never updates `code_prefix`, preserving `CE-<PREFIX>-<6 digits>` code integrity.
- `importItemTypes` caps batches at 500 rows, validates every field server-side (matching `lib/catalog-csv.ts`), and relies on Postgres RLS `can_manage()`.
- Unit detail inspection photos use short-lived signed URLs (`photoUrls()`, 3600 s) from the private `inspections` bucket.

## Gate matrix (S0–S9)

| Gate | Status | Reason or evidence |
| --- | --- | --- |
| S0 scope and resources | **PASS** | OPTIMIZE mode; existing Supabase project preserved; zero live writes |
| S1 recovery | **BLOCKED (for future migration push)** | No live DB mutation performed; before pushing `20261215120000_*.sql` to production, take verified backup & rehearse restore on staging |
| S2 mapping and schema | **PASS (staged SQL)** | Additive, non-destructive SQL migration reviewed; existing live schema untouched |
| S3 ETL completeness | **N/A** | No provider database migration |
| S4 identity and security | **PASS** | Existing RLS/grants preserved; new actions user-scoped under `can_manage()` |
| S5 behavioral parity | **PARTIAL (read-only PASS; write E2E BLOCKED)** | 55/55 read-only browser checks passed; write E2E requires isolated staging DB |
| S6 performance and runtime | **PASS (lab)** | `/catalog` executes 4 reads in 1 `Promise.all` round trip; no added waterfalls |
| S7 synchronization and rollback | **N/A** | No database cutover; live DB unchanged |
| S8 release | **BLOCKED** | Requires staging DB provisioning, staged migration rehearsal, independent review, and explicit release authorization |
| S9 retention and retirement | **N/A** | No source database retirement |
