// The same actions in the old database and in lib/server: same answers, same rows, same rights.
// Each step names what the old functions, triggers and policies answered: a value, or the message key of the refusal.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { archiveKit, addKit, createCategory, createItemTypes, setKitLine, updateCategory, updateItemType } from "../../lib/server/catalog.ts";
import { countSlot, reportException, resolveException } from "../../lib/server/counts.ts";
import { cutUnit } from "../../lib/server/cuts.ts";
import { Refusal, isConstraint } from "../../lib/server/db.ts";
import { closeEvent, createEvent, decideDamage, reserveKit, setClientRank, setLine, setRankRule } from "../../lib/server/events.ts";
import { inspect, review } from "../../lib/server/inspections.ts";
import { addRack, setCapacity } from "../../lib/server/locations.ts";
import { move, suggestSlot } from "../../lib/server/movements.ts";
import { receive } from "../../lib/server/receive.ts";
import { addProvider, openServiceOrder, returnServiceUnit, setServiceCost } from "../../lib/server/service.ts";
import { dry } from "../../lib/server/testing.mjs";
import { setUser } from "../../lib/server/users.ts";
import { toUnits } from "../../lib/server/units.ts";
import { readsAgree } from "./reads.mjs";
import { USERS, id, world } from "./world.mjs";

const unit = (code) => `(select id from public.unit where code = '${code}')`;
const place = (code) => `(select id from public.location where code = '${code}')`;
const type = (name) => `(select id from public.item_type where name_fr = '${name}')`;
const event = (code) => (code ? `(select id from public.event where code = '${code}')` : "null");
const kit = (name) => `(select id from public.kit where name_fr = '${name}')`;
/** An UPDATE or DELETE that row-level security silently turned into nothing: the old app answered "forbidden". */
const hit = (rows) => (rows.length ? undefined : { refused: "forbidden" });
/** The old app said "ok" and wrote nothing, even to someone without the right; the new code refuses them. */
const NOTHING = "nothing";
const YEAR = new Date().getUTCFullYear();
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString().replace("Z", "000Z");
const DIM = { tnd: 3, m: 2 };

