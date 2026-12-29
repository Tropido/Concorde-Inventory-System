import { TEST_ITEM_REF } from "../data.ts";
import { Refusal, allow, change, isDuplicate, newId, q, type Ctx, type Tx } from "./db.ts";
import type { Row } from "./schema.ts";

type ItemType = Row["item_type"];
/** What a manager may write on an item type (the old column grants). */
export type ItemTypeFields = Omit<ItemType, "id" | "category_id" | "created_at" | "description" | "archived" | "images">;

const addType = (t: Tx, category_id: string, f: ItemTypeFields) => t.insert("item_type", { ...f, id: newId(), category_id, created_at: t.now, description: null, archived: false, images: [] }).id;
/** Two item types may not share a public reference, nor two categories a prefix. */
async function unique<T>(column: string, hint: "duplicateRef" | "duplicatePrefix", work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    throw isDuplicate(err, column) ? new Refusal(hint) : err;
  }
}

export async function createItemTypes(c: Ctx, list: (ItemTypeFields & { category_id: string })[]): Promise<string[]> {
  allow(c, "manage");
  return unique("item_type.public_ref", "duplicateRef", change(c, async (t) => list.map(({ category_id, ...f }) => addType(t, category_id, f))));
}

export async function updateItemType(c: Ctx, id: string, f: ItemTypeFields) {
  allow(c, "manage");
  await unique("item_type.public_ref", "duplicateRef", change(c, async (t) => {
    const [[type]] = await t.read(q("item_type", "id = ?", id));
    if (!type) throw new Refusal("forbidden");
    t.update("item_type", type, f);
  }));
}

type CategoryFields = Pick<Row["item_category"], "name_fr" | "name_ar" | "name_en" | "cut_margin_mm" | "kerf_tenth_mm">;
export async function createCategory(c: Ctx, code_prefix: string, f: CategoryFields): Promise<string> {
  allow(c, "manage");
  return unique("item_category.code_prefix", "duplicatePrefix", change(c, async (t) => t.insert("item_category", { ...f, id: newId(), code_prefix, last_number: 0, created_at: t.now }).id));
}

/** Names and cutting defaults; the prefix is part of printed codes and never changes. */
export async function updateCategory(c: Ctx, id: string, f: CategoryFields) {
  allow(c, "manage");
  await change(c, async (t) => {
    const [[category]] = await t.read(q("item_category", "id = ?", id));
    if (!category) throw new Refusal("forbidden");
    t.update("item_category", category, f);
  });
}

export async function categoryIds(c: Ctx): Promise<{ id: string; code_prefix: string }[]> {
  allow(c, "read");
  return (await c.db.prepare("select id, code_prefix from item_category order by code_prefix").all<{ id: string; code_prefix: string }>()).results;
}
export async function testItemType(c: Ctx): Promise<string | null> {
  allow(c, "read");
  return c.db.prepare("select id from item_type where public_ref = ?").bind(TEST_ITEM_REF).first<string>("id");
}

/* ---------------------------------------------------------------- kits */

export async function addKit(c: Ctx, name_fr: string, name_ar: string | null) {
  allow(c, "manage");
  await change(c, async (t) => t.insert("kit", { id: newId(), name_fr, name_ar, name_en: null, archived: false, created_at: t.now }));
}

/** Sets the quantity of one item type in a kit; 0 removes it. */
export async function setKitLine(c: Ctx, kit_id: string, item_type_id: string, quantity: number) {
  allow(c, "manage");
  await change(c, async (t) => {
    const [[line]] = await t.read(q("kit_line", "kit_id = ? and item_type_id = ?", kit_id, item_type_id));
    if (line && quantity) t.update("kit_line", line, { quantity });
    else if (line) t.delete("kit_line", line);
    else if (quantity) t.insert("kit_line", { id: newId(), kit_id, item_type_id, quantity });
  });
}

export async function archiveKit(c: Ctx, id: string) {
  allow(c, "manage");
  await change(c, async (t) => {
    const [[kit]] = await t.read(q("kit", "id = ?", id));
    if (!kit) throw new Refusal("forbidden");
    t.update("kit", kit, { archived: true });
  });
}
