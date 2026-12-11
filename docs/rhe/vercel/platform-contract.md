# Platform contract and data preservation

## Runtime and binding matrix

| Surface | Runtime | Before | After |
| --- | --- | --- | --- |
| Pages, layouts | Vercel Node.js (Next.js server components) | TypeScript | TypeScript, same render modes (route list diffed) |
| Server Actions (`lib/actions.ts`) | Vercel Node.js | TypeScript | unchanged except `PASSWORD_MIN` import (same value) |
| Middleware | Vercel Edge/middleware | TypeScript, `getClaims()` | unchanged |
| Browser compute | browser main thread | TS + zxing-wasm | TS (`warp()` optimized); no new Wasm |
| Native addons / Rust functions | — | none | none (V4 N/A) |

No `vercel.json`, region, cron, function size or environment change. New client code: `components/motion.tsx` and `components/motion-specimens.tsx` (React, no new dependency; `useLinkStatus` comes from the installed `next/link`).

## Data preservation

| Resource | Status |
| --- | --- |
| Supabase project, schema, migrations | unchanged; `supabase/migrations` untouched; no `db push` run |
| RLS policies, grants, functions, triggers | unchanged |
| Data | no write of any kind. Only sign-ins with the demo accounts, page GETs, and SELECT queries were used for measuring |
| Auth users | unchanged (no account created; the Settings form was typed into but never submitted) |
| Storage | unchanged (signed URLs only) |
| Vercel project, domains, env vars | untouched; nothing deployed or pushed |

The live `movement` table is append-only. That is why the end-to-end walkthrough, which creates an event and moves units, was **not** run (release-report.md).
