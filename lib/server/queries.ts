import type { MapData } from "../../components/floor-map.tsx";
import { addDays, availableUpTo } from "../availability.ts";
import { GRADES, RANKS, TEST_ITEM_REF, type Grade, type Named } from "../data.ts";
import { allow, first, rows, stamp, type Ctx } from "./db.ts";
import { fileUrl } from "./files.ts";
import type { Json, Row } from "./schema.ts";

// What the screens show. One function per screen or shared piece, each open to active staff only; the
// column lists are what the screen needs. Money and lengths leave here in dinars and metres.

const names = (t: string, as = "") => ["fr", "ar", "en"].map((l) => `${t}.name_${l} as "${as && `${as}.`}name_${l}"`).join(", ");
const TYPE = names("t", "item_type");
const GONE = "('transformed', 'written_off')";
const collator = new Intl.Collator("fr");
/** SQLite sorts "Écran" after "Zinc"; people do not. */
const byName = <T extends { name_fr: string }>(list: T[]) => list.sort((a, b) => collator.compare(a.name_fr, b.name_fr));
const today = () => new Date().toISOString().slice(0, 10);

type Unit = Row["unit"];
type Event = Row["event"];
type Movement = Row["movement"];
type Inspection = Row["inspection"];
type Location = Row["location"];
type ItemType = Row["item_type"];
type Person = { full_name: string } | null;
type Typed = { item_type: Named };

/* ---------------------------------------------------------------- one unit, as the scan screens show it */

type ScannedUnit = Pick<Unit, "id" | "code" | "grade" | "grade_provisional" | "status"> & Typed & { location: Pick<Location, "code" | "name"> };
const scanned = (c: Ctx, where: string, ...args: string[]) => {
  allow(c, "read");
  return first<ScannedUnit>(c, `select u.id, u.code, u.grade, u.grade_provisional, u.status, ${TYPE}, l.code as "location.code", l.name as "location.name"
    from unit u join item_type t on t.id = u.item_type_id join location l on l.id = u.location_id where ${where} order by u.code limit 1`, args, { grade_provisional: "bool" });
};
export const unitByCode = (c: Ctx, code: string) => scanned(c, "u.code = ?", code.toUpperCase());
export const unitById = (c: Ctx, id: string) => scanned(c, "u.id = ?", id);
/** The next unit waiting at reception, for "tap to scan" on phones without a camera reader. */
export const nextAtReception = (c: Ctx) => scanned(c, "l.code = 'LOC-RECEPTION'");

export async function placeByCode(c: Ctx, code: string) {
  allow(c, "read");
  return first<Pick<Location, "code" | "name">>(c, "select code, name from location where code = ?", [code]);
}
export async function eventByCode(c: Ctx, code: string) {
  allow(c, "read");
  return first<Pick<Event, "code" | "name">>(c, "select code, name from event where code = ?", [code.toUpperCase()]);
}

/* ---------------------------------------------------------------- occupancy (floor map, dashboard) */

const pct = (used: number, cap: number) => (cap ? Math.round((used / cap) * 100) : 0);
type Place = Pick<Location, "id" | "code" | "kind" | "segment" | "name" | "capacity" | "parent_id"> & { units: number };
/** Every place with the number of units in it, by code. */
export async function places(c: Ctx): Promise<Place[]> {
  allow(c, "read");
  return rows<Place>(c, "select l.id, l.code, l.kind, l.segment, l.name, l.capacity, l.parent_id, coalesce(f.units, 0) as units from location l left join location_fill f on f.location_id = l.id order by l.sort, l.code");
}

export async function mapData(c: Ctx) {
  allow(c, "read");
  const locs = (await places(c)).sort((a, b) => (a.code < b.code ? -1 : 1));
  const under = new Map<string, Place[]>();
  for (const l of locs) if (l.parent_id) under.set(l.parent_id, [...(under.get(l.parent_id) ?? []), l]);
  const children = (id: string) => under.get(id) ?? [];
  const sum = (list: Place[]) => [list.reduce((a, s) => a + s.units, 0), list.reduce((a, s) => a + (s.capacity ?? 0), 0)];
  const data: MapData = {
    // Slot fills rolled up to racks and zones; a rack's % weighs every slot by its capacity.
    zones: locs
      .filter((zone) => zone.kind === "zone" && children(zone.id).some((x) => x.kind === "rack"))
      .map((zone) => {
        const racks = children(zone.id).filter((x) => x.kind === "rack").map((r) => ({ code: r.code, f: sum(children(r.id).flatMap((lvl) => children(lvl.id))) }));
        const all = racks.reduce((a, r) => [a[0] + r.f[0], a[1] + r.f[1]], [0, 0]);
        return { segment: zone.segment, pct: pct(all[0], all[1]), racks: racks.map((r) => ({ code: r.code, pct: pct(r.f[0], r.f[1]) })) };
      }),
    floor: locs.filter((l) => l.kind === "floor").map((f) => ({ code: f.code, pct: pct(f.units, f.capacity ?? 0) })),
    virtual: locs.filter((l) => l.kind === "virtual").map((v) => ({ segment: v.segment, units: v.units })),
  };
  const slots = locs.filter((l) => l.kind === "slot");
  const [used, cap] = sum(slots);
  return { data, occupancy: pct(used, cap), slots: slots.length, freeSlots: slots.filter((s) => !s.units).length };
}

