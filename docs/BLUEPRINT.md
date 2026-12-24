# Concorde Events — Warehouse App Blueprint

Nov 11, 2026 · @Yassine

## Overview

The app is Concorde Events' single source of truth for every physical item it owns: where it is, what condition it is in, and everything that ever happened to it. It runs as its own product with its own database, and connects to the Rent for Events website later through an API.

**Current scale:** 1,000+ item types across all tracking modes, 1 warehouse, 3–5 events per week. Workers use their own phones on mobile data, plus 2D gun scanners.

**Guiding rules**

1. Every physical thing has a label and a history. Nothing is tracked as "about 400 chairs".
2. Stock never changes by editing a number. Every change is a movement: who, when, from where, to where, why.
3. Nothing is deleted. Broken, cut, consumed or written-off items keep their record and their family tree.
4. Condition, status and location are three separate fields.
5. Worker actions work offline and sync when the signal returns.
6. French, English and Arabic (RTL) from day one. Each user picks their own language.

## Tracking modes

Every item type has one tracking mode. All modes label each physical piece individually, so every piece has its own history.

| Mode | Examples | What gets a label | Measured in | Special behaviour |
| --- | --- | --- | --- | --- |
| Unit | Chairs, tables, sofas, mirrors, chandeliers | Each piece | pieces | Standard rent → return → inspect cycle |
| Material piece | Glass sheets, wood plaques, reusable fabric, reusable paper | Each piece, with dimensions | mm, plus m² totals | Can be cut or resized into child pieces (family tree) |
| Consumable roll | One-time-use fabric and paper | Each roll | meters remaining | Length is issued to an event and never returns; cost goes to the event |
| Crate (proposed) | Drinking glasses, cutlery, small decor | Each crate, with its contents count | pieces per crate | Count checked at return; breakage logged against crate and event |

**Consumable vs reusable** is a flag on the item type, so the same material (e.g. satin fabric) can exist as a reusable tablecloth and as a one-time-use roll.

**Crates are a proposal**, not a decision yet. Putting a sticker on every drinking glass is slow and labels fall off in the dishwasher. A crate of 24 still gives a history per crate and per event. See Open questions.

## Labels, scanning and hardware

One label format works with both phone cameras and gun scanners: a QR code plus the code printed in large text.

**Code scheme**

- Items: `CE-<CATEGORY>-<NUMBER>`, e.g. `CE-CHR-000412` (chair), `CE-GLS-000087` (glass), `CE-WOD-001203` (wood). A code is never reused, even after write-off.
- Locations: `LOC-<ZONE>-R<RACK>-L<LEVEL>-S<SLOT>`, e.g. `LOC-A-R03-L2-S4`. Every slot gets a label too.
- The QR holds a link like `https://<app-domain>/i/CE-CHR-000412`. A phone camera opens the item page directly; the gun sends the same text and the app extracts the code.

**How scanning works in the app**

- Phone: in-app camera scanner (BarcodeDetector API, with ZXing as fallback).
- Gun: Bluetooth 2D scanner paired to the phone (or USB on the desk PC). It types like a keyboard, so every scan screen has a "scan mode" that catches fast keystroke bursts ending with Enter.
- Feedback on every scan: sound, vibration and a full-screen green or red flash. Workers should not need to read the screen to know if a scan worked.
- A damaged label: search by code text, reprint, and the app logs a "relabel" movement.

**Hardware to buy**

| Item | Spec | Quantity (suggested) |
| --- | --- | --- |
| Gun scanner | 2D imager (reads QR and barcodes), Bluetooth + USB, rugged | 1 per team lead + 1 for the dispatch desk |
| Label printer | Thermal transfer, 300 dpi, prints 50×25 mm and 25×15 mm | 1 |
| Labels | Synthetic (polyester or polypropylene), strong adhesive, waterproof | Enough for the initial labeling plus 20% |
| Tags | Hang tags with cable ties for fabric, rolls and items where stickers do not hold | As needed |

Labels are printed from the app in batches: new items, children after a cut, and reprints.

## Condition grading and inspection

Condition is a grade on a fixed scale plus any number of damage tags. "Burnt" is a type of damage, not a level, so it is a tag.

