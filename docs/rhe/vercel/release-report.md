# Release report — RHE Vercel

**Status: not ready for production by these gates.** The code passes everything that could run locally. Writes, the preview deployment and independent review are blocked on authorization. Roles were performed sequentially by one agent: there was no parallel multi-agent setup and **no independent reviewer**.

## Gate matrix

| Gate | Scope | Evidence | Status |
| --- | --- | --- | --- |
| G0 protect and inventory | branch `rhe-design-refresh`; uncommitted user changes kept; inventory | inventory.md | PASS |
| G1 baseline | build, tests, read-only probe and screenshots; walkthrough not run | baseline.md | PASS for read paths; write journeys BLOCKED |
| G2 optimize and select | profiling, ADRs, safe TS/query changes | benchmark-report.md, architecture.md | PASS |
| G3 Rust Anything | not used: no Rust candidate built (toolchain absent, install needs approval) | ADR-2 | BLOCKED |
| G4 functional parity | byte parity (warp), query parity (3 roles), unchanged actions and RLS | parity-report.md | PASS for changed read paths; writes unverified end to end |
| G5 design, a11y, SEO | intended visual changes requested by you; contrast, keyboard focus, reduced motion, RTL checked; screen reader and 200% zoom not run; private app, SEO N/A | design report | PASS with open items (OPEN) |
| G6 security and stability | typecheck, tests, build pass; no auth, RLS or secret change; audit findings pre-existing | test-manifest.md | PASS (pre-existing advisories noted) |
| G7 performance and cost | lab A/B: targeted pages −20 to −27%, others within noise; +1–3 kB JS per route; no hosted metrics | benchmark-report.md | PASS (lab only) |
| G8 preview and release | no push or preview authorized | — | BLOCKED |
| V1 runtime and config | Next 15.5 on Vercel, no config change, build passes | platform-contract.md | PASS |
| V2 provider identities | DB, auth, storage, project untouched | data-preservation.md | PASS |
| V3 route and render parity | route list and render modes identical; no route added or removed | test-manifest.md #3 | PASS |
| V4 native or Wasm packaging | nothing shipped | — | N/A |
| V5 hosted latency and cost | needs a preview | — | BLOCKED |
| V6 preview isolation and rollback | needs a preview | migration-plan.md | BLOCKED |

## What is needed to finish, in order

1. Your approval to **run `scripts/walkthrough.mjs` against the live project**. It creates an event, moves units and writes inspections and cuts (append-only, cannot be deleted). The alternative is a separate Supabase branch or staging project that you name.
2. Your approval to **push the branch** for a Vercel preview, after checking that the preview environment variables point at a project where test writes are acceptable.
3. A reviewer (you, or a second session) for the diff.
4. Optional: approval to install a Rust toolchain on this PC for the ADR-2 Wasm experiment.

## Rollback

Code only: revert the branch's commits, or use Vercel instant rollback after a release. No data step is needed, because nothing was written.
