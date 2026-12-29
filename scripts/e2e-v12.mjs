// Write-path end-to-end checks for V1.2, through the deployed test Worker: categories, item types
// (create, edit, duplicate reference, CSV import), receiving, dual barcodes, refused roles, and the
// server's own damage check on a cut.
//   node scripts/e2e-v12.mjs --allow-staging-write
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { encodeCode128B } from "../lib/barcode.ts";
import { parseCatalogCsv } from "../lib/catalog-csv.ts";
import { extractCode } from "../lib/scan.ts";
import { act, asRole, form, interlock, ok, refused, sql } from "./worker.mjs";

interlock();

const results = [];
async function step(id, name, fn) {
  try {
    const detail = (await fn()) ?? "";
    results.push({ id, name, ok: true, detail });
    console.log(`PASS  ${id.padEnd(7)} ${name}${detail ? `  (${detail})` : ""}`);
  } catch (err) {
    results.push({ id, name, ok: false, detail: err?.message ?? String(err) });
    console.log(`FAIL  ${id.padEnd(7)} ${name}  (${err?.message ?? String(err)})`);
  }
}

const runTag = randomUUID().slice(0, 6).toUpperCase();
const [manager, worker, viewer, [chairs]] = await Promise.all([asRole("manager"), asRole("worker"), asRole("viewer"), sql`select id, name_fr, name_ar, name_en from item_category where code_prefix = 'CHR'`]);
const item = (more) => ({ category_id: chairs.id, tracking_mode: "unit", consumable: false, uom: "pc", replacement_value_tnd: 0, repair_cost_tnd: 0, buffer_days_before: 0, buffer_days_after: 0, ...more });
const countOf = async (name) => (await sql`select count(*) n from item_type where name_fr = ${name}`)[0].n;

let itemId = null;

await step("RLS-1", "Worker is refused from creating an item_type", async () => {
  const name = `Worker Forbidden ${runTag}`;
  refused(await act(worker, "createItemType", item({ name_fr: name })), "forbidden");
  assert.equal(await countOf(name), 0);
});

await step("RLS-2", "Viewer is refused from creating an item_category or receiving units", async () => {
  refused(await act(viewer, "createCategory", { code_prefix: "ZZZ", name_fr: "Viewer Forbidden" }), "forbidden");
  const [{ id }] = await sql`select id from item_type where public_ref = 'TEST-SCAN'`;
  refused(await act(viewer, "receive", id, 1, "A"), "forbidden");
  assert.equal((await sql`select count(*) n from item_category where code_prefix = 'ZZZ'`)[0].n, 0);
});

await step("CAT-W1", "Manager updates a category (cut margin + kerf)", async () => {
  const { id, ...names } = chairs;
  ok(await act(manager, "updateCategory", id, { ...names, cut_margin_mm: 15, kerf_mm: 0 }));
  const [c] = await sql`select cut_margin_mm, kerf_tenth_mm from item_category where id = ${id}`;
  assert.deepEqual(c, { cut_margin_mm: 15, kerf_tenth_mm: 0 });
});

await step("CAT-W2", "Manager creates, edits and duplicates an item_type with FR/AR/EN fields", async () => {
  const fields = item({
    name_fr: `Chaise Test Staging ${runTag}`,
    name_ar: `كرسي اختبار ${runTag}`,
    name_en: `Staging Test Chair ${runTag}`,
    replacement_value_tnd: 95.5,
    repair_cost_tnd: 18,
    buffer_days_before: 1,
    buffer_days_after: 1,
    low_stock_threshold: 5,
    public_ref: `STG-REF-${runTag}`,
  });
  itemId = ok(await act(manager, "createItemType", fields)).id;
  ok(await act(manager, "updateItemType", itemId, { ...fields, replacement_value_tnd: 105 }));
  const [saved] = await sql`select name_ar, name_en, replacement_value_millimes, repair_cost_millimes, low_stock_threshold_milli from item_type where id = ${itemId}`;
  assert.deepEqual(saved, { name_ar: fields.name_ar, name_en: fields.name_en, replacement_value_millimes: 105_000, repair_cost_millimes: 18_000, low_stock_threshold_milli: 5000 });
  const duplicate = await act(manager, "createItemType", { ...fields, name_fr: `Dup Ref ${runTag}` });
  assert.equal(duplicate.ok, false, "a second item with the same reference");
  assert.equal(await countOf(`Dup Ref ${runTag}`), 0);
  return `item_id=${itemId.slice(0, 8)} ${duplicate.error}`;
});

