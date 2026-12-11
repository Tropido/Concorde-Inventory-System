# RHE Supabase — scope, security and release report

## Mode and scope (S0)

The request asked for "a data-preserving migration to Supabase PostgreSQL". Discovery shows the application **already uses Supabase PostgreSQL** for data, Supabase Auth and Supabase Storage (`lib/supabase/server.ts`, `supabase/migrations/`, `supabase/config.toml`, the `NEXT_PUBLIC_SUPABASE_*` variables). There is no other source database to move. Following the skill (§1 modes: "OPTIMIZE for existing Supabase projects"; "detection alone never authorizes moving data"), the workstream ran in **OPTIMIZE** mode:

- source = target = the existing Supabase project; it stays authoritative;
- no DDL, no RLS, grant or function change, no data writes, no `supabase link`, `db push`, `db reset` or restore;
- auth, storage and Vercel hosting kept as they are.

## Inventory (database side)

- 5 migrations in `supabase/migrations` (core schema, rentable and slot suggestion, events and cuts, trigger defaults, cut plans). Per CLAUDE.md the `movement` table is append-only, unit state changes only through triggers, codes come from the database, and RLS applies per role (admin, manager, team_lead, worker, viewer).
- Read paths: server components through `createClient()` (user JWT, RLS). Write paths: Server Actions → RPC or inserts under RLS. Service key: server-only (`createUser` and scripts).
- Views read by pages: `item_stock`, `event_progress`, `inspection_queue`. RPC: `suggest_slot`, `cut_unit`, and others in `lib/actions.ts`.

## Security and auth (S4)

No policy, grant, role, key or auth setting changed. The query changes run in the same user-scoped client, so RLS still decides what each role sees. The joined reception count returned the same result for manager, worker and viewer (27 each, identical row ids). The new client code holds no keys. The password rule shown in Settings is the same constant the server action enforces; the value stays in the form and is not stored or logged.

## Performance (S6)

Lab measurements only (benchmark-report.md in ../vercel): fewer sequential round trips on three pages (−20 to −27% ready time). Evening measurements showed 330–1000 ms per query from this PC, mostly network. Policy-level tuning (for example wrapping per-row auth function calls in policies with `(select …)`) would need a migration, which is outside OPTIMIZE. It is listed as ADR-7, to revisit with server-side EXPLAIN on a staging copy.

## Gates

| Gate | Status | Reason or evidence |
| --- | --- | --- |
| S0 scope and resources | PASS | OPTIMIZE; existing project; no target or other provider |
| S1 recovery | N/A | no data change; nothing to restore |
| S2 mapping and schema | N/A | no schema change; no source to map |
| S3 ETL completeness | N/A | no ETL |
| S4 identity and security | PASS | no auth or RLS change; role-scoped query parity checked read-only |
| S5 behavioral parity | PARTIAL | read paths verified; write journeys BLOCKED (walkthrough writes append-only records) |
| S6 performance and runtime | PASS (lab) | interleaved A/B; no hosted preview |
| S7 synchronization and rollback | N/A | no cutover; code rollback only |
| S8 release | BLOCKED | no independent reviewer; production not requested or authorized |
| S9 retention and retirement | N/A | nothing retired |

## Migration-only deliverables

`backup-restore.md`, `schema-mapping.md`, `etl-runbook.md`, `reconciliation.md` and `cutover-rollback.md` are **not produced**, because there is no migration. Writing them would describe a data move that did not happen. If you later want a different database moved into this Supabase project, or this project copied to a new one, that is a separate MIGRATION-PLAN request: it needs the source named, a target identified, and backup and restore rehearsal before any write.

**Current authoritative database:** the existing Supabase project (unchanged). **Approval still needed:** none for this scope. Production release follows the Vercel report.
