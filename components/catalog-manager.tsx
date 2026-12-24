"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  Check,
  Copy,
  Download,
  FolderPlus,
  LayoutGrid,
  PackagePlus,
  Pencil,
  Plus,
  Printer,
  Search,
  Table2,
  Upload,
  X,
} from "lucide-react";
import { Link, useRouter } from "@/i18n/routing";
import { ProductVisual } from "@/components/product-visual";
import { Busy, Card, EmptyState, KpiTile, Progress, StatusPill, btn, cn, field } from "@/components/ui";
import {
  createCategory,
  createItemType,
  importItemTypes,
  receive,
  updateCategory,
  updateItemType,
  type ItemTypeInput,
} from "@/lib/actions";
import {
  catalogCsvTemplate,
  defaultUomForMode,
  exportCatalogCsv,
  parseCatalogCsv,
  type CatalogCsvParseResult,
  type TrackingMode,
  type Uom,
} from "@/lib/catalog-csv";
import { GRADES, nameOf, num, tnd, type Grade, type Named } from "@/lib/data";
import { shortLoc } from "@/lib/format";
import { DEFAULT_SCANNER_PREFS, loadScannerPrefs } from "@/lib/scanner-prefs";

export type CatalogCategory = {
  id: string;
  code_prefix: string;
  name_fr: string;
  name_ar: string | null;
  name_en: string | null;
  cut_margin_mm: number;
  kerf_mm: number;
};

export type CatalogItem = {
  id: string;
  category_id: string;
  category_prefix: string;
  category_name_fr: string;
  category_name_ar: string | null;
  category_name_en: string | null;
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
  home_location_id: string | null;
  home_location_code: string | null;
  buffer_days_before: number;
  buffer_days_after: number;
  low_stock_threshold: number | null;
  public_ref: string | null;
  total: number;
  rentable: number;
  out_now: number;
};

export type CatalogLocation = { id: string; code: string; name: string | null };

type SortKey = "nameAsc" | "nameDesc" | "stockDesc" | "rentableDesc" | "valueDesc";
type StockFilter = "all" | "inStock" | "lowStock" | "empty";

