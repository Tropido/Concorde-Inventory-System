# RHE and design refresh — evidence index

Branch `rhe-design-refresh`, from `0e7ab89` (Part 4). Work done on 11/12/2026 on the local PC, against the live Supabase project in **read-only** use (sign-in, page loads, SELECT queries). Nothing was deployed, pushed, migrated or written to the database.

Three workstreams, in this order:

1. **RHE Vercel (OPTIMIZE)** — measured performance work and the Rust decision. [vercel/](vercel/)
2. **RHE Supabase (OPTIMIZE, not a migration)** — the app already runs on Supabase PostgreSQL; no data moved, no schema change. [supabase/](supabase/)
3. **Design refresh (motion-typography-dashboard v2.0, Refine mode)** — tokens, typography, motion, accessibility. [design/implementation-report.md](design/implementation-report.md)

## Outcome in one table

| Area | Result | Evidence |
| --- | --- | --- |
| Rust | No Rust shipped. Photo warp optimised in TypeScript (warp −40%, whole straighten action −28% with 4× CPU throttling in Edge). A Rust/Wasm warp was built and measured: identical output but 24–27% slower, so rejected | [vercel/benchmark-report.md](vercel/benchmark-report.md), ADR-2 |
| Server | 3 pages make fewer sequential database round trips: racks −20%, unit page −27%, worker home −23% (lab, median of 15 loads) | [vercel/benchmark-report.md](vercel/benchmark-report.md) |
| Database | Unchanged: no migration, no DDL, no RLS/grant change, no writes | [supabase/release-report.md](supabase/release-report.md) |
| Design | 1 token source, 46 techniques triaged (24 applied fully or in part, 1 tried and reverted, 21 not applicable or already met), 36/36 browser interaction checks pass, 0 page-level overflow at 320–1440 px (was 6 pages) | [design/implementation-report.md](design/implementation-report.md) |
| Release | **In production since 12/12/2026** (`main` = `9cb7d9e`); walkthrough passed; read-only checks on production 36/36; rollback = Vercel Instant Rollback to `0e7ab89`; independent review still open | [vercel/release-report.md](vercel/release-report.md) |

## Reproduce

```sh
npm run typecheck && npm test && npm run build
node scripts/bench-compute.mjs                      # compute candidates in Node
node scripts/bench-straighten.mjs                   # photo straightening in Edge, ×1 and ×4 CPU
npx next start -p 3123                              # then, in a second terminal:
node scripts/ui-probe.mjs <outDir> http://localhost:3123             # timings, overflow, screenshots (read-only)
node --env-file=.env.local scripts/ui-interactions.mjs               # 36 interaction checks (read-only)
```

Screenshots: `docs/rhe/screens/before` (commit `0e7ab89`) and `docs/rhe/screens/after` (this branch), git-ignored.
