# Concorde Stock — Design spec

Nov 11, 2026 · @Yassine

## Overview

The design covers Concorde Stock end to end in 18 artboards: 8 desktop screens for managers and team leads, 9 phone screens for warehouse workers, and one design system board. It is the visual reference to hand to Claude Code alongside the warehouse app blueprint.

- **Who it serves:** managers and admins on desktop (events, reservations, reports), team leads on phone and desktop (end-of-day inspection review), workers on Android phones with Bluetooth gun scanners.
- **Look:** a calm operations UI. Soft grey background, white cards, one deep green accent (#1F5C45), and the A–F condition scale shown as colour plus letter everywhere.
- **Language:** interface copy in French with sample Tunisian content; two worker screens repeated in Arabic, fully right-to-left.
- **Recolouring:** every screen has a primary colour setting, so the green can follow the Rent for Events brand once it is known.
- **Clickable flow:** sidebar items and worker buttons link between screens in Play mode; the two inspection screens respond to taps.

## Design system

The system is small on purpose: six base tokens, one accent, a six-step condition scale and two typefaces.

**Base colours**

| Token | Hex | Use |
| --- | --- | --- |
| bg | #F4F5F2 | App background |
| surface | #FFFFFF | Cards, sidebar, top bar |
| border | #E3E6E1 | Card and control borders |
| text | #15201B | Main text |
| text-muted | #5B6862 | Secondary text |
| text-faint | #647069 | Labels, timestamps (4.7:1 on bg, 5.2:1 on white; was #6B7770, 4.3:1 on bg) |
| control | #848E89 | Form field outlines (3:1 on white and bg, WCAG 1.4.11) |
| primary | #1F5C45 | Main actions, active navigation |
| primary-soft | #E6F0EA | Selected rows, active nav background |

**Condition scale.** Always shown as colour and letter together, never colour alone.

| Grade | Dot | Pill background | Pill text | Rentable |
| --- | --- | --- | --- | --- |
| A · Excellent | #2E9A5E | #E2F4E8 | #17663A | Yes, all clients |
| B · Bon | #1A9494 | #DDF2F2 | #0E6464 | Yes, all clients |
| C · Usé | #D49A12 | #FBF1D7 | #7F5600 | By client-type rule |
| D · Endommagé | #E8711F | #FDE7D8 | #9E430A | No, repair first |
| E · Cassé | #D63B2F | #FBE1DE | #A1271D | No, transform or write off |
| F · Inutilisable | #4B514E | #E7E8E7 | #3A3F3C | No, write off |

**Status pills** reuse four tones: green for available or validated, amber for partial, provisional or low stock, red for blocked, missing or refused, blue for reserved by unit or dispatch.

**Type.** Inter for Latin script, IBM Plex Sans Arabic for Arabic; Western digits and dd/mm/yyyy dates everywhere.

| Role | Size / weight |
| --- | --- |
| KPI number | 30 / 600 |
| Page title | 24 / 700 |
| Card title | 15 / 600 |
| Body | 13.5 / 400 |
| Label (uppercase) | 11 / 600 |
| Codes (CE-…, LOC-…) | Monospace 12.5 / 500 |
| Mobile title | 22 / 700 |
| Mobile button | 18 / 700 |

**Spacing and shape.** A 4 px grid; radii of 8 (chips), 10 (controls), 14 (cards) and 18 (mobile cards); two shadows, a resting card and a floating card. Mobile touch targets are at least 48 px; main worker buttons are 64–76 px tall. Icons are a single outline set at 1.75 px stroke, and directional arrows flip in Arabic.

## Motion and interaction (added 11/12/2026)

Tokens and primitives are in `app/globals.css`; React pieces in `components/motion.tsx`; pure logic in `lib/motion.ts` (tested). Motion is functional only, never delays a save, and every piece has a reduced-motion fallback. Full rationale and the 46-technique triage: `docs/rhe/design/implementation-report.md`.

| Token | Value | Use |
| --- | --- | --- |
| --t-press / --t-fast / --t-ui / --t-layout | 80 / 150 / 220 / 320 ms | finger down / colour / indicators and reveals / connectors and steps |
| --ease-out, --ease-std, --ease-press | cubic-bezier | entering / leaving / release with a small overshoot |

| Pattern | Where | Rule |
| --- | --- | --- |
| Press (`btn()`) | every button | the fill plate shrinks to 0.96; the button box never moves |
| Sliding nav highlight | sidebar | moves on the click; `aria-current` follows the real page |
| Counting KPI | `KpiTile` with a number | counts only when a refresh changes the value |
| Connected steps (`Steps`) | event lifecycle, cut wizard | a connector fills only when the step before it is done |
| Step direction | cut wizard | next enters from the inline end, back from the start (mirrored in Arabic) |
| Busy (`Busy`, `LinkPending`) | save buttons, nav links | appears only past 150 ms; the real pending state |
| Reveal / leave | messages, review rows, empty state | short fade and 6 px move |
| Completion burst | review queue emptied, cut saved | once per confirmed operation, never on routine saves |
| Live rule | Settings password | the server's `PASSWORD_MIN`, in words and icon |

Route-level `loading.tsx` skeletons were tried and dropped: on fast responses they delayed content (see the RHE benchmark report).

## Screens

Desktop screens are fluid pages drawn at 1440 px with a grouped left sidebar and a top bar (search by code, item or location; date; language; notifications). Phone screens are 390 × 844.

| # | Screen | Device | User | What it shows |
| --- | --- | --- | --- | --- |
| 01 | Tableau de bord | Desktop | Manager | Five KPIs (stock, on events, in repair or cleaning, damages this month in TND, occupancy), today's dispatches and returns with progress, inspections waiting, low consumable rolls, a 12-week utilisation line chart, occupancy by zone |
| 02 | Plan de l'entrepôt | Desktop | Manager | Top-down plan with zones A–F, floor area, workshop, receiving and dispatch dock; rack tiles coloured by occupancy; zone list with racks and virtual locations |
| 03 | Vue rack | Desktop, tablet | Manager, team lead | The signature screen: drawn steel rack (3 levels × 4 slots) with floating slot cards and empty "+" slots, zoom controls, selected-slot panel with units and grade mix, zone lead contact, activity timeline, and "waiting for put-away" cards with suggested slots |
| 04 | Fiche unité | Desktop, phone | All | Photos, key facts, label preview, full movement and inspection timeline, family tree back to the parent sheet, damage history |
| 05 | Matières et chutes | Desktop | Manager | Offcut search by material, thickness, minimum size and finish; results drawn to scale, smallest first; how many pieces are covered and how many cuts remain; material stock and monthly waste |
| 06 | Détail événement | Desktop | Manager | 10-step lifecycle, client, venue, dates with buffer days, reservation lines and kits with availability per line, conflicts, progress bars, deposit |
| 07 | Inspections à valider | Desktop | Team lead | Today's inspections, changed grades first; before/after pills, damage tags, photos, estimated cost; approve, adjust or reject; one row expanded with a suggested transformation |
| 08 | Rapport d'événement | Desktop | Manager | Damages against the dispatch snapshot, missing units, consumables used, deposit decision (deducted vs refunded), documents |
| 09 | Accueil ouvrier | Phone | Worker | Greeting, offline banner, gun status, today's tasks as large cards, a huge Scan button |
| 10 | Scanner | Phone | Worker | Camera viewfinder, last scan, torch and type-the-code options |
| 10a | Scan réussi | Phone | Worker | Full-screen green flash, unit card, suggested slot, scan the slot to confirm |
| 10b | Scan refusé | Phone | Worker | Full-screen red flash, reason (provisional grade), where to take a good unit instead |
| 11 | Liste de préparation | Phone | Worker | Lines grouped by zone in route order, overall progress, next line highlighted |
| 12 | Retour et inspection | Phone | Worker | "Same as before" one-tap button, big A–F buttons, damage chips, photo required when the grade drops; works on tap |
| 13 | Assistant de découpe | Phone | Worker | Parent piece, cut plan drawn to scale, child pieces with steppers, offcut or waste, print labels |
| 14a | Accueil ouvrier (arabe) | Phone | Worker | Screen 09 in Arabic, right to left |
| 14b | Inspection (arabe) | Phone | Worker | Screen 12 in Arabic, right to left; works on tap |
| — | Système de design | Board | Developer | Tokens, condition scale, type, spacing, components, icons |

## Worker flow

&#91;embedded content: worker flow · phone screens 09–13 and the evening review\]

Picking and put-away both pass the same check: a scan is refused when the unit is the wrong type or its grade is not rentable. At return, any lowered grade stays provisional until the team lead reviews it that evening, and a broken material piece can then go to the cut wizard.

## Components

Fifteen building blocks repeat across the screens and are laid out on the design system board.

| Component | Where it appears | Notes |
| --- | --- | --- |
| Grade badge | Everywhere | Pill with letter and name, compact letter-only pill, or a dot |
| Damage tag chip | Inspection, queue, report | Off and on states; several per inspection; "burnt" is a tag, not a level |
| Status pill | Tables, headers | Green, amber, red, blue and neutral tones |
| KPI tile | Dashboard, map, queue, report | Large plain number, small badge, optional mini bars |
| Slot card | Rack view | Slot code, item, quantity / capacity, condition dot; empty slot shows "+" |
| Unit card | Scan, put-away, design board | Photo, name, code, grade, location |
| Timeline item | Unit detail, rack view | Icon by movement kind, title, time, who; grade change inline |
| Family tree node | Unit detail | Code, name, size, grade, status; current unit outlined |
| Scan result banner | Scan screens | Green success and red refusal, with sound and vibration on the phone |
| Offline banner | Worker screens | "Hors ligne — 12 scans en attente" with auto-sync note |
| Label preview | Unit detail | 50 × 25 mm: QR code, code in large type, item name |
| Buttons | Everywhere | Primary, secondary, danger, ghost; mobile primary at 64 px |
| Empty state | Queue | Icon, one line, one hint |
| Loading state | Lists | Grey skeleton rows |
| Gun scanner chip | Worker screens | Connected status, light and dark variants |

## Assumptions and open points

These choices were made while drawing and should be confirmed before build.

- **Sample data.** Names, quantities and TND amounts are invented but consistent across screens (the cracked mirror CE-MIR-000198 runs from the queue to the report to the cut wizard).
- **Pictures.** The rack is an illustration, not a photo; item photos are grey placeholders.
- **Brand colour.** Deep green is a stand-in until the Rent for Events colour is shared.
- **Arabic labels.** Drafts that need a native speaker's review, including the damage tag names.
- **Rentable grades per client type.** The event screen assumes Particulier+ may rent A to C; the blueprint still lists this as open.
- **Small items.** Drinking glasses appear as a labelled crate of 24 ("Caisse verres à vin"), following the crate proposal, which is not yet decided.
- **Damage charges.** The report lets the manager waive or set each amount; the charging policy itself is still open.
- **Not drawn yet:** Catalog list, Kits editor, Repairs and cleaning board, Exceptions, Settings, Move / put-away, Return check-in, Dispatch checkout, Issue consumable, Cycle count.