| Grade | Meaning | Rentable | Default next step | Colour |
| --- | --- | --- | --- | --- |
| A — Excellent | Like new | Yes, all client types | Back to shelf | Green |
| B — Good | Light signs of use | Yes, all client types | Back to shelf | Teal |
| C — Worn | Visible wear (bruised), works fine | Yes, by client-type rule | Back to shelf | Amber |
| D — Damaged | Needs repair before renting | No | Repair order | Orange |
| E — Broken | Cannot be used as is | No | Transform or write-off | Red |
| F — Unusable | No remaining value | No | Write-off / waste | Dark grey |

**Damage tags** (several per inspection): burnt, scratched, chipped, cracked, shattered, stained, torn, wobbly, dented, missing part, water damage, needs cleaning.

**Rentable grades depend on the client's rank** (Iron to Diamond), a table an admin edits in Settings: the lowest grade the rank accepts, and whether it may rent premium items. See the open questions for the current values.

**Two-step inspection**

1. **Worker inspects at return.** Scan, then pick a grade and tags. Unchanged items take one tap ("Same as before"). A photo is required when the grade drops or any damage tag is added.
2. **Team lead reviews at end of day.** A review queue lists the day's inspections, changed grades first. The team lead approves, adjusts or rejects each one.

Until approved, a lowered grade is **provisional** and the item cannot be reserved. Unchanged items are available immediately. A team lead's own inspections are approved automatically but still logged.

Every inspection is kept forever: unit, event, grade before and after, tags, photos, inspector, reviewer, times.

## Event lifecycle, kits and deposits

Every event follows the same ten steps, and each step is a scan or a decision recorded in the app.

1. **Reservation.** A manager creates it now; later the website creates it through the API. It holds the client, event, dates (out, event, return) and lines: item types with quantities, specific units, or kits.
2. **Availability check.** For each item type: units in a rentable grade, not reserved on overlapping dates. Buffer days before (prep) and after (cleaning) are set per item type.
3. **Allocation.** Quantities are held per type. Specific units are attached at picking, except unique items, which are reserved by unit from the start.
4. **Picking.** A pick list sorted by shelf route. The worker scans each unit; the app blocks a wrong type or a non-rentable grade.
5. **Dispatch.** Checkout scan at the truck. The app snapshots each unit's grade and produces a delivery note (PDF).
6. **On event.** Each unit's location is the event.
7. **Return.** Check-in scan. Missing units are listed; partial returns are allowed.
8. **Inspection.** As in the previous section.
9. **Disposition.** Back to shelf (with a suggested slot), cleaning, repair, transform or write-off.
10. **Closing.** The event report: missing units, damages with cost, consumables used, deposit result.

**Kits**

- A kit template is a named set, e.g. "Table mariage 10 pers." = 1 round table + 10 chairs + 1 tablecloth + 1 centerpiece.
- Reserving a kit reserves its components. Availability is calculated from the scarcest component.
- A kit can also be physical: pre-packed in a labeled crate, scanned once.
- Swapping a component (e.g. a different chair model) is allowed and logged.

**Deposits and damages**

- Each item type has a replacement value and a default repair cost, in TND.
- After inspection, the app compares each unit's return grade with its dispatch snapshot. Every drop creates a damage record with an estimated cost.
- The event report totals damages and missing items. The manager sets the amount actually charged (or waives it).
- The reservation stores the deposit: amount, received, deducted, refunded. Money itself is handled in the ERP later.
- A unit still missing after a set number of days becomes "missing", then is written off and charged.

## Transformations and offcuts

A transformation turns one or more pieces into new, smaller rentable pieces, so broken or cut material keeps earning instead of being thrown away.

**Three kinds of transformation**

- **Rescue cut:** a broken piece becomes smaller rentable pieces. Example: a cracked 120×80 mirror becomes two "Mirror 60×40" units.
- **Event cut:** raw material is cut to order for an event. Example: a 244×122 board becomes 12 plaques of 60×40 for a wedding.
- **Repurpose:** a piece becomes a different item type. Example: broken mirror offcuts become table centerpiece mirrors.

**The cut wizard (phone)**

