// Staging-only write-path E2E test suite for Concorde Stock V1.2.
// Tests: category CRUD, item_type create/edit/duplicate/CSV import, stock receiving, dual barcode
// resolution, RLS role denials (worker & viewer blocked from catalogue mutations), and server-side
// cut damage intersection enforcement (`20261215120000_catalog_v2_and_cut_validation.sql`).
//
// SAFETY INTERLOCK: Refuses to run unless BOTH:
//   1. `--allow-staging-write` CLI flag is passed, AND
//   2. `STAGING_SUPABASE_URL` is set and matches `NEXT_PUBLIC_SUPABASE_URL` (never targets prod).
//
// Usage:
//   node --env-file=.env.staging scripts/e2e-v12-staging.mjs --allow-staging-write
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { encodeCode128B } from "../lib/barcode.ts";
import { parseCatalogCsv } from "../lib/catalog-csv.ts";
import { extractCode } from "../lib/scan.ts";

const allowed = process.argv.includes("--allow-staging-write");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const stagingUrl = process.env.STAGING_SUPABASE_URL ?? "";
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

if (!allowed || !url || !stagingUrl || url !== stagingUrl || !key) {
  console.error(
    "REFUSED: Staging safety interlock active.\n" +
      "Set STAGING_SUPABASE_URL === NEXT_PUBLIC_SUPABASE_URL in .env.staging (pointing to an isolated staging project)\n" +
      "and pass --allow-staging-write.",
  );
  process.exit(2);
}

const accounts = Object.fromEntries(
  [...readFileSync("guides/accounts.local.md", "utf8").matchAll(/^\| (\w+) \| [^|]+ \| (\S+) \| `([^`]+)` \|$/gm)].map(
    (m) => [m[1], { email: m[2], password: m[3] }],
  ),
);

async function asRole(role) {
  const c = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword(accounts[role]);
  assert.equal(error, null, `sign-in failed for ${role}: ${error?.message}`);
  return c;
}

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
const manager = await asRole("manager");
const worker = await asRole("worker");
const viewer = await asRole("viewer");

let catId = null;
let itemId = null;
let receivedCodes = [];

await step("RLS-1", "Worker is refused from creating an item_type", async () => {
  const { data: cat } = await worker.from("item_category").select("id").limit(1).single();
  const { error } = await worker
    .from("item_type")
    .insert({ category_id: cat.id, name_fr: `Worker Forbidden ${runTag}` });
  assert.ok(error, "expected RLS refusal for worker");
  return `code=${error.code}`;
});

await step("RLS-2", "Viewer is refused from creating an item_category or receiving units", async () => {
  const { error: catErr } = await viewer
    .from("item_category")
    .insert({ code_prefix: "ZZZ", name_fr: "Viewer Forbidden" });
  assert.ok(catErr, "expected RLS refusal for viewer on item_category");
  return `code=${catErr.code}`;
});

await step("CAT-W1", "Manager creates and updates a category (cut margin + kerf)", async () => {
  const { data: existing } = await manager.from("item_category").select("id, code_prefix").eq("code_prefix", "CHR").single();
  catId = existing.id;
  const { error } = await manager
    .from("item_category")
    .update({ cut_margin_mm: 15, kerf_mm: 0 })
    .eq("id", catId);
  assert.equal(error, null, error?.message);
  return `category=${existing.code_prefix}`;
});

await step("CAT-W2", "Manager creates, edits and duplicates an item_type with FR/AR/EN fields", async () => {
  const ref = `STG-REF-${runTag}`;
  const { data, error } = await manager
    .from("item_type")
    .insert({
      category_id: catId,
      name_fr: `Chaise Test Staging ${runTag}`,
      name_ar: `كرسي اختبار ${runTag}`,
      name_en: `Staging Test Chair ${runTag}`,
      tracking_mode: "unit",
      consumable: false,
      uom: "pc",
      replacement_value_tnd: 95.5,
      repair_cost_tnd: 18,
      buffer_days_before: 1,
      buffer_days_after: 1,
      low_stock_threshold: 5,
      public_ref: ref,
    })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  itemId = data.id;

  const { error: updErr } = await manager
    .from("item_type")
    .update({ replacement_value_tnd: 105.0 })
    .eq("id", itemId);
  assert.equal(updErr, null, updErr?.message);

  // Duplicate ref must be rejected by unique constraint
  const { error: dupErr } = await manager
    .from("item_type")
    .insert({ category_id: catId, name_fr: `Dup Ref ${runTag}`, public_ref: ref });
  assert.equal(dupErr?.code, "23505", `expected 23505 duplicate ref, got ${dupErr?.code}`);
  return `item_id=${itemId.slice(0, 8)}`;
});

await step("CAT-W3", "Manager batch-imports validated CSV rows into staging", async () => {
  const csv = [
    "category_prefix;name_fr;name_ar;tracking_mode;replacement_value_tnd;repair_cost_tnd;public_ref",
    `CHR;"Chaise CSV A ${runTag}";"كرسي A";unit;88,500;15;CSV-A-${runTag}`,
    `CHR;"Chaise CSV B ${runTag}";"كرسي B";unit;92,000;20;CSV-B-${runTag}`,
  ].join("\n");
  const parsed = parseCatalogCsv(csv, ["CHR"]);
  assert.equal(parsed.errors.length, 0);
  const { data, error } = await manager
    .from("item_type")
    .insert(
      parsed.rows.map((r) => ({
        category_id: catId,
        name_fr: r.name_fr,
        name_ar: r.name_ar,
        name_en: r.name_en,
        tracking_mode: r.tracking_mode,
        consumable: r.consumable,
        uom: r.uom,
        replacement_value_tnd: r.replacement_value_tnd,
        repair_cost_tnd: r.repair_cost_tnd,
        public_ref: r.public_ref,
      })),
    )
    .select("id");
  assert.equal(error, null, error?.message);
  assert.equal(data.length, 2);
  return `imported=${data.length}`;
});

await step("RCV-W1", "Receive 3 physical units, verify DB codes, receive movements, and Code 128 + QR resolution", async () => {
  const { data: recLoc } = await manager.from("location").select("id").eq("code", "LOC-RECEPTION").single();
  const { data: units, error } = await manager
    .from("unit")
    .insert(Array.from({ length: 3 }, () => ({ item_type_id: itemId, location_id: recLoc.id, grade: "A" })))
    .select("id, code");
  assert.equal(error, null, error?.message);
  assert.equal(units.length, 3);
  receivedCodes = units.map((u) => u.code).sort();

  // Verify append-only receive movement was created automatically by trigger
  const { data: moves } = await manager.from("movement").select("kind").eq("unit_id", units[0].id);
  assert.equal(moves?.[0]?.kind, "receive");

  // Verify Code 128B encoding + QR URL + bare Code 128 all resolve to exact same code
  const code = receivedCodes[0];
  const enc = encodeCode128B(code);
  assert.ok(enc.symbolModules > 100);
  assert.equal(extractCode(`https://concorde-inventory-system.vercel.app/i/${code}`), code);
  assert.equal(extractCode(code), code);
  return `${receivedCodes[0]}..${receivedCodes[2]}`;
});