/* ---------------------------------------------------------------- office screens */

export async function openExceptions(c: Ctx): Promise<number> {
  allow(c, "read");
  return (await c.db.prepare("select count(*) as n from scan_exception where resolved_at is null").first<number>("n")) ?? 0;
}

type Progress = { event_id: string; reserved: number; picked: number; dispatched: number; returned: number };
type Progressed = { progress: Omit<Progress, "event_id"> };
const PROGRESS = `p.reserved as "progress.reserved", p.picked as "progress.picked", p.dispatched as "progress.dispatched", p.returned as "progress.returned"`;

export async function dashboard(c: Ctx) {
  allow(c, "read");
  const [map, numbers, events, toReview, rolls] = await Promise.all([
    mapData(c),
    first<{ total: number; out: number; service: number; damages: number; review: number }>(c,
      `select (select count(*) from unit where status not in ${GONE}) as total, (select count(*) from unit where status in ('picked', 'on_event')) as out,
         (select count(*) from unit where status in ('in_inspection', 'in_service')) as service,
         (select coalesce(sum(charged_millimes), 0) / 1000.0 from damage_record where decided_at >= ?) as damages,
         (select count(*) from inspection where review_status = 'provisional') as review`, [`${today().slice(0, 7)}-01`]),
    rows<Pick<Event, "id" | "code" | "name" | "city" | "out_date" | "return_date" | "status"> & Progressed>(c,
      `select e.id, e.code, e.name, e.city, e.out_date, e.return_date, e.status, ${PROGRESS} from event e join event_progress p on p.event_id = e.id where e.status not in ('closed', 'cancelled') order by e.out_date, e.code limit 6`),
    rows<Pick<Inspection, "id" | "grade_before" | "grade_after"> & { unit: { code: string } & Typed }>(c,
      `select i.id, i.grade_before, i.grade_after, u.code as "unit.code", ${names("t", "unit.item_type")} from inspection i join unit u on u.id = i.unit_id join item_type t on t.id = u.item_type_id where i.review_status = 'provisional' order by i.created_at desc limit 3`),
    rows<{ code: string; remaining_length_m: number; low_stock_threshold: number } & Typed>(c,
      `select u.code, u.remaining_length_cm / 100.0 as remaining_length_m, t.low_stock_threshold_milli / 1000.0 as low_stock_threshold, ${TYPE} from unit u join item_type t on t.id = u.item_type_id
       where u.remaining_length_cm * 10 < t.low_stock_threshold_milli and u.status not in ${GONE} order by u.remaining_length_cm limit 50`),
  ]);
  return { map, ...numbers!, events, toReview, rolls };
}

/** Item types with their stock, and what the catalogue's forms offer. */
export async function catalogue(c: Ctx) {
  allow(c, "read");
  type Item = Pick<ItemType, "id" | "category_id" | "name_fr" | "name_ar" | "name_en" | "tracking_mode" | "consumable" | "premium" | "uom" | "length_mm" | "width_mm" | "thickness_mm" | "home_location_id" | "buffer_days_before" | "buffer_days_after" | "public_ref"> &
    { category_prefix: string; category_name_fr: string; category_name_ar: string | null; category_name_en: string | null; home_location_code: string | null; replacement_value_tnd: number; repair_cost_tnd: number; low_stock_threshold: number | null; total: number; rentable: number; out_now: number };
  const [items, categories, slots] = await Promise.all([
    rows<Item>(c,
      `select t.id, t.category_id, t.name_fr, t.name_ar, t.name_en, t.tracking_mode, t.consumable, t.premium, t.uom, t.length_mm, t.width_mm, t.thickness_mm, t.home_location_id, t.buffer_days_before, t.buffer_days_after, t.public_ref,
         t.replacement_value_millimes / 1000.0 as replacement_value_tnd, t.repair_cost_millimes / 1000.0 as repair_cost_tnd, t.low_stock_threshold_milli / 1000.0 as low_stock_threshold,
         k.code_prefix as category_prefix, k.name_fr as category_name_fr, k.name_ar as category_name_ar, k.name_en as category_name_en, h.code as home_location_code, s.total, s.rentable, s.out_now
       from item_type t join item_category k on k.id = t.category_id join item_stock s on s.item_type_id = t.id left join location h on h.id = t.home_location_id`, [], { consumable: "bool", premium: "bool" }),
    rows<Pick<Row["item_category"], "id" | "code_prefix" | "name_fr" | "name_ar" | "name_en" | "cut_margin_mm"> & { kerf_mm: number }>(c,
      "select id, code_prefix, name_fr, name_ar, name_en, cut_margin_mm, kerf_tenth_mm / 10.0 as kerf_mm from item_category order by code_prefix"),
    rows<Pick<Location, "id" | "code" | "name">>(c, "select id, code, name from location where kind in ('slot', 'floor') order by code"),
  ]);
  return { items: byName(items), categories, slots };
}