1. **Piece.** Scan the parent piece (camera or gun) or type its code. Optionally photograph it: the worker drags 4 handles onto its corners and the photo is straightened onto the outline, drawn to scale.
2. **Damage.** Mark what is broken: freehand or tapped line, or a preset (broken corner, chipped edge, crack across, hole). A safety margin surrounds it (default per material on the category, editable for the cut).
3. **Cuts.** Straight guillotine cuts, as a saw makes them. A tap drops a point; a vertical and a horizontal line run from it to the edges of the current piece or the cuts already placed. Each line can be switched off, the point dragged (5 mm snap) or set to the millimetre. Blade width (kerf) per material. **Auto-plan** cuts the damage away and fills the clean parts with catalogue sizes of the same material, largest first; the worker adjusts it.
4. **Pieces.** Each rectangle becomes a child (item type and grade), a stored offcut, or waste. A rectangle that touches the damage zone is always waste. Live count, usable m² and waste m².
5. Print the new labels and put the pieces away.

The parent's status becomes "transformed"; its record stays. Each child points to its parent, so every piece has a family tree back to the original sheet or board. The plan (damage, margin, cuts, kerf, rectangles with their new codes, photo) is stored in `transformation` next to the cut movement and drawn on the unit page of the parent and of each child.

**Event-made pieces** keep a "made for" record: event type, theme, colour or finish, dimensions and a photo. A future event can search "wood plaque, at least 60×40, white" and reuse them.

**Offcut matching**

A request like "12 pieces of 5 mm glass, at least 40×50" returns the stored pieces that fit, smallest first to keep waste low. The app then shows how many new cuts are still needed.

**Consumable rolls**

To issue fabric or paper, scan the roll and enter the length. The length is logged against the event's cost, and the roll's remaining length goes down. A low-stock alert fires below a threshold set per item type.

**Material dashboard:** m² of glass by thickness, m² of wood by type, meters of fabric and paper by type and colour, and waste % per month.

## Repairs, cleaning and external locations

Repairs and cleaning are both **service orders**, done in-house or by an outside provider, so the app always knows what is away, where, and since when.

- **Service order:** units, type (repair or cleaning), reason (linked to the inspection), in-house or external, provider, sent date, expected return, estimated and actual cost, resulting grade.
- **In-house:** units move to the "Workshop" location.
- **External:** units move to that provider's location (e.g. "Provider: upholsterer X"). An alert fires when the expected return date passes.
- **Automatic routing:** item types like tablecloths and chair covers go to cleaning after every event by default.
- **Provider directory:** name, service type, phone (opens WhatsApp), address, past orders.
- **Repair history per unit:** when total repair cost passes a set % of replacement value, the app suggests write-off or transformation instead.

## Warehouse map: zones, racks, shelves

Locations form a tree: Warehouse → Zone → Rack → Level (shelf) → Slot. Every slot has a label, and every unit always sits in exactly one location.

**Example zones** (to confirm on site): A chairs · B tables · C glass and mirrors · D wood · E textiles and paper · F decor · W workshop · R receiving and inspection · X dispatch.

- **Floor areas** hold large furniture (sofas, bars) that does not go on racks. They work like a slot with a capacity.
- **Virtual locations:** Receiving, Inspection, Quarantine, Workshop, each external provider, each event, Missing, Written off.
- **Home slot:** each item type has a usual slot. After a return, the app suggests where to put each unit away.
- **Capacity:** each slot has a capacity in pieces (or volume). The app shows occupancy % per slot, rack and zone.
- **Cycle counts:** scan everything on a slot or in a zone. Differences with the expected contents are flagged for the team lead.

**Two visual views (from the design references)**

1. **Floor map:** a top-down plan of the warehouse. Zones are coloured by occupancy; click a zone to see its racks.
2. **Rack view (signature screen):** a realistic picture of a pallet rack. Each slot shows a floating card with the slot code, item type, quantity and a condition dot. Empty slots show a "+" card to assign items. Click a slot to see its units; drag an item from the inventory list onto a slot to assign it.

## Data model

The movement table is the heart of the system: append-only, never edited. Each unit's current location, grade and status are cached on the unit and updated by database triggers from movements and inspections.