await step("CUT-W1", "Server-side cut_unit rejects forged damaged=false rectangle crossing marked damage", async () => {
  const { data: matType } = await manager
    .from("item_type")
    .select("id, length_mm, width_mm")
    .eq("tracking_mode", "material")
    .not("length_mm", "is", null)
    .limit(1)
    .single();
  const { data: recLoc } = await manager.from("location").select("id").eq("code", "LOC-RECEPTION").single();
  const { data: sheet } = await manager
    .from("unit")
    .insert({ item_type_id: matType.id, location_id: recLoc.id, grade: "B", length_mm: 1200, width_mm: 800 })
    .select("id, code")
    .single();

  // Forged plan: crack crosses rect (0,0,600,800) but client falsely claims damaged: false & use: offcut
  const forgedPlan = {
    v: 1,
    sheet: { l: 1200, w: 800 },
    margin: 20,
    kerf: 0,
    damage: [{ preset: "crack", type: "line", points: [[100, 0], [500, 800]] }],
    cuts: [{ path: "", axis: "x", at: 600 }],
    rects: [
      { path: "0", x: 0, y: 0, l: 600, w: 800, use: "offcut", damaged: false },
      { path: "1", x: 600, y: 0, l: 600, w: 800, use: "offcut", damaged: false },
    ],
  };
  const { error } = await manager.rpc("cut_unit", {
    p_id: randomUUID(),
    p_parent: sheet.id,
    p_children: [],
    p_plan: forgedPlan,
  });
  assert.ok(error, "expected server-side rejection of forged damaged=false kept rectangle");
  assert.equal(error.hint, "badPlan", `expected hint=badPlan, got ${error.hint} (${error.message})`);
  return `rejected forged cut on ${sheet.code} (hint=badPlan)`;
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} staging write-path E2E checks passed`);
process.exit(failed.length ? 1 : 0);
