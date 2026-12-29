# Policy map

What replaced each access rule of the old database. D1 has no row-level security, so each rule is now a check
in `lib/server`: every function there starts with `allow(c, right)`, and `c.me` is read from the database on every
request. `scripts/migrate/policy-map.test.mjs` compares this table with the policies the old migrations create
(the live schema has the same ones, see CLOUDFLARE-D1.md) and fails on a missing, changed or invented row.

Rights: **read** all five roles · **write** admin, manager, team_lead, worker · **lead** admin, manager, team_lead ·
**manage** admin, manager · **admin** admin. Every one of them also needs an active account.

Tests: **parity** `scripts/migrate/parity.mjs` does the named action in the old database and on D1 as each role, as a
suspended user and as a visitor, and compares answers and rows. **rules** is `lib/server/rules.test.mjs`.
**no path**: nothing in the app does this, and D1 is reachable only through `lib/server`, so the action does not exist.

## Policies (65)

| Table | Policy | Action | Right | Replaced by | Test |
|---|---|---|---|---|---|
| public.app_user | admin manages users | UPDATE | admin | users.ts: setUser | parity `user` |
| public.app_user | staff read | SELECT | read | queries.ts: settings | parity `every screen reads` |
| public.audit_log | admin read | SELECT | admin | none: nothing in the app does this | `no path` |
| public.client | managers insert | INSERT | manage | events.ts: createEvent | parity `createEvent` |
| public.client | managers update | UPDATE | manage | events.ts: setClientRank | parity `rank` |
| public.client | staff read | SELECT | read | queries.ts: eventPage | parity `every screen reads` |
| public.damage_record | managers insert | INSERT | manage | events.ts: decideDamage | parity `damage` |
| public.damage_record | managers update | UPDATE | manage | events.ts: decideDamage | parity `damage` |
| public.damage_record | staff read | SELECT | read | queries.ts: eventReport | parity `every screen reads` |
| public.event | managers insert | INSERT | manage | events.ts: createEvent | parity `createEvent` |
| public.event | managers update | UPDATE | manage | events.ts: closeEvent | parity `close` |
| public.event | staff read | SELECT | read | queries.ts: eventList | parity `every screen reads` |
| public.inspection | leads review | UPDATE | lead | inspections.ts: review | parity `review` |
| public.inspection | staff read | SELECT | read | queries.ts: reviewQueue | parity `every screen reads` |
| public.inspection | workers inspect | INSERT | write | inspections.ts: inspect | parity `inspect` |
| public.item_category | managers insert | INSERT | manage | catalog.ts: createCategory | parity `category` |
| public.item_category | managers update | UPDATE | manage | catalog.ts: updateCategory | parity `editCategory` |
| public.item_category | staff read | SELECT | read | queries.ts: catalogue | parity `every screen reads` |
| public.item_type | managers insert | INSERT | manage | catalog.ts: createItemTypes | parity `itemType` |
| public.item_type | managers update | UPDATE | manage | catalog.ts: updateItemType | parity `editItemType` |
| public.item_type | staff read | SELECT | read | queries.ts: catalogue | parity `every screen reads` |
| public.kit | managers insert | INSERT | manage | catalog.ts: addKit | parity `kit` |
| public.kit | managers update | UPDATE | manage | catalog.ts: archiveKit | parity `archiveKit` |
| public.kit | staff read | SELECT | read | queries.ts: kits | parity `every screen reads` |
| public.kit_line | managers delete | DELETE | manage | catalog.ts: setKitLine | parity `kitLine` |
| public.kit_line | managers insert | INSERT | manage | catalog.ts: setKitLine | parity `kitLine` |
| public.kit_line | managers update | UPDATE | manage | catalog.ts: setKitLine | parity `kitLine` |
| public.kit_line | staff read | SELECT | read | queries.ts: kits | parity `every screen reads` |
| public.label_print_job | staff read | SELECT | read | none: nothing in the app does this | `no path` |
| public.label_print_job | workers mark printed | UPDATE | write | none: nothing in the app does this | `no path` |
| public.label_print_job | workers print | INSERT | write | none: nothing in the app does this | `no path` |
| public.location | managers insert | INSERT | manage | locations.ts: addRack | parity `rack` |
| public.location | managers update | UPDATE | manage | locations.ts: setCapacity | parity `capacity` |
| public.location | staff read | SELECT | read | queries.ts: places | parity `every screen reads` |
| public.movement | staff read | SELECT | read | queries.ts: unitPage | parity `every screen reads` |
| public.movement | workers move | INSERT | write | movements.ts: move | parity `move` |
| public.provider | leads insert | INSERT | lead | service.ts: addProvider | parity `provider` |
| public.provider | leads update | UPDATE | lead | none: nothing in the app does this | `no path` |
| public.provider | staff read | SELECT | read | queries.ts: repairs | parity `every screen reads` |
| public.rank_rule | admin updates | UPDATE | admin | events.ts: setRankRule | parity `rankRule` |
| public.rank_rule | staff read | SELECT | read | queries.ts: settings | parity `every screen reads` |
| public.reservation_line | managers delete | DELETE | manage | events.ts: setLine | parity `setLine` |
| public.reservation_line | managers insert | INSERT | manage | events.ts: setLine | parity `setLine` |
| public.reservation_line | managers update | UPDATE | manage | events.ts: setLine | parity `setLine` |
| public.reservation_line | staff read | SELECT | read | queries.ts: eventPage | parity `every screen reads` |
| public.scan_exception | leads resolve | UPDATE | lead | counts.ts: resolveException | parity `resolve` |
| public.scan_exception | staff read | SELECT | read | queries.ts: exceptions | parity `every screen reads` |
| public.scan_exception | workers report | INSERT | write | counts.ts: reportException | parity `report` |
| public.service_order | leads update | UPDATE | lead | service.ts: setServiceCost | parity `cost` |
| public.service_order | staff read | SELECT | read | queries.ts: repairs | parity `every screen reads` |
| public.service_order_unit | staff read | SELECT | read | queries.ts: repairs | parity `every screen reads` |
| public.slot_count | staff read | SELECT | read | none: nothing in the app does this | `no path` |
| public.transformation | staff read | SELECT | read | queries.ts: unitPage | parity `every screen reads` |
| public.transformation | workers cut | INSERT | write | cuts.ts: cutUnit | parity `cut` |
| public.unit | managers edit | UPDATE | manage | none: nothing in the app does this | `no path` |
| public.unit | staff read | SELECT | read | queries.ts: unitByCode | parity `every screen reads` |
| public.unit | workers receive | INSERT | write | receive.ts: receive | parity `receive` |
| storage.objects | managers delete product images | DELETE | manage | none: nothing in the app does this | `no path` |
| storage.objects | managers update product images | UPDATE | manage | none: nothing in the app does this | `no path` |
| storage.objects | managers write product images | INSERT | manage | files.ts: addFile | rules `uploads` |
| storage.objects | staff read cut photos | SELECT | read | files.ts: openFile | rules `uploads` |
| storage.objects | staff read inspection photos | SELECT | read | files.ts: openFile | rules `uploads` |
| storage.objects | staff read product images | SELECT | read | files.ts: openFile | rules `uploads` |
| storage.objects | workers add cut photos | INSERT | write | files.ts: addFile | rules `uploads` |
| storage.objects | workers add inspection photos | INSERT | write | files.ts: addFile | rules `uploads` |

