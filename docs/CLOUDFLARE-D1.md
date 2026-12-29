# Moving to Cloudflare: D1, R2, Better Auth, Workers

Working file of the branch `cloudflare/d1`. A new session reads this first and goes on from the first
open item. An item is ticked only after its check was run.

Folders: this worktree `C:\Users\Yassine\cf\inventory-d1`; the env files stay in the original folder;
backups in `C:\Users\Yassine\cf\backups\inventory\<staging|production>` (personal data: never in Git,
never uploaded, never printed). Node: `C:\Users\Yassine\AppData\Roaming\fnm\node-versions\v26.15.0\installation`.

Limits that hold for every phase: Supabase is read-only, Vercel, DNS, `main`, the feature branches and
the Worker `concorde-inventory-staging` are not touched, no `.env` file in this folder.

## Phases

- [x] 0. Worktree, packages, starting point (typecheck clean, 66 of 66 tests, 2026-12-29)
- [x] 1. Export both projects (2026-12-29); live schema compared with the migration files
- [x] 2. D1 schema; databases and test bucket; Staging imported: IDENTICAL, 23 source tables, 24,002 rows, 293,372 fields, 2 files; all totals same (2026-12-29)
- [x] 3. Logic, login, permissions, with old-behaviour tests: 588 actions and rights and 344 reads agree with the old database, 14 concurrency tests, 6 login tests, policy map 65 of 65 (2026-12-29)
- [ ] 4. Supabase calls replaced and packages removed; docs; service worker check
- [ ] 5. Workers configuration and build
- [ ] 6. Leak check, test Worker deployed
- [ ] 7. Tests on the deployed address
- [ ] 8. Production data copied and proven

STOP after 8: `concorde-inventory` is not deployed without Yassine's go.

## Decisions

- Timestamps always carry six decimals and end in Z, so text order is time order. Decimals are integers in columns
  renamed after their unit; `lib/server/units.ts` holds the list. The audit log keeps the old names and decimals.
- `migrations/0001_schema.sql` keeps one column per line: `npm run db:types` generates `lib/server/schema.ts` from it.
- Supabase logins: `user` + `account` rows with the same id; `banned_until` is carried over (3 Production accounts).
  Only "confirmed or not" is kept of email_confirmed_at. MFA and other providers: none in either project.
- The D1 import file holds personal data: written inside the backup folder and removed at once.
- `verify` was tested by changing a copy of the backup: grade, password, one microsecond, one millime, a missing
  audit row and a file hash are each reported.
- D1 runs one export at a time, so `verify` and `sums` read the tables in pages instead.
- No page searches text on the server, so there is no normalised search column. Name lists are sorted in code (French order).
- No label print job or file has a public bucket: all three old buckets are private, so every file needs a staff login.

## Findings

- Production has only the first FIVE migrations (up to 20261209160000). The Catalogue V2 migration 20261215120000
  was never applied there, so there is no `product-images` bucket. Phase 8 therefore replays five and applies five.
- Both live schemas equal the migration files (`node scripts/migrate/schema-diff.mjs staging|production`), except
  Supabase's own helper `rls_auto_enable()`.
- Supabase's default privileges give `anon` and `authenticated` every table right on all tables made after the first
  migration, so the column lists written in those migrations never limited anything; only RLS did. The new code
  keeps the column lists the migrations intended (stricter).
- 65 policies on Staging (58 public, 7 storage). No stored value points to supabase.co. All hashes are bcrypt `$2a$10# Moving to Cloudflare: D1, R2, Better Auth, Workers

Working file of the branch `cloudflare/d1`. A new session reads this first and goes on from the first
open item. An item is ticked only after its check was run.

Folders: this worktree `C:\Users\Yassine\cf\inventory-d1`; the env files stay in the original folder;
backups in `C:\Users\Yassine\cf\backups\inventory\<staging|production>` (personal data: never in Git,
never uploaded, never printed). Node: `C:\Users\Yassine\AppData\Roaming\fnm\node-versions\v26.15.0\installation`.

Limits that hold for every phase: Supabase is read-only, Vercel, DNS, `main`, the feature branches and
the Worker `concorde-inventory-staging` are not touched, no `.env` file in this folder.

## Phases

- [x] 0. Worktree, packages, starting point (typecheck clean, 66 of 66 tests, 2026-12-29)
- [x] 1. Export both projects (2026-12-29); live schema compared with the migration files
- [ ] 2. D1 schema; databases and test bucket; Staging imported and IDENTICAL
- [x] 3. Logic, login, permissions, with old-behaviour tests: 588 actions and rights and 344 reads agree with the old database, 14 concurrency tests, 6 login tests, policy map 65 of 65 (2026-12-29)
- [ ] 4. Supabase calls replaced and packages removed; docs; service worker check
- [ ] 5. Workers configuration and build
- [ ] 6. Leak check, test Worker deployed
- [ ] 7. Tests on the deployed address
- [ ] 8. Production data copied and proven
- Production has 10 accounts, 3 of them banned, deleted or unconfirmed in Supabase Auth: they must stay locked out.
- Production has only the first five migrations (20261215120000 is missing too, and with it the bucket product-images),
  so phase 8 starts from five and applies 20261215120000 and the four 20261224*.

### How the server code works (`lib/server`)

- Every function takes `c` (database, files, who asks) and starts with `allow(c, right)`. `context.ts` alone makes `c`.
- A change is `change(c, async (t) => …)`: what it read is read again at the start of the one batch, through `_assert`.
  If something moved in between, the batch rolls back and the change is decided again.
- Tests: `scripts/migrate/parity.mjs` does the same actions in the old database (PGlite, old migrations) and on D1,
  as every role, and compares answers, rows and screens. `docs/POLICY-MAP.md` is checked against the old policies.
- Sessions last 30 days from the sign-in and are not extended. 30 sign-in attempts per address in this and the last
  five minutes. Better Auth has no public address: only the sign-in and sign-out actions use it.

### Where the new app answers differently, on purpose

- The role is checked before the business rule, so a wrong role always reads "forbidden".
- Quantity 0 on a line that does not exist: the old app said "ok" to anyone, the new one refuses a wrong role.
- A new category's audit row shows its real cutting margin and saw width (the old one logged the defaults).
- A refused offline scan sent again gets the same refusal; the old app could apply it on a later try.
- A refused event leaves no gap in the event numbers.
- `cut_unit` without a plan is not ported: nothing called it. Cut geometry allows 0.000001 mm of rounding.

## Open

- The old projects give `anon` and `authenticated` all rights on later tables by default; only row-level security
  protects them. Not changed: Supabase is read-only here.