export async function eventList(c: Ctx) {
  allow(c, "read");
  return rows<Pick<Event, "id" | "code" | "name" | "city" | "out_date" | "event_date" | "return_date" | "status"> & { client: { name: string } } & Progressed>(c,
    `select e.id, e.code, e.name, e.city, e.out_date, e.event_date, e.return_date, e.status, k.name as "client.name", ${PROGRESS}
     from event e join client k on k.id = e.client_id join event_progress p on p.event_id = e.id order by e.event_date desc, e.code desc limit 200`);
}

export async function exceptions(c: Ctx) {
  allow(c, "read");
  const [open, late, missing] = await Promise.all([
    rows<Pick<Row["scan_exception"], "id" | "kind" | "unit_code" | "detail" | "reason" | "happened_at"> & { by: Person }>(c,
      `select x.id, x.kind, x.unit_code, x.detail, x.reason, x.happened_at, s.full_name as "by.full_name" from scan_exception x left join app_user s on s.id = x.reported_by where x.resolved_at is null order by x.created_at desc limit 200`, [], { detail: "json" }),
    rows<{ code: string; event: Pick<Event, "name" | "code" | "return_date"> } & Typed>(c,
      `select u.code, ${TYPE}, e.name as "event.name", e.code as "event.code", e.return_date as "event.return_date" from unit u join item_type t on t.id = u.item_type_id join event e on e.id = u.event_id
       where u.status = 'on_event' and e.return_date < ? order by u.code limit 200`, [today()]),
    rows<{ code: string; event: Pick<Event, "name" | "code"> | null } & Typed>(c,
      `select u.code, ${TYPE}, e.name as "event.name", e.code as "event.code" from unit u join item_type t on t.id = u.item_type_id left join event e on e.id = u.event_id where u.status = 'missing' order by u.code limit 200`),
  ]);
  return { open, late, missing };
}

type Priced = Named & { replacement_value_tnd: number; repair_cost_tnd: number };
const priced = (as: string) => `${names("t", as)}, t.replacement_value_millimes / 1000.0 as "${as}.replacement_value_tnd", t.repair_cost_millimes / 1000.0 as "${as}.repair_cost_tnd"`;

export async function reviewQueue(c: Ctx) {
  allow(c, "read");
  const [waiting, reviewed] = await Promise.all([
    rows<Pick<Inspection, "id" | "grade_before" | "grade_after" | "note"> & { damage_tags: Unit["damage_tags"]; photos: string[]; inspector: Person; event: { name: string } | null; unit: { code: string; item_type: Priced & Pick<ItemType, "tracking_mode"> } }>(c,
      `select i.id, i.grade_before, i.grade_after, i.damage_tags, i.photos, i.note, s.full_name as "inspector.full_name", e.name as "event.name", u.code as "unit.code", ${priced("unit.item_type")}, t.tracking_mode as "unit.item_type.tracking_mode"
       from inspection i join unit u on u.id = i.unit_id join item_type t on t.id = u.item_type_id left join app_user s on s.id = i.inspector_id left join event e on e.id = i.event_id
       where i.review_status = 'provisional' order by i.created_at limit 300`, [], { damage_tags: "json", photos: "json" }),
    c.db.prepare("select count(*) as n from inspection where review_status <> 'provisional' and reviewed_at >= ?").bind(stamp(Date.now() - 86_400_000)).first<number>("n"),
  ]);
  return { waiting, reviewed: reviewed ?? 0 };
}

export async function kits(c: Ctx) {
  allow(c, "read");
  const [list, lines] = await Promise.all([
    rows<Pick<Row["kit"], "id" | "name_fr" | "name_ar" | "name_en">>(c, "select id, name_fr, name_ar, name_en from kit where not archived"),
    rows<Pick<Row["kit_line"], "kit_id" | "item_type_id" | "quantity"> & Typed>(c, `select l.kit_id, l.item_type_id, l.quantity, ${TYPE} from kit_line l join item_type t on t.id = l.item_type_id order by l.rowid`),
  ]);
  return byName(list).map((k) => ({ ...k, kit_line: lines.filter((l) => l.kit_id === k.id) }));
}
export async function rentableTypes(c: Ctx) {
  allow(c, "read");
  return byName(await rows<{ id: string } & Named>(c, "select id, name_fr, name_ar, name_en from item_type where not archived and not consumable"));
}

