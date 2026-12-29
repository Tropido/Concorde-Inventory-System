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
- [x] 4. Supabase calls replaced and packages removed; docs; service worker check (offline-check 6 of 6) (2026-12-29)
- [x] 5. Workers configuration and build, on Windows, without WSL; `wrangler.production.jsonc` prepared only (2026-12-29)
- [x] 6. Leak check clean for both old env files and the new secrets; test Worker deployed at the address it was built with (2026-12-29)
- [ ] 7. Tests on the deployed address: BLOCKED by the Workers Free plan, see below
- [ ] 8. Production data copied and proven

### Phase 7, 2026-12-29

The account is on the Workers **Free** plan. Its 10 ms of CPU per request cuts pages off with HTTP 503 (Cloudflare
reports `exceededResources`), and the D1 daily read limit was reached in the afternoon, so the test address answers
nothing that needs the database until midnight UTC. Both come from the plan: the same build passes on this PC.

| Check | Deployed address | Same build on this PC |
| --- | --- | --- |
| roles-check | actions and scan route pass; photos and pages hit 503 (not repeated after the script fix) | 6 of 6 |
| e2e-v12 | 7 of 7 once, 503 the next time | 7 of 7 |
| e2e-v13, with two phones at once | 13 of 13 | 13 of 13 |
| verify-v12, ui-interactions | 19 of 19, 36 of 36 | 19 of 19, 36 of 36 |
| flows-check: label, CSV, cut with photo, 25 pages x 3 languages x 2 widths | 4 of 6 page runs failed, 503 | all |
| screens-v13 | 503 | all |
| offline-check | 6 of 6 once (before the last fix), 503 the next time | 6 of 6 |
| walkthrough, one whole event | not run | all steps |
| ui-probe, test-pieces | not run | pass |

Still to do: Workers Paid, `wrangler deploy` again, then every script above on the deployed address.
Without the plan, use a copy on this PC: `D1_LOCAL=<empty folder>`, `wrangler d1 migrations apply DB --local --persist-to
$D1_LOCAL`, `import.mjs staging ...`, `wrangler dev --port 8833 --persist-to $D1_LOCAL --env-file <secrets file>`, then the
scripts with `APP_URL=http://localhost:8833`. Delete the folder afterwards: it holds personal data.
Signed-in load times were not compared with the old test Worker: signing in there writes to Supabase.
The test database now holds test data, so `verify staging` no longer says IDENTICAL.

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
- 65 policies on Staging (58 public, 7 storage). No stored value points to supabase.co. All hashes are bcrypt `$2a$10`.
- Production has 10 accounts, 3 of them banned, deleted or unconfirmed in Supabase Auth: they must stay locked out.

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

- Workers Paid must be bought before phase 7 can pass, and phase 8 waits for phase 7.
- 3 of 5 inspection photos on Staging and 4 of 14 on Production have no file in the old storage either; they show a placeholder.
- The old projects give `anon` and `authenticated` all rights on later tables by default; only row-level security
  protects them. Not changed: Supabase is read-only here.
