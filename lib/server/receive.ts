import { GRADES, type Grade } from "../data.ts";
import { Refusal, allow, change, newId, q, type Ctx, type Tx } from "./db.ts";
import { checkUnitPlace, recordMovement } from "./movements.ts";
import type { Row } from "./schema.ts";

export type NewUnit = { type: Row["item_type"]; category: Row["item_category"]; place: Row["location"]; grade: Grade } & Partial<
  Pick<Row["unit"], "parent_unit_id" | "length_mm" | "width_mm" | "thickness_mm" | "remaining_length_cm" | "contents_count" | "cost_millimes" | "is_offcut">
>;

/** unit_before_insert and unit_after_insert: the next number of the category, and the first history line. */
export function insertUnit(t: Tx, c: Ctx, u: NewUnit): Row["unit"] {
  checkUnitPlace(u.place);
  // Never reused: the counter only goes up, in the same batch as the unit that takes the number.
  t.update("item_category", u.category, { last_number: u.category.last_number + 1 }, false);
  const unit = t.insert("unit", {
    id: newId(),
    code: `CE-${u.category.code_prefix}-${String(u.category.last_number).padStart(6, "0")}`,
    item_type_id: u.type.id,
    parent_unit_id: u.parent_unit_id ?? null,
    length_mm: u.length_mm ?? null,
    width_mm: u.width_mm ?? null,
    thickness_mm: u.thickness_mm ?? null,
    remaining_length_cm: u.remaining_length_cm ?? null,
    contents_count: u.contents_count ?? null,
    grade: u.grade,
    grade_provisional: false,
    damage_tags: [],
    status: "available",
    location_id: u.place.id,
    owner: "Concorde Events",
    acquired_at: null,
    cost_millimes: u.cost_millimes ?? null,
    created_at: t.now,
    event_id: null,
    is_offcut: u.is_offcut ?? false,
  });
  recordMovement(t, c, { kind: "receive" }, { unit, to: u.place });
  return unit;
}

/** Creates `quantity` labelled units of an item type at reception. */
export async function receive(c: Ctx, itemTypeId: string, quantity: number, grade: Grade): Promise<string[]> {
  allow(c, "write");
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200 || !GRADES.includes(grade)) throw new Refusal("failed");
  return change(c, async (t) => {
    const [[type], [category], [place]] = await t.read(
      q("item_type", "id = ?", itemTypeId),
      q("item_category", "id = (select category_id from item_type where id = ?)", itemTypeId),
      q("location", "code = 'LOC-RECEPTION'"),
    );
    if (!place) throw new Refusal("unknownSlot");
    if (!type) throw new Refusal("failed");
    return Array.from({ length: quantity }, () => insertUnit(t, c, { type, category, place, grade }).code).sort();
  });
}