/** Names for a sheet of labels, by unit and location codes. */
export async function labelNames(c: Ctx, codes: string[]) {
  allow(c, "read");
  const list = JSON.stringify(codes);
  return rows<{ code: string; name: string }>(c,
    `select * from (select 0 as n, u.code, t.name_fr as name from unit u join item_type t on t.id = u.item_type_id where u.code in (select value from json_each(?1))
     union all select 1, code, coalesce(name, '') from location where code in (select value from json_each(?1))) order by n, code`, [list]);
}

/* ---------------------------------------------------------------- materials */

export async function materials(c: Ctx) {
  allow(c, "read");
  const list = await rows<Pick<ItemType, "id" | "tracking_mode" | "thickness_mm"> & Named & { item_category: { id: string } & Named; total: number; meters: number }>(c,
    `select t.id, t.name_fr, t.name_ar, t.name_en, t.tracking_mode, t.thickness_mm, k.id as "item_category.id", ${names("k", "item_category")}, count(u.id) as total, coalesce(sum(u.remaining_length_cm), 0) / 100.0 as meters
     from item_type t join item_category k on k.id = t.category_id left join unit u on u.item_type_id = t.id and u.status not in ${GONE} where t.tracking_mode in ('material', 'roll') group by t.id`);
  return byName(list);
}
/** Stored pieces that hold an L × W rectangle in either direction, smallest area first. */
export async function piecesFor(c: Ctx, categoryId: string | null, l: number, w: number, thickness: number | null) {
  allow(c, "read");
  return rows<Pick<Unit, "code" | "grade" | "thickness_mm" | "is_offcut"> & { length_mm: number; width_mm: number; location: { code: string } } & Typed>(c,
    `select u.code, u.grade, u.length_mm, u.width_mm, u.thickness_mm, u.is_offcut, l.code as "location.code", ${TYPE} from unit u join item_type t on t.id = u.item_type_id join location l on l.id = u.location_id
     where u.status = 'available' and not u.grade_provisional and u.grade <= 'C' and t.tracking_mode = 'material' and t.category_id = ?1
       and max(u.length_mm, u.width_mm) >= ?2 and min(u.length_mm, u.width_mm) >= ?3 and (?4 is null or u.thickness_mm = ?4)
     order by u.length_mm * u.width_mm, u.code limit 500`, [categoryId, Math.max(l, w), Math.min(l, w), thickness], { is_offcut: "bool" });
}

/* ---------------------------------------------------------------- racks */

export async function rack(c: Ctx, code: string) {
  allow(c, "read");
  const place = await first<Pick<Location, "id" | "code"> & { zone: Pick<Location, "segment" | "name"> | null }>(c,
    `select r.id, r.code, z.segment as "zone.segment", z.name as "zone.name" from location r left join location z on z.id = r.parent_id where r.code = ? and r.kind = 'rack'`, [code]);
  if (!place) return null;
  const IN_RACK = "(select s.id from location s join location v on v.id = s.parent_id where v.parent_id = ?1)";
  const [levels, slots, units, activity] = await Promise.all([
    rows<Pick<Location, "id" | "segment">>(c, "select id, segment from location where parent_id = ?", [place.id]),
    rows<Pick<Location, "id" | "code" | "segment" | "capacity" | "parent_id">>(c, `select id, code, segment, capacity, parent_id from location where id in ${IN_RACK}`, [place.id]),
    rows<Pick<Unit, "code" | "grade" | "location_id" | "item_type_id"> & Typed>(c, `select u.code, u.grade, u.location_id, u.item_type_id, ${TYPE} from unit u join item_type t on t.id = u.item_type_id where u.location_id in ${IN_RACK} and u.status not in ${GONE} order by u.code`, [place.id]),
    rows<Pick<Movement, "id" | "kind" | "server_time"> & { unit: { code: string }; to: { code: string } | null; user: Person }>(c,
      `select m.id, m.kind, m.server_time, u.code as "unit.code", d.code as "to.code", s.full_name as "user.full_name" from movement m join unit u on u.id = m.unit_id left join location d on d.id = m.to_location_id left join app_user s on s.id = m.user_id
       where m.id in (select id from movement where to_location_id in ${IN_RACK} union select id from movement where from_location_id in ${IN_RACK}) order by m.server_time desc, m.rowid desc limit 5`, [place.id]),
  ]);
  return { rack: place, levels, slotRows: slots, units, activity };
}
export async function rackCodes(c: Ctx) {
  allow(c, "read");
  return (await rows<{ code: string }>(c, "select code from location where kind = 'rack' order by code")).map((r) => r.code);
}
export async function atReception(c: Ctx) {
  allow(c, "read");
  return rows<Pick<Unit, "id" | "code" | "grade" | "grade_provisional" | "status" | "item_type_id"> & Typed>(c,
    `select u.id, u.code, u.grade, u.grade_provisional, u.status, u.item_type_id, ${TYPE} from unit u join item_type t on t.id = u.item_type_id join location l on l.id = u.location_id where l.code = 'LOC-RECEPTION' order by u.code limit 300`, [], { grade_provisional: "bool" });
}