/** op → [old app, new code]. `n(table, column, value)` looks an id up in D1. */
const OPS = {
  move: [
    async (q, a) => {
      await q(`insert into public.movement (id, unit_id, kind, to_location_id, event_id, client_time, device_id, quantity, note)
        values ($1, ${unit(a.unit)}, $2, ${a.to ? place(a.to) : "null"}, ${event(a.event)}, $3, $4, $5, $6)`, a.id, a.kind, a.at ?? null, a.source ?? null, a.metres ?? null, a.note ?? null);
      if (["write_off", "count_adjust"].includes(a.kind)) await q("update public.scan_exception set resolved_at = now(), resolved_by = auth.uid() where unit_code = $1 and reason = 'countMissing' and resolved_at is null", a.unit);
    },
    (c, a) => move(c, { id: a.id, unit: a.unit, kind: a.kind, to: a.to ?? null, event: a.event, client_time: a.at, device_id: a.source, quantity_milli: a.metres && toUnits(a.metres, 3), note: a.note }),
  ],
  inspect: [
    async (q, a) => void (await q(`insert into public.inspection (id, unit_id, grade_after, damage_tags, photos, note, client_time)
      values ($1, ${unit(a.unit)}, $2, (select coalesce(array_agg(x::public.damage_tag), '{}') from jsonb_array_elements_text($3::jsonb) x), $4, $5, $6)`, a.id, a.grade, a.tags ?? [], a.photos ?? [], a.note ?? null, a.at ?? null)),
    (c, a) => inspect(c, a.unit, { id: a.id, grade_after: a.grade, damage_tags: a.tags, photos: a.photos, note: a.note, client_time: a.at }),
  ],
  review: [
    async (q, a) => hit(await q("update public.inspection set review_status = $2, grade_reviewed = $3 where id = $1 returning id", a.id, a.status, a.grade ?? null)),
    (c, a) => review(c, a.id, a.status, a.grade),
  ],
  receive: [
    async (q, a) => (await q(`insert into public.unit (item_type_id, location_id, grade) select ${type(a.type)}, ${place("LOC-RECEPTION")}, $1 from generate_series(1, $2) returning code`, a.grade, a.n)).map((r) => r.code).sort(),
    async (c, a, n) => receive(c, await n("item_type", "name_fr", a.type), a.n, a.grade),
  ],
  cut: [
    async (q, a) => (await q(`select public.cut_unit($1, ${unit(a.unit)}, '[]', $2) as code`, a.id, JSON.stringify(a.oldPlan))).map((r) => r.code),
    (c, a) => cutUnit(c, a.id, a.unit, a.newPlan),
  ],
  createEvent: [
    async (q, a) => {
      let [client] = await q("select id from public.client where name = $1 limit 1", a.client);
      if (!client) [client] = await q("insert into public.client (name, type, rank, phone) values ($1, 'particulier', $2, null) returning id", a.client, a.rank);
      return (await q("insert into public.event (client_id, name, kind, out_date, event_date, return_date, deposit_tnd) values ($1, $2, 'wedding', $3, $4, $5, $6) returning code", client.id, a.name, ...a.dates, a.deposit))[0].code;
    },
    (c, a) => createEvent(c, { client: { name: a.client, type: "particulier", rank: a.rank, phone: null }, name: a.name, kind: "wedding", venue: null, city: null, out_date: a.dates[0], event_date: a.dates[1], return_date: a.dates[2], deposit_millimes: toUnits(a.deposit, 3), deposit_received_at: null }),
  ],
  setLine: [
    async (q, a) => {
      const [line] = await q(`select id from public.reservation_line where event_id = ${event(a.event)} and item_type_id = ${type(a.type)}`);
      if (!line && !a.n) return NOTHING;
      if (!line) return void (await q(`insert into public.reservation_line (event_id, item_type_id, quantity) values (${event(a.event)}, ${type(a.type)}, $1)`, a.n));
      return hit(a.n ? await q("update public.reservation_line set quantity = $2 where id = $1 returning id", line.id, a.n) : await q("delete from public.reservation_line where id = $1 returning id", line.id));
    },
    async (c, a, n) => setLine(c, await n("event", "code", a.event), await n("item_type", "name_fr", a.type), a.n),
  ],
  rank: [
    async (q, a) => hit(await q("update public.client set rank = $2 where name = $1 returning id", a.client, a.rank)),
    async (c, a, n) => setClientRank(c, await n("client", "name", a.client), a.rank),
  ],
  rankRule: [
    async (q, a) => hit(await q("update public.rank_rule set max_grade = $2, premium = $3 where rank = $1 returning rank", a.rank, a.grade, a.premium)),
    (c, a) => setRankRule(c, a.rank, a.grade, a.premium),
  ],
  damage: [
    async (q, a) => {
      const [known] = await q(`select id from public.damage_record where event_id = ${event(a.event)} and unit_id = ${unit(a.unit)}`);
      if (!known) return void (await q(`insert into public.damage_record (event_id, unit_id, charged_tnd, waived) values (${event(a.event)}, ${unit(a.unit)}, $1, $2)`, a.tnd, a.tnd === null));
      return hit(await q("update public.damage_record set charged_tnd = $2, waived = $3, decided_by = auth.uid(), decided_at = now() where id = $1 returning id", known.id, a.tnd, a.tnd === null));
    },
    async (c, a, n) => decideDamage(c, await n("event", "code", a.event), await n("unit", "code", a.unit), a.tnd === null ? null : toUnits(a.tnd, DIM.tnd)),
  ],
  close: [
    async (q, a) => hit(await q(`update public.event set status = 'closed', deposit_deducted_tnd = $1 where id = ${event(a.event)} returning id`, a.tnd)),
    async (c, a, n) => closeEvent(c, await n("event", "code", a.event), toUnits(a.tnd, 3)),
  ],
  count: [
    async (q, a) => (await q("select public.count_slot($1, $2, $3) as r", a.id, a.slot, a.codes))[0].r,
    (c, a) => countSlot(c, a.id, a.slot, a.codes),
  ],
  report: [
    async (q, a) => void (await q("insert into public.scan_exception (id, kind, unit_code, detail, reason, happened_at) values ($1, 'sync', $2, $3, 'full', $4)", a.id, a.unit, { action: "put_away" }, a.at)),
    (c, a) => reportException(c, { id: a.id, unit_code: a.unit, detail: { action: "put_away" }, reason: "full", happened_at: a.at }),
  ],
  resolve: [
    async (q, a) => hit(await q("update public.scan_exception set resolved_at = now(), resolved_by = auth.uid() where id = $1 returning id", a.id)),
    (c, a) => resolveException(c, a.id),
  ],
  provider: [
    async (q, a) => void (await q("insert into public.provider (name, service) values ($1, 'both')", a.name)),
    (c, a) => addProvider(c, { name: a.name, service: "both", phone: null, address: null }),
  ],
  order: [
    async (q, a) => void (await q("select public.open_service_order($1, 'repair', $2, (select id from public.provider where name = $3), $4, $5, 'why')", a.id, a.units, a.provider ?? null, a.expected ?? null, a.tnd ?? null)),
    async (c, a, n) => openServiceOrder(c, { id: a.id, kind: "repair", provider_id: a.provider ? await n("provider", "name", a.provider) : null, expected_return: a.expected ?? null, estimated_cost_millimes: a.tnd ? toUnits(a.tnd, 3) : null, reason: "why", units: a.units }),
  ],
  back: [
    async (q, a) => void (await q(`select public.return_service_unit($1, ${unit(a.unit)}, $2)`, a.order, a.grade)),
    async (c, a, n) => returnServiceUnit(c, a.order, await n("unit", "code", a.unit), a.grade),
  ],
  cost: [
    async (q, a) => hit(await q("update public.service_order set actual_cost_tnd = $2 where id = $1 returning id", a.order, a.tnd)),
    (c, a) => setServiceCost(c, a.order, toUnits(a.tnd, 3)),
  ],
  kit: [
    async (q, a) => void (await q("insert into public.kit (name_fr, name_ar) values ($1, null)", a.name)),
    (c, a) => addKit(c, a.name, null),
  ],
  kitLine: [
    async (q, a) => {
      const [line] = await q(`select id from public.kit_line where kit_id = ${kit(a.kit)} and item_type_id = ${type(a.type)}`);
      if (!line && !a.n) return NOTHING;
      if (!line) return void (await q(`insert into public.kit_line (kit_id, item_type_id, quantity) values (${kit(a.kit)}, ${type(a.type)}, $1)`, a.n));
      return hit(a.n ? await q("update public.kit_line set quantity = $2 where id = $1 returning id", line.id, a.n) : await q("delete from public.kit_line where id = $1 returning id", line.id));
    },
    async (c, a, n) => setKitLine(c, await n("kit", "name_fr", a.kit), await n("item_type", "name_fr", a.type), a.n),
  ],
  archiveKit: [
    async (q, a) => hit(await q(`update public.kit set archived = true where id = ${kit(a.kit)} returning id`)),
    async (c, a, n) => archiveKit(c, await n("kit", "name_fr", a.kit)),
  ],
  reserveKit: [
    async (q, a) => void (await q(`select public.reserve_kit(${event(a.event)}, ${kit(a.kit)}, $1)`, a.n)),
    async (c, a, n) => reserveKit(c, await n("event", "code", a.event), await n("kit", "name_fr", a.kit), a.n),
  ],
  rack: [
    async (q, a) => (await q(`select public.add_rack(${place(a.zone)}, $1, $2, $3) as code`, ...a.size))[0].code,
    async (c, a, n) => addRack(c, await n("location", "code", a.zone), ...a.size),
  ],
  capacity: [
    async (q, a) => hit(await q("update public.location set capacity = $2 where code = $1 returning id", a.place, a.n)),
    async (c, a, n) => setCapacity(c, await n("location", "code", a.place), a.n),
  ],
  category: [
    async (q, a) => {
      const [r] = await q("insert into public.item_category (code_prefix, name_fr) values ($1, $2) returning id", a.prefix, a.name);
      await q("update public.item_category set cut_margin_mm = $2, kerf_mm = $3 where id = $1", r.id, a.margin, a.kerf);
    },
    async (c, a) => void (await createCategory(c, a.prefix, { name_fr: a.name, name_ar: null, name_en: null, cut_margin_mm: a.margin, kerf_tenth_mm: toUnits(a.kerf, 1) })),
  ],
  editCategory: [
    async (q, a) => hit(await q("update public.item_category set name_fr = $2, name_ar = null, name_en = null, cut_margin_mm = $3, kerf_mm = $4 where code_prefix = $1 returning id", a.prefix, a.name, a.margin, a.kerf)),
    async (c, a, n) => updateCategory(c, await n("item_category", "code_prefix", a.prefix), { name_fr: a.name, name_ar: null, name_en: null, cut_margin_mm: a.margin, kerf_tenth_mm: toUnits(a.kerf, 1) }),
  ],
  itemType: [
    async (q, a) => void (await q(`insert into public.item_type (category_id, name_fr, tracking_mode, uom, replacement_value_tnd, repair_cost_tnd, public_ref, buffer_days_before, buffer_days_after)
      select (select id from public.item_category where code_prefix = 'CHR'), x, 'unit', 'pc', $2, 1.5, $3, 1, 2 from unnest($1::text[]) x`, a.names, a.tnd, a.ref ?? null)),
    async (c, a, n) => {
      const category_id = await n("item_category", "code_prefix", "CHR");
      await createItemTypes(c, a.names.map((name_fr) => ({ ...FIELDS, category_id, name_fr, replacement_value_millimes: toUnits(a.tnd, 3), public_ref: a.ref ?? null })));
    },
  ],
  editItemType: [
    async (q, a) => hit(await q("update public.item_type set premium = true, replacement_value_tnd = $2, public_ref = $3 where name_fr = $1 returning id", a.name, a.tnd, a.ref)),
    async (c, a, n) => {
      const row = await c.db.prepare("select * from item_type where name_fr = ?").bind(a.name).first();
      await updateItemType(c, await n("item_type", "name_fr", a.name), { ...Object.fromEntries(Object.keys(FIELDS).map((k) => [k, k === "consumable" ? row[k] === 1 : row[k]])), name_fr: a.name, premium: true, replacement_value_millimes: toUnits(a.tnd, 3), public_ref: a.ref });
    },
  ],
  user: [
    async (q, a) => hit(await q("update public.app_user set role = $2, active = $3 where id = $1 returning id", a.id, a.role, a.active)),
    (c, a) => setUser(c, a.id, a.role, a.active),
  ],
};
const FIELDS = {
  name_ar: null, name_en: null, tracking_mode: "unit", consumable: false, premium: false, uom: "pc", length_mm: null, width_mm: null, thickness_mm: null,
  replacement_value_millimes: 0, repair_cost_millimes: 1500, home_location_id: null, buffer_days_before: 1, buffer_days_after: 2, low_stock_threshold_milli: null, public_ref: null, name_fr: "",
};

