# Baseline

Commit `0e7ab89`, production build (`next build` + `next start`), Windows 11 PC, Microsoft Edge 158 through Playwright, signed in as the demo manager. All numbers are **lab measurements** from one PC to the hosted Supabase project; they are not field (real-user) data.

## Checks

| Command | Result |
| --- | --- |
| `npm run typecheck` | pass |
| `npm test` | 37/37 pass |
| `npm run build` | pass (route sizes saved in the session scratchpad, summarised in benchmark-report.md) |
| lint | no lint script in the project (N/A) |

## Network conditions changed during the session

The first baseline probe (early evening) saw a bare Supabase query take 330–470 ms from this PC, so pages with several sequential queries were slow: racks 3.7 s to first byte, worker home 2.2 s, catalogue and events ~1.5 s. A later run saw much faster responses. Because of that drift, the before/after comparison in benchmark-report.md is an **interleaved A/B**: the baseline build and the new build served side by side (ports 3124 and 3123) and probed in alternation, 3 rounds × 5 loads per route.

## Known defects found at baseline (fixed in this branch, see design report)

- Page-level horizontal overflow on phones: event page (+272 px at 390), map (+426 px), design-system board (+86 px), dashboard and racks (+11/13 px at 320).
- `text-faint` at 4.27:1 on the page background (below 4.5:1).
- Form field outlines at 1.26:1 against white (WCAG 1.4.11 asks 3:1 for control boundaries).
- Letter spacing on uppercase labels applied to Arabic too (breaks letter joins).

## Pre-existing, not changed

- `npm audit --omit=dev`: 1 high (PostCSS advisories, build-time, bundled by `next`) and 1 moderate (`next` depends on it). Present at baseline; no dependency was added or changed by this work. The fix is a Next.js upgrade, a separate decision.
- `package.json` on the branch still carries the user's uncommitted change `next: ^15.5.29` (from `15.5.28`); left as found.