/* ---------------------------------------------------------------- repairs */

export async function repairs(c: Ctx) {
  allow(c, "read");
  type Order = Pick<Row["service_order"], "id" | "kind" | "reason" | "expected_return" | "created_at" | "closed_at"> & { estimated_cost_tnd: number | null; actual_cost_tnd: number | null; provider: { name: string; phone: string | null } | null };
  const LATEST = "select id from service_order order by closed_at is not null, closed_at desc, created_at desc limit 60";
  const [waiting, orders, units, providers] = await Promise.all([
    rows<Pick<Unit, "code" | "grade" | "damage_tags"> & Typed>(c,
      `select u.code, u.grade, u.damage_tags, ${TYPE} from unit u join item_type t on t.id = u.item_type_id where u.status in ('available', 'in_inspection') and not u.grade_provisional
         and (u.grade in ('D', 'E') or exists (select 1 from json_each(u.damage_tags) where value = 'needs_cleaning')) order by u.code limit 200`, [], { damage_tags: "json" }),
    rows<Order>(c,
      `select o.id, o.kind, o.reason, o.expected_return, o.created_at, o.closed_at, o.estimated_cost_millimes / 1000.0 as estimated_cost_tnd, o.actual_cost_millimes / 1000.0 as actual_cost_tnd, p.name as "provider.name", p.phone as "provider.phone"
       from service_order o left join provider p on p.id = o.provider_id where o.id in (${LATEST}) order by o.closed_at is not null, o.closed_at desc, o.created_at desc`),
    rows<Row["service_order_unit"] & { unit: { code: string; grade: Grade } & Typed }>(c,
      `select x.order_id, x.unit_id, x.returned_at, x.grade_after, u.code as "unit.code", u.grade as "unit.grade", ${names("t", "unit.item_type")} from service_order_unit x join unit u on u.id = x.unit_id join item_type t on t.id = u.item_type_id
       where x.order_id in (${LATEST}) order by u.code`),
    rows<Pick<Row["provider"], "id" | "name" | "service" | "phone" | "address">>(c, "select id, name, service, phone, address from provider"),
  ]);
  return { waiting, orders: orders.map((o) => ({ ...o, service_order_unit: units.filter((x) => x.order_id === o.id) })), providers: providers.sort((a, b) => collator.compare(a.name, b.name)) };
}

/* ---------------------------------------------------------------- settings */

export async function settings(c: Ctx) {
  allow(c, "read");
  const [users, rules] = await Promise.all([
    rows<Pick<Row["app_user"], "id" | "full_name" | "role" | "active" | "language">>(c, "select id, full_name, role, active, language from app_user", [], { active: "bool" }),
    rows<Row["rank_rule"]>(c, "select rank, max_grade, premium from rank_rule", [], { premium: "bool" }),
  ]);
  return { users: users.sort((a, b) => collator.compare(a.full_name, b.full_name)), rules: rules.sort((a, b) => RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank)) };
}

/**
 * Settings › scan test run: the newest test unit and two slots for its two put-aways. A slot that
 * holds only test units counts as empty, so the same two slots stay listed between the phases.
 */
export async function testRun(c: Ctx) {
  allow(c, "read");
  const [unit, slots] = await Promise.all([
    first<{ code: string }>(c, "select u.code from unit u join item_type t on t.id = u.item_type_id where t.public_ref = ? order by u.code desc limit 1", [TEST_ITEM_REF]),
    rows<{ code: string }>(c,
      `select l.code from location l where l.kind = 'slot' and l.capacity > 0 and not exists (
         select 1 from unit u join item_type t on t.id = u.item_type_id where u.location_id = l.id and u.status not in ${GONE} and t.public_ref is not ?) order by l.code limit 2`, [TEST_ITEM_REF]),
  ]);
  return { unit: unit?.code ?? null, slots: slots.map((s) => s.code) };
}

/* ---------------------------------------------------------------- events */

/**
 * Free units per item type for the window [from, to], counting every open event's lines
 * (widened by the item type's buffer days) except `excludeEvent`'s own. Only units up to `maxGrade`
 * count: the lowest grade the client's rank accepts.
 */
