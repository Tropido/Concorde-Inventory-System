import type { Grade } from "../data.ts";
import { Refusal, allow, change, newId, q, type Ctx } from "./db.ts";
import { recordInspection } from "./inspections.ts";
import { insertLocation } from "./locations.ts";
import { recordMovement } from "./movements.ts";
import type { Row } from "./schema.ts";

/** A repairer or cleaner, with its own place in the location tree (provider_location). */
export async function addProvider(c: Ctx, p: Pick<Row["provider"], "name" | "service" | "phone" | "address">) {
  allow(c, "lead");
  await change(c, async (t) => {
    const [[counter]] = await t.read(q("counter", "name = 'provider'"));
    t.update("counter", counter, { value: counter.value + 1 });
    const place = insertLocation(t, { kind: "provider", segment: `PRV${counter.value}`, name: p.name }, null);
    t.insert("provider", { ...p, id: newId(), location_id: place.id, created_at: t.now });
  });
}

export type NewOrder = Pick<Row["service_order"], "id" | "kind" | "provider_id" | "expected_return" | "estimated_cost_millimes" | "reason"> & { units: string[] };
/** Sends units to the workshop or to a provider: one order, one movement per unit, all or nothing. */
export async function openServiceOrder(c: Ctx, { units: codes, ...o }: NewOrder) {
  const me = allow(c, "lead");
  if (codes.length < 1 || codes.length > 200) throw new Refusal("unknownUnit");
  await change(c, async (t) => {
    const [[known], units, [place]] = await t.read(
      q("service_order", "id = ?", o.id),
      q("unit", "code in (select value from json_each(?))", JSON.stringify(codes)),
      o.provider_id ? q("location", "id = (select location_id from provider where id = ?)", o.provider_id) : q("location", "code = 'LOC-WORKSHOP'"),
    );
    if (known) throw new Refusal("duplicate");
    if (units.length !== new Set(codes).size) throw new Refusal("unknownUnit");
    if (!place) throw new Refusal("failed");
    t.insert("service_order", { ...o, actual_cost_millimes: null, created_by: me.id, created_at: t.now, closed_at: null });
    for (const unit of units) t.insert("service_order_unit", { order_id: o.id, unit_id: unit.id, grade_after: null, returned_at: null });
    for (const unit of units) recordMovement(t, c, { kind: "service_out", note: o.reason }, { unit, to: place });
  });
}

/** One unit back from service, at reception with its new grade, ready to be put away. */
export async function returnServiceUnit(c: Ctx, orderId: string, unitId: string, grade: Grade) {
  allow(c, "lead");
  await change(c, async (t) => {
    const [[line], [order], [unit], [reception], waiting] = await t.read(
      q("service_order_unit", "order_id = ? and unit_id = ? and returned_at is null", orderId, unitId),
      q("service_order", "id = ?", orderId),
      q("unit", "id = ?", unitId),
      q("location", "code = 'LOC-RECEPTION'"),
      q("service_order_unit", "order_id = ? and unit_id <> ? and returned_at is null", orderId, unitId),
    );
    if (!line) return; // sent twice
    if (!reception) throw new Refusal("failed");
    t.update("service_order_unit", line, { returned_at: t.now, grade_after: grade });
    recordMovement(t, c, { kind: "service_in" }, { unit, to: reception });
    // A lower grade needs a photo: refused with needPhoto.
    if (unit.grade !== grade || unit.grade_provisional || (unit.damage_tags as string[]).length) recordInspection(t, c, { grade_after: grade }, { unit });
    if (!waiting.length) t.update("service_order", order, { closed_at: t.now });
  });
}

export async function setServiceCost(c: Ctx, orderId: string, actual_cost_millimes: number | null) {
  allow(c, "lead");
  await change(c, async (t) => {
    const [[order]] = await t.read(q("service_order", "id = ?", orderId));
    if (!order) throw new Refusal("forbidden");
    t.update("service_order", order, { actual_cost_millimes });
  });
}
