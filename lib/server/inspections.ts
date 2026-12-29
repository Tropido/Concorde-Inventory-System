import { GRADES, TAGS, type Grade, type Tag } from "../data.ts";
import { Refusal, allow, can, change, newId, q, type Ctx, type Tx } from "./db.ts";
import { FILED, checkFiled, isLate } from "./movements.ts";
import type { Row } from "./schema.ts";

type Inspection = Row["inspection"];
export type NewInspection = { id?: string; grade_after: Grade; damage_tags?: Tag[]; photos?: string[]; note?: string | null; client_time?: string | null };
type Facts = { unit: Row["unit"]; duplicate?: boolean; newer?: boolean; /** The event of the unit's last return. */ returnedFrom?: string | null };

/** inspection_late, inspection_before_insert and inspection_after_insert: grades a unit. */
export function recordInspection(t: Tx, c: Ctx, i: NewInspection, f: Facts): Inspection {
  const u = f.unit;
  const tags = i.damage_tags ?? [];
  const photos = i.photos ?? [];
  if (f.duplicate) throw new Refusal("duplicate");
  if (f.newer && isLate(t, i.client_time ?? null)) throw new Refusal("stale"); // synced late: must not replace a newer one
  if (tags.some((x) => !TAGS.includes(x)) || !GRADES.includes(i.grade_after)) throw new Refusal("failed");
  const dropped = GRADES.indexOf(i.grade_after) > GRADES.indexOf(u.grade);
  if ((dropped || tags.length) && !photos.length) throw new Refusal("needPhoto");
  // Unchanged units are available at once; a team lead's own inspections approve themselves (still logged).
  const lead = can(c.me, "lead");
  const approved = lead || (i.grade_after === u.grade && !tags.length);
  const row = t.insert("inspection", {
    id: i.id ?? newId(),
    unit_id: u.id,
    grade_before: u.grade,
    grade_after: i.grade_after,
    damage_tags: tags,
    photos,
    inspector_id: c.me!.id,
    review_status: approved ? "approved" : "provisional",
    grade_reviewed: null,
    reviewer_id: lead ? c.me!.id : null,
    reviewed_at: approved ? t.now : null,
    note: i.note ?? null,
    client_time: i.client_time ?? null,
    created_at: t.now,
    // A return inspection belongs to the event the unit just came back from.
    event_id: u.status === "in_inspection" ? (f.returnedFrom ?? null) : null,
  });
  // A provisional grade blocks reservation until the evening review.
  t.update("unit", u, { grade: i.grade_after, damage_tags: tags, grade_provisional: !approved });
  return row;
}

export async function inspect(c: Ctx, unitCode: string, i: NewInspection & { id: string }) {
  allow(c, "write");
  await change(c, async (t) => {
    const [[units], [duplicate, newer, returnedFrom, filed]] = await t.look(
      [q("unit", "code = ?", unitCode)],
      [
        ["select count(*) from inspection where id = ?", i.id],
        ["select count(*) from inspection where unit_id = (select id from unit where code = ?) and coalesce(client_time, created_at) > ?", unitCode, i.client_time ?? null],
        ["select event_id from movement where unit_id = (select id from unit where code = ?) and kind = 'return' order by server_time desc limit 1", unitCode],
        [FILED, i.id],
      ],
    );
    checkFiled(filed);
    if (!units[0]) throw new Refusal("unknownUnit");
    recordInspection(t, c, i, { unit: units[0], duplicate: Number(duplicate) > 0, newer: Number(newer) > 0, returnedFrom: returnedFrom as string | null });
  });
}

/** inspection_before_review and inspection_after_review: provisional → approved | adjusted | rejected, once. */
export async function review(c: Ctx, id: string, status: "approved" | "adjusted" | "rejected", grade?: Grade) {
  const me = allow(c, "lead");
  await change(c, async (t) => {
    const [[i], [unit], newer] = await t.read(
      q("inspection", "id = ?", id),
      q("unit", "id = (select unit_id from inspection where id = ?)", id),
      q("inspection", "unit_id = (select unit_id from inspection where id = ?1) and created_at > (select created_at from inspection where id = ?1) limit 1", id),
    );
    if (!i) throw new Refusal("forbidden");
    if (i.review_status !== "provisional" || (status === "adjusted" && !grade)) throw new Refusal("failed");
    t.update("inspection", i, { review_status: status, grade_reviewed: status === "adjusted" ? grade! : null, reviewer_id: me.id, reviewed_at: t.now });
    if (newer.length) return; // only the latest inspection of a unit decides its grade
    t.update("unit", unit, {
      grade: status === "rejected" ? i.grade_before : status === "adjusted" ? grade! : i.grade_after,
      // shortcut: a rejected inspection clears the tags; keep tags_before on inspection if the previous tags must come back.
      damage_tags: status === "rejected" ? [] : i.damage_tags,
      grade_provisional: false,
    });
  });
}
