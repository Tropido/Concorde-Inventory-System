# Plan, order and rollback

The work is code-only and backward compatible: no schema, data, environment or deployment-setting change. Rollback is a git revert of the branch's commits (Vercel rollback does not touch the database, and nothing here writes to it).

| Step | Change | Risk | Status | Rollback |
| --- | --- | --- | --- | --- |
| 1 | `warp()` replaces the per-pixel loop | low (byte parity test) | done | call `warpReference()` in `photo-align.tsx` |
| 2 | Parallel queries on racks, unit page, worker home | low (same queries; results compared) | done | revert the three page files |
| 3 | Design tokens, components, motion (design report) | medium (visual) | done, browser-checked | revert `app/globals.css`, `components/*`, pages |
| 4 | Route skeletons | — | tried and reverted (ADR-4) | — |
| 5 | Rust/Wasm warp | medium (toolchain, packaging) | **blocked: needs authorization** | keep the TS `warp()` |
| 6 | End-to-end walkthrough (`scripts/walkthrough.mjs`) | writes append-only records | **blocked: needs authorization** | — |
| 7 | Vercel preview of the branch | none to data, if preview env is isolated | **blocked: needs push authorization and a check that preview env vars do not point writes at production** | delete the preview |
| 8 | Production | — | not requested | Vercel instant rollback to the previous deployment |

Stop points: a failed typecheck, unit test, build or interaction check blocks the step. Each of these was run after the last change (test-manifest.md).