More rules inside a policy that are kept in the same function: a write-off needs **lead** (`move`); reservation lines
change only while the event is open (`setLine`, `reserveKit`); the author columns (`user_id`, `inspector_id`, `reported_by`,
`resolved_by`, `created_by`) are always the signed-in person, never a value from the browser.

## Column grants

The old grants stopped a browser from writing some columns. Now no browser writes a column at all: each function names
the ones it sets.

| Table | Not writable before | Now |
|---|---|---|
| unit | place, grade, status, event, code | set only by `recordMovement`, `recordInspection`, `insertUnit` and `cutUnit` |
| movement | everything after the insert; from, grade, user, server time | `recordMovement` fills them; a trigger refuses UPDATE and DELETE |
| inspection | grade before, inspector, review fields on insert | `recordInspection` and `review` fill them |
| audit_log | everything | written by `Tx` in the batch it describes; a trigger refuses UPDATE and DELETE |
| location, item_category, item_type | code, prefix, category after the insert | no function changes them |
| app_user | insert, id | `createUser` (admin) only |

## Functions that ran with raised rights

`cut_unit` → `cutUnit` (write), `count_slot` → `countSlot` (write), `suggest_slot` → `suggestSlot` (read), `add_rack` → `addRack`
(manage), `reserve_kit` → `reserveKit` (manage), `open_service_order`, `return_service_unit` → `openServiceOrder`,
`returnServiceUnit` (lead). All are parity actions.