export async function availability(c: Ctx, from: string, to: string, maxGrade: Grade, excludeEvent?: string) {
  allow(c, "read");
  const [stock, lines] = await Promise.all([
    rows<Pick<ItemType, "id" | "buffer_days_before" | "buffer_days_after"> & { rentable_a: number; rentable_ab: number; rentable: number }>(c,
      "select t.id, t.buffer_days_before, t.buffer_days_after, s.rentable_a, s.rentable_ab, s.rentable from item_type t join item_stock s on s.item_type_id = t.id"),
    rows<{ item_type_id: string; quantity: number; out_date: string; return_date: string; max_grade: Grade }>(c,
      `select l.item_type_id, l.quantity, e.out_date, e.return_date, r.max_grade from reservation_line l join event e on e.id = l.event_id join client k on k.id = e.client_id join rank_rule r on r.rank = k.rank
       where e.status not in ('closed', 'cancelled') and e.id is not ?`, [excludeEvent ?? null]),
  ]);
  return new Map(stock.map((s) => {
    const bookings = lines.filter((l) => l.item_type_id === s.id)
      .map((l) => ({ from: addDays(l.out_date, -s.buffer_days_before), to: addDays(l.return_date, s.buffer_days_after), quantity: l.quantity, upTo: GRADES.indexOf(l.max_grade) }));
    return [s.id, availableUpTo([s.rentable_a, s.rentable_ab, s.rentable], bookings, GRADES.indexOf(maxGrade), from, to)];
  }));
}

/** Estimated cost of a grade drop: a broken or unusable unit costs its replacement, anything else a repair. */
export const damageEstimate = (finalGrade: string, type: { replacement_value_tnd: number; repair_cost_tnd: number }) =>
  finalGrade >= "E" ? type.replacement_value_tnd : type.repair_cost_tnd;

export async function eventPage(c: Ctx, code: string) {
  allow(c, "read");
  type Client = Pick<Row["client"], "id" | "name" | "type" | "phone" | "rank"> & { rank_rule: Pick<Row["rank_rule"], "max_grade" | "premium"> };
  const event = await first<Pick<Event, "id" | "code" | "name" | "kind" | "venue" | "city" | "out_date" | "event_date" | "return_date" | "status" | "deposit_received_at"> & { deposit_tnd: number; client: Client }>(c,
    `select e.id, e.code, e.name, e.kind, e.venue, e.city, e.out_date, e.event_date, e.return_date, e.status, e.deposit_received_at, e.deposit_millimes / 1000.0 as deposit_tnd,
       k.id as "client.id", k.name as "client.name", k.type as "client.type", k.phone as "client.phone", k.rank as "client.rank", r.max_grade as "client.rank_rule.max_grade", r.premium as "client.rank_rule.premium"
     from event e join client k on k.id = e.client_id join rank_rule r on r.rank = k.rank where e.code = ?`, [code.toUpperCase()], { "client.rank_rule.premium": "bool" });
  if (!event) return null;
  const [lines, types, progress, kitList, free] = await Promise.all([
    rows<{ item_type_id: string; quantity: number; picked: number }>(c,
      `select l.item_type_id, l.quantity, (select count(distinct m.unit_id) from movement m join unit u on u.id = m.unit_id where m.event_id = l.event_id and m.kind = 'pick' and u.item_type_id = l.item_type_id) as picked
       from reservation_line l where l.event_id = ?`, [event.id]),
    rows<Pick<ItemType, "id" | "consumable" | "premium"> & Named>(c, "select id, name_fr, name_ar, name_en, consumable, premium from item_type", [], { consumable: "bool", premium: "bool" }),
    first<Progress>(c, "select * from event_progress where event_id = ?", [event.id]),
    kits(c),
    availability(c, event.out_date, event.return_date, event.client.rank_rule.max_grade, event.id),
  ]);
  return { event, lines, types: byName(types), progress, kits: kitList, free };
}

export async function eventReport(c: Ctx, code: string) {
  allow(c, "read");
  const event = await first<Pick<Event, "id" | "code" | "name" | "city" | "event_date" | "status"> & { deposit_tnd: number }>(c,
    "select id, code, name, city, event_date, status, deposit_millimes / 1000.0 as deposit_tnd from event where code = ?", [code.toUpperCase()]);
  if (!event) return null;
  const [out, inspections, decisions, consumed] = await Promise.all([
    rows<{ unit_id: string; grade: Grade | null; unit: Pick<Unit, "code" | "status" | "event_id"> & { item_type: Priced } }>(c,
      `select m.unit_id, m.grade, u.code as "unit.code", u.status as "unit.status", u.event_id as "unit.event_id", ${priced("unit.item_type")} from movement m join unit u on u.id = m.unit_id join item_type t on t.id = u.item_type_id
       where m.event_id = ? and m.kind = 'dispatch' order by m.server_time, m.rowid`, [event.id]),
    rows<Pick<Inspection, "unit_id" | "grade_before" | "grade_after" | "grade_reviewed" | "review_status" | "damage_tags">>(c,
      "select unit_id, grade_before, grade_after, grade_reviewed, review_status, damage_tags from inspection where event_id = ? order by created_at", [event.id], { damage_tags: "json" }),
    rows<{ unit_id: string; charged_tnd: number | null; waived: boolean }>(c, "select unit_id, charged_millimes / 1000.0 as charged_tnd, waived from damage_record where event_id = ?", [event.id], { waived: "bool" }),
    rows<{ quantity: number; unit: { item_type: Priced } }>(c,
      `select m.quantity_milli / 1000.0 as quantity, ${priced("unit.item_type")} from movement m join unit u on u.id = m.unit_id join item_type t on t.id = u.item_type_id where m.event_id = ? and m.kind = 'consume' order by m.server_time`, [event.id]),
  ]);
  return { event, out, inspections, decisions, consumed };
}