| Entity | Purpose | Key fields |
| --- | --- | --- |
| item\_category | Groups item types; gives the code prefix | code\_prefix, name\_fr / name\_en / name\_ar |
| item\_type | A model of item ("Chaise Napoléon dorée") | category\_id, tracking\_mode (unit / material / roll / crate), consumable, default dimensions, unit of measure (pc / m² / m), replacement\_value\_tnd, repair\_cost\_tnd, home\_location\_id, buffer\_days\_before / after, photos, public\_ref (for website sync) |
| unit | One physical labeled thing (piece, sheet, roll or crate) | code, item\_type\_id, parent\_unit\_id, transformation\_id, length / width / thickness (mm), remaining\_length (rolls), contents\_count (crates), grade, damage\_tags\[\], status, location\_id, made\_for\_event\_id, owner (Concorde or partner), acquired\_at, cost |
| location | Any place a unit can be | code, kind (zone / rack / level / slot / floor / virtual / provider / event), parent\_id, capacity, provider\_id, event\_id |
| movement | Every change, forever | unit\_id, kind (receive, put\_away, move, pick, dispatch, return, consume, cut, service\_out, service\_in, write\_off, relabel, count\_adjust), from\_location\_id, to\_location\_id, quantity or length, event\_id, user\_id, device\_id, client\_time, server\_time, offline\_batch\_id |
| inspection | One grading of one unit | unit\_id, event\_id, grade\_before, grade\_after, damage\_tags\[\], photos\[\], inspector\_id, review\_status (provisional / approved / adjusted / rejected), reviewer\_id, reviewed\_at, note |
| damage\_record | Cost of a grade drop or a missing unit | event\_id, unit\_id, inspection\_id, estimated\_tnd, charged\_tnd, waived |
| transformation | A cut, resize or repurpose | kind, parent unit ids, child unit ids, offcut and waste area, reason, operator\_id, photos |
| client | Light copy, synced later | name, type (Particulier / Particulier+ / Professionnel), phone, external\_id |
| event | The occasion | client\_id, name, type (wedding, concert, sport, corporate…), theme, venue, out / event / return dates, status |
| reservation + reservation\_line | What is booked for an event | event\_id, status, deposit amount / received / deducted / refunded, external\_ref; lines: item\_type\_id or unit\_id or kit\_id, quantity |
| kit + kit\_component | Named sets of items | name i18n, components (item\_type\_id, quantity), physical crate unit\_id (optional) |
| pick / dispatch / return session | One scanning session | event\_id, user\_id, scanned unit ids, start and end times |
| service\_order | Repair or cleaning | kind, provider\_id, units, status, dates, estimated and actual cost |
| provider | External repairer or cleaner | name, service type, phone, address |
| app\_user | Staff account | name, role, language, phone |
| label\_print\_job | Batches of labels to print | unit or location ids, template, printed\_at |
| audit\_log | Every row change, for traceability | table, row id, before, after, user, time |

All ids are UUIDs. Human codes (`CE-…`, `LOC-…`) are separate, unique fields.

## Roles and permissions

Five roles, enforced in the database with Supabase row-level security, not only in the interface.

| Role | Main device | Can do |
| --- | --- | --- |
| Admin | Desktop | Everything, plus users, roles, settings, values and grade rules |
| Manager | Desktop | Events, reservations, kits, availability, deposits and damage charges, reports, approve write-offs |
| Team lead | Phone + desktop | All worker actions, approve or adjust inspections (end-of-day queue), approve transformations, service orders, cycle counts, resolve sync exceptions |
| Worker | Phone | Scan, pick, dispatch, return, inspect (provisional), move and put away, cut wizard, print labels |
| Viewer | Desktop | Read-only, e.g. for the accountant |

Write-offs, and transformations of items above a set value, always need a team lead or manager approval.

## Mobile, offline and languages

The app is a PWA: installed from the browser on Android phones, phone-first for workers, desktop layouts for managers.

**Offline**

- Scans, inspections and moves save to the phone first (IndexedDB), each with its own UUID and device time.
- They sync automatically when the signal returns. A banner shows "Offline — 12 scans waiting".
- Movements are append-only, so they rarely conflict. When the server rejects one (e.g. a unit already dispatched from another phone), it goes to the team lead's exception list.
- Cached on the phone: item types, the location tree, and today's pick lists and units.
- Photos are compressed on the phone (about 200 KB) and uploaded in the background.