export function CatalogManager({
  items,
  categories,
  locations,
  canManage,
  canWrite,
  initialQuery = "",
}: {
  items: CatalogItem[];
  categories: CatalogCategory[];
  locations: CatalogLocation[];
  canManage: boolean;
  canWrite: boolean;
  initialQuery?: string;
}) {
  const t = useTranslations("catalog");
  const e = useTranslations("errors");
  const locale = useLocale();
  const router = useRouter();

  const [view, setView] = useState<"grid" | "table">("grid");
  const [query, setQuery] = useState(initialQuery);
  const [labelFormat, setLabelFormat] = useState(DEFAULT_SCANNER_PREFS.labelFormat);
  const [catFilter, setCatFilter] = useState("all");

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setLabelFormat(loadScannerPrefs().labelFormat);
  }, []);
  const [modeFilter, setModeFilter] = useState<"all" | TrackingMode>("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [sort, setSort] = useState<SortKey>("nameAsc");

  const [productModal, setProductModal] = useState<{ mode: "create" | "edit" | "duplicate"; item?: CatalogItem } | null>(null);
  const [catModal, setCatModal] = useState(false);
  const [csvModal, setCsvModal] = useState(false);
  const [receiveTarget, setReceiveTarget] = useState<CatalogItem | null>(null);
  const [banner, setBanner] = useState<{ ok: boolean; text: string; codes?: string[] } | null>(null);

  const labelOf = (x: Named) =>
    nameOf(x, locale);

  // Close active modal on Escape.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setProductModal(null);
        setCatModal(false);
        setCsvModal(false);
        setReceiveTarget(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((x) => {
      if (catFilter !== "all" && x.category_id !== catFilter) return false;
      if (modeFilter !== "all" && x.tracking_mode !== modeFilter) return false;
      if (stockFilter === "inStock" && x.total <= 0) return false;
      if (stockFilter === "empty" && x.total > 0) return false;
      if (stockFilter === "lowStock") {
        const thresh = x.low_stock_threshold ?? 3;
        if (x.rentable > thresh) return false;
      }
      if (!q) return true;
      return (
        x.name_fr.toLowerCase().includes(q) ||
        (x.name_ar ?? "").toLowerCase().includes(q) ||
        (x.name_en ?? "").toLowerCase().includes(q) ||
        x.category_prefix.toLowerCase().includes(q) ||
        (x.public_ref ?? "").toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      switch (sort) {
        case "nameDesc":
          return labelOf(b).localeCompare(labelOf(a), locale);
        case "stockDesc":
          return b.total - a.total || labelOf(a).localeCompare(labelOf(b), locale);
        case "rentableDesc":
          return b.rentable - a.rentable || labelOf(a).localeCompare(labelOf(b), locale);
        case "valueDesc":
          return b.replacement_value_tnd - a.replacement_value_tnd || labelOf(a).localeCompare(labelOf(b), locale);
        default:
          return labelOf(a).localeCompare(labelOf(b), locale);
      }
    });
  }, [items, query, catFilter, modeFilter, stockFilter, sort, locale]);

  const totals = useMemo(() => {
    let units = 0;
    let rentable = 0;
    let out = 0;
    for (const x of items) {
      units += x.total;
      rentable += x.rentable;
      out += x.out_now;
    }
    return { types: items.length, units, rentable, out };
  }, [items]);

  const hasFilters = query.trim().length > 0 || catFilter !== "all" || modeFilter !== "all" || stockFilter !== "all";
  const clearFilters = () => {
    setQuery("");
    setCatFilter("all");
    setModeFilter("all");
    setStockFilter("all");
  };

  const handleExport = () => {
    const csv = exportCatalogCsv(
      filtered.map((x) => ({
        category_prefix: x.category_prefix,
        name_fr: x.name_fr,
        name_ar: x.name_ar,
        name_en: x.name_en,
        tracking_mode: x.tracking_mode,
        consumable: x.consumable,
        premium: x.premium,
        uom: x.uom,
        length_mm: x.length_mm,
        width_mm: x.width_mm,
        thickness_mm: x.thickness_mm,
        replacement_value_tnd: x.replacement_value_tnd,
        repair_cost_tnd: x.repair_cost_tnd,
        buffer_days_before: x.buffer_days_before,
        buffer_days_after: x.buffer_days_after,
        low_stock_threshold: x.low_stock_threshold,
        public_ref: x.public_ref,
        total: x.total,
        rentable: x.rentable,
        out_now: x.out_now,
      })),
    );
    downloadCsv(csv, `concorde-catalogue-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const dimsText = (x: CatalogItem) =>
    x.length_mm && x.width_mm ? `${[x.length_mm, x.width_mm, x.thickness_mm].filter(Boolean).join(" × ")} mm` : null;

  return (
    <div className="space-y-4">
      {/* KPI summary */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiTile label={t("kpiTypes")} value={totals.types} />
        <KpiTile label={t("kpiUnits")} value={totals.units} />
        <KpiTile label={t("kpiRentable")} value={totals.rentable} />
        <KpiTile label={t("kpiOut")} value={totals.out} />
      </div>

      {/* Status banner */}
      {banner && (
        <div
          role="status"
          className={cn(
            "reveal flex flex-wrap items-center justify-between gap-3 rounded-card border px-4 py-3 font-semibold",
            banner.ok ? "border-grade-a/30 bg-grade-a-bg text-grade-a-fg" : "border-grade-e/30 bg-grade-e-bg text-grade-e-fg",
          )}
        >
          <span className="flex flex-wrap items-center gap-3">
            <span>{banner.text}</span>
            {banner.codes && banner.codes.length > 0 && (
              <Link href={`/labels?codes=${banner.codes.join(",")}&format=${labelFormat}`} className="inline-flex items-center gap-1.5 underline">
                <Printer className="size-4" aria-hidden /> {t("printLabels")}
              </Link>
            )}
          </span>
          <button type="button" onClick={() => setBanner(null)} aria-label={t("close")} className="rounded-control p-1 hover:bg-black/5">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}

      {/* Search, filters, view toggle & catalogue actions */}
      <Card>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" aria-hidden />
              <input
                value={query}
                onChange={(ev) => setQuery(ev.target.value)}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchPlaceholder")}
                className={field("search", "w-full")}
              />
            </div>

            <div className="inline-flex rounded-control border border-border bg-bg p-0.5" role="group" aria-label={t("viewLabel")}>
              <button
                type="button"
                aria-pressed={view === "grid"}
                onClick={() => setView("grid")}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-colors",
                  view === "grid" ? "bg-surface text-primary shadow-card" : "text-muted hover:text-text",
                )}
              >
                <LayoutGrid className="size-4" aria-hidden />
                <span>{t("viewGrid")}</span>
              </button>
              <button
                type="button"
                aria-pressed={view === "table"}
                onClick={() => setView("table")}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-colors",
                  view === "table" ? "bg-surface text-primary shadow-card" : "text-muted hover:text-text",
                )}
              >
                <Table2 className="size-4" aria-hidden />
                <span>{t("viewTable")}</span>
              </button>
            </div>

            <button type="button" onClick={handleExport} className={btn("secondary", "md")}>
              <Download className="size-4" aria-hidden /> {t("exportCsv")}
            </button>

            {canManage && (
              <>
                <button type="button" onClick={() => setCsvModal(true)} className={btn("secondary", "md")}>
                  <Upload className="size-4" aria-hidden /> {t("importCsv")}
                </button>
                <button type="button" onClick={() => setCatModal(true)} className={btn("secondary", "md")}>
                  <FolderPlus className="size-4" aria-hidden /> {t("categoriesBtn")}
                </button>
                <button type="button" onClick={() => setProductModal({ mode: "create" })} className={btn("primary", "md")}>
                  <Plus className="size-4" aria-hidden /> {t("addProduct")}
                </button>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <select value={catFilter} onChange={(ev) => setCatFilter(ev.target.value)} aria-label={t("col.category")} className={field("md", "w-full")}>
              <option value="all">{t("allCategories")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code_prefix} · {labelOf(c)}
                </option>
              ))}
            </select>

            <select
              value={modeFilter}
              onChange={(ev) => setModeFilter(ev.target.value as "all" | TrackingMode)}
              aria-label={t("col.mode")}
              className={field("md", "w-full")}
            >
              <option value="all">{t("allModes")}</option>
              {(["unit", "material", "roll", "crate"] as const).map((m) => (
                <option key={m} value={m}>
                  {t(`mode.${m}`)}
                </option>
              ))}
            </select>

            <select
              value={stockFilter}
              onChange={(ev) => setStockFilter(ev.target.value as StockFilter)}
              aria-label={t("filterStock")}
              className={field("md", "w-full")}
            >
              <option value="all">{t("stockAll")}</option>
              <option value="inStock">{t("stockIn")}</option>
              <option value="lowStock">{t("stockLow")}</option>
              <option value="empty">{t("stockEmpty")}</option>
            </select>

            <select value={sort} onChange={(ev) => setSort(ev.target.value as SortKey)} aria-label={t("sortLabel")} className={field("md", "w-full")}>
              <option value="nameAsc">{t("sort.nameAsc")}</option>
              <option value="nameDesc">{t("sort.nameDesc")}</option>
              <option value="stockDesc">{t("sort.stockDesc")}</option>
              <option value="rentableDesc">{t("sort.rentableDesc")}</option>
              <option value="valueDesc">{t("sort.valueDesc")}</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-faint">
            <span>{t("showingCount", { shown: filtered.length, total: items.length })}</span>
            {hasFilters && (
              <button type="button" onClick={clearFilters} className="font-semibold text-primary hover:underline">
                {t("clearFilters")}
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Main collection */}
      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            title={t("emptyTitle")}
            hint={t("emptyHint")}
            reveal
            action={
              hasFilters ? (
                <button type="button" onClick={clearFilters} className={btn("secondary", "sm")}>
                  {t("clearFilters")}
                </button>
              ) : canManage ? (
                <button type="button" onClick={() => setProductModal({ mode: "create" })} className={btn("primary", "sm")}>
                  <Plus className="size-4" aria-hidden /> {t("addProduct")}
                </button>
              ) : undefined
            }
          />
        </Card>
      ) : view === "grid" ? (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filtered.map((x) => {
            const dims = dimsText(x);
            const low = x.low_stock_threshold != null && x.rentable <= x.low_stock_threshold;
            return (
              <article
                key={x.id}
                className="flex min-w-0 flex-col overflow-hidden rounded-card border border-border bg-surface shadow-card transition-[border-color,box-shadow] hover:border-control/70"
              >
                <div className="relative">
                  <ProductVisual
                    categoryPrefix={x.category_prefix}
                    name={x.name_fr}
                    trackingMode={x.tracking_mode}
                    alt={labelOf(x)}
                    className="aspect-[16/10] w-full border-b border-border"
                  />
                  <span className="code absolute start-2.5 top-2.5 rounded-chip bg-surface/92 px-2 py-0.5 text-[11px] font-bold text-text shadow-card">
                    {x.category_prefix}
                  </span>
                  <StatusPill tone={x.consumable ? "amber" : "neutral"} className="absolute end-2.5 top-2.5">
                    {t(`mode.${x.tracking_mode}`)}
                  </StatusPill>
                  {x.premium && <StatusPill tone="blue" className="absolute bottom-2.5 start-2.5">{t("premium")}</StatusPill>}
                </div>

                <div className="flex flex-1 flex-col gap-2.5 p-4">
                  <div className="min-w-0">
                    <h3 className="line-clamp-2 text-[14.5px] leading-snug font-semibold" dir="auto">
                      {labelOf(x)}
                    </h3>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-faint">
                      {x.public_ref && <span className="code">{x.public_ref}</span>}
                      {dims && <span dir="ltr">{dims}</span>}
                      {x.home_location_code && <span className="code">{shortLoc(x.home_location_code)}</span>}
                    </div>
                  </div>

                  <div className="mt-auto space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="text-muted">
                        {t("col.rentable")}: <strong className="tabular-nums text-text">{`${x.rentable}/${x.total}`}</strong>
                      </span>
                      {low ? (
                        <StatusPill tone="amber">{t("lowBadge")}</StatusPill>
                      ) : x.out_now > 0 ? (
                        <StatusPill tone="blue">{t("outBadge", { n: x.out_now })}</StatusPill>
                      ) : null}
                    </div>
                    <Progress value={x.rentable} max={Math.max(1, x.total)} tone={low ? "amber" : "primary"} />
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                    <span className="whitespace-nowrap font-semibold tabular-nums">{tnd(x.replacement_value_tnd)}</span>
                    <div className="flex items-center gap-1">
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => setReceiveTarget(x)}
                          title={t("receive")}
                          aria-label={`${t("receive")} · ${labelOf(x)}`}
                          className={btn("ghost", "icon")}
                        >
                          <PackagePlus className="size-4" aria-hidden />
                        </button>
                      )}
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => setProductModal({ mode: "duplicate", item: x })}
                            title={t("duplicate")}
                            aria-label={`${t("duplicate")} · ${labelOf(x)}`}
                            className={btn("ghost", "icon")}
                          >
                            <Copy className="size-4" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => setProductModal({ mode: "edit", item: x })}
                            title={t("edit")}
                            aria-label={`${t("edit")} · ${labelOf(x)}`}
                            className={btn("ghost", "icon")}
                          >
                            <Pencil className="size-4" aria-hidden />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Card pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead>
                <tr className="border-b border-border bg-bg/60">
                  {(["item", "category", "mode", "total", "rentable", "out", "value"] as const).map((h) => (
                    <th
                      key={h}
                      className={cn("label px-4 py-2.5", ["total", "rentable", "out", "value"].includes(h) ? "text-end" : "text-start")}
                    >
                      {t(`col.${h}`)}
                    </th>
                  ))}
                  {(canWrite || canManage) && <th className="label px-4 py-2.5 text-end">{t("col.actions")}</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((x) => (
                  <tr key={x.id} className="border-b border-border last:border-0 hover:bg-bg/40">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <ProductVisual
                          categoryPrefix={x.category_prefix}
                          name={x.name_fr}
                          trackingMode={x.tracking_mode}
                          className="size-10 shrink-0 rounded-chip border border-border"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold" dir="auto">
                            {labelOf(x)}
                          </div>
                          <div className="flex flex-wrap gap-x-2 text-[11.5px] text-faint">
                            {x.premium && <span className="font-semibold text-info-fg">{t("premium")}</span>}
                            {x.public_ref && <span className="code">{x.public_ref}</span>}
                            {dimsText(x) && <span dir="ltr">{dimsText(x)}</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-muted">
                      <span className="code">{x.category_prefix}</span> ·{" "}
                      {nameOf({ name_fr: x.category_name_fr, name_ar: x.category_name_ar, name_en: x.category_name_en }, locale)}
                    </td>
                    <td className="px-4 py-2.5 text-muted">{t(`mode.${x.tracking_mode}`)}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums">{num(x.total)}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums">{num(x.rentable)}</td>
                    <td className="px-4 py-2.5 text-end tabular-nums">{num(x.out_now)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-end tabular-nums">{tnd(x.replacement_value_tnd)}</td>
                    {(canWrite || canManage) && (
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-1">
                          {canWrite && (
                            <button
                              type="button"
                              onClick={() => setReceiveTarget(x)}
                              title={t("receive")}
                              aria-label={`${t("receive")} · ${labelOf(x)}`}
                              className={btn("ghost", "icon")}
                            >
                              <PackagePlus className="size-4" aria-hidden />
                            </button>
                          )}
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => setProductModal({ mode: "duplicate", item: x })}
                                title={t("duplicate")}
                                aria-label={`${t("duplicate")} · ${labelOf(x)}`}
                                className={btn("ghost", "icon")}
                              >
                                <Copy className="size-4" aria-hidden />
                              </button>
                              <button
                                type="button"
                                onClick={() => setProductModal({ mode: "edit", item: x })}
                                title={t("edit")}
                                aria-label={`${t("edit")} · ${labelOf(x)}`}
                                className={btn("ghost", "icon")}
                              >
                                <Pencil className="size-4" aria-hidden />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Modals */}
      {productModal && (
        <ProductModal
          mode={productModal.mode}
          item={productModal.item}
          categories={categories}
          locations={locations}
          onClose={() => setProductModal(null)}
          onSaved={(msg, codes) => {
            setProductModal(null);
            setBanner({ ok: true, text: msg, codes });
            router.refresh();
          }}
        />
      )}

      {catModal && (
        <CategoriesModal
          categories={categories}
          onClose={() => setCatModal(false)}
          onChanged={(msg) => {
            setBanner({ ok: true, text: msg });
            router.refresh();
          }}
        />
      )}

      {csvModal && (
        <CsvImportModal
          categories={categories}
          existingRefs={items.map((x) => x.public_ref ?? "").filter(Boolean)}
          onClose={() => setCsvModal(false)}
          onImported={(n) => {
            setCsvModal(false);
            setBanner({ ok: true, text: t("csvImported", { n }) });
            router.refresh();
          }}
        />
      )}

      {receiveTarget && (
        <QuickReceiveModal
          item={receiveTarget}
          label={labelOf(receiveTarget)}
          onClose={() => setReceiveTarget(null)}
          onReceived={(codes) => {
            setReceiveTarget(null);
            setBanner({
              ok: true,
              text: t("received", { n: codes.length, first: codes[0], last: codes[codes.length - 1] }),
              codes,
            });
            router.refresh();
          }}
          errorText={(k) => e(k)}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- Product Create / Edit / Duplicate modal */

function ProductModal({
  mode,
  item,
  categories,
  locations,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit" | "duplicate";
  item?: CatalogItem;
  categories: CatalogCategory[];
  locations: CatalogLocation[];
  onClose: () => void;
  onSaved: (msg: string, codes?: string[]) => void;
}) {
  const t = useTranslations("catalog");
  const e = useTranslations("errors");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [categoryId, setCategoryId] = useState(item?.category_id ?? categories[0]?.id ?? "");
  const [nameFr, setNameFr] = useState(mode === "duplicate" && item ? `${item.name_fr} (${t("copySuffix")})` : (item?.name_fr ?? ""));
  const [nameAr, setNameAr] = useState(item?.name_ar ?? "");
  const [nameEn, setNameEn] = useState(item?.name_en ?? "");
  const [publicRef, setPublicRef] = useState(mode === "duplicate" ? "" : (item?.public_ref ?? ""));
  const [trackingMode, setTrackingMode] = useState<TrackingMode>(item?.tracking_mode ?? "unit");
  const [uom, setUom] = useState<Uom>(item?.uom ?? "pc");
  const [consumable, setConsumable] = useState(item?.consumable ?? false);
  const [premium, setPremium] = useState(item?.premium ?? false);
  const [lengthMm, setLengthMm] = useState(item?.length_mm != null ? String(item.length_mm) : "");
  const [widthMm, setWidthMm] = useState(item?.width_mm != null ? String(item.width_mm) : "");
  const [thicknessMm, setThicknessMm] = useState(item?.thickness_mm != null ? String(item.thickness_mm) : "");
  const [replacementValue, setReplacementValue] = useState(String(item?.replacement_value_tnd ?? 0));
  const [repairCost, setRepairCost] = useState(String(item?.repair_cost_tnd ?? 0));
  const [homeLocationId, setHomeLocationId] = useState(item?.home_location_id ?? "");
  const [lowStock, setLowStock] = useState(item?.low_stock_threshold != null ? String(item.low_stock_threshold) : "");
  const [bufferBefore, setBufferBefore] = useState(String(item?.buffer_days_before ?? 0));
  const [bufferAfter, setBufferAfter] = useState(String(item?.buffer_days_after ?? 0));
  const [receiveNow, setReceiveNow] = useState(false);
  const [initialQty, setInitialQty] = useState("1");
  const [initialGrade, setInitialGrade] = useState<Grade>("A");

  const activeCategory = categories.find((c) => c.id === categoryId);

  const handleModeChange = (m: TrackingMode) => {
    setTrackingMode(m);
    setUom(defaultUomForMode(m));
    if (m === "roll") setConsumable(true);
  };

  const toOptNum = (s: string) => (s.trim() === "" ? null : Number(s));

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    const payload: ItemTypeInput = {
      category_id: categoryId,
      name_fr: nameFr,
      name_ar: nameAr || null,
      name_en: nameEn || null,
      tracking_mode: trackingMode,
      consumable,
      premium,
      uom,
      length_mm: toOptNum(lengthMm),
      width_mm: toOptNum(widthMm),
      thickness_mm: toOptNum(thicknessMm),
      replacement_value_tnd: Number(replacementValue) || 0,
      repair_cost_tnd: Number(repairCost) || 0,
      home_location_id: homeLocationId || null,
      buffer_days_before: Number(bufferBefore) || 0,
      buffer_days_after: Number(bufferAfter) || 0,
      low_stock_threshold: toOptNum(lowStock),
      public_ref: publicRef || null,
    };

    startTransition(async () => {
      if (mode === "edit" && item) {
        const r = await updateItemType(item.id, payload);
        if (!r.ok) return setError(e(r.error));
        onSaved(t("productUpdated"));
      } else {
        const init = receiveNow ? { quantity: Math.max(1, Math.min(200, Number(initialQty) || 1)), grade: initialGrade } : undefined;
        const r = await createItemType(payload, init);
        if (!r.ok) return setError(e(r.error));
        if (r.receiveError) {
          onSaved(t("productCreatedReceiveFailed", { reason: e(r.receiveError) }));
          return;
        }
        onSaved(r.codes?.length ? t("productCreatedWithStock", { n: r.codes.length }) : t("productCreated"), r.codes);
      }
    });
  };

  const title = mode === "edit" ? t("editProductTitle") : mode === "duplicate" ? t("duplicateProductTitle") : t("newProductTitle");

  return (
    <ModalFrame title={title} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5">
        {error && (
          <p role="alert" className="reveal rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">
            {error}
          </p>
        )}

        {/* Live studio preview + general names */}
        <div className="grid gap-4 md:grid-cols-[180px_1fr]">
          <ProductVisual
            categoryPrefix={activeCategory?.code_prefix}
            name={nameFr}
            trackingMode={trackingMode}
            illustrativeLabel={t("illustrativePreview")}
            className="aspect-[4/3] w-full rounded-card border border-border md:aspect-square"
          />
          <div className="grid gap-3">
            <label className="grid gap-1">
              <span className="label">{t("form.nameFr")} *</span>
              <input value={nameFr} onChange={(ev) => setNameFr(ev.target.value)} required maxLength={160} className={field("md", "w-full")} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="label">{t("form.nameAr")}</span>
                <input value={nameAr} onChange={(ev) => setNameAr(ev.target.value)} dir="rtl" maxLength={160} className={field("md", "w-full")} />
              </label>
              <label className="grid gap-1">
                <span className="label">{t("form.nameEn")}</span>
                <input value={nameEn} onChange={(ev) => setNameEn(ev.target.value)} dir="ltr" maxLength={160} className={field("md", "w-full")} />
              </label>
            </div>
          </div>
        </div>

        {/* Classification & Tracking */}
        <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1">
            <span className="label">{t("col.category")} *</span>
            <select
              value={categoryId}
              onChange={(ev) => setCategoryId(ev.target.value)}
              disabled={mode === "edit"}
              required
              className={field("md", "w-full")}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code_prefix} · {nameOf(c, locale)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="label">{t("col.mode")}</span>
            <select value={trackingMode} onChange={(ev) => handleModeChange(ev.target.value as TrackingMode)} className={field("md", "w-full")}>
              {(["unit", "material", "roll", "crate"] as const).map((m) => (
                <option key={m} value={m}>
                  {t(`mode.${m}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.uom")}</span>
            <select value={uom} onChange={(ev) => setUom(ev.target.value as Uom)} className={field("md", "w-full")}>
              <option value="pc">pc</option>
              <option value="m2">m²</option>
              <option value="m">m</option>
            </select>
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.publicRef")}</span>
            <input value={publicRef} onChange={(ev) => setPublicRef(ev.target.value)} dir="ltr" maxLength={120} placeholder="REF-…" className={field("md", "w-full font-mono")} />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-[13px] font-medium">
          <input type="checkbox" checked={consumable} onChange={(ev) => setConsumable(ev.target.checked)} className="size-4 accent-primary" />
          <span>{t("form.consumable")}</span>
        </label>
        <label className="ms-6 inline-flex items-center gap-2 text-[13px] font-medium">
          <input type="checkbox" checked={premium} onChange={(ev) => setPremium(ev.target.checked)} className="size-4 accent-primary" />
          <span>{t("form.premium")}</span>
        </label>

        {/* Dimensions & Financial */}
        <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-3 lg:grid-cols-5">
          <label className="grid gap-1">
            <span className="label">{t("form.lengthMm")}</span>
            <input type="number" min={1} max={100000} value={lengthMm} onChange={(ev) => setLengthMm(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.widthMm")}</span>
            <input type="number" min={1} max={100000} value={widthMm} onChange={(ev) => setWidthMm(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.thicknessMm")}</span>
            <input type="number" min={1} max={10000} value={thicknessMm} onChange={(ev) => setThicknessMm(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.replacementTnd")}</span>
            <input type="number" min={0} step="0.001" value={replacementValue} onChange={(ev) => setReplacementValue(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.repairTnd")}</span>
            <input type="number" min={0} step="0.001" value={repairCost} onChange={(ev) => setRepairCost(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
        </div>

        {/* Logistics & Buffers */}
        <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 sm:col-span-2 lg:col-span-1">
            <span className="label">{t("form.homeSlot")}</span>
            <select value={homeLocationId} onChange={(ev) => setHomeLocationId(ev.target.value)} className={field("md", "w-full")}>
              <option value="">—</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {shortLoc(l.code)}
                  {l.name ? ` · ${l.name}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.lowStock")}</span>
            <input type="number" min={0} step="1" value={lowStock} onChange={(ev) => setLowStock(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.bufferBefore")}</span>
            <input type="number" min={0} max={30} value={bufferBefore} onChange={(ev) => setBufferBefore(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.bufferAfter")}</span>
            <input type="number" min={0} max={30} value={bufferAfter} onChange={(ev) => setBufferAfter(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
        </div>

        {/* Optional initial physical stock receiving (Create / Duplicate only) */}
        {mode !== "edit" && (
          <div className="rounded-control border border-border bg-bg/60 p-3.5">
            <label className="flex items-center gap-2 font-semibold">
              <input type="checkbox" checked={receiveNow} onChange={(ev) => setReceiveNow(ev.target.checked)} className="size-4 accent-primary" />
              <span>{t("form.initialReceive")}</span>
            </label>
            <p className="mt-1 text-[12px] text-faint">{t("form.initialReceiveHint")}</p>
            {receiveNow && (
              <div className="mt-3 grid max-w-xs grid-cols-2 gap-3">
                <label className="grid gap-1">
                  <span className="label">{t("qty")}</span>
                  <input type="number" min={1} max={200} value={initialQty} onChange={(ev) => setInitialQty(ev.target.value)} className={field("md", "w-full tabular-nums")} />
                </label>
                <label className="grid gap-1">
                  <span className="label">{t("grade")}</span>
                  <select value={initialGrade} onChange={(ev) => setInitialGrade(ev.target.value as Grade)} className={field("md", "w-full")}>
                    {GRADES.slice(0, 3).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className={btn("secondary")}>
            {t("cancel")}
          </button>
          <button type="submit" disabled={pending} aria-busy={pending} className={btn("primary")}>
            <Busy on={pending} />
            {mode === "edit" ? t("saveChanges") : t("createProduct")}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

/* ---------------------------------------------------------------- Categories modal */

function CategoriesModal({
  categories,
  onClose,
  onChanged,
}: {
  categories: CatalogCategory[];
  onClose: () => void;
  onChanged: (msg: string) => void;
}) {
  const t = useTranslations("catalog");
  const e = useTranslations("errors");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prefix, setPrefix] = useState("");
  const [nameFr, setNameFr] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [margin, setMargin] = useState("10");
  const [kerf, setKerf] = useState("0");

  const startEdit = (c: CatalogCategory) => {
    setEditingId(c.id);
    setPrefix(c.code_prefix);
    setNameFr(c.name_fr);
    setNameAr(c.name_ar ?? "");
    setNameEn(c.name_en ?? "");
    setMargin(String(c.cut_margin_mm));
    setKerf(String(c.kerf_mm));
    setError(null);
  };

  const reset = () => {
    setEditingId(null);
    setPrefix("");
    setNameFr("");
    setNameAr("");
    setNameEn("");
    setMargin("10");
    setKerf("0");
    setError(null);
  };

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = editingId
        ? await updateCategory(editingId, {
            name_fr: nameFr,
            name_ar: nameAr || null,
            name_en: nameEn || null,
            cut_margin_mm: margin.trim() === "" ? 0 : Number(margin),
            kerf_mm: kerf.trim() === "" ? 0 : Number(kerf),
          })
        : await createCategory({
            code_prefix: prefix,
            name_fr: nameFr,
            name_ar: nameAr || null,
            name_en: nameEn || null,
            cut_margin_mm: margin.trim() === "" ? 10 : Number(margin),
            kerf_mm: kerf.trim() === "" ? 0 : Number(kerf),
          });
      if (!r.ok) return setError(e(r.error));
      const msg = editingId ? t("catUpdated") : t("catCreated");
      reset();
      onChanged(msg);
    });
  };

  return (
    <ModalFrame title={t("categoriesTitle")} onClose={onClose} wide>
      <div className="space-y-4">
        {error && (
          <p role="alert" className="reveal rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">
            {error}
          </p>
        )}

        <form onSubmit={submit} className="grid gap-3 rounded-control border border-border bg-bg/60 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <label className="grid gap-1">
            <span className="label">{t("catPrefix")} *</span>
            <input
              value={prefix}
              onChange={(ev) => setPrefix(ev.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3))}
              disabled={editingId !== null}
              required
              minLength={3}
              maxLength={3}
              placeholder="BAR"
              dir="ltr"
              className={field("md", "w-full font-mono uppercase")}
            />
          </label>
          <label className="grid gap-1 lg:col-span-2">
            <span className="label">{t("form.nameFr")} *</span>
            <input value={nameFr} onChange={(ev) => setNameFr(ev.target.value)} required maxLength={120} className={field("md", "w-full")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("form.nameAr")}</span>
            <input value={nameAr} onChange={(ev) => setNameAr(ev.target.value)} dir="rtl" maxLength={120} className={field("md", "w-full")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("catMargin")}</span>
            <input type="number" min={0} max={200} value={margin} onChange={(ev) => setMargin(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("catKerf")}</span>
            <input type="number" min={0} max={10} step="0.1" value={kerf} onChange={(ev) => setKerf(ev.target.value)} className={field("md", "w-full tabular-nums")} />
          </label>
          <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2 lg:col-span-6">
            {editingId && (
              <button type="button" onClick={reset} className={btn("ghost", "sm")}>
                {t("cancel")}
              </button>
            )}
            <button type="submit" disabled={pending} aria-busy={pending} className={btn("primary", "sm")}>
              <Busy on={pending} />
              {editingId ? t("saveChanges") : t("addCategory")}
            </button>
          </div>
        </form>

        <div className="max-h-72 overflow-auto rounded-control border border-border">
          <table className="w-full min-w-[540px]">
            <thead>
              <tr className="border-b border-border bg-bg/60">
                <th className="label px-3 py-2 text-start">{t("catPrefix")}</th>
                <th className="label px-3 py-2 text-start">{t("form.nameFr")}</th>
                <th className="label px-3 py-2 text-start">{t("form.nameAr")}</th>
                <th className="label px-3 py-2 text-end">{t("catMargin")}</th>
                <th className="label px-3 py-2 text-end">{t("catKerf")}</th>
                <th className="label px-3 py-2 text-end">{t("col.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id} className="border-b border-border last:border-0">
                  <td className="code px-3 py-2 font-bold">{c.code_prefix}</td>
                  <td className="px-3 py-2 font-medium">{c.name_fr}</td>
                  <td className="px-3 py-2 text-muted" dir="rtl">
                    {c.name_ar ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-end tabular-nums">{c.cut_margin_mm} mm</td>
                  <td className="px-3 py-2 text-end tabular-nums">{c.kerf_mm} mm</td>
                  <td className="px-3 py-2 text-end">
                    <button type="button" onClick={() => startEdit(c)} className={btn("ghost", "sm")}>
                      <Pencil className="size-3.5" aria-hidden /> {t("edit")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </ModalFrame>
  );
}

/* ---------------------------------------------------------------- CSV Import modal */

function CsvImportModal({
  categories,
  existingRefs,
  onClose,
  onImported,
}: {
  categories: CatalogCategory[];
  existingRefs: string[];
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const t = useTranslations("catalog");
  const e = useTranslations("errors");
  const [parsed, setParsed] = useState<CatalogCsvParseResult | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const prefixes = useMemo(() => categories.map((c) => c.code_prefix), [categories]);

  const handleFile = async (file: File) => {
    setError(null);
    if (file.size > 2_000_000) {
      setParsed(null);
      setError(t("csvFileTooBig"));
      return;
    }
    setFileName(file.name);
    const text = await file.text();
    setParsed(parseCatalogCsv(text, prefixes, existingRefs));
  };

  const batchCount = parsed ? Math.min(500, parsed.rows.length) : 0;

  const runImport = () => {
    if (!parsed || parsed.rows.length === 0) return;
    setError(null);
    startTransition(async () => {
      const r = await importItemTypes(parsed.rows.slice(0, 500));
      if (!r.ok) return setError(e(r.error));
      onImported(r.imported ?? batchCount);
    });
  };

  return (
    <ModalFrame title={t("importCsvTitle")} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-border bg-bg/60 p-3.5">
          <p className="text-[13px] text-muted">{t("importCsvHint")}</p>
          <button
            type="button"
            onClick={() => downloadCsv(catalogCsvTemplate(), "concorde-catalogue-template.csv")}
            className={btn("secondary", "sm")}
          >
            <Download className="size-4" aria-hidden /> {t("downloadTemplate")}
          </button>
        </div>

        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-control/60 bg-bg/40 p-6 text-center transition-colors hover:border-primary hover:bg-primary-soft/30">
          <Upload className="size-6 text-primary" aria-hidden />
          <span className="font-semibold">{fileName ?? t("chooseCsvFile")}</span>
          <span className="text-[12px] text-faint">CSV (UTF-8 · , / ;)</span>
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(ev) => {
              const f = ev.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
        </label>

        {error && (
          <p role="alert" className="reveal rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">
            {error}
          </p>
        )}

        {parsed && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone="green">
                <Check className="size-3.5" aria-hidden /> {t("csvValidRows", { n: parsed.rows.length })}
              </StatusPill>
              {parsed.rows.length > 500 && <StatusPill tone="amber">{t("csvMaxRows", { max: 500, total: parsed.rows.length })}</StatusPill>}
              {parsed.errors.length > 0 && <StatusPill tone="red">{t("csvErrorRows", { n: parsed.errors.length })}</StatusPill>}
            </div>

            {parsed.errors.length > 0 && (
              <ul className="max-h-32 overflow-auto rounded-control border border-grade-e/30 bg-grade-e-bg/50 p-3 text-[12.5px] text-grade-e-fg">
                {parsed.errors.slice(0, 20).map((err, i) => (
                  <li key={i}>
                    {t("csvErrorLine", {
                      line: err.line,
                      field: t(`csvField.${err.field}` as Parameters<typeof t>[0]),
                      reason: t(`csvErr.${err.code}` as Parameters<typeof t>[0]),
                    })}
                  </li>
                ))}
              </ul>
            )}

            {parsed.rows.length > 0 && (
              <div className="max-h-56 overflow-auto rounded-control border border-border">
                <table className="w-full min-w-[520px] text-[12.5px]">
                  <thead>
                    <tr className="border-b border-border bg-bg/60">
                      <th className="label px-3 py-2 text-start">{t("catPrefix")}</th>
                      <th className="label px-3 py-2 text-start">{t("form.nameFr")}</th>
                      <th className="label px-3 py-2 text-start">{t("col.mode")}</th>
                      <th className="label px-3 py-2 text-end">{t("col.value")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.rows.slice(0, 25).map((r) => (
                      <tr key={r.line} className="border-b border-border last:border-0">
                        <td className="code px-3 py-1.5">{r.category_prefix}</td>
                        <td className="px-3 py-1.5 font-medium">{r.name_fr}</td>
                        <td className="px-3 py-1.5 text-muted">{t(`mode.${r.tracking_mode}`)}</td>
                        <td className="px-3 py-1.5 text-end tabular-nums">{tnd(r.replacement_value_tnd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className={btn("secondary")}>
            {t("cancel")}
          </button>
          <button
            type="button"
            disabled={pending || !parsed || batchCount === 0}
            aria-busy={pending}
            onClick={runImport}
            className={btn("primary")}
          >
            <Busy on={pending} />
            {t("csvConfirmImport", { n: batchCount })}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

/* ---------------------------------------------------------------- Quick Receive modal */

function QuickReceiveModal({
  item,
  label,
  onClose,
  onReceived,
  errorText,
}: {
  item: CatalogItem;
  label: string;
  onClose: () => void;
  onReceived: (codes: string[]) => void;
  errorText: (code: Parameters<ReturnType<typeof useTranslations<"errors">>>[0]) => string;
}) {
  const t = useTranslations("catalog");
  const [qty, setQty] = useState("1");
  const [grade, setGrade] = useState<Grade>("A");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    startTransition(async () => {
      const r = await receive(item.id, Number(qty), grade);
      if (!r.ok) return setError(errorText(r.error));
      onReceived(r.codes ?? []);
    });
  };

  return (
    <ModalFrame title={t("receiveTitle")} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-3 rounded-control border border-border bg-bg/60 p-3">
          <ProductVisual
            categoryPrefix={item.category_prefix}
            name={item.name_fr}
            trackingMode={item.tracking_mode}
            className="size-14 shrink-0 rounded-chip border border-border"
          />
          <div className="min-w-0">
            <div className="font-semibold" dir="auto">
              {label}
            </div>
            <div className="text-[12px] text-faint">{t("receiveHint")}</div>
          </div>
        </div>

        {error && (
          <p role="alert" className="reveal rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">
            {error}
          </p>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="grid gap-1">
            <span className="label">{t("qty")}</span>
            <input type="number" min={1} max={200} value={qty} onChange={(ev) => setQty(ev.target.value)} required className={field("md", "w-full tabular-nums")} />
          </label>
          <label className="grid gap-1">
            <span className="label">{t("grade")}</span>
            <select value={grade} onChange={(ev) => setGrade(ev.target.value as Grade)} className={field("md", "w-full")}>
              {GRADES.slice(0, 3).map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border pt-4">
          <button type="button" onClick={onClose} className={btn("secondary")}>
            {t("cancel")}
          </button>
          <button type="submit" disabled={pending} aria-busy={pending} className={btn("primary")}>
            <Busy on={pending} />
            {t("receive")}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

/* ---------------------------------------------------------------- Modal container */

function ModalFrame({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: React.ReactNode }) {
  const t = useTranslations("catalog");
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-text/45 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          "reveal flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-card border border-border bg-surface shadow-float",
          wide ? "max-w-3xl" : "max-w-md",
        )}
      >
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-card">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("close")} className={btn("ghost", "icon")}>
            <X className="size-4" aria-hidden />
          </button>
        </header>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