const S = (n) => `LOC-A-R01-L1-S${n}`;
const C = (n) => `CE-CHR-${String(n).padStart(6, "0")}`;
const E1 = `EVT-${YEAR}-001`;
const E2 = `EVT-${YEAR}-002`;
const E3 = `EVT-${YEAR}-003`;
const DATES = ["2027-01-10", "2027-01-11", "2027-01-12"];
let serial = 100;
const next = () => id(serial++);
const put = (n, slot, more) => ({ id: next(), unit: C(n), kind: "put_away", to: S(slot), ...more });
const scan = (kind, code, to, more) => ({ id: next(), unit: code, kind, to, ...more });
const pick = (n, ev, more) => scan("pick", C(n), "LOC-DISPATCH", { event: ev, ...more });
const first = put(1, 1, { at: ago(30), source: "gun" });
const drop = { id: next(), unit: C(3), grade: "D", tags: ["scratched", "wobbly"], photos: [`${C(3)}/a.jpg`], note: "leg" };
const drop2 = { id: next(), unit: C(6), grade: "E", tags: ["cracked"], photos: [`${C(6)}/a.jpg`] };
const drop3 = { id: next(), unit: C(2), grade: "C", photos: [`${C(2)}/a.jpg`] };
const [order1, order2] = [next(), next()];
const count1 = next();
const late = next();