**Languages**

- French, English and Arabic. Each user picks their language; the default is set by the admin.
- Arabic is full RTL from day one, built with logical CSS properties (start/end, not left/right).
- Item type names are stored in all three languages, with fallback to French when one is missing.
- Western digits, dates as dd/mm/yyyy, dimensions in mm, area in m², length in m, money in TND.

**Worker UX rules**

- Scan first: every worker screen starts with the scanner ready.
- Large touch targets (at least 48 px), icons and colours next to every label, one main action per screen.
- Minimal typing: grades and tags are buttons, quantities use steppers, photos replace descriptions.

## Tech stack and future sync

Same stack as the Rent for Events site, in a separate project and a separate Supabase database.

| Layer | Choice |
| --- | --- |
| Front end | Next.js (App Router) + TypeScript, Tailwind CSS, shadcn/ui |
| Back end | Supabase: Postgres, Auth, Storage (photos), row-level security, Edge Functions |
| Languages | next-intl, with RTL for Arabic |
| PWA and offline | Serwist (service worker) + Dexie (IndexedDB) with a custom sync queue |
| Scanning | BarcodeDetector API, ZXing fallback, keyboard-wedge listener for gun scanners |
| Labels | Server-generated PDF (or ZPL for Zebra-compatible printers) |
| Hosting | Vercel |

**Who owns what (prevents sync conflicts)**

- Warehouse app owns: item types, units, locations, condition, availability, event reports.
- Website / ERP owns: clients, quotes (devis), invoices, payments, public catalog and prices.

**API for the later link (v1)**

- `GET /availability?item_type&from&to` — the website checks stock before confirming a quote.
- `POST /reservations` — a confirmed quote creates the reservation in the warehouse app.
- `PATCH /reservations/{id}` — date or quantity changes, cancellations.
- `GET /events/{id}/report` — damages, missing items and consumables, for the invoice and the deposit.
- Webhooks to the website: `reservation.status_changed`, `event.closed`, `damage.recorded`, `item_type.updated`.
- Every write takes an idempotency key. Records keep an `external_ref`. All times in UTC.

Until the link exists, managers enter reservations by hand, using the same fields the API will fill later. Nothing needs redesigning when the sync arrives.

## Screens

23 screens: 10 on the phone for workers, 3 for team leads, 10 on desktop for managers and admins.

| Screen | Device | Used by | Purpose |
| --- | --- | --- | --- |
| Worker home | Phone | Worker | Today's tasks (picks, returns, put-aways), big Scan button, offline status |
| Universal scan | Phone | Worker | Scan anything: a unit shows its card and actions, a slot shows its contents |
| Pick list | Phone | Worker | Items to pick for an event, sorted by shelf route, progress bar |
| Dispatch checkout | Phone | Worker | Scan at the truck, missing-from-pick warnings, sign delivery note |
| Return check-in | Phone | Worker | Scan returns, live missing list |
| Inspection | Phone | Worker | Grade buttons, damage tag chips, photo, "Same as before" |
| Move / put-away | Phone | Worker | Scan unit then slot; suggested home slot |
| Cut wizard | Phone | Worker | Parent, children with dimensions, offcut or waste, print labels |
| Issue consumable | Phone | Worker | Scan roll, enter length, link to event |
| Cycle count | Phone | Worker | Scan a slot or zone, see differences |
| Inspection review queue | Phone + desktop | Team lead | End-of-day approve / adjust / reject, changed grades first |
| Repairs and cleaning board | Desktop | Team lead | Service orders by status, overdue alerts |
| Exceptions | Phone + desktop | Team lead | Rejected offline scans, count differences, missing units |
| Dashboard | Desktop | Manager | KPIs, today's dispatches and returns, damages this month, alerts |
| Floor map | Desktop | Manager | Top-down warehouse plan, zones coloured by occupancy |
| Rack view | Desktop + tablet | Manager, team lead | Rack picture with slot cards, drag-to-assign |
| Catalog | Desktop | Manager | Categories, item types, units list with filters |
| Unit detail | Desktop + phone | All | Photos, grade, location, full timeline, family tree, damage history |
| Materials and offcuts | Desktop | Manager | Search by material, dimensions, colour, "made for" tags |
| Events and calendar | Desktop | Manager | Events by week, reservation editor, availability checker |
| Kits | Desktop | Manager | Build and edit kit templates |
| Event report | Desktop | Manager | Damages, missing items, consumables, deposit decision, PDF |
| Settings | Desktop | Admin | Users and roles, grade rules, labels, zones, providers, languages |

