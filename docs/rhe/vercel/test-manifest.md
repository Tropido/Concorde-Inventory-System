# Test manifest (commands actually run, final state of the branch)

| # | Command | Environment | Result |
| --- | --- | --- | --- |
| 1 | `npm run typecheck` | Node 26.15 | pass |
| 2 | `npm test` | Node 26.15 | **44/44 pass** (37 at baseline; +6 `lib/motion.test.ts`, +1 warp byte parity) |
| 3 | `npm run build` | Next 15.5.29 | pass; route list and render modes identical to baseline |
| 4 | `node scripts/bench-compute.mjs` | Node | see benchmark-report.md §1 |
| 5 | `node scripts/bench-straighten.mjs` | Edge 158, CPU ×1 and ×4 | see benchmark-report.md §1 |
| 6 | `node scripts/ui-probe.mjs` (baseline :3124 vs branch :3123, 3 rounds × 5) | Edge, manager, fr/ar, 1440/1024/390/320 | see benchmark-report.md §2; 0 overflow; no console errors |
| 7 | `REDUCED=1 node scripts/ui-probe.mjs` | Edge, prefers-reduced-motion | no console or page errors |
| 8 | `node --env-file=.env.local scripts/ui-interactions.mjs` | Edge; manager, admin, worker (phone, fr and ar), reduced motion | **36/36 pass**, two consecutive runs |
| 9 | Read-only query check (reception count, joined vs two-step) | supabase-js as manager, worker, viewer | 27/27/27, identical row ids |
| 10 | `npm audit --omit=dev` | — | 1 high, 1 moderate, both pre-existing (PostCSS through `next`) |

## Not run (and why)

| Check | Reason | Status |
| --- | --- | --- |
| `scripts/walkthrough.mjs` (full event, 5 roles) | run on 12/12/2026 with your approval against the live project | **ALL STEPS PASSED** (event EVT-2026-009); guide screenshots and PDFs regenerated |
| Review queue decision → row exit, empty state, burst (M13, M24, M26) in place | a decision is a real write; the pieces were tested on the design-system specimens instead | BLOCKED in situ |
| Cut saved → burst | real write (cut_unit) | BLOCKED in situ |
| Vercel preview | pushed with your approval; Vercel built `ce1bed7` | preview built; protected, not checked by the agent |
| Physical iPhone / Android | no device in this session | not run |
| Screen reader (NVDA/VoiceOver), 200% zoom, text-spacing override | manual checks, not done in this session | not run |
| Rust/Wasm candidate | built 12/12/2026 with your approval; `node scripts/bench-straighten.mjs` | 0 bytes differ; 24–27% slower → rejected |

There was no lint script to run.

Note: after the interaction runs, a self-review found that the review queue moved focus into the queue on page load. It now does so only after the list changes (`components/review-queue.tsx`). Typecheck, the 44 unit tests and the build were rerun after that fix; the interaction suite does not cover the review queue (its paths write).
