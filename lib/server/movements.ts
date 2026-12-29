import { GRADES, type Grade } from "../data.ts";
import { Refusal, allow, can, change, newId, q, stamp, type Ctx, type ErrorKey, type Tx } from "./db.ts";
import type { Row } from "./schema.ts";

type Movement = Row["movement"];
type Unit = Row["unit"];
type Location = Row["location"];

export const GONE: Unit["status"][] = ["transformed", "written_off"];
const PLACES: Location["kind"][] = ["slot", "floor", "virtual", "provider", "event"];
const worse = (a: Grade, b: Grade) => GRADES.indexOf(a) > GRADES.indexOf(b);
const minuteAgo = (now: string) => stamp(Date.parse(now) - 60_000);
/** A scan made before `now` minus a minute counts as late (phones that were offline). */
export const isLate = (t: Tx, client_time: string | null) => client_time !== null && client_time < minuteAgo(t.now);

/** Units may only be placed where things physically sit, never on a zone, rack or level (check_unit_place). */
export function checkUnitPlace(place: Location | undefined) {
  if (!place || !PLACES.includes(place.kind)) throw new Refusal("container");
}

export type NewMovement = Pick<Movement, "kind"> & Partial<Pick<Movement, "id" | "quantity_milli" | "client_time" | "device_id" | "note">>;
/** What movement_before_insert looked up. Only what the kind of movement needs must be given. */
export type MovementFacts = {
  unit: Unit;
  to?: Location;
  duplicate?: boolean;
  /** Something newer than client_time already happened to the unit. */
  newer?: boolean;
  /** Units now in `to`. */
  used?: number;
  /** The event of a pick; for a dispatch or a return, the unit's own. */
  event?: Row["event"];
  rule?: Row["rank_rule"];
  type?: Row["item_type"];
  line?: Row["reservation_line"];
  /** Units of this type already on the event. */
  have?: number;
};

/** movement_before_insert and movement_after_insert: checks one movement, then writes it and the unit's new state. */
export function recordMovement(t: Tx, c: Ctx, m: NewMovement, f: MovementFacts): Movement {
  const { unit: u, to, event: e } = f;
  const toMissing = to?.code === "LOC-MISSING";
  if (f.duplicate) throw new Refusal("duplicate");
  if (f.newer && isLate(t, m.client_time ?? null)) throw new Refusal("stale");
  if (GONE.includes(u.status) && m.kind !== "relabel") throw new Refusal("gone");
  if (u.status === "in_service" && !["service_in", "write_off", "relabel"].includes(m.kind) && !toMissing) throw new Refusal("inService");
  if (toMissing && !(m.kind === "count_adjust" && can(c.me, "lead"))) throw new Refusal("forbidden");

  let event_id: string | null = null;
  if (m.kind === "put_away") {
    if (u.grade_provisional || worse(u.grade, "C")) throw new Refusal("notRentable");
  } else if (m.kind === "pick") {
    if (u.status !== "available") throw new Refusal("notAvailable");
    if (!e || !["reservation", "picking"].includes(e.status)) throw new Refusal("eventClosed");
    if (u.grade_provisional) throw new Refusal("provisional");
    if (worse(u.grade, f.rule!.max_grade)) throw new Refusal("rankGrade");
    if (!f.rule!.premium && f.type!.premium) throw new Refusal("rankPremium");
    if (!f.line) throw new Refusal("wrongType");
    if (f.have! >= f.line.quantity) throw new Refusal("lineComplete");
    event_id = e.id;
  } else if (m.kind === "dispatch") {
    if (u.status !== "picked") throw new Refusal("notPicked");
    event_id = u.event_id;
  } else if (m.kind === "return") {
    if (u.status !== "on_event" && !(u.status === "missing" && u.event_id)) throw new Refusal("notOnEvent"); // a missing unit can still come back
    event_id = u.event_id;
  } else if (m.kind === "service_out") {
    if (!["available", "in_inspection"].includes(u.status)) throw new Refusal("notAvailable");
  } else if (m.kind === "count_adjust") {
    if (["picked", "on_event"].includes(u.status) && !toMissing) throw new Refusal("notAvailable");
    event_id = toMissing ? u.event_id : null;
  } else if (m.kind === "consume") {
    event_id = e?.id ?? null;
  }

  if (to) {
    checkUnitPlace(to);
    if (["put_away", "move"].includes(m.kind) && to.id !== u.location_id && to.capacity !== null && f.used! >= to.capacity) throw new Refusal("full");
  }
  if (m.kind === "consume" && (u.remaining_length_cm ?? 0) * 10 < m.quantity_milli!) throw new Refusal("tooLong");

  const movement = t.insert("movement", {
    id: m.id ?? newId(),
    unit_id: u.id,
    kind: m.kind,
    from_location_id: m.kind === "receive" ? null : u.location_id,
    to_location_id: to?.id ?? null,
    quantity_milli: m.quantity_milli ?? null,
    user_id: c.me?.id ?? null,
    device_id: m.device_id ?? null,
    client_time: m.client_time ?? null,
    server_time: t.now,
    offline_batch_id: null,
    note: m.note ?? null,
    event_id,
    grade: u.grade,
  });

  const status: Partial<Record<Movement["kind"], Unit["status"]>> = {
    pick: "picked", dispatch: "on_event", return: "in_inspection", service_out: "in_service", write_off: "written_off", cut: "transformed",
    consume: u.status, relabel: u.status,
    // A count corrects the place, not the state; only a missing unit is found again.
    count_adjust: toMissing ? "missing" : u.status === "missing" ? "available" : u.status,
  };
  t.update("unit", u, {
    location_id: to?.id ?? u.location_id,
    // Rolls keep centimetres: halves round up, as numeric(10,2) did.
    remaining_length_cm: m.kind === "consume" ? Math.round((u.remaining_length_cm! * 10 - m.quantity_milli!) / 10) : u.remaining_length_cm,
    // A unit lost on an event stays linked to it, so the event report keeps charging it.
    event_id: ["pick", "dispatch"].includes(m.kind) ? event_id : ["consume", "relabel", "write_off"].includes(m.kind) || toMissing ? u.event_id : null,
    status: status[m.kind] ?? "available",
  });

  if (e && m.kind === "pick" && e.status === "reservation") t.update("event", e, { status: "picking" });
  if (e && m.kind === "dispatch" && ["reservation", "picking"].includes(e.status)) t.update("event", e, { status: "dispatched" });
  if (e && m.kind === "return" && e.status === "dispatched") t.update("event", e, { status: "returned" });
  return movement;
}