## Roadmap

Six phases, about 14–20 weeks for one developer working with Claude Code. Each phase ends with a gate that must pass before the next one starts. Durations are estimates.

1. **Phase 0 — Setup (1–2 weeks).** Code scheme, zones and racks mapped on site, hardware bought, item type catalog prepared as CSV. *Gate: catalog and location tree loaded.*
2. **Phase 1 — Core inventory (3–4 weeks).** Item types, units, label printing, scanning (phone and gun), locations, movements with an offline queue, unit history, rack view. *Gate: every item in the warehouse labeled and on a slot.*
3. **Phase 2 — Events (3–4 weeks).** Events, reservations, kits, availability, pick / dispatch / return, inspection and review queue, damage records, event report. *Gate: 2 real events run end to end in the app.*
4. **Phase 3 — Materials and workshop (2–3 weeks).** Cut wizard, family tree, offcut matching, consumable rolls, repair and cleaning orders, providers.
5. **Phase 4 — Hardening and reports (2 weeks).** Full offline behaviour, exceptions list, dashboards, floor map, reports.
6. **Phase 5 — Sync with Rent for Events (2–3 weeks).** API, webhooks, product mapping, quote-to-reservation flow.

The biggest effort in Phase 1 is physical, not code: labeling thousands of pieces. Plan dedicated labeling days with the warehouse team.

## Open questions

To settle with Concorde before or during Phase 0.

- [x] **Small items:** a label on every piece (decided 2026-12-24).
- [ ] **Sub-renting:** will they borrow items from other rental companies? (The `owner` field on units already allows it.)
- [x] **Rentable grades:** decided by the client's rank, not its type (2026-12-24). Iron and Bronze: A–C; Silver: A–B; Gold: A–B and premium items; Platinum and Diamond: A and premium items. An admin edits this in Settings. The three client types stay for website prices.
- [ ] **Damage charge policy:** for now, repair cost for a drop to D, replacement value for E, F or missing; the manager can change or waive each line. Concorde still has to confirm it.
- [x] **Photos:** required when a grade drops or damage is reported (kept 2026-12-24).
- [ ] **Buffer days** before and after events, per category.
- [ ] **Initial labeling:** total number of physical pieces, who labels, and on which days.
- [ ] **Translations:** who reviews the Arabic and English names of 1,000+ item types? (Auto-translate a draft, then review.)
- [ ] **Zone layout:** confirm zones, racks and floor areas during a site visit.

## Claude Design prompt

Paste the prompt below into Claude Design. Attach your reference images and the four Dribbble links with it. "Concorde Stock" is a working name; replace it if you choose another.

**What each reference contributes**

