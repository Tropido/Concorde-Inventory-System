/**
 * Catalogue CSV import/export engine (Roadmap V2 §1.1).
 * Pure, dependency-free RFC-4180 parser & serializer supporting both comma (international) and
 * semicolon (French Excel) delimiters, UTF-8 BOM, quoted fields and strict schema validation.
 */

export type TrackingMode = "unit" | "material" | "roll" | "crate";
export type Uom = "pc" | "m2" | "m";

export type CatalogCsvRow = {
  line: number;
  category_prefix: string;
  name_fr: string;
  name_ar: string | null;
  name_en: string | null;
  tracking_mode: TrackingMode;
  consumable: boolean;
  premium: boolean;
  uom: Uom;
  length_mm: number | null;
  width_mm: number | null;
  thickness_mm: number | null;
  replacement_value_tnd: number;
  repair_cost_tnd: number;
  buffer_days_before: number;
  buffer_days_after: number;
  low_stock_threshold: number | null;
  public_ref: string | null;
};

export type CatalogCsvError = {
  line: number;
  field: string;
  code:
    | "missingName"
    | "invalidPrefix"
    | "unknownCategory"
    | "invalidMode"
    | "invalidUom"
    | "invalidNumber"
    | "invalidBuffer"
    | "duplicateRef";
};

export type CatalogCsvParseResult = {
  delimiter: "," | ";";
  rows: CatalogCsvRow[];
  errors: CatalogCsvError[];
  totalDataLines: number;
};

const MODES = new Set<TrackingMode>(["unit", "material", "roll", "crate"]);
const UOMS = new Set<Uom>(["pc", "m2", "m"]);
const PREFIX_RE = /^[A-Z]{3}$/;

export const CSV_TEMPLATE_HEADERS = [
  "category_prefix",
  "name_fr",
  "name_ar",
  "name_en",
  "tracking_mode",
  "consumable",
  "uom",
  "length_mm",
  "width_mm",
  "thickness_mm",
  "replacement_value_tnd",
  "repair_cost_tnd",
  "buffer_days_before",
  "buffer_days_after",
  "low_stock_threshold",
  "public_ref",
  "premium",
] as const;

const HEADER_ALIASES: Record<string, (typeof CSV_TEMPLATE_HEADERS)[number]> = {
  category_prefix: "category_prefix",
  category: "category_prefix",
  categorie: "category_prefix",
  prefix: "category_prefix",
  code_prefix: "category_prefix",
  name_fr: "name_fr",
  nom_fr: "name_fr",
  nom: "name_fr",
  name: "name_fr",
  name_ar: "name_ar",
  nom_ar: "name_ar",
  name_en: "name_en",
  nom_en: "name_en",
  tracking_mode: "tracking_mode",
  mode: "tracking_mode",
  suivi: "tracking_mode",
  consumable: "consumable",
  consommable: "consumable",
  uom: "uom",
  unite: "uom",
  length_mm: "length_mm",
  longueur_mm: "length_mm",
  width_mm: "width_mm",
  largeur_mm: "width_mm",
  thickness_mm: "thickness_mm",
  epaisseur_mm: "thickness_mm",
  replacement_value_tnd: "replacement_value_tnd",
  valeur_tnd: "replacement_value_tnd",
  value_tnd: "replacement_value_tnd",
  repair_cost_tnd: "repair_cost_tnd",
  reparation_tnd: "repair_cost_tnd",
  buffer_days_before: "buffer_days_before",
  tampon_avant: "buffer_days_before",
  buffer_days_after: "buffer_days_after",
  tampon_apres: "buffer_days_after",
  low_stock_threshold: "low_stock_threshold",
  seuil_alerte: "low_stock_threshold",
  public_ref: "public_ref",
  ref: "public_ref",
  reference: "public_ref",
  premium: "premium",
};

/** Detect comma vs semicolon from the header line (ignoring characters inside quotes). */
export function detectDelimiter(headerLine: string): "," | ";" {
  let commas = 0;
  let semis = 0;
  let quoted = false;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') quoted = !quoted;
    else if (!quoted) {
      if (ch === ",") commas++;
      else if (ch === ";") semis++;
    }
  }
  return semis > commas ? ";" : ",";
}

/** Parse RFC-4180 CSV text into rows of strings (handles multiline quoted values and escaped ""). */
export function parseCsvMatrix(raw: string, delimiter?: "," | ";"): { delimiter: "," | ";"; matrix: string[][] } {
  const clean = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const firstNl = clean.search(/\r?\n/);
  const firstLine = firstNl === -1 ? clean : clean.slice(0, firstNl);
  const sep = delimiter ?? detectDelimiter(firstLine);

  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }
  return { delimiter: sep, matrix };
}

