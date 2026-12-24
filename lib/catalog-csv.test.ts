import test from "node:test";
import assert from "node:assert/strict";
import { catalogCsvTemplate, exportCatalogCsv, parseCatalogCsv } from "./catalog-csv.ts";

const PREFIXES = ["CHR", "TBL", "MIR", "WOD", "PAP"];

test("parses standard comma CSV with UTF-8 BOM and French/Arabic/English names", () => {
  const csv = catalogCsvTemplate();
  const res = parseCatalogCsv(csv, PREFIXES);
  assert.equal(res.delimiter, ",");
  assert.equal(res.errors.length, 0);
  assert.equal(res.rows.length, 2);
  assert.equal(res.rows[0].category_prefix, "CHR");
  assert.equal(res.rows[0].name_fr, "Chaise Tiffany argent");
  assert.equal(res.rows[0].name_ar, "كرسي تيفاني فضي");
  assert.equal(res.rows[0].replacement_value_tnd, 85);
  assert.equal(res.rows[1].tracking_mode, "material");
  assert.equal(res.rows[1].length_mm, 1800);
  assert.equal(res.rows[1].thickness_mm, 5);
});

test("auto-detects French Excel semicolon CSV and comma decimals", () => {
  const csv = [
    "categorie;nom_fr;mode;valeur_tnd;reparation_tnd;consommable",
    'PAP;"Papier satiné, blanc";roll;42,500;0;oui',
  ].join("\r\n");
  const res = parseCatalogCsv(csv, PREFIXES);
  assert.equal(res.delimiter, ";");
  assert.equal(res.errors.length, 0);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].name_fr, "Papier satiné, blanc");
  assert.equal(res.rows[0].uom, "m");
  assert.equal(res.rows[0].consumable, true);
  assert.equal(res.rows[0].replacement_value_tnd, 42.5);
});

test("rejects unknown categories, duplicate refs, out-of-range buffers, and missing names", () => {
  const csv = [
    "category_prefix,name_fr,buffer_days_before,public_ref",
    "ZZZ,Chaise inconnue,0,REF-1",
    "CHR,,0,REF-2",
    "CHR,Chaise valide,45,REF-3",
    "CHR,Chaise doublon,1,EXISTING-REF",
    "CHR,Chaise OK,2,REF-OK",
  ].join("\n");
  const res = parseCatalogCsv(csv, PREFIXES, ["existing-ref"]);
  assert.equal(res.rows.length, 1);
  assert.equal(res.rows[0].name_fr, "Chaise OK");
  assert.deepEqual(
    res.errors.map((e) => `${e.line}:${e.code}`),
    ["2:unknownCategory", "3:missingName", "4:invalidBuffer", "5:duplicateRef"],
  );
});

test("exportCatalogCsv round-trips cleanly through parseCatalogCsv", () => {
  const exported = exportCatalogCsv([
    {
      category_prefix: "CHR",
      name_fr: 'Chaise "Royale", dorée',
      name_ar: "كرسي ملكي",
      name_en: "Royal Chair",
      tracking_mode: "unit",
      consumable: false,
      premium: true,
      uom: "pc",
      length_mm: null,
      width_mm: null,
      thickness_mm: null,
      replacement_value_tnd: 120.5,
      repair_cost_tnd: 25,
      buffer_days_before: 1,
      buffer_days_after: 1,
      low_stock_threshold: 20,
      public_ref: "ROY-01",
      total: 100,
      rentable: 96,
      out_now: 24,
    },
  ]);
  const parsed = parseCatalogCsv(exported, PREFIXES);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].name_fr, 'Chaise "Royale", dorée');
  assert.equal(parsed.rows[0].replacement_value_tnd, 120.5);
});

test("exportCatalogCsv neutralizes spreadsheet formula injection", () => {
  const exported = exportCatalogCsv([
    {
      category_prefix: "CHR",
      name_fr: "=CMD|' /C calc'!A0",
      name_ar: null,
      name_en: "+SUM(A1:A2)",
      tracking_mode: "unit",
      consumable: false,
      premium: false,
      uom: "pc",
      length_mm: null,
      width_mm: null,
      thickness_mm: null,
      replacement_value_tnd: 10,
      repair_cost_tnd: 0,
      buffer_days_before: 0,
      buffer_days_after: 0,
      low_stock_threshold: null,
      public_ref: "@REF",
      total: 0,
      rentable: 0,
      out_now: 0,
    },
  ]);
  assert.match(exported, /'=CMD/);
  assert.match(exported, /'\+SUM/);
  assert.match(exported, /'@REF/);
});