| Reference | Take from it |
| --- | --- |
| [ShelfOps — Nickelfox](https://dribbble.com/shots/27827526-ShelfOps-Dashboard-UI-Warehouse-Storage-Inventory-Management) | The rack view: realistic warehouse rack with floating slot cards and "+" empty slots; KPI cards; zone/operator side panel; activity timeline; inventory cards with "Assign to shelf" |
| [Navexa WMS — RonDesignLab](https://dribbble.com/shots/26629064-Navexa-WMS-Warehouse-Dashboard-UX-UI-Design) | The floor map: top-down plan with rack blocks as coloured tiles; KPI numbers with mini bar sparklines; collapsible left list panel |
| [Inventory for enterprise — Stephanie de Beer](https://dribbble.com/shots/27016398-Inventory-Management-for-enterprise) | Grouped sidebar with section labels; dense tables with pill status badges and expandable rows; mobile screen with a big Scan button and lists grouped by date |
| [ERP Dashboard — Shakuro](https://dribbble.com/shots/27139303-ERP-Dashboard-for-Warehouse-Portfolio-Management) | Calm analytics: KPI row as large plain numbers with small badges, thin multi-line charts, 4-up chart cards, generous whitespace |

```text
Design a warehouse management web app called "Concorde Stock" for Concorde Events, a Tunisian company that rents furniture and decor for weddings, concerts, sports and corporate events.

PRODUCT
The app tracks every physical item individually (chairs, tables, sofas, mirrors, glass sheets, wood plaques, fabric and paper rolls), each with a QR label, a condition grade, a location (zone > rack > shelf > slot) and a full history. Items go out to events and come back; on return each one is inspected and graded. Broken glass, mirrors and wood are cut into smaller pieces that are rented again, so pieces have a parent/child family tree. Repairs and cleaning happen in-house or at outside providers.

USERS AND DEVICES
- Warehouse workers: Android phones (and Bluetooth gun scanners), often with gloves, in a noisy warehouse with weak mobile data. Their daily language is Tunisian Arabic.
- Team leads: phone + desktop. They review the day's inspections every evening.
- Managers/admin: desktop. Events, reservations, kits, reports.

VISUAL DIRECTION (use the attached Dribbble references)
- Light, clean, premium operations UI. Soft grey app background (#F4F5F2-ish), white cards, 12-16 px radius, subtle borders, very light shadows, generous whitespace.
- Primary colour: deep green (around #1F5C45) for main actions and active navigation, as in ShelfOps. If a Rent for Events design system is provided, use its primary colour instead.
- Condition grade colour scale, used everywhere as dots, pills and badges: A Excellent = green, B Good = teal, C Worn = amber, D Damaged = orange, E Broken = red, F Unusable = dark grey. Always show the letter too, never colour alone.
- Typography: Inter for Latin, IBM Plex Sans Arabic for Arabic. Large plain KPI numbers (Shakuro style), small muted labels.
- Icons: one consistent outline icon set (Lucide style).
- Desktop layout: grouped left sidebar with section labels (Overview, Warehouse, Events, Materials, Workshop, Reports, Settings), top bar with global search ("Search code, item, location"), date, notifications, user.

SIGNATURE SCREEN: RACK VIEW (most important, inspired by ShelfOps)
- A large realistic image of a steel pallet rack inside a warehouse (orange beams, blue uprights), 3 levels x 4 slots.
- Each occupied slot has a floating white card: slot code (A-R03-L2-S4), item name ("Chaise Napoleon doree"), quantity, and a condition dot. Empty slots show a translucent card with a "+".
- Zoom/fit controls on the left; a right panel with the selected slot's units, the zone's team lead and a recent activity timeline.
- Below: "Items waiting for put-away" cards (photo, code, type, grade pill, quantity, "Assign to slot" button). Dragging a card onto a slot assigns it.

SECOND VISUAL: FLOOR MAP (inspired by Navexa)
- Top-down plan of one warehouse: zones A-F, workshop, receiving/inspection, dispatch dock. Rack blocks drawn as tiles coloured by occupancy. Clicking a zone opens its racks.

DESKTOP SCREENS (1440 px)
1. Dashboard: KPI row (units in stock, out on events, in repair/cleaning, damages this month in TND, occupancy %), today's dispatches and returns, inspections waiting for review, low consumable rolls, a utilisation line chart.
2. Floor map.
3. Rack view.
4. Unit detail: photo gallery, code, QR label preview, grade, location, a vertical timeline of every movement and inspection, a family tree (parent sheet > cut children), damage history.
5. Materials and offcuts: search by material, thickness, min length x width, colour; results as cards with dimensions drawn to scale.
6. Event detail: client, venue, dates, reservation lines and kits, availability status per line, pick/dispatch/return progress bars.
7. Inspection review queue (team lead): table of today's inspections, changed grades first, before/after grade pills, photo thumbnails, approve / adjust / reject actions.
8. Event report: damages and missing items with cost in TND, consumables used, deposit received / deducted / refunded.

MOBILE SCREENS (390 px, worker)
9. Worker home: greeting, offline/sync status, today's tasks as large cards (Pick, Return, Put away), a huge "Scan" button.
10. Scan: camera viewfinder; result states: success (full green flash + unit card), error (red flash + reason), plus "gun scanner connected" indicator.
11. Pick list: items grouped by zone in route order, progress bar, scanned/remaining counts.
12. Return + inspection: big A-F grade buttons, damage tag chips (burnt, scratched, chipped, cracked, stained, torn, wobbly, missing part), "Same as before" one-tap button, required photo when the grade drops.
13. Cut wizard: parent piece, add children with dimensions, leftover as offcut or waste, print labels.
14. Arabic RTL versions of screens 9 and 12, fully mirrored.

COMPONENTS TO DEFINE
Slot card, unit card, grade badge, damage tag chip, KPI tile, timeline item, family tree node, scan result banner, offline banner ("Hors ligne - 12 scans en attente"), label preview (QR + code + item name), status pills, empty and loading states.

CONTENT
Use realistic French content: "Mariage Ben Salah - Hammamet - 14/12/2026", "Chaise Napoleon doree", "Table ronde 180 cm", "Miroir biseaute 120x80", "Plaque bois chene 60x40", "Nappe satin ivoire", codes like CE-CHR-000412, prices in TND. Western digits, dates dd/mm/yyyy.

RULES
- Worker screens: touch targets at least 48 px, one main action per screen, scan-first, minimal typing.
- Every screen must work in French, English and Arabic (RTL).
- Produce a small design system (colours, type scale, spacing, components) along with the screens, ready to hand to Claude Code.
```

## Claude Code handoff

Once the design is approved in Claude Design, hand it to Claude Code with this blueprint, and build phase by phase.

1. Export this doc as Markdown and save it in the repo as `docs/BLUEPRINT.md`.
2. Hand the approved design from Claude Design to Claude Code (design system + screens).
3. Create a `CLAUDE.md` at the repo root with the rules below, so every session follows them.
4. Start with Phase 0 and Phase 1 only. Review and test each phase before starting the next.

**Suggested repo structure**

```text
concorde-stock/
  app/[locale]/(worker)/      phone screens: home, scan, pick, dispatch, return, inspect, cut
  app/[locale]/(manage)/      desktop screens: dashboard, map, racks, catalog, events, reports, settings
  app/api/v1/                 future public API for Rent for Events
  components/ui/              design system components from Claude Design
  components/warehouse/       rack view, floor map, slot card, unit card, family tree
  lib/scan/                   camera scanner + gun keyboard-wedge listener
  lib/offline/                Dexie store + sync queue
  lib/i18n/                   fr, en, ar messages
  supabase/migrations/        SQL schema, triggers, RLS policies
  docs/BLUEPRINT.md
  CLAUDE.md
```

**Rules for CLAUDE.md**

- TypeScript strict. No hardcoded user-facing text: every string goes through i18n (fr, en, ar).
- RTL-safe CSS only: logical properties (`ms-`, `me-`, `start`, `end`), never left/right.
- Every schema change is a Supabase migration. Every table has RLS policies per role.
- The `movement` table is append-only: no UPDATE or DELETE, enforced in the database.
- Unit state (location, grade, status) changes only through movements and inspections, via triggers.
- Every worker action must work offline and carry a client UUID for idempotent sync.
- Codes (`CE-…`, `LOC-…`) are generated by the database and never reused.
- Tests required for: availability calculation, sync conflict handling, transformation lineage.

**First prompt for Claude Code**

```text
Read docs/BLUEPRINT.md and CLAUDE.md. We are building Phase 0 and Phase 1 only.
1. Set up Next.js (App Router, TypeScript), Tailwind, shadcn/ui, next-intl with fr/en/ar and RTL, and the PWA shell.
2. Apply the design system from the Claude Design handoff.
3. Write Supabase migrations for: item_category, item_type, unit, location, movement, inspection, app_user, label_print_job, audit_log, with RLS for the five roles and triggers that update unit state from movements.
4. Build: catalog CSV import, location tree editor, label printing (QR + code), universal scan screen (camera + gun), move/put-away, unit detail with timeline, and the rack view.
5. Add the offline queue for scans and moves.
Propose the plan first and wait for my approval before writing code.
```