/* ---------------------------------------------------------------- unit page */

export async function unitPage(c: Ctx, code: string) {
  allow(c, "read");
  type Type = Pick<ItemType, "tracking_mode" | "length_mm" | "width_mm" | "thickness_mm"> & Named & { replacement_value_tnd: number; item_category: { code_prefix: string } & Named; home: { code: string } | null };
  const unit = await first<Pick<Unit, "id" | "code" | "grade" | "grade_provisional" | "status" | "parent_unit_id" | "length_mm" | "width_mm" | "thickness_mm" | "contents_count" | "owner" | "acquired_at"> & { remaining_length_m: number | null; location: Pick<Location, "code" | "name">; item_type: Type }>(c,
    `select u.id, u.code, u.grade, u.grade_provisional, u.status, u.parent_unit_id, u.length_mm, u.width_mm, u.thickness_mm, u.contents_count, u.owner, u.acquired_at, u.remaining_length_cm / 100.0 as remaining_length_m,
       l.code as "location.code", l.name as "location.name", ${TYPE}, t.tracking_mode as "item_type.tracking_mode", t.length_mm as "item_type.length_mm", t.width_mm as "item_type.width_mm", t.thickness_mm as "item_type.thickness_mm",
       t.replacement_value_millimes / 1000.0 as "item_type.replacement_value_tnd", k.code_prefix as "item_type.item_category.code_prefix", ${names("k", "item_type.item_category")}, h.code as "item_type.home.code"
     from unit u join item_type t on t.id = u.item_type_id join item_category k on k.id = t.category_id join location l on l.id = u.location_id left join location h on h.id = t.home_location_id where u.code = ?`,
    [code.toUpperCase()], { grade_provisional: "bool" });
  if (!unit) return null;
  const [moves, inspections, family, cuts] = await Promise.all([
    rows<Pick<Movement, "id" | "kind" | "server_time" | "note" | "device_id"> & { from: { code: string } | null; to: { code: string } | null; user: Person }>(c,
      `select m.id, m.kind, m.server_time, m.note, m.device_id, a.code as "from.code", b.code as "to.code", s.full_name as "user.full_name" from movement m left join location a on a.id = m.from_location_id left join location b on b.id = m.to_location_id
       left join app_user s on s.id = m.user_id where m.unit_id = ? order by m.server_time desc, m.rowid desc`, [unit.id]),
    rows<Pick<Inspection, "id" | "created_at" | "grade_before" | "grade_after" | "grade_reviewed" | "damage_tags" | "review_status" | "note"> & { photos: string[]; inspector: Person }>(c,
      `select i.id, i.created_at, i.grade_before, i.grade_after, i.grade_reviewed, i.damage_tags, i.photos, i.review_status, i.note, s.full_name as "inspector.full_name" from inspection i left join app_user s on s.id = i.inspector_id where i.unit_id = ? order by i.created_at desc`,
      [unit.id], { damage_tags: "json", photos: "json" }),
    rows<Pick<Unit, "id" | "code" | "grade" | "status" | "parent_unit_id" | "length_mm" | "width_mm"> & Typed>(c,
      `select u.id, u.code, u.grade, u.status, u.parent_unit_id, u.length_mm, u.width_mm, ${TYPE} from unit u join item_type t on t.id = u.item_type_id where u.parent_unit_id in (?1, ?2) or u.id = ?2 order by u.code`, [unit.id, unit.parent_unit_id]),
    // Cut plans: the one this piece was cut with, and its parent's (where this piece came from).
    rows<Pick<Row["transformation"], "parent_unit_id" | "created_at"> & { plan: Json; photo_path: string | null; operator: Person }>(c,
      `select x.parent_unit_id, x.plan, x.photo_path, x.created_at, s.full_name as "operator.full_name" from transformation x left join app_user s on s.id = x.operator_id where x.parent_unit_id in (?1, ?2) order by x.parent_unit_id = ?1`, [unit.id, unit.parent_unit_id], { plan: "json" }),
  ]);
  return { unit, moves, inspections, family, cuts };
}
/** Addresses of private inspection photos: app/api/files checks who asks. */
export const photoUrl = (path: string) => fileUrl("inspections", path);

/* ---------------------------------------------------------------- worker screens */