/** Cut plans; $small is the item type of the pieces. */
const rect = (x, y, l, w, use, more) => ({ x, y, l, w, use, damaged: false, path: "", ...more });
const plan = (rects, more) => ({ v: 1, sheet: { l: 2400, w: 1600 }, kerf: 3, margin: 10, damage: [], marks: [], photo: null, rects, ...more });
const small = (x, y, more) => rect(x, y, 600, 400, "child", { item_type_id: "$small", grade: "A", ...more });
const cut = (p, code = "CE-MIR-000001") => ({ id: next(), unit: code, plan: p });
const crack = { preset: "crack", type: "line", points: [[0, 800], [500, 0]] };
const goodCut = cut(plan([small(700, 0), small(700, 400), rect(1303.5, 0, 1096.5, 1600, "offcut"), rect(0, 0, 690, 1600, "waste", { damaged: true })], { damage: [crack], photo: "CE-MIR-000001/x.jpg" }));

// [role, op, arguments, expected]: undefined = accepted, text = message key of the refusal.
const STEPS = [
  // ---- movements
  ["worker", "move", first],
  ["worker", "move", first, "duplicate"],
  ["worker", "move", put(1, 2, { at: ago(45) }), "stale"],
  ["worker", "move", put(2, 1)],
  ["worker", "move", put(3, 1)],
  ["worker", "move", put(4, 1), "full"],
  ["worker", "move", put(5, 2), "notRentable"],
  ["worker", "move", scan("move", C(5), "LOC-A"), "container"],
  ["worker", "move", scan("move", C(5), "LOC-A-R01-L1"), "container"],
  ["worker", "move", scan("move", C(5), "LOC-WORKSHOP")],
  ["worker", "move", put(3, 1)], // where it already is, although the slot is full
  ["worker", "move", put(4, 2)],
  ["worker", "move", scan("count_adjust", C(4), "LOC-MISSING"), "forbidden"],
  ["team_lead", "move", scan("move", C(4), "LOC-MISSING"), "forbidden"],
  ["worker", "move", scan("dispatch", C(1), "LOC-EVENTS"), "notPicked"],
  ["worker", "move", scan("return", C(1), "LOC-INSPECTION"), "notOnEvent"],
  // ---- rolls
  ["worker", "move", scan("consume", "CE-TXT-000001", null, { metres: 3.255 })], // 10.00 - 3.255 = 6.745 → 6.75
  ["worker", "move", scan("consume", "CE-TXT-000001", null, { metres: 6.76 }), "tooLong"],
  ["worker", "move", scan("consume", "CE-TXT-000001", null, { metres: 0.01 })],
  // ---- events and reservations
  ["manager", "createEvent", { client: "Iron client", rank: "iron", name: "Wedding", dates: DATES, deposit: 500.125 }],
  ["manager", "createEvent", { client: "Gold client", rank: "gold", name: "Gala", dates: DATES, deposit: 0 }],
  ["manager", "createEvent", { client: "Gold client", rank: "iron", name: "Backwards", dates: ["2027-01-12", "2027-01-11", "2027-01-10"], deposit: 0 }, "failed"],
  ["manager", "setLine", { event: E1, type: "chair", n: 3 }],
  ["manager", "setLine", { event: E1, type: "throne", n: 1 }, "rankPremium"],
  ["manager", "setLine", { event: E2, type: "throne", n: 1 }],
  ["manager", "setLine", { event: E1, type: "chair", n: 2 }],
  ["manager", "setLine", { event: E1, type: "roll", n: 5 }],
  ["manager", "setLine", { event: E1, type: "roll", n: 0 }],
  ["manager", "setLine", { event: E1, type: "roll", n: 0 }],
  ["worker", "move", scan("consume", "CE-TXT-000001", null, { metres: 1, event: E1 })],
  // ---- picking
  ["worker", "move", pick(1, E1)],
  ["worker", "move", pick(1, E1), "notAvailable"],
  ["worker", "move", scan("pick", "CE-CHR-000007", "LOC-DISPATCH", { event: E1 }), "rankPremium"],
  ["worker", "move", scan("pick", "CE-MIR-000002", "LOC-DISPATCH", { event: E1 }), "wrongType"],
  ["worker", "move", pick(5, E1), "rankGrade"],
  ["manager", "setLine", { event: E2, type: "chair", n: 5 }],
  ["worker", "move", pick(4, E2), "rankGrade"], // gold takes A and B
  ["worker", "move", pick(2, E1)],
  ["worker", "move", pick(3, E1), "lineComplete"],
  ["worker", "move", put(6, 3)],
  ["worker", "move", pick(6, E2)],
  ["worker", "move", scan("count_adjust", C(6), S(2)), "notAvailable"],
  ["worker", "move", scan("dispatch", C(1), "LOC-EVENTS")],
  ["worker", "move", scan("dispatch", C(2), "LOC-EVENTS")],
  ["worker", "move", pick(3, E1), "eventClosed"],
  ["manager", "setLine", { event: E1, type: "chair", n: 9 }, "forbidden"], // the event has left
  ["manager", "setLine", { event: E1, type: "chair", n: 0 }, "forbidden"],
  ["worker", "move", scan("dispatch", C(6), "LOC-EVENTS")],
  ["team_lead", "move", scan("count_adjust", C(6), "LOC-MISSING")],
  ["worker", "move", scan("return", C(6), "LOC-INSPECTION")], // a missing unit comes back
  ["worker", "move", scan("return", C(1), "LOC-INSPECTION")],
  ["worker", "move", scan("return", C(2), "LOC-INSPECTION")],
  // ---- inspections and review
  ["worker", "inspect", { id: next(), unit: C(1), grade: "A" }],
  ["worker", "inspect", { id: next(), unit: C(2), grade: "C" }, "needPhoto"],
  ["worker", "inspect", drop3],
  ["worker", "inspect", drop3, "duplicate"],
  ["worker", "inspect", { ...drop3, id: next(), at: ago(20) }, "stale"],
  ["worker", "inspect", drop2],
  ["worker", "inspect", drop],
  ["worker", "move", put(2, 2), "notRentable"],
  ["worker", "inspect", { id: next(), unit: C(4), grade: "G" }, "failed"],
  ["team_lead", "review", { id: drop2.id, status: "adjusted", grade: "C" }],
  ["team_lead", "review", { id: drop2.id, status: "approved" }, "failed"],
  ["team_lead", "review", { id: drop3.id, status: "rejected" }],
  ["manager", "inspect", { id: next(), unit: C(3), grade: "D", tags: ["wobbly"], photos: [`${C(3)}/b.jpg`] }], // a lead's own: approved at once
  ["team_lead", "review", { id: drop.id, status: "rejected" }], // no longer the latest: the grade stays
  ["worker", "move", put(1, 1)],
  ["worker", "move", put(2, 1)],
  // ---- damage and closing
  ["manager", "damage", { event: E2, unit: C(6), tnd: 45.5 }],
  ["manager", "damage", { event: E2, unit: C(6), tnd: null }],
  ["manager", "close", { event: E2, tnd: 12.345 }],
  // ---- cuts
  ["worker", "cut", cut(plan([small(0, 0)]), C(1)), "notMaterial"],
  ["worker", "cut", cut(plan([small(0, 0)], { sheet: { l: 2000, w: 1600 } })), "badPlan"],
  ["worker", "cut", cut(plan([small(0, 0), small(599, 0)])), "badPlan"], // overlap
  ["worker", "cut", cut(plan([small(1801, 0)])), "badPlan"], // over the edge
  ["worker", "cut", cut(plan([small(-1, 0)])), "badPlan"],
  ["worker", "cut", cut(plan([small(0, 0)], { damage: [crack] })), "badPlan"],
  ["worker", "cut", cut(plan([small(510, 0)], { damage: [crack] })), "badPlan"], // exactly the margin away
  ["worker", "cut", cut(plan([small(0, 0)], { damage: [{ type: "circle", c: [700, 200], r: 95 }] })), "badPlan"],
  ["worker", "cut", cut(plan([small(100, 100)], { damage: [{ type: "polygon", points: [[0, 0], [2400, 0], [2400, 1600], [0, 1600]] }] })), "badPlan"], // inside
  ["worker", "cut", cut(plan([small(0, 0)], { damage: [{ type: "line", points: ["x"] }] })), "badPlan"],
  ["worker", "cut", cut(plan([small(0, 0, { damaged: true })])), "badPlan"],
  ["worker", "cut", cut(plan([small(0, 0, { item_type_id: "$chair" })])), "badPlan"],
  ["worker", "cut", cut(plan([rect(0, 0, 2400, 1600, "waste")])), "badPlan"], // nothing kept
  ["worker", "cut", cut(plan([])), "badPlan"],
  ["worker", "cut", cut(plan(Array.from({ length: 51 }, (_, i) => rect((i % 20) * 100, Math.floor(i / 20) * 100, 100, 100, "offcut")))), "badPlan"],
  ["worker", "cut", cut({ ...plan([small(0, 0)]), v: 2 }), "badPlan"],
  ["worker", "cut", cut(plan([rect(0, 0, 0.5, 400, "offcut")])), "badPlan"],
  ["worker", "cut", goodCut],
  ["worker", "cut", cut(plan([small(0, 0)])), "notAvailable"], // cut twice
  ["worker", "move", scan("move", "CE-MIR-000001", "LOC-WORKSHOP"), "gone"],
  ["team_lead", "cut", cut(plan(Array.from({ length: 50 }, (_, i) => rect((i % 10) * 200, Math.floor(i / 10) * 200, 200, 200, "offcut", { grade: "C" }))), "CE-MIR-000002")],
  // ---- counts and exceptions
  ["worker", "count", { id: count1, slot: S(1), codes: [C(1), C(4), C(5), "CE-CHR-999999", "CE-MIR-000001"] }],
  ["worker", "count", { id: count1, slot: S(1), codes: [] }],
  ["worker", "count", { id: next(), slot: "LOC-A", codes: [] }, "unknownSlot"],
  ["worker", "count", { id: next(), slot: S(2), codes: [C(2)] }], // found again
  ["worker", "count", { id: next(), slot: S(1), codes: [] }],
  ["worker", "report", { id: late, unit: C(4), at: ago(90) }],
  ["team_lead", "resolve", { id: late }],
  ["team_lead", "move", scan("write_off", C(5), "LOC-WRITTENOFF", { note: "broken" })],
  ["team_lead", "move", scan("write_off", C(5), "LOC-WRITTENOFF"), "gone"],
  // ---- repairs
  ["team_lead", "provider", { name: "Carpenter" }],
  ["team_lead", "provider", { name: "Cleaner" }],
  ["team_lead", "order", { id: order1, units: [C(3), C(4)], provider: "Carpenter", expected: "2027-02-01", tnd: 80.5 }],
  ["team_lead", "order", { id: order1, units: [C(3), C(4)], provider: "Carpenter" }, "duplicate"],
  ["team_lead", "order", { id: next(), units: [C(2), "CE-CHR-999999"] }, "unknownUnit"],
  ["team_lead", "order", { id: next(), units: [C(2), C(3)] }, "inService"], // nothing is sent
  ["worker", "move", put(3, 2), "inService"],
  ["team_lead", "back", { order: order1, unit: C(3), grade: "B" }],
  ["team_lead", "back", { order: order1, unit: C(3), grade: "A" }], // sent twice: nothing
  ["team_lead", "back", { order: order1, unit: C(4), grade: "F" }, "needPhoto"],
  ["team_lead", "back", { order: order1, unit: C(4), grade: "C" }],
  ["team_lead", "cost", { order: order1, tnd: 77.777 }],
  ["team_lead", "order", { id: order2, units: [C(2)] }],
  ["worker", "move", put(3, 2)],
  // ---- kits, racks, catalogue, staff
  ["manager", "kit", { name: "Table for ten" }],
  ["manager", "kitLine", { kit: "Table for ten", type: "chair", n: 10 }],
  ["manager", "kitLine", { kit: "Table for ten", type: "chair", n: 8 }],
  ["manager", "kitLine", { kit: "Table for ten", type: "roll", n: 2 }],
  ["manager", "createEvent", { client: "Iron client", rank: "iron", name: "Third", dates: DATES, deposit: 1 }],
  ["manager", "setLine", { event: E3, type: "chair", n: 1 }],
  ["manager", "reserveKit", { event: E3, kit: "Table for ten", n: 2 }],
  ["manager", "kitLine", { kit: "Table for ten", type: "throne", n: 1 }],
  ["manager", "reserveKit", { event: E3, kit: "Table for ten", n: 1 }, "rankPremium"],
  ["manager", "rank", { client: "Iron client", rank: "diamond" }],
  ["manager", "reserveKit", { event: E3, kit: "Table for ten", n: 1 }],
  ["manager", "reserveKit", { event: E1, kit: "Table for ten", n: 1 }, "forbidden"],
  ["manager", "kitLine", { kit: "Table for ten", type: "roll", n: 0 }],
  ["manager", "archiveKit", { kit: "Table for ten" }],
  ["manager", "rack", { zone: "LOC-A", size: [2, 3, 12] }],
  ["manager", "rack", { zone: "LOC-A-R01", size: [2, 3, 12] }, "unknownSlot"],
  ["manager", "rack", { zone: "LOC-A", size: [11, 3, 12] }, "invalidFields"],
  ["manager", "capacity", { place: S(4), n: 7 }],
  // (With another margin the old audit row showed the defaults, set right by a second, unlogged update.)
  ["manager", "category", { prefix: "SOF", name: "Canapés", margin: 10, kerf: 0 }],
  ["manager", "category", { prefix: "SOF", name: "Again", margin: 10, kerf: 0 }, "duplicate"],
  ["manager", "editCategory", { prefix: "MIR", name: "Glaces", margin: 15, kerf: 3.2 }],
  ["manager", "itemType", { names: ["bench", "stool"], tnd: 99.999 }],
  ["manager", "itemType", { names: ["sofa"], tnd: 1, ref: "REF-1" }],
  ["manager", "itemType", { names: ["couch"], tnd: 1, ref: "REF-1" }, "duplicate"],
  ["manager", "editItemType", { name: "chair", tnd: 181.5, ref: "REF-2" }],
  ["manager", "editItemType", { name: "bench", tnd: 2, ref: "REF-1" }, "duplicate"],
  ["worker", "receive", { type: "chair", n: 12, grade: "B" }],
  ["admin", "rankRule", { rank: "gold", grade: "C", premium: false }],
  ["admin", "user", { id: USERS.viewer, role: "worker", active: true }],
  ["admin", "user", { id: USERS.viewer, role: "viewer", active: true }],
];

