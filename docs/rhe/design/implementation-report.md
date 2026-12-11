GATE: OPEN

# Design refresh — motion-typography-dashboard v2.0, Refine mode

**Why OPEN and not PASS:** every check that could run passed (typecheck, 44 unit tests, build, 36 browser interaction checks, overflow and console probes at 320–1440 px, reduced motion, RTL). Some required checks were not executed:

- the review-queue and cut-wizard success paths in place, because each is a real write to the live database;
- a screen reader;
- 200% zoom and text-spacing overrides;
- physical phones.

## Direction profile (recorded before changes)

Warehouse ERP for Rent for Events / Concorde Events. Desktop users are managers and team leads (compact density); phone users are workers with gloves and gun scanners (comfortable density, 48–76 px targets). Motion is functional only. One light theme (the design spec has no dark mode, so none was added). French and Arabic, RTL. Fonts Inter and IBM Plex Sans Arabic, brand green `#1F5C45`: all preserved.

## One design system

All tokens live in `app/globals.css` (Tailwind 4 `@theme`), with no parallel token files. Shared primitives are in `components/ui.tsx`, client motion in `components/motion.tsx`, and pure, tested motion logic in `lib/motion.ts`.

| Token group | Change |
| --- | --- |
| Colour | `faint` `#6b7770` → `#647069` (4.27 → 4.72:1 on bg); new `control` `#848e89` for form outlines (1.26 → 3.38:1 on white) |
| Type | unitless line heights (same pixels at design sizes, now follow zoom); title `clamp(22px…24px)`; negative tracking on Latin title, KPI and mobile title; Arabic: no tracking, 12 px labels, 1.6 body leading |
| Depth | `shadow-card` / `shadow-float`: contact + ambient + top edge (V03) |
| Motion | `--t-press 80ms`, `--t-fast 150ms`, `--t-ui 220ms`, `--t-layout 320ms`; `--ease-out`, `--ease-std`, `--ease-press` |
| Primitives | `.press`, `.enter`, `.reveal`, `.leave`, `.step-in`, `.connector`, `.skeleton`, `.spin-in`, `.particle`, each with a reduced-motion rule |
| Components | `btn()` press plate; new `field()`, `Busy`, `Steps`, `Bone`; `KpiTile` takes numbers; `EmptyState` gets `reveal`, `action` and a child slot; `Card` min-w-0 and wrapping header |

## Techniques: applied (24)

