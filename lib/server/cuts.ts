import { checkPlan, damaged, type Box, type Damage, type PlanRect, type Pt } from "../cut.ts";
import { GRADES } from "../data.ts";
import { Refusal, allow, change, q, type Ctx } from "./db.ts";
import { recordMovement } from "./movements.ts";
import { insertUnit } from "./receive.ts";
import type { Json, Row } from "./schema.ts";

const bad = () => new Refusal("badPlan");
/** A finite number, also when it arrives as text (the old database accepted both). */
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN;
  if (!Number.isFinite(n) || Math.abs(n) > 1e6) throw bad();
  return n;
};
const point = (v: unknown): Pt => {
  if (!Array.isArray(v)) throw bad();
  return [num(v[0]), num(v[1])];
};

/** The damage marks of a plan in the shape lib/cut.ts measures; anything malformed refuses the plan. */
function readDamage(raw: unknown): Damage[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw bad();
  return raw.flatMap((d): Damage[] => {
    if (!d || typeof d !== "object" || Array.isArray(d)) throw bad();
    if (d.type === "circle") return [{ preset: "hole", type: "circle", c: point(d.c), r: Math.max(0, num(d.r ?? 0)) }];
    const points = d.points ?? d.pts;
    if (points === undefined || points === null) return [];
    if (!Array.isArray(points)) throw bad();
    if (!points.length) return [];
    return [d.type === "polygon" ? { preset: "corner", type: "polygon", points: points.map(point) } : { preset: "free", type: "line", points: points.map(point) }];
  });
}

type PlanInput = Record<string, unknown>;
/** The checks of cut_unit on a plan that comes from a phone: nothing in it is trusted. */
export function readPlan(plan: PlanInput, parent: { l: number; w: number }) {
  const sheet = plan.sheet as PlanInput | undefined;
  if (String(plan.v) !== "1" || !Array.isArray(plan.rects) || plan.rects.length < 1 || plan.rects.length > 200 || !sheet || typeof sheet !== "object") throw bad();
  const [l, w] = [num(sheet.l), num(sheet.w)];
  if (!((l === parent.l && w === parent.w) || (l === parent.w && w === parent.l))) throw bad(); // a plan for another size
  // A hair over the margin, so a piece exactly on it is refused whatever the rounding.
  const margin = Math.max(0, num(plan.margin ?? 0)) + 1e-9;
  const damage = readDamage(plan.damage);
  const rects = plan.rects.map((r: PlanInput) => {
    if (!r || typeof r !== "object") throw bad();
    const box: Box = { x: num(r.x), y: num(r.y), l: num(r.l), w: num(r.w) };
    const use = r.use as PlanRect["use"];
    if (!["child", "offcut", "waste"].includes(use)) throw bad();
    if (r.grade != null && !GRADES.includes(r.grade as PlanRect["grade"] & string)) throw bad();
    if (use !== "waste" && damaged(box, damage, margin)) throw bad(); // measured here, whatever the phone says
    return { raw: r, ...box, path: "", use, damaged: r.damaged === true, item_type_id: r.item_type_id as string | undefined, grade: r.grade as PlanRect["grade"] };
  });
  if (checkPlan({ l, w }, rects)) throw bad();
  return rects;
}

/**
 * Turns one material piece into smaller ones: the parent becomes "transformed", each child points to it,
 * and the plan is stored with the new codes. `id` is the phone's UUID, also the cut movement's id.
 */
export async function cutUnit(c: Ctx, id: string, unitCode: string, plan: PlanInput): Promise<string[]> {
  const me = allow(c, "write");
  return change(c, async (t) => {
    const [[[parent], [parentType], [category], [workshop], types], [duplicate]] = await t.look(
      [
        q("unit", "code = ?", unitCode),
        q("item_type", "id = (select item_type_id from unit where code = ?)", unitCode),
        q("item_category", "id = (select t.category_id from unit u join item_type t on t.id = u.item_type_id where u.code = ?)", unitCode),
        q("location", "code = 'LOC-WORKSHOP'"),
        q("item_type", "tracking_mode = 'material' and id in (select value from json_each(?))", JSON.stringify(Array.isArray(plan.rects) ? plan.rects.map((r) => (typeof r?.item_type_id === "string" ? r.item_type_id : null)) : [])),
      ],
      [["select count(*) from movement where id = ?", id]],
    );
    if (!parent) throw new Refusal("unknownUnit");
    if (Number(duplicate)) throw new Refusal("duplicate");
    if (parentType.tracking_mode !== "material") throw new Refusal("notMaterial");
    if (parent.grade_provisional) throw new Refusal("provisional");
    if (!["available", "in_inspection"].includes(parent.status)) throw new Refusal("notAvailable");
    if (!workshop) throw new Refusal("failed");
    const [length, width] = [parent.length_mm ?? parentType.length_mm ?? 0, parent.width_mm ?? parentType.width_mm ?? 0];
    const rects = readPlan(plan, { l: length, w: width });
    const typeOf = new Map(types.map((x) => [x.id, x]));
    if (rects.some((r) => r.use === "child" && !typeOf.has(r.item_type_id!))) throw bad();

    // A child may be of another category than its parent; each category numbers its own units.
    const others = [...new Set(rects.filter((r) => r.use === "child").map((r) => typeOf.get(r.item_type_id!)!.category_id))].filter((x) => x !== category.id);
    const categories = new Map<string, Row["item_category"]>([[category.id, category]]);
    if (others.length) for (const x of (await t.read(q("item_category", "id in (select value from json_each(?))", JSON.stringify(others))))[0]) categories.set(x.id, x);

    recordMovement(t, c, { id, kind: "cut" }, { unit: parent });
    const codes: string[] = [];
    let kept = 0; // in 1/100 mm², from sides in 1/10 mm: whole numbers, so nothing is lost
    const out = rects.map(({ raw, ...r }) => {
      if (r.use === "waste") return raw;
      const type = r.use === "offcut" ? parentType : typeOf.get(r.item_type_id!)!;
      const { code } = insertUnit(t, c, {
        type, category: categories.get(type.category_id)!, place: workshop, grade: r.grade ?? "B", parent_unit_id: parent.id,
        length_mm: Math.round(Math.max(r.l, r.w)), width_mm: Math.round(Math.min(r.l, r.w)), thickness_mm: parent.thickness_mm ?? parentType.thickness_mm, is_offcut: r.use === "offcut",
      });
      codes.push(code);
      kept += r.l * r.w * 100;
      return { ...raw, code };
    });
    const usable_mm2 = Math.round(Math.round(kept) / 100);
    const waste_mm2 = Math.round((length * width * 100 - Math.round(kept)) / 100);
    t.insert("transformation", {
      id, parent_unit_id: parent.id, plan: { ...plan, rects: out, usable_mm2, waste_mm2 } as Json, photo_path: (plan.photo as string) || null,
      usable_mm2, waste_mm2, operator_id: me.id, created_at: t.now,
    });
    return codes;
  });
}

/** The codes an already recorded cut made: the answer to the same cut sent twice. */
export async function codesOfCut(c: Ctx, id: string): Promise<string[]> {
  allow(c, "read");
  const plan = await c.db.prepare("select plan from transformation where id = ?").bind(id).first<string>("plan");
  const rects = plan ? ((JSON.parse(plan) as { rects?: { code?: string }[] }).rects ?? []) : [];
  return rects.flatMap((r) => (r.code ? [r.code] : []));
}
