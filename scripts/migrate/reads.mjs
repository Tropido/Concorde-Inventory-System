// The screens read the same: the old app's own select strings against the old database, next to
// lib/server/queries.ts on D1, both after the whole scenario of parity.mjs.
import assert from "node:assert/strict";
import { addDays, availableUpTo } from "../../lib/availability.ts";
import { GRADES, TEST_ITEM_REF } from "../../lib/data.ts";
import * as Q from "../../lib/server/queries.ts";
import { Refusal } from "../../lib/server/db.ts";

/** What the old REST layer did with "id, code, home:home_location_id(code), item_type!inner(name_fr)". */
async function rest(q) {
  const fks = await q(`select c.conrelid::regclass::text as t, a.attname as col, c.confrelid::regclass::text as to_t, b.attname as to_col from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1] join pg_attribute b on b.attrelid = c.confrelid and b.attnum = c.confkey[1] where c.contype = 'f'`);
  let n = 0;
  const split = (s) => {
    const out = [""];
    let depth = 0;
    for (const ch of s) {
      if (ch === "," && !depth) out.push("");
      else out[out.length - 1] += ch;
      depth += ch === "(" ? 1 : ch === ")" ? -1 : 0;
    }
    return out.map((x) => x.trim());
  };
  const object = (table, as, select) => {
    if (select.trim() === "*") return `to_jsonb(${as})`;
    return `jsonb_build_object(${split(select).map((item) => {
      const [, alias, target, inner] = item.match(/^(?:(\w+):)?(\w+)(?:!inner)?(?:\(([\s\S]*)\))?$/);
      if (!inner) return `'${alias ?? target}', ${as}.${target}`;
      const sub = `x${++n}`;
      const one = fks.find((f) => f.t === table && (f.col === target || f.to_t === target));
      if (one) return `'${alias ?? target}', (select ${object(one.to_t, sub, inner)} from ${one.to_t} ${sub} where ${sub}.${one.to_col} = ${as}.${one.col})`;
      const many = fks.find((f) => f.t === target && f.to_t === table);
      return `'${alias ?? target}', (select coalesce(jsonb_agg(${object(target, sub, inner)}), '[]') from ${target} ${sub} where ${sub}.${many.col} = ${as}.${many.to_col})`;
    }).join(", ")})`;
  };
  return async (table, select, rest = "") => (await q(`select ${object(table, "t", select)} as row from ${table} t ${rest}`)).map((r) => r.row);
}

const NAME = "name_fr, name_ar, name_en";
const TYPE = `item_type(${NAME})`;
const GONE = "('transformed', 'written_off')";
const PRICED = `item_type(${NAME}, replacement_value_tnd, repair_cost_tnd)`;
const UNIT = `id, code, grade, grade_provisional, status, ${TYPE}, location:location_id(code, name)`;

