# Concorde Stock

Read docs/BLUEPRINT.md (product rules, data model, roadmap) and docs/DESIGN.md (tokens, screens) before changing behaviour.

## Rules

- TypeScript strict. No hardcoded user-facing text: every string goes through next-intl (messages/fr.json is the typed source; ar falls back to fr per key; en is complete, `lib/messages.test.ts` enforces it).
- RTL-safe CSS only: logical properties (`ms-`, `me-`, `ps-`, `start-`, `end-`), never left/right. Directional icons get `rtl:-scale-x-100`. Write counts as `12/24` (no spaces) so bidi keeps them in order.
- The database is D1 (SQLite), files are in one private R2 bucket, login is Better Auth, hosting is Workers through OpenNext. How it fits together: docs/CLOUDFLARE-D1.md.
- Every schema change is a new file in migrations/ (one column per line), then `npm run db:types`. D1 has no row-level security: only `lib/server` touches the database and files, and every function there starts with `allow(c, right)` (read, write, lead, manage, admin). Pages get `c` from `caller(locale)`, actions and routes from `ctx()`. `lib/server/access.test.mjs` enforces this.
- D1 has no open transactions: a change goes through `change(c, async (t) => …)`, which reads, decides and writes in one all-or-nothing batch and starts again when something moved in between. Never read, decide and write outside it.
- Money and decimals are integers in the smallest unit (`…_millimes`, `…_cm`); `lib/server/units.ts` converts.
- The `movement` table is append-only: no UPDATE or DELETE, enforced in the database.
- Unit state (location, grade, status) changes only through movements and inspections, in the same batch.
- Every worker action carries a client UUID (the row id) for idempotent sync.
- Codes (`CE-…`, `LOC-…`) come from the `counter` table, in the same batch as the row, and are never reused.
- Tests required for: availability calculation, sync conflict handling, transformation lineage.
- `btn(variant, size, extra)` and `field(size, extra)`: `extra` is for layout only. Tailwind cannot override a conflicting class from a string, so add a variant or size instead.
- Design tokens (colour, type, depth, motion) live only in `app/globals.css`; motion pieces in `components/motion.tsx`, their logic in `lib/motion.ts`. Motion never gates a save and needs a reduced-motion fallback (docs/DESIGN.md § Motion).

## Commands

`npm run dev` · `npm run tunnel` (HTTPS for a phone) · `npm run clean` (build output) · `npm run typecheck` · `npm test` · `npm run db:local` (applies migrations/ to the local D1 of `npm run dev`) · `npm run db:types` (after every migration) · `npm run db:query -- "select …"` (the test database) · `npm run user:create -- --to local|test|production --email … --password … --name … --role …` · `npm run cf:build`

## Status

On Cloudflare (branch `cloudflare/d1`; the Vercel and Supabase version stays online until the switch): login and roles, dashboard, floor map, rack view (with product visuals), Catalogue V2 (item-type create/edit/duplicate, category & cut-default editor, CSV import/export, Grid/Table views, receive units, dual-format QR + Code 128 labels), unit page (visual preview, signed inspection photos, dual label), materials search, events (create, reservation lines with availability, progress), phone flows (pick, load, return, inspect with photo, put-away, cut wizard), review queue, event report and closing, user admin & Hardware Scanner Diagnostics (YHD-1100LB / AZERTY HID compensation) in Settings.
Refusals are `Refusal(hint)`; the hint is the message key (messages → `errors`).
Camera scanning works on iPhone Safari and Android Chrome: `zxing-wasm` decoder self-hosted from `public/zxing` (copied by predev/prebuild) and native `BarcodeDetector` decode `qr_code`, `code_128`, and `code_39`; states, lifecycle and the gun buffer are pure logic in `lib/camera.ts`; French AZERTY HID remapping lives in `lib/scan.ts`. Phones need HTTPS: `npm run tunnel` (Cloudflare quick tunnel) next to `npm run dev`; `?debug=1` shows camera diagnostics. Hardware test playbook: `docs/HARDWARE-TESTING-V12.md`.
Cut wizard: damage, guillotine cuts from points, auto-plan, piece assignment, optional photo straightened by its 4 corners; geometry in `lib/cut.ts`, plan stored in `transformation`, drawn on unit pages. The server checks the plan again (`lib/server/cuts.ts`). Test pieces: `node scripts/test-pieces.mjs --allow-staging-write` (guides/test-pieces).
Rust hybrid workspace (`rust/Cargo.toml`): `barcode-core`, `inventory-core`, `cutting-engine`, `concorde-wasm` (40.6 kB `wasm32`, 100% parity verified via `scripts/bench-hybrid.mjs`; TypeScript remains active in production per ADR-8..10).
V1.3: client ranks (iron…diamond, each with accepted grades and premium yes/no, `rank_rule`, edited in Settings), offline queue (`lib/offline.ts` IndexedDB + `lib/drain.ts` + `/api/scan` + `public/sw.js`; a scan refused on replay becomes a `scan_exception`), exceptions, repairs and providers, kits, locations editor, cycle count and consumable screens, English. Small forms go through `components/action-form.tsx`; row names through `nameOf()` (select `name_fr, name_ar, name_en`).
The older Worker `concorde-inventory-staging` (branch `cloudflare/workers`) is the app before this move, still on the old database; leave it alone.
Not built: API v1 and webhooks (phase 5), offline photos of cuts, offline cycle counts, period reports.

Checks on the deployed test Worker (`scripts/worker.mjs`; needs guides/accounts.local.md, or `ACCOUNTS=<path>`, and the deployed build in `.next`). Without writes: `node scripts/ui-probe.mjs <outDir>` (timings, overflow, screenshots), `ui-interactions.mjs` (motion, a11y, RTL), `verify-v12.mjs`. With `--allow-staging-write`: `e2e-v12.mjs`, `e2e-v13.mjs` (rules), `roles-check.mjs` (every action, route and page with the wrong role), `offline-check.mjs`, `screens-v13.mjs` (every V1.3 screen in fr, ar and en). Benchmarks: `node scripts/bench-compute.mjs`, `node scripts/bench-straighten.mjs`, `node scripts/bench-hybrid.mjs`. RHE reports: `docs/rhe/`.

Tests: `npm test` also replays the old Supabase migrations in PGlite and compares every action, right and screen with D1 (`scripts/migrate/parity*.mjs`); `docs/POLICY-MAP.md` maps each old policy. Copying data: `scripts/migrate/{export,import,verify,sums}.mjs`.

Deploying the test Worker: `NEXT_PUBLIC_APP_URL=<address> npm run cf:build`, then `node scripts/cf-leak-check.mjs <env files>` must print `clean`, then `npx opennextjs-cloudflare deploy`. No `.env` file in the folder: OpenNext copies it into the Worker.

Guides: `node scripts/walkthrough.mjs --allow-staging-write` drives a whole event on the test Worker with the five demo accounts and is the end-to-end check; `node scripts/guides.mjs` then builds guides/*.pdf, plus the video when ffmpeg is on PATH and the walkthrough ran with `VIDEO=1`. Both use the installed Edge. Demo passwords: guides/accounts.local.md (git-ignored). New PC: docs/SETUP.md.