const OF_UNIT = "(select id from unit where code = ?)";

/** A refused scan that was filed for the team lead gets the same answer when it is sent again. */
export const FILED = "select reason from scan_exception where id = ? and kind = 'sync'";
export function checkFiled(reason: unknown) {
  if (reason) throw new Refusal(reason as ErrorKey);
}

/** Reads everything a scan needs in one look, by the codes on the labels. */
async function scanFacts(t: Tx, s: { id: string; unit: string; to: string | null; event: string | null; client_time: string | null }) {
  const event = s.event !== null ? "(select id from event where code = ?)" : "(select event_id from unit where code = ?)";
  const eventArg = s.event ?? s.unit;
  const [[units, places, events, rules, types, lines], [duplicate, newer, used, have, filed]] = await t.look(
    [
      q("unit", "code = ?", s.unit),
      q("location", "code = ?", s.to),
      q("event", `id = ${event}`, eventArg),
      q("rank_rule", `rank = (select c.rank from client c join event e on e.client_id = c.id where e.id = ${event})`, eventArg),
      q("item_type", "id = (select item_type_id from unit where code = ?)", s.unit),
      q("reservation_line", `event_id = ${event} and item_type_id = (select item_type_id from unit where code = ?)`, eventArg, s.unit),
    ],
    [
      ["select count(*) from movement where id = ?", s.id],
      [`select count(*) from movement where unit_id = ${OF_UNIT} and coalesce(client_time, server_time) > ?`, s.unit, s.client_time],
      ["select count(*) from unit where location_id = (select id from location where code = ?) and status not in ('transformed', 'written_off')", s.to],
      [`select count(*) from unit where event_id = ${event} and item_type_id = (select item_type_id from unit where code = ?)`, eventArg, s.unit],
      [FILED, s.id],
    ],
  );
  checkFiled(filed);
  return { unit: units[0], to: places[0], event: events[0], rule: rules[0], type: types[0], line: lines[0], duplicate: Number(duplicate) > 0, newer: Number(newer) > 0, used: Number(used), have: Number(have) };
}

export type Scan = {
  id: string;
  unit: string;
  kind: "put_away" | "move" | "pick" | "dispatch" | "return" | "consume" | "write_off" | "count_adjust";
  to: string | null;
  event?: string | null;
  quantity_milli?: number;
  client_time?: string | null;
  device_id?: string | null;
  note?: string | null;
};

/** One movement by a member of staff. Refuses with "duplicate" when this id is already recorded. */
export async function move(c: Ctx, s: Scan) {
  allow(c, s.kind === "write_off" ? "lead" : "write");
  await change(c, async (t) => {
    const f = await scanFacts(t, { id: s.id, unit: s.unit, to: s.to, event: s.event ?? null, client_time: s.client_time ?? null });
    if (!f.unit) throw new Refusal("unknownUnit");
    if (s.to !== null && !f.to) throw new Refusal("unknownSlot");
    if (s.event != null && !f.event) throw new Refusal("eventClosed");
    if (s.kind === "pick" && s.event == null) throw new Refusal("eventClosed");
    // A consumption belongs to the event that was named, not to the one the roll may be on.
    recordMovement(t, c, s, s.kind === "consume" && s.event == null ? { ...f, event: undefined } : f);
    if (s.kind === "write_off" || (s.kind === "count_adjust" && f.to?.code === "LOC-MISSING")) {
      // "Not found in its slot" is settled by either answer.
      const [open] = await t.read(q("scan_exception", "unit_code = ? and reason = 'countMissing' and resolved_at is null", s.unit));
      for (const x of open) t.update("scan_exception", x, { resolved_at: t.now, resolved_by: c.me!.id });
    }
  });
}

/** Where to put a unit away: its item type's home slot when there is room, otherwise the fullest slot
 *  that already holds only this item type and still has room. Null when nothing fits. */
export async function suggestSlot(c: Ctx, unitId: string): Promise<string | null> {
  allow(c, "read");
  return c.db
    .prepare(
      `with u as (select x.item_type_id, x.location_id, t.home_location_id from unit x join item_type t on t.id = x.item_type_id where x.id = ?),
       fill as (
         select x.location_id, count(*) as n, min(x.item_type_id = (select item_type_id from u)) as same_type
         from unit x where x.status not in ('transformed', 'written_off') group by x.location_id
       )
       select l.code from location l left join fill f on f.location_id = l.id
       where l.kind = 'slot' and l.id <> (select location_id from u) and l.capacity - coalesce(f.n, 0) > 0
         and ((l.id = (select home_location_id from u) and coalesce(f.same_type, 1)) or f.same_type)
       order by coalesce(l.id = (select home_location_id from u), 0) desc, l.capacity - coalesce(f.n, 0), l.code limit 1`,
    )
    .bind(unitId)
    .first<string>("code");
}