/** Does every step; one part in `parts` of them is checked in full, so that the parts can run side by side. */
export function run(part, parts) {
  let w;
  before(async () => (w = await world()));
  after(() => w?.stop());

  const n = async (table, column, value) => (await w.db.prepare(`select id from "${table}" where "${column}" = ?`).bind(value).first("id")) ?? id(999);
  async function now(role, op, args, db) {
    const c = await w.ctx(role, db);
    try {
      return { value: await OPS[op][1](c, args, n) };
    } catch (err) {
      if (err instanceof Refusal) return { refused: err.hint.startsWith("duplicate") ? "duplicate" : err.hint };
      if (isConstraint(err)) return { refused: "failed" };
      throw err;
    }
  }
  /** The item types of a plan have another random id in each run, the same on both sides. */
  async function withTypes(args) {
    if (!args.plan) return args;
    const [a, b] = [await n("item_type", "name_fr", "small mirror"), await n("item_type", "name_fr", "chair")];
    const ready = () => JSON.parse(JSON.stringify(args.plan).replaceAll("$small", a).replaceAll("$chair", b));
    return { ...args, oldPlan: ready(), newPlan: ready() };
  }

  test("the same actions give the same answers, rows and rights as the old database", async (t) => {
    assert.deepEqual(await w.differences(), [], "the copy itself");
    for (const [i, [role, op, raw, expected]] of STEPS.entries())
      await t.test(`${i + 1}. ${role} ${op} ${raw.kind ?? ""} ${expected ?? "accepted"}`, async () => {
        const full = Math.floor((i * parts) / STEPS.length) === part;
        const args = await withTypes(raw);
        // Rights first, on both sides without keeping anything. A dry run does not reach the constraints of D1.
        if (full)
          await Promise.all(Object.keys(USERS).map(async (who) => {
            const [was, is] = await Promise.all([w.old(who, (q) => OPS[op][0](q, args), false), now(who, op, args, dry(w.db))]);
            const both = `${who}: was ${was.refused ?? "accepted"}, is ${is.refused ?? "accepted"}`;
            if (was.refused === "forbidden") assert.equal(is.refused, "forbidden", both);
            if (is.refused) assert.ok(was.refused || was.value === NOTHING, both);
            if (!was.refused && was.value !== NOTHING) assert.ok(!is.refused, both);
          }));
        const was = await w.old(role, (q) => OPS[op][0](q, args));
        const is = await now(role, op, args);
        if (was.value === NOTHING) was.value = undefined;
        assert.equal(was.refused, expected, "old answer");
        assert.deepEqual(is, was);
        if (full) assert.deepEqual(await w.differences(), []);
      });
  });

  test("the views and the slot suggestion agree", async () => {
    assert.deepEqual(await w.differences(), []);
    for (const [view, key] of [["location_fill", "location"], ["inspection_queue", "unit"], ["item_stock", "item_type"], ["event_progress", "event"]]) {
      const name = { location: "code", unit: "code", item_type: "name_fr", event: "code" }[key];
      const sql = (p) => `select x.${name} as name, v.* from ${p}${view} v join ${p}${key} x on x.id = v.${key}_id order by 1`;
      const clean = (rows) => rows.map(({ [`${key}_id`]: _, returned_at, event_id, ...r }) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v]))).sort((a, b) => (a.name < b.name ? -1 : 1));
      assert.deepEqual(clean((await w.db.prepare(sql("")).all()).results), clean(await w.q(sql("public."))), view);
    }
    const c = await w.ctx("viewer");
    let found = 0;
    for (const { id: was, code } of await w.q("select id::text, code from public.unit order by code")) {
      const [old] = await w.q("select code from public.suggest_slot($1)", [was]);
      const slot = await suggestSlot(c, await n("unit", "code", code));
      assert.equal(slot, old?.code ?? null, code);
      if (slot) found++;
    }
    assert.ok(found > 5);
  });

  if (part === 0)
    test("every screen reads the same rows, and only for active staff", async (t) => {
      const { cases, rows } = await readsAgree(w);
      t.diagnostic(`${cases} reads compared, ${rows} of them not empty`);
      assert.ok(rows > cases * 0.7);
    });
}
