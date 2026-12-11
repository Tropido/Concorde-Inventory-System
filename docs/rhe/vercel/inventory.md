# Inventory (RHE Vercel, OPTIMIZE)

## Stack, as found in the repository

| Axis | Finding | Evidence |
| --- | --- | --- |
| Language | TypeScript strict, no JavaScript sources outside `scripts/*.mjs` (tooling) | `tsconfig.json`, `npm run typecheck` |
| Framework | Next.js 15.5.29 App Router, React 19, next-intl 4 (fr, ar; RTL), Tailwind CSS 4 | `package.json`, `node_modules/next/package.json` |
| Runtime | Node.js server rendering and Server Actions; middleware (session refresh, sign-in gate) | `middleware.ts`, `lib/actions.ts` |
| Hosting | Vercel (no `vercel.json`, framework preset) | `docs/BLUEPRINT.md` § hosting, `docs/SETUP.md` § Vercel |
| Database | Supabase PostgreSQL, accessed through `@supabase/ssr` / `supabase-js` as the signed-in user (RLS) | `lib/supabase/server.ts` |
| Auth | Supabase Auth, JWT checked with `getClaims()` in middleware and `getStaff()` | `middleware.ts`, `lib/supabase/server.ts` |
| Storage | Supabase Storage buckets (inspection photos, `cuts`) with signed URLs | `lib/queries.ts`, unit page |
| Dev tunnel | Cloudflare quick tunnel for phone HTTPS (development only, not hosting) | `package.json` `tunnel`, `next.config.ts` |
| Browser compute | zxing-wasm barcode decoder (already WebAssembly), cut geometry `lib/cut.ts`, photo homography `lib/homography.ts` | `lib/`, `public/zxing` |
| Python / Rust | none | — |

Profiles selected: **rhe-vercel** (host) and **rhe-supabase** in OPTIMIZE mode (database already Supabase). rhe-firebase and rhe-cloudflare: not applicable (no Firebase; Cloudflare is only the dev tunnel).

## Environment variable names (values not read)

`NEXT_PUBLIC_SUPABASE_URL` (public), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public), `SUPABASE_SECRET_KEY` (server only: `createUser` action and scripts), `SUPABASE_DB_URL` (CLI scripts only). Unchanged.

## Routes (unchanged; render modes identical before and after, from `next build`)

Manage (desktop): dashboard, map, racks, catalog, labels, events, events/[id], events/[id]/report, materials, inspections, settings, units/[code], design-system. Worker (phone): w, w/pick, w/inspect, w/cut, w/scan, w/scan/ok, w/scan/refused. Public: login, i/[code]. Each in fr and ar.

## Roles and writes

Roles admin, manager, team_lead, worker, viewer; authorization is RLS plus database functions. All writes go through Server Actions in `lib/actions.ts` (receive, reservation lines, pick/load/return scans, inspect, review, cut, close event, user admin). This work did not change any action's database call; `createUser` now reads its password minimum from the shared `PASSWORD_MIN` (same value, 10).

## Preserved

Routes, URLs, Server Actions and their contracts, RLS, grants, schema, migrations, data, auth, storage, Vercel project, fonts (Inter, IBM Plex Sans Arabic), brand colour, translations (only keys added), print styles.
