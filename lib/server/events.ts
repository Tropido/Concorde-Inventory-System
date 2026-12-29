import { RANKS, type Grade, type Rank } from "../data.ts";
import { Refusal, allow, change, newId, q, type Ctx, type Tx } from "./db.ts";
import type { Row } from "./schema.ts";

type Event = Row["event"];
/** Lines can change only while nothing has left the warehouse (event_open). */
const isOpen = (e: Event) => ["reservation", "picking"].includes(e.status);

export type NewEvent = Pick<Event, "name" | "kind" | "venue" | "city" | "out_date" | "event_date" | "return_date" | "deposit_millimes" | "deposit_received_at"> & {
  client: { name: string; type: Row["client"]["type"]; rank?: Rank; phone: string | null };
};
/** Books an event for a client, created when the name is new. Returns the generated code (event_code). */
export async function createEvent(c: Ctx, { client: who, ...e }: NewEvent): Promise<string> {
  const me = allow(c, "manage");
  return change(c, async (t) => {
    const [known, [counter]] = await t.read(q("client", "name = ? limit 1", who.name), q("counter", "name = 'event_code'"));
    const client = known[0] ?? t.insert("client", { id: newId(), name: who.name, type: who.type, phone: who.phone, external_id: null, created_at: t.now, rank: who.rank ?? "iron" });
    t.update("counter", counter, { value: counter.value + 1 });
    return t.insert("event", {
      ...e, id: newId(), code: `EVT-${t.now.slice(0, 4)}-${String(counter.value).padStart(3, "0")}`, client_id: client.id, status: "reservation",
      deposit_deducted_millimes: null, created_by: me.id, created_at: t.now,
    }).code;
  });
}

/** reservation_line_rank: premium items are refused when the line is added, not on picking day. */
function addLine(t: Tx, event: Event, rule: Row["rank_rule"], type: Row["item_type"] | undefined, quantity: number) {
  if (!type) throw new Refusal("failed");
  if (type.premium && !rule.premium) throw new Refusal("rankPremium");
  if (!isOpen(event)) throw new Refusal("forbidden");
  t.insert("reservation_line", { id: newId(), event_id: event.id, item_type_id: type.id, quantity });
}
const RULE_OF_EVENT = "rank = (select c.rank from client c join event e on e.client_id = c.id where e.id = ?)";

/** Sets a reservation line's quantity; 0 removes the line. */
export async function setLine(c: Ctx, eventId: string, itemTypeId: string, quantity: number) {
  allow(c, "manage");
  await change(c, async (t) => {
    const [[event], [rule], [type], [line]] = await t.read(
      q("event", "id = ?", eventId), q("rank_rule", RULE_OF_EVENT, eventId), q("item_type", "id = ?", itemTypeId),
      q("reservation_line", "event_id = ? and item_type_id = ?", eventId, itemTypeId),
    );
    if (!event) throw new Refusal("forbidden");
    if (!line) return void (quantity && addLine(t, event, rule, type, quantity));
    if (!isOpen(event)) throw new Refusal("forbidden");
    if (quantity) t.update("reservation_line", line, { quantity });
    else t.delete("reservation_line", line);
  });
}

/** Reserving a kit reserves its components, on top of what the event already has: all or nothing. */
export async function reserveKit(c: Ctx, eventId: string, kitId: string, times: number) {
  allow(c, "manage");
  await change(c, async (t) => {
    const [[event], [rule], parts, types, lines] = await t.read(
      q("event", "id = ?", eventId), q("rank_rule", RULE_OF_EVENT, eventId), q("kit_line", "kit_id = ?", kitId),
      q("item_type", "id in (select item_type_id from kit_line where kit_id = ?)", kitId), q("reservation_line", "event_id = ?", eventId),
    );
    if (!(times >= 1 && times <= 1000) || !parts.length) throw new Refusal("emptyKit");
    if (!event) throw new Refusal("forbidden");
    if (!rule.premium && types.some((x) => x.premium)) throw new Refusal("rankPremium");
    if (!isOpen(event)) throw new Refusal("forbidden");
    for (const p of parts) {
      const line = lines.find((l) => l.item_type_id === p.item_type_id);
      if (line) t.update("reservation_line", line, { quantity: line.quantity + p.quantity * times });
      else addLine(t, event, rule, types.find((x) => x.id === p.item_type_id), p.quantity * times);
    }
  });
}

export async function setClientRank(c: Ctx, clientId: string, rank: Rank) {
  allow(c, "manage");
  if (!RANKS.includes(rank)) throw new Refusal("failed");
  await change(c, async (t) => {
    const [[client]] = await t.read(q("client", "id = ?", clientId));
    if (!client) throw new Refusal("forbidden");
    t.update("client", client, { rank });
  });
}

/** The lowest grade a rank accepts and whether it may book premium items. */
export async function setRankRule(c: Ctx, rank: Rank, max_grade: Extract<Grade, "A" | "B" | "C">, premium: boolean) {
  allow(c, "admin");
  await change(c, async (t) => {
    const [[rule]] = await t.read(q("rank_rule", "rank = ?", rank));
    if (!rule) throw new Refusal("forbidden");
    t.update("rank_rule", rule, { max_grade, premium });
  });
}

/** The manager's charge for one damaged or missing unit; null waives it. */
export async function decideDamage(c: Ctx, event_id: string, unit_id: string, charged_millimes: number | null) {
  const me = allow(c, "manage");
  await change(c, async (t) => {
    const [[known]] = await t.read(q("damage_record", "event_id = ? and unit_id = ?", event_id, unit_id));
    const decision = { charged_millimes, waived: charged_millimes === null, decided_by: me.id, decided_at: t.now };
    if (known) t.update("damage_record", known, decision);
    else t.insert("damage_record", { id: newId(), event_id, unit_id, ...decision });
  });
}

/** Closes the event with the amount kept from the deposit. */
export async function closeEvent(c: Ctx, eventId: string, deposit_deducted_millimes: number) {
  allow(c, "manage");
  await change(c, async (t) => {
    const [[event]] = await t.read(q("event", "id = ?", eventId));
    if (!event) throw new Refusal("forbidden");
    t.update("event", event, { status: "closed", deposit_deducted_millimes });
  });
}