export async function workerHome(c: Ctx) {
  allow(c, "read");
  const [events, numbers] = await Promise.all([
    rows<{ code: string }>(c, "select code from event where status in ('reservation', 'picking') order by out_date, code"),
    first<{ out: number; queue: number; waiting: number }>(c,
      "select (select count(*) from unit where status = 'on_event') as out, (select count(*) from inspection_queue) as queue, (select count(*) from unit u join location l on l.id = u.location_id where l.code = 'LOC-RECEPTION') as waiting"),
  ]);
  return { events: events.map((e) => e.code), ...numbers! };
}
export async function inspectionQueue(c: Ctx) {
  allow(c, "read");
  return rows<{ unit_id: string; event: string | null }>(c, "select q.unit_id, e.name as event from inspection_queue q left join event e on e.id = q.event_id order by q.returned_at limit 500");
}

export async function eventsToPick(c: Ctx) {
  allow(c, "read");
  return rows<Pick<Event, "id" | "code" | "name" | "city" | "out_date" | "status"> & Progressed>(c,
    `select e.id, e.code, e.name, e.city, e.out_date, e.status, ${PROGRESS} from event e join event_progress p on p.event_id = e.id where e.status in ('reservation', 'picking') order by e.out_date, e.code limit 50`);
}
export async function pickList(c: Ctx, code: string) {
  allow(c, "read");
  const event = await first<Pick<Event, "id" | "code" | "name" | "city" | "out_date" | "status">>(c, "select id, code, name, city, out_date, status from event where code = ?", [code.toUpperCase()]);
  if (!event) return null;
  const [lines, picked, stock] = await Promise.all([
    rows<{ item_type_id: string; quantity: number; item_type: Named & { home: { code: string } | null } }>(c,
      `select l.item_type_id, l.quantity, ${TYPE}, h.code as "item_type.home.code" from reservation_line l join item_type t on t.id = l.item_type_id left join location h on h.id = t.home_location_id where l.event_id = ? order by l.rowid`, [event.id]),
    rows<Pick<Unit, "item_type_id" | "status">>(c, "select item_type_id, status from unit where event_id = ?", [event.id]),
    // Where the pickable units of each line sit right now (confirmed, in a grade the client's rank accepts).
    rows<{ item_type_id: string; code: string; n: number }>(c,
      `select u.item_type_id, l.code, count(*) as n from unit u join location l on l.id = u.location_id where l.kind = 'slot' and u.status = 'available' and not u.grade_provisional
         and u.item_type_id in (select item_type_id from reservation_line where event_id = ?1)
         and u.grade <= (select r.max_grade from event e join client k on k.id = e.client_id join rank_rule r on r.rank = k.rank where e.id = ?1)
       group by u.item_type_id, l.code order by n desc, l.code`, [event.id]),
  ]);
  return { event, lines, picked, stock };
}

/** A piece for the cut wizard, with the material types its pieces can become. */
export async function pieceToCut(c: Ctx, code: string) {
  allow(c, "read");
  type Type = Pick<ItemType, "id" | "category_id" | "tracking_mode" | "length_mm" | "width_mm" | "thickness_mm"> & Named & { item_category: { cut_margin_mm: number; kerf_mm: number } };
  const unit = await first<Pick<Unit, "code" | "grade" | "grade_provisional" | "status" | "length_mm" | "width_mm" | "thickness_mm"> & { item_type: Type }>(c,
    `select u.code, u.grade, u.grade_provisional, u.status, u.length_mm, u.width_mm, u.thickness_mm, t.id as "item_type.id", ${TYPE}, t.category_id as "item_type.category_id", t.tracking_mode as "item_type.tracking_mode",
       t.length_mm as "item_type.length_mm", t.width_mm as "item_type.width_mm", t.thickness_mm as "item_type.thickness_mm", k.cut_margin_mm as "item_type.item_category.cut_margin_mm", k.kerf_tenth_mm / 10.0 as "item_type.item_category.kerf_mm"
     from unit u join item_type t on t.id = u.item_type_id join item_category k on k.id = t.category_id where u.code = ?`, [code], { grade_provisional: "bool" });
  if (!unit) return null;
  const types = await rows<Pick<ItemType, "id" | "length_mm" | "width_mm"> & Named>(c, "select id, name_fr, name_ar, name_en, length_mm, width_mm from item_type where category_id = ? and tracking_mode = 'material'", [unit.item_type.category_id]);
  return { unit, types: byName(types) };
}

export async function roll(c: Ctx, code: string) {
  allow(c, "read");
  return first<Pick<Unit, "code" | "status"> & { remaining_length_m: number | null } & Typed>(c, `select u.code, u.status, u.remaining_length_cm / 100.0 as remaining_length_m, ${TYPE} from unit u join item_type t on t.id = u.item_type_id where u.code = ?`, [code.toUpperCase()]);
}
export async function runningEvents(c: Ctx) {
  allow(c, "read");
  return rows<Pick<Event, "code" | "name">>(c, "select code, name from event where status in ('reservation', 'picking', 'dispatched') order by out_date, code limit 50");
}
