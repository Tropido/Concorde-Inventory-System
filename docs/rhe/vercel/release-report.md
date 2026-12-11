# Release report — RHE Vercel

**Status (updated 12/12/2026): not yet released.** With your approval, the branch was committed (`ce1bed7`) and pushed. Vercel built a protected preview, and the end-to-end walkthrough passed against the live project. What remains: a check of the preview while signed in to Vercel, and an independent review. Roles were performed sequentially by one agent: there was no parallel multi-agent setup and **no independent reviewer**.

## Gate matrix

| Gate | Scope | Evidence | Status |
| --- | --- | --- | --- |
| G0 protect and inventory | branch `rhe-design-refresh`; uncommitted user changes kept; inventory | inventory.md | PASS |
| G1 baseline | build, tests, read-only probe and screenshots; walkthrough on the new build | baseline.md, test-manifest.md | PASS |
| G2 optimize and select | profiling, ADRs, safe TS/query changes | benchmark-report.md, architecture.md | PASS |
| G3 Rust Anything | Rust candidate built and benchmarked by hand (rust/warp): byte parity 0 differences, 24–27% slower → rejected. Rust Anything not run (no candidate left to port) | ADR-2 | PASS (negative result) |
| G4 functional parity | byte parity (warp), query parity (3 roles), unchanged actions and RLS; `scripts/walkthrough.mjs` all steps passed (event EVT-2026-009, 5 roles) | parity-report.md | PASS |
| G5 design, a11y, SEO | intended visual changes requested by you; contrast, keyboard focus, reduced motion, RTL checked; screen reader and 200% zoom not run; private app, SEO N/A | design report | PASS with open items (OPEN) |
| G6 security and stability | typecheck, tests, build pass; no auth, RLS or secret change; audit findings pre-existing | test-manifest.md | PASS (pre-existing advisories noted) |
| G7 performance and cost | lab A/B: targeted pages −20 to −27%, others within noise; +1–3 kB JS per route; no hosted metrics | benchmark-report.md | PASS (lab only) |
| G8 preview and release | preview deployed by Vercel for `ce1bed7` (Vercel Authentication on); not checked in a browser by the agent; production not requested | release-report.md | PREVIEW BUILT; release not authorized |
| V1 runtime and config | Next 15.5 on Vercel, no config change, build passes | platform-contract.md | PASS |
| V2 provider identities | DB, auth, storage, project untouched | data-preservation.md | PASS |
| V3 route and render parity | route list and render modes identical; no route added or removed | test-manifest.md #3 | PASS |
| V4 native or Wasm packaging | nothing shipped | — | N/A |
| V5 hosted latency and cost | preview is protected; the agent cannot sign in to measure it | — | BLOCKED (needs a signed-in check) |
| V6 preview isolation and rollback | preview behind Vercel Authentication; its env likely uses the same (only) Supabase project, so saves on the preview are real data | migration-plan.md | OPEN (no separate staging database) |

## Production release (12/12/2026)

Approved by you ("if the push to main and production is safe go through"). Safety basis:
- `main` fast-forwarded `0e7ab89 → 9cb7d9e`, no merge, exactly the commit Vercel built as a preview;
- typecheck, 44 tests and the build pass;
- the walkthrough passed against the same database;
- no schema, environment or configuration change.

Vercel deployed it to https://concorde-inventory-system.vercel.app. Read-only checks on production: `scripts/ui-interactions.mjs` **36/36**; `scripts/ui-probe.mjs` no console or page errors, 0 page-level overflow at 320–1440 px, CLS ≤ 0.0044, content ready in about 0.6–2.0 s from the test PC. There is no production baseline before this release, so these timings are not a comparison.

**Rollback:** in Vercel, Instant Rollback to the deployment of `0e7ab89` (code only; no data step).

Still open after release: an independent review of the diff, a screen reader pass, 200% zoom, and real phones.

## What is needed to finish, in order

1. ~~Walkthrough~~: done 12/12/2026, all steps passed (event EVT-2026-009).
2. ~~Push and preview~~: done, https://concorde-inventory-system-git-rh-37b64a-yassine-bahris-projects.vercel.app (sign in to Vercel to open it).
3. A reviewer (you, or a second session) for the diff: open the pull request from `rhe-design-refresh`.
4. ~~Rust experiment~~: done; rejected on measurement (ADR-2). To remove the toolchain (≈960 MB): `%USERPROFILE%\.cargo\bin\rustup self uninstall`.

## Rollback

Code only: revert the branch's commits, or use Vercel instant rollback after a release. The code changes write nothing new, so no data step is needed. The approved walkthrough added a demo event, EVT-2026-009, with its movements, inspections and a cut. Movements are append-only, so that demo data stays, like earlier walkthrough runs.