export async function readsAgree(w) {
  const from = await rest(w.q);
  const one = async (...a) => (await from(...a))[0] ?? null;
  const n = async (sql) => Number(Object.values((await w.q(sql))[0])[0]);
  const progress = new Map((await from("event_progress", "event_id, reserved, picked, dispatched, returned")).map(({ event_id, ...p }) => [event_id, p]));
  const withProgress = (list) => list.map((e) => ({ ...e, progress: progress.get(e.id) }));
  const oldAvailability = async (start, end, max, not) => {
    const [stock, types, lines] = await Promise.all([from("item_stock", "*"), from("item_type", "id, name_fr, buffer_days_before, buffer_days_after"),
      from("reservation_line", "item_type_id, quantity, event(code, out_date, return_date, status, client(rank_rule(max_grade)))")]);
    return Object.fromEntries(types.map((t) => {
      const s = stock.find((x) => x.item_type_id === t.id);
      const bookings = lines.filter((l) => l.item_type_id === t.id && l.event.code !== not && !["closed", "cancelled"].includes(l.event.status))
        .map((l) => ({ from: addDays(l.event.out_date, -t.buffer_days_before), to: addDays(l.event.return_date, t.buffer_days_after), quantity: l.quantity, upTo: GRADES.indexOf(l.event.client.rank_rule.max_grade) }));
      return [t.name_fr, availableUpTo([s.rentable_a, s.rentable_ab, s.rentable], bookings, GRADES.indexOf(max), start, end)];
    }));
  };
  const typeName = new Map((await w.db.prepare("select id, name_fr from item_type").all()).results.map((r) => [r.id, r.name_fr]));
  const named = (map) => Object.fromEntries([...map].map(([k, v]) => [typeName.get(k), v]));

  // The scan test run looks for units of a marked item type: chairs, which stand in several slots.
  await w.q(`update public.item_type set public_ref = '${TEST_ITEM_REF}' where name_fr = 'chair'`);
  await w.db.prepare("update item_type set public_ref = ? where name_fr = 'chair'").bind(TEST_ITEM_REF).run();

  const units = (await w.q("select code from public.unit order by code")).map((r) => r.code);
  const events = (await w.q("select code from public.event order by code")).map((r) => r.code);
  const today = new Date().toISOString().slice(0, 10);

  /** [what, old answer, new answer] */
  const cases = [
    ...units.flatMap((code) => [
      [`unitByCode ${code}`, () => one("unit", UNIT, `where code = '${code}'`), (c) => Q.unitByCode(c, code.toLowerCase())],
      [`unitPage ${code}`, async () => {
        const u = await one("unit", `id, code, grade, grade_provisional, status, parent_unit_id, length_mm, width_mm, thickness_mm, contents_count, owner, acquired_at, remaining_length_m, location:location_id(code, name),
          item_type(${NAME}, tracking_mode, length_mm, width_mm, thickness_mm, replacement_value_tnd, item_category(code_prefix, ${NAME}), home:home_location_id(code))`, `where code = '${code}'`);
        const parents = [u.id, u.parent_unit_id].filter(Boolean).map((x) => `'${x}'`).join();
        return {
          unit: u,
          moves: await from("movement", "id, kind, server_time, note, device_id, from:from_location_id(code), to:to_location_id(code), user:user_id(full_name)", `where unit_id = '${u.id}' order by server_time desc`),
          inspections: await from("inspection", "id, created_at, grade_before, grade_after, grade_reviewed, damage_tags, photos, review_status, note, inspector:inspector_id(full_name)", `where unit_id = '${u.id}' order by created_at desc`),
          family: await from("unit", `id, code, grade, status, parent_unit_id, length_mm, width_mm, ${TYPE}`, `where parent_unit_id in (${parents}) ${u.parent_unit_id ? `or id = '${u.parent_unit_id}'` : ""} order by code`),
          cuts: await from("transformation", "parent_unit_id, plan, photo_path, created_at, operator:operator_id(full_name)", `where parent_unit_id in (${parents}) order by parent_unit_id = '${u.id}'`),
        };
      }, (c) => Q.unitPage(c, code)],
      [`pieceToCut ${code}`, async () => {
        const u = await one("unit", `code, grade, grade_provisional, status, length_mm, width_mm, thickness_mm, item_type(id, ${NAME}, category_id, tracking_mode, length_mm, width_mm, thickness_mm, item_category(cut_margin_mm, kerf_mm))`, `where code = '${code}'`);
        return { unit: u, types: await from("item_type", `id, ${NAME}, length_mm, width_mm`, `where category_id = '${u.item_type.category_id}' and tracking_mode = 'material' order by name_fr`) };
      }, (c) => Q.pieceToCut(c, code)],
      [`roll ${code}`, () => one("unit", `code, status, remaining_length_m, ${TYPE}`, `where code = '${code}'`), (c) => Q.roll(c, code)],
    ]),
    ...events.flatMap((code) => [
      [`eventByCode ${code}`, () => one("event", "code, name", `where code = '${code}'`), (c) => Q.eventByCode(c, code)],
      [`eventPage ${code}`, async () => {
        const e = await one("event", "id, code, name, kind, venue, city, out_date, event_date, return_date, status, deposit_received_at, deposit_tnd, deposit_deducted_tnd, client(id, name, type, phone, rank, rank_rule(max_grade, premium))", `where code = '${code}'`);
        return {
          event: e,
          lines: (await from("reservation_line", `item_type_id, quantity, picked:id, ${TYPE}`, `where event_id = '${e.id}' order by (select name_fr from item_type where id = item_type_id)`)).map(async ({ item_type, ...l }) => ({
            ...l, picked: await n(`select count(distinct m.unit_id) from movement m join unit u on u.id = m.unit_id where m.event_id = '${e.id}' and m.kind = 'pick' and u.item_type_id = '${l.item_type_id}'`), name: item_type.name_fr })),
          types: await from("item_type", `id, ${NAME}, consumable, premium`, "order by name_fr"),
          progress: { ...progress.get(e.id), event_id: e.id },
          free: await oldAvailability(e.out_date, e.return_date, e.client.rank_rule.max_grade, e.code),
        };
      }, async (c) => {
        const { kits: _, free, lines, ...p } = await Q.eventPage(c, code);
        return { ...p, lines: lines.map((l) => ({ ...l, name: typeName.get(l.item_type_id) })).sort((a, b) => (a.name < b.name ? -1 : 1)), free: named(free) };
      }],
      [`eventReport ${code}`, async () => {
        const e = await one("event", "id, code, name, city, event_date, status, deposit_tnd", `where code = '${code}'`);
        return {
          event: e,
          out: await from("movement", `unit_id, grade, unit:unit_id(code, status, event_id, ${PRICED})`, `where event_id = '${e.id}' and kind = 'dispatch' order by server_time`),
          inspections: await from("inspection", "unit_id, grade_before, grade_after, grade_reviewed, review_status, damage_tags", `where event_id = '${e.id}' order by created_at`),
          decisions: await from("damage_record", "unit_id, charged_tnd, waived", `where event_id = '${e.id}'`),
          consumed: await from("movement", `quantity, unit:unit_id(${PRICED})`, `where event_id = '${e.id}' and kind = 'consume' order by server_time`),
        };
      }, (c) => Q.eventReport(c, code)],
      [`pickList ${code}`, async () => {
        const e = await one("event", "id, code, name, city, out_date, status, client(rank_rule(max_grade))", `where code = '${code}'`);
        const lines = await from("reservation_line", `item_type_id, quantity, item_type(${NAME}, home:home_location_id(code))`, `where event_id = '${e.id}' order by (select name_fr from item_type where id = item_type_id)`);
        const stock = await from("unit", "item_type_id, location:location_id(code)", `where item_type_id in (select item_type_id from reservation_line where event_id = '${e.id}') and status = 'available' and not grade_provisional and grade <= '${e.client.rank_rule.max_grade}'`);
        const count = new Map();
        for (const u of stock) if (u.location.code.split("-").length === 5) count.set(`${u.item_type_id} ${u.location.code}`, (count.get(`${u.item_type_id} ${u.location.code}`) ?? 0) + 1);
        const { client: _, ...event } = e;
        return { event, lines, picked: await from("unit", "item_type_id, status", `where event_id = '${e.id}' order by code`), stock: [...count].map(([k, v]) => ({ item_type_id: k.split(" ")[0], code: k.split(" ")[1], n: v })).sort((a, b) => b.n - a.n || (a.code < b.code ? -1 : 1)) };
      }, async (c) => { const p = await Q.pickList(c, code); return { ...p, lines: p.lines.sort((a, b) => (a.item_type.name_fr < b.item_type.name_fr ? -1 : 1)) }; }],
    ]),
    ["unitById", () => one("unit", UNIT, `where code = '${units[2]}'`), async (c) => Q.unitById(c, (await Q.unitByCode(c, units[2])).id)],
    ["nextAtReception", () => one("unit", UNIT, "where location_id = (select id from location where code = 'LOC-RECEPTION') order by code limit 1"), Q.nextAtReception],
    ["placeByCode", () => one("location", "code, name", "where code = 'LOC-A'"), (c) => Q.placeByCode(c, "LOC-A")],
    ["places", async () => {
      const fill = new Map((await from("location_fill", "location_id, units")).map((f) => [f.location_id, f.units]));
      return (await from("location", "id, code, kind, segment, name, capacity, parent_id", "order by sort, code")).map((l) => ({ ...l, units: fill.get(l.id) ?? 0 }));
    }, Q.places],
    ["openExceptions", () => n("select count(*) from scan_exception where resolved_at is null"), Q.openExceptions],
    ["dashboard", async () => ({
      total: await n("select sum(total) from item_stock"), out: await n("select sum(out_now) from item_stock"),
      service: await n("select count(*) from unit where status in ('in_inspection', 'in_service')"), damages: await n("select coalesce(sum(charged_tnd), 0) from damage_record where decided_at >= date_trunc('month', now())"),
      review: await n("select count(*) from inspection where review_status = 'provisional'"),
      events: withProgress(await from("event", "id, code, name, city, out_date, return_date, status", "where status not in ('closed', 'cancelled') order by out_date, code limit 6")),
      toReview: await from("inspection", `id, grade_before, grade_after, unit(code, ${TYPE})`, "where review_status = 'provisional' order by created_at desc limit 3"),
      rolls: (await from("unit", `code, remaining_length_m, item_type(${NAME}, low_stock_threshold)`, `where remaining_length_m is not null and status not in ${GONE} order by remaining_length_m limit 50`))
        .filter((u) => u.item_type.low_stock_threshold !== null && u.remaining_length_m < u.item_type.low_stock_threshold).map(({ item_type: { low_stock_threshold, ...item_type }, ...u }) => ({ ...u, low_stock_threshold, item_type })),
    }), async (c) => { const { map: _, ...d } = await Q.dashboard(c); return d; }],
    ["catalogue", async () => {
      const stock = new Map((await from("item_stock", "*")).map((s) => [s.item_type_id, s]));
      return {
        items: (await from("item_type", `id, category_id, ${NAME}, tracking_mode, consumable, premium, uom, length_mm, width_mm, thickness_mm, home_location_id, buffer_days_before, buffer_days_after, public_ref, replacement_value_tnd, repair_cost_tnd, low_stock_threshold, item_category(code_prefix, ${NAME}), home:home_location_id(code)`, "order by name_fr"))
          .map(({ item_category: k, home, ...x }) => ({ ...x, category_prefix: k.code_prefix, category_name_fr: k.name_fr, category_name_ar: k.name_ar, category_name_en: k.name_en, home_location_code: home?.code ?? null,
            total: stock.get(x.id).total, rentable: stock.get(x.id).rentable, out_now: stock.get(x.id).out_now })),
        categories: await from("item_category", `id, code_prefix, ${NAME}, cut_margin_mm, kerf_mm`, "order by code_prefix"),
        slots: await from("location", "id, code, name", "where kind in ('slot', 'floor') order by code"),
      };
    }, Q.catalogue],
    ["eventList", async () => withProgress(await from("event", "id, code, name, city, out_date, event_date, return_date, status, client(name)", "order by event_date desc, code desc")), Q.eventList],
    ["exceptions", async () => ({
      open: await from("scan_exception", "id, kind, unit_code, detail, reason, happened_at, by:reported_by(full_name)", "where resolved_at is null order by created_at desc"),
      late: (await from("unit", `code, ${TYPE}, event:event_id(name, code, return_date)`, "where status = 'on_event' order by code")).filter((u) => u.event.return_date < today),
      missing: await from("unit", `code, ${TYPE}, event:event_id(name, code)`, "where status = 'missing' order by code"),
    }), Q.exceptions],
    ["reviewQueue", async () => ({
      waiting: await from("inspection", `id, grade_before, grade_after, note, damage_tags, photos, inspector:inspector_id(full_name), event(name), unit(code, item_type(${NAME}, replacement_value_tnd, repair_cost_tnd, tracking_mode))`, "where review_status = 'provisional' order by created_at"),
      reviewed: await n("select count(*) from inspection where review_status <> 'provisional' and reviewed_at >= now() - interval '1 day'"),
    }), Q.reviewQueue],
    ["kits", async () => (await from("kit", `id, ${NAME}, kit_line(kit_id, item_type_id, quantity, ${TYPE})`, "where not archived order by name_fr")), Q.kits],
    ["rentableTypes", () => from("item_type", `id, ${NAME}`, "where not archived and not consumable order by name_fr"), Q.rentableTypes],
    ["labelNames", async () => [...await from("unit", TYPE.replace("item_type", "code, item_type"), `where code in ('${units[0]}', '${units[3]}') order by code`), ...await from("location", "code, name", "where code = 'LOC-A'")]
      .map((x) => ({ code: x.code, name: x.item_type?.name_fr ?? x.name ?? "" })), async (c) => (await Q.labelNames(c, ["LOC-A", units[3], units[0], "CE-NOT-000001"])).map(({ code, name }) => ({ code, name }))],
    ["materials", async () => {
      const stock = new Map((await from("item_stock", "item_type_id, total")).map((s) => [s.item_type_id, s.total]));
      return Promise.all((await from("item_type", `id, ${NAME}, tracking_mode, thickness_mm, item_category(id, ${NAME})`, "where tracking_mode in ('material', 'roll') order by name_fr"))
        .map(async (t) => ({ ...t, total: stock.get(t.id), meters: await n(`select coalesce(sum(remaining_length_m), 0) from unit where item_type_id = '${t.id}' and status not in ${GONE}`) })));
    }, Q.materials],
    ...[[600, 400, null], [300, 500, 5], [2000, 100, 6], [1, 1, null]].map(([l, h, th]) => [`piecesFor ${l}x${h}`, async () =>
      (await from("unit", `code, grade, length_mm, width_mm, thickness_mm, is_offcut, location:location_id(code), ${TYPE}`, `where status = 'available' and not grade_provisional and grade <= 'C' and item_type_id in (select i.id from item_type i join item_category k on k.id = i.category_id where k.code_prefix = 'MIR' and i.tracking_mode = 'material')
        and ((length_mm >= ${l} and width_mm >= ${h}) or (length_mm >= ${h} and width_mm >= ${l})) ${th ? `and thickness_mm = ${th}` : ""} order by length_mm * width_mm, code`)),
      async (c) => Q.piecesFor(c, (await Q.catalogue(c)).categories.find((k) => k.code_prefix === "MIR").id, l, h, th)]),
    ["rack", async () => {
      const r = await one("location", "id, code, zone:parent_id(segment, name)", "where code = 'LOC-A-R01'");
      const slots = `(select s.id from location s join location v on v.id = s.parent_id where v.parent_id = '${r.id}')`;
      return {
        rack: r, levels: await from("location", "id, segment", `where parent_id = '${r.id}' order by code`),
        slotRows: await from("location", "id, code, segment, capacity, parent_id", `where id in ${slots} order by code`),
        units: await from("unit", `code, grade, location_id, item_type_id, ${TYPE}`, `where location_id in ${slots} and status not in ${GONE} order by code`),
        activity: await from("movement", "id, kind, server_time, unit:unit_id(code), to:to_location_id(code), user:user_id(full_name)", `where to_location_id in ${slots} or from_location_id in ${slots} order by server_time desc, (select code from unit where id = unit_id) limit 5`),
      };
    }, async (c) => { const r = await Q.rack(c, "LOC-A-R01"); r.slotRows.sort((a, b) => (a.code < b.code ? -1 : 1)); r.activity.sort((a, b) => b.server_time.localeCompare(a.server_time) || (a.unit.code < b.unit.code ? -1 : 1)); return r; }],
    ["rackCodes", async () => (await from("location", "code", "where kind = 'rack' order by code")).map((r) => r.code), Q.rackCodes],
    ["atReception", () => from("unit", `id, code, grade, grade_provisional, status, item_type_id, ${TYPE}`, "where location_id = (select id from location where code = 'LOC-RECEPTION') order by code"), Q.atReception],
    ["repairs", async () => ({
      waiting: await from("unit", `code, grade, damage_tags, ${TYPE}`, "where status in ('available', 'in_inspection') and not grade_provisional and (grade in ('D', 'E') or 'needs_cleaning' = any (damage_tags)) order by code"),
      orders: (await from("service_order", `id, kind, reason, expected_return, estimated_cost_tnd, actual_cost_tnd, created_at, closed_at, provider(name, phone), service_order_unit(order_id, unit_id, returned_at, grade_after, unit(code, grade, ${TYPE}))`, "order by closed_at desc nulls first, created_at desc"))
        .map((o) => ({ ...o, service_order_unit: o.service_order_unit.sort((a, b) => (a.unit.code < b.unit.code ? -1 : 1)) })),
      providers: await from("provider", "id, name, service, phone, address", "order by name"),
    }), Q.repairs],
    ["settings", async () => ({ users: await from("app_user", "id, full_name, role, active, language", "order by full_name"), rules: await from("rank_rule", "rank, max_grade, premium", "order by rank") }), Q.settings],
    ["workerHome", async () => ({
      events: (await from("event", "code", "where status in ('reservation', 'picking') order by out_date, code")).map((e) => e.code), out: await n("select count(*) from unit where status = 'on_event'"),
      queue: await n("select count(*) from inspection_queue"), waiting: await n("select count(*) from unit where location_id = (select id from location where code = 'LOC-RECEPTION')"),
    }), Q.workerHome],
    ["inspectionQueue", async () => (await w.q("select q.unit_id, e.name as event from inspection_queue q left join event e on e.id = q.event_id order by q.returned_at")), Q.inspectionQueue],
    ["eventsToPick", async () => withProgress(await from("event", "id, code, name, city, out_date, status", "where status in ('reservation', 'picking') order by out_date, code")), Q.eventsToPick],
    ["runningEvents", () => from("event", "code, name", "where status in ('reservation', 'picking', 'dispatched') order by out_date, code"), Q.runningEvents],
    ...[["A", undefined], ["B", undefined], ["C", events[0]]].map(([g, not]) => [`availability ${g}`, () => oldAvailability(today, `${today.slice(0, 4)}-12-31`, g, not),
      async (c) => named(await Q.availability(c, today, `${today.slice(0, 4)}-12-31`, g, not && (await Q.eventPage(c, not)).event.id))]),
    ["testRun", async () => ({ unit: (await one("unit", "code", "where item_type_id = (select id from item_type where name_fr = 'chair') order by code desc limit 1")).code,
      slots: (await from("location", "code", "where kind = 'slot' and capacity > 0 and coalesce((select units from location_fill f where f.location_id = t.id), 0) <= (select count(*) from unit u join item_type i on i.id = u.item_type_id where u.location_id = t.id and i.name_fr = 'chair') order by code limit 2")).map((l) => l.code) }), Q.testRun],
    // Fixed answers: worked out by the old JavaScript, not by a query.
    ["mapData", async () => ({ slots: await n("select count(*) from location where kind = 'slot'"), freeSlots: await n("select count(*) from location l left join location_fill f on f.location_id = l.id where l.kind = 'slot' and coalesce(f.units, 0) = 0"),
      occupancy: await n("select round(100.0 * sum(coalesce(f.units, 0)) / sum(l.capacity)) from location l left join location_fill f on f.location_id = l.id where l.kind = 'slot'"),
      racks: (await w.q("select r.code, round(100.0 * sum(coalesce(f.units, 0)) / nullif(sum(s.capacity), 0))::int as pct from location r join location v on v.parent_id = r.id join location s on s.parent_id = v.id left join location_fill f on f.location_id = s.id where r.kind = 'rack' group by r.code order by r.code")),
      virtual: (await w.q("select l.segment, coalesce(f.units, 0)::int as units from location l left join location_fill f on f.location_id = l.id where l.kind = 'virtual' order by l.code")) }),
      async (c) => { const m = await Q.mapData(c); return { slots: m.slots, freeSlots: m.freeSlots, occupancy: m.occupancy, racks: m.data.zones.flatMap((z) => z.racks), virtual: m.data.virtual }; }],
  ];

  const viewer = await w.ctx("viewer");
  const [oldNames, newNames] = await Promise.all([w.q, async (sql) => (await w.db.prepare(sql.replaceAll("::text", "")).all()).results].map(async (q) => {
    const names = new Map();
    for (const [t, col] of [["unit", "code"], ["location", "code"], ["event", "code"], ["item_type", "name_fr"], ["item_category", "code_prefix"], ["kit", "name_fr"], ["client", "name"], ["provider", "name"]])
      for (const r of await q(`select id::text as id, ${col} as name from ${t}`)) names.set(r.id, `<${t} ${r.name}>`);
    return names;
  }));
  // Rows made in this run have other ids and times on each side.
  const plain = (v, names) => {
    if (Array.isArray(v)) return v.map((x) => plain(x, names));
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, plain(v[k], names)]));
    if (typeof v !== "string") return v;
    if (/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/.test(v)) return "<time>";
    return v.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (x) => names.get(x) ?? (x.startsWith("00000000-") ? x : "<new>"));
  };
  const deep = async (v) => { v = await v; return Array.isArray(v) ? Promise.all(v.map(deep)) : v && typeof v === "object" ? Object.fromEntries(await Promise.all(Object.entries(v).map(async ([k, x]) => [k, await deep(x)]))) : v; };
  const wrong = [];
  let rows = 0;
  for (const [what, was, is] of cases) {
    const [a, b] = [plain(await deep(was()), oldNames), plain(await deep(is(viewer)), newNames)];
    rows += JSON.stringify(b).length > 4 ? 1 : 0;
    try { assert.deepEqual(b, a); } catch (err) { wrong.push(`${what}: ${err.message.slice(0, 900)}`); }
  }
  assert.deepEqual(wrong, []);
  // Every function of the file was compared here, and each one refuses visitors and suspended staff.
  const covered = new Set(cases.map(([what]) => what.split(" ")[0]));
  const all = Object.keys(Q).filter((k) => !["damageEstimate"].includes(k));
  assert.deepEqual(all.filter((k) => !covered.has(k)), []);
  for (const role of ["nobody", "inactive"]) {
    const c = await w.ctx(role);
    for (const k of all) await assert.rejects(async () => Q[k](c, "x", "2026-01-01", "2026-01-02", "A"), (e) => e instanceof Refusal && e.hint === "forbidden", `${k} ${role}`);
  }
  return { cases: cases.length, rows };
}