await step("CAT-W3", "Manager batch-imports validated CSV rows", async () => {
  const csv = [
    "category_prefix;name_fr;name_ar;tracking_mode;replacement_value_tnd;repair_cost_tnd;public_ref",
    `CHR;"Chaise CSV A ${runTag}";"كرسي A";unit;88,500;15;CSV-A-${runTag}`,
    `CHR;"Chaise CSV B ${runTag}";"كرسي B";unit;92,000;20;CSV-B-${runTag}`,
  ].join("\n");
  const parsed = parseCatalogCsv(csv, ["CHR"]);
  assert.equal(parsed.errors.length, 0);
  assert.equal(ok(await act(manager, "importItemTypes", parsed.rows)).imported, 2);
  assert.deepEqual((await sql`select replacement_value_millimes v from item_type where public_ref in ${[`CSV-A-${runTag}`, `CSV-B-${runTag}`]} order by v`).map((r) => r.v), [88_500, 92_000]);
});

await step("RCV-W1", "Receive 3 physical units, verify DB codes, receive movements, and Code 128 + QR resolution", async () => {
  const codes = ok(await act(manager, "receive", itemId, 3, "A")).codes.sort();
  assert.equal(new Set(codes).size, 3);
  assert.deepEqual((await sql`select m.kind from movement m join unit u on u.id = m.unit_id where u.code in ${codes}`).map((m) => m.kind), ["receive", "receive", "receive"]);
  const code = codes[0];
  assert.ok(encodeCode128B(code).symbolModules > 100);
  assert.equal(extractCode(`https://concorde-inventory-system.vercel.app/i/${code}`), code, "labels printed for the old address");
  assert.equal(extractCode(code), code);
  return `${codes[0]}..${codes[2]}`;
});

await step("CUT-W1", "The server rejects a forged damaged=false rectangle crossing marked damage", async () => {
  const sheet = { category_id: (await sql`select id from item_category where code_prefix = 'MIR'`)[0].id, tracking_mode: "material", length_mm: 1200, width_mm: 800, thickness_mm: 5, name_fr: `Plaque E2E ${runTag}`, public_ref: null };
  const { codes: [parent] } = ok(await act(manager, "createItemType", item(sheet), { quantity: 1, grade: "B" }));
  // The crack crosses the first rectangle, but the client falsely claims damaged: false and use: offcut.
  const plan = (rects) => ({
    v: 1,
    sheet: { l: 1200, w: 800 },
    margin: 20,
    kerf: 0,
    damage: [{ preset: "crack", type: "line", points: [[100, 0], [500, 800]] }],
    cuts: [{ path: "", axis: "x", at: 600 }],
    rects,
  });
  const half = (path, x, more) => ({ path, x, y: 0, l: 600, w: 800, use: "offcut", damaged: false, ...more });
  const cut = (id, rects) => act(manager, "cutWithPlan", form({ id, parent, plan: JSON.stringify(plan(rects)) }));
  refused(await cut(randomUUID(), [half("0", 0), half("1", 600)]), "badPlan");
  assert.equal((await sql`select status from unit where code = ${parent}`)[0].status, "available");
  return `refused on ${parent}`;
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} write-path checks passed`);
process.exit(failed.length ? 1 : 0);