| ID | Where | What | Tested |
| --- | --- | --- | --- |
| M01 | every `btn()` | the fill plate shrinks to 0.96 (80 ms, springs back 220 ms); the element's box (hit area) does not move | browser: scale, box unchanged, release, reduced motion |
| M02 | sidebar | one highlight slides to the clicked item at once; `aria-current` stays on the real page; no-JS fallback keeps the old highlight | browser: moves on click, lands, aria-current |
| M03 | `KpiTile` (dashboard, map, inspections, report), specimen | counts to a new value after a save refreshes the page; exact value on first paint; screen readers get the final number | browser: mid values, exact landing after rapid retargets, sr copy; unit tests |
| M04 (partial) | review queue detail row, adjust picker | reveal from just above (`@starting-style`); no FLIP | visual |
| M07 (partial) | review row chevron | rotation on motion tokens, no motion when reduced | visual |
| M09 | cut wizard | the step's controls enter from the side you move toward; mirrored in RTL; the drawing is not re-mounted | browser fr and ar: direction, flip, no overflow |
| M12 | all of the above | CSS transitions and counters retarget from the current state; no queued animations | browser: counter retarget |
| M13 (partial) | review queue | a decided row fades out once the server confirms; no undo, because a review decision is an approval, not a reversible edit | not in situ (write) |
| M14 | worker home task cards | staggered rise, ≤240 ms in total; the title and LCP are not delayed | browser: off under reduced motion |
| M15 | receive, add line, create user, review decisions, inspection save, cut save, nav links | `Busy` icon only after 150 ms; `aria-busy`; links show real navigation pending (`useLinkStatus`) | browser: withheld then shown, aria-busy |
| M17 | event lifecycle, cut wizard | `Steps`: markers and connectors that fill only when the step before is done; `aria-current="step"`; "terminé"/"تمّ" in text | browser: next/back, connector count, text |
| M19 | Settings → create user | live "at least 10 characters" rule from `PASSWORD_MIN` (the server's rule), icon + words, field description (no live-region flood), resets with the form | browser: unmet, met at 10, unmet again |
| M24 | review queue emptied, cut saved, specimen | 10 particles once per confirmed operation id, aria-hidden, removed after ~460 ms; none when reduced or the tab is hidden | browser (specimen): 10 then 0, hidden; unit tests |
| M26 (partial) | review queue | empty state fades in only when it replaces the last row; focus kept in the queue; one status announcement | not in situ (write) |
| T02 | global | unitless line heights; more leading for Arabic | screenshots |
| T03 | labels, titles | Latin tracking; Arabic tracking reset (letter joins intact) | browser: `letter-spacing: normal` in ar |
| T04 | `faint`, controls | contrast fixes above | computed |
| T06 | KPIs, counters | tabular figures kept through animation | browser |
| T07 | headings, paragraphs, KPI labels | `text-wrap: balance/pretty`; KPI labels wrap to 2 lines instead of truncating | screenshots |
| T10 | title, KPI | fluid title; KPI number steps down in narrow tiles (container query) | screenshots 320–1440 |
| V03 | cards, floating | three-layer shadows | screenshots |
| V07 | inputs, search, focus | 3:1 control outlines; focus ring 2 px | browser: colour, focus ring |
| V08 | phone-size fields | 16 px text, so iOS Safari does not zoom on focus | — (no device) |
| V09 | `Card`, event page, map, design-system table, racks cards | wide content scrolls in its own region | probe: overflow 0 on every route at 320/390/1024/1440 (was 6 routes) |

## Tried and reverted (1)

**M18, route skeletons** (`loading.tsx`). Built and measured. On fast responses they delayed real content by about 150–200 ms, because React keeps a shown fallback on screen briefly. The skill forbids a minimum loading time, so they were removed (../vercel/benchmark-report.md §3). The existing `SkeletonRows` remains, now with static blocks under reduced motion.

## Not applied (21), with reasons

| ID | Reason |
| --- | --- |
| M05, M06 | magnetic or spotlight effects suit marketing CTAs; this is a touch-first ERP with no such CTA |
| M08 | action labels are always visible (touch, gloves); hiding them behind hover would hurt |
| M10 | no client-side sorting or filtering of lists exists |
| M11 | the only drag is the rack put-away (HTML5 drag with button alternative); left unchanged |
| M16 | no theme switch in the design or code; dark mode would be new scope |
| M20 | no custom scroll surface; iOS native overscroll already applies |
| M21 | phone lists have no per-row secondary action; adding one would be a new workflow |
| M22 | the high-impact actions are approvals and financial (review, close event), which the skill excludes; no draft action to put behind a hold |
| M23 | no text editor or selectable rich content |
| M25 | no bulk operations exist |
| T01, T05, T08, T09 | already met by the design spec's roles, spacing, weights and logical alignment; verified in fr and ar, not changed |
| V01 | no tightly inset nested shapes where concentric radii would differ visibly |
| V02, V05, V06, V10 | already met (4 px grid, one accent, Lucide 1.75 px set with RTL mirroring, restrained surfaces); nothing decorative added |
| V04 | one light theme; surface levels unchanged |

## Measured

- Layout: page-level overflow at 320/390/1024/1440 went from 6 routes to 0. CLS stayed 0 (the scan page 0.0042, as before).
- Performance (lab, interleaved A/B): no regression on unchanged routes (within ±10%). The three re-queried routes are 20–27% faster. JS +1–3 kB per route.
- Accessibility: contrast values above; keyboard focus ring visible; reduced motion removes movement, stagger, shimmer and particles while keeping state changes; Arabic letter joins fixed.
- Before/after screenshots: `docs/rhe/screens/before` and `docs/rhe/screens/after`, 20 route × width combinations including RTL (git-ignored; regenerate with `scripts/ui-probe.mjs`).

## Business logic preserved

No query result, calculation, permission, route or action changed. TND amounts and counts use the same `num()` formatting. Animation never gates a save. Busy states and particles follow the real server answer, and particles fire only after a confirmed success.

## Open items

1. Run the walkthrough (writes) or a staging copy to see M13, M24 and M26 in place.
2. Screen reader pass (NVDA on desktop, VoiceOver on iPhone), 200% zoom, text-spacing override.
3. A real iPhone and Android for the press feel, 16 px inputs and the wizard step motion.
4. Arabic strings added in this work (`stepDone`, `passwordRule`, `passwordOk`, `decided`, `allDone`, `ds.m.*`) need the same native review as the other Arabic drafts.