function parseBool(v: string): boolean {
  const s = v.trim().toLowerCase();
  return s === "true" || s === "1" || s === "yes" || s === "oui" || s === "vrai";
}

function parseOptPosInt(v: string): { ok: true; value: number | null } | { ok: false } {
  const s = v.trim();
  if (!s) return { ok: true, value: null };
  const n = Number(s.replace(",", "."));
  if (!Number.isInteger(n) || n <= 0 || n > 100_000) return { ok: false };
  return { ok: true, value: n };
}

function parseOptNonNegNum(v: string, fallback: number | null): { ok: true; value: number | null } | { ok: false } {
  const s = v.trim();
  if (!s) return { ok: true, value: fallback };
  const n = Number(s.replace(/\s+/g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n >= 1e9) return { ok: false };
  return { ok: true, value: Math.round(n * 1000) / 1000 };
}

function parseBuffer(v: string): { ok: true; value: number } | { ok: false } {
  const s = v.trim();
  if (!s) return { ok: true, value: 0 };
  const n = Number(s);
  if (!Number.isInteger(n) || n < 0 || n > 30) return { ok: false };
  return { ok: true, value: n };
}

export function defaultUomForMode(mode: TrackingMode): Uom {
  if (mode === "material") return "m2";
  if (mode === "roll") return "m";
  return "pc";
}

/**
 * Parses and validates a catalogue CSV against the known category prefixes and existing public_refs.
 */
export function parseCatalogCsv(
  raw: string,
  validPrefixes: Iterable<string>,
  existingPublicRefs: Iterable<string> = [],
): CatalogCsvParseResult {
  const prefixSet = new Set(Array.from(validPrefixes, (p) => p.toUpperCase()));
  const seenRefs = new Set(Array.from(existingPublicRefs, (r) => r.trim().toLowerCase()).filter(Boolean));
  const { delimiter, matrix } = parseCsvMatrix(raw);
  if (matrix.length === 0) return { delimiter, rows: [], errors: [], totalDataLines: 0 };

  const headers = matrix[0].map((h) => {
    const key = h
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
    return HEADER_ALIASES[key] ?? null;
  });

  const rows: CatalogCsvRow[] = [];
  const errors: CatalogCsvError[] = [];
  let totalDataLines = 0;

  for (let r = 1; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (rawRow.every((c) => !c.trim())) continue;
    totalDataLines++;
    const line = r + 1;

    const get = (field: (typeof CSV_TEMPLATE_HEADERS)[number]) => {
      const idx = headers.indexOf(field);
      return idx === -1 ? "" : (rawRow[idx] ?? "").trim();
    };

    const rowErrors: CatalogCsvError[] = [];
    const nameFr = get("name_fr").slice(0, 160);
    if (!nameFr) rowErrors.push({ line, field: "name_fr", code: "missingName" });

    const prefix = get("category_prefix").toUpperCase();
    if (!PREFIX_RE.test(prefix)) {
      rowErrors.push({ line, field: "category_prefix", code: "invalidPrefix" });
    } else if (!prefixSet.has(prefix)) {
      rowErrors.push({ line, field: "category_prefix", code: "unknownCategory" });
    }

    const modeRaw = (get("tracking_mode").toLowerCase() || "unit") as TrackingMode;
    if (!MODES.has(modeRaw)) rowErrors.push({ line, field: "tracking_mode", code: "invalidMode" });
    const mode: TrackingMode = MODES.has(modeRaw) ? modeRaw : "unit";

    const uomRaw = (get("uom").toLowerCase() || defaultUomForMode(mode)) as Uom;
    if (!UOMS.has(uomRaw)) rowErrors.push({ line, field: "uom", code: "invalidUom" });
    const uom: Uom = UOMS.has(uomRaw) ? uomRaw : defaultUomForMode(mode);

    const len = parseOptPosInt(get("length_mm"));
    if (!len.ok) rowErrors.push({ line, field: "length_mm", code: "invalidNumber" });
    const wid = parseOptPosInt(get("width_mm"));
    if (!wid.ok) rowErrors.push({ line, field: "width_mm", code: "invalidNumber" });
    const thk = parseOptPosInt(get("thickness_mm"));
    if (!thk.ok) rowErrors.push({ line, field: "thickness_mm", code: "invalidNumber" });

    const val = parseOptNonNegNum(get("replacement_value_tnd"), 0);
    if (!val.ok) rowErrors.push({ line, field: "replacement_value_tnd", code: "invalidNumber" });
    const rep = parseOptNonNegNum(get("repair_cost_tnd"), 0);
    if (!rep.ok) rowErrors.push({ line, field: "repair_cost_tnd", code: "invalidNumber" });
    const low = parseOptNonNegNum(get("low_stock_threshold"), null);
    if (!low.ok) rowErrors.push({ line, field: "low_stock_threshold", code: "invalidNumber" });

    const bufB = parseBuffer(get("buffer_days_before"));
    if (!bufB.ok) rowErrors.push({ line, field: "buffer_days_before", code: "invalidBuffer" });
    const bufA = parseBuffer(get("buffer_days_after"));
    if (!bufA.ok) rowErrors.push({ line, field: "buffer_days_after", code: "invalidBuffer" });

    const pubRef = get("public_ref") || null;
    if (pubRef) {
      const refKey = pubRef.toLowerCase();
      if (seenRefs.has(refKey)) {
        rowErrors.push({ line, field: "public_ref", code: "duplicateRef" });
      } else {
        seenRefs.add(refKey);
      }
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      continue;
    }

    rows.push({
      line,
      category_prefix: prefix,
      name_fr: nameFr,
      name_ar: get("name_ar").slice(0, 160) || null,
      name_en: get("name_en").slice(0, 160) || null,
      tracking_mode: mode,
      consumable: parseBool(get("consumable")) || mode === "roll",
      premium: parseBool(get("premium")),
      uom,
      length_mm: len.ok ? len.value : null,
      width_mm: wid.ok ? wid.value : null,
      thickness_mm: thk.ok ? thk.value : null,
      replacement_value_tnd: val.ok && val.value != null ? val.value : 0,
      repair_cost_tnd: rep.ok && rep.value != null ? rep.value : 0,
      buffer_days_before: bufB.ok ? bufB.value : 0,
      buffer_days_after: bufA.ok ? bufA.value : 0,
      low_stock_threshold: low.ok ? low.value : null,
      public_ref: pubRef,
    });
  }

  return { delimiter, rows, errors, totalDataLines };
}

function csvCell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Neutralize spreadsheet formula injection (CSV/DDE) when strings start with =, +, -, @, tab, or CR.
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export type ExportCatalogItem = {
  category_prefix: string;
  name_fr: string;
  name_ar: string | null;
  name_en: string | null;
  tracking_mode: TrackingMode;
  consumable: boolean;
  premium: boolean;
  uom: string;
  length_mm: number | null;
  width_mm: number | null;
  thickness_mm: number | null;
  replacement_value_tnd: number;
  repair_cost_tnd: number;
  buffer_days_before: number;
  buffer_days_after: number;
  low_stock_threshold: number | null;
  public_ref: string | null;
  total: number;
  rentable: number;
  out_now: number;
};

/** Serializes catalogue + live stock counts to UTF-8 BOM RFC-4180 CSV. */
export function exportCatalogCsv(items: ExportCatalogItem[]): string {
  const headers = [...CSV_TEMPLATE_HEADERS, "total_stock", "rentable_stock", "out_now"];
  const lines = [headers.join(",")];
  for (const x of items) {
    lines.push(
      [
        x.category_prefix,
        x.name_fr,
        x.name_ar,
        x.name_en,
        x.tracking_mode,
        x.consumable ? "true" : "false",
        x.uom,
        x.length_mm,
        x.width_mm,
        x.thickness_mm,
        x.replacement_value_tnd,
        x.repair_cost_tnd,
        x.buffer_days_before,
        x.buffer_days_after,
        x.low_stock_threshold,
        x.public_ref,
        x.premium ? "true" : "false",
        x.total,
        x.rentable,
        x.out_now,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function catalogCsvTemplate(): string {
  const sample = [
    CSV_TEMPLATE_HEADERS.join(","),
    'CHR,"Chaise Tiffany argent","كرسي تيفاني فضي","Silver Tiffany Chair",unit,false,pc,,,,85,20,1,1,10,REF-CHR-TIF-AG,false',
    'MIR,"Miroir arche 180x80","مرآة قوس 180×80","Arch Mirror 180x80",material,false,m2,1800,800,5,520,140,1,1,,REF-MIR-ARC-180,true',
  ];
  return `\uFEFF${sample.join("\r\n")}\r\n`;
}
