import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReceiveForm } from "@/components/admin-forms";
import { CatalogManager, type CatalogCategory, type CatalogItem, type CatalogLocation } from "@/components/catalog-manager";
import { Card, PageHeader } from "@/components/ui";
import { nameOf, type Named } from "@/lib/data";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { locale } = await params;
  const { q = "" } = await searchParams;
  setRequestLocale(locale);
  const supabase = await createClient();
  const staff = await getStaff();

  // Single parallel round trip: item types, stock counts, categories and storage slots.
  const [{ data: types }, { data: stock }, { data: cats }, { data: locs }] = await Promise.all([
    supabase
      .from("item_type")
      .select(
        "id, category_id, name_fr, name_ar, name_en, tracking_mode, consumable, premium, uom, length_mm, width_mm, thickness_mm, replacement_value_tnd, repair_cost_tnd, home_location_id, buffer_days_before, buffer_days_after, low_stock_threshold, public_ref, item_category(code_prefix, name_fr, name_ar, name_en), home:home_location_id(code)",
      )
      .order("name_fr"),
    supabase.from("item_stock").select("*"),
    supabase
      .from("item_category")
      .select("id, code_prefix, name_fr, name_ar, name_en, cut_margin_mm, kerf_mm")
      .order("code_prefix"),
    supabase.from("location").select("id, code, name").in("kind", ["slot", "floor"]).order("code").limit(2000),
  ]);

  const s = new Map((stock ?? []).map((x) => [x.item_type_id, x]));
  const items: CatalogItem[] = (types ?? []).map((x) => ({
    id: x.id,
    category_id: x.category_id,
    category_prefix: x.item_category?.code_prefix ?? "—",
    category_name_fr: x.item_category?.name_fr ?? "",
    category_name_ar: x.item_category?.name_ar ?? null,
    category_name_en: x.item_category?.name_en ?? null,
    name_fr: x.name_fr,
    name_ar: x.name_ar,
    name_en: x.name_en,
    tracking_mode: x.tracking_mode,
    consumable: x.consumable,
    premium: x.premium,
    uom: (x.uom === "m2" || x.uom === "m" ? x.uom : "pc") as CatalogItem["uom"],
    length_mm: x.length_mm,
    width_mm: x.width_mm,
    thickness_mm: x.thickness_mm,
    replacement_value_tnd: x.replacement_value_tnd,
    repair_cost_tnd: x.repair_cost_tnd,
    home_location_id: x.home_location_id,
    home_location_code: (x.home as { code: string } | null)?.code ?? null,
    buffer_days_before: x.buffer_days_before,
    buffer_days_after: x.buffer_days_after,
    low_stock_threshold: x.low_stock_threshold,
    public_ref: x.public_ref,
    total: s.get(x.id)?.total ?? 0,
    rentable: s.get(x.id)?.rentable ?? 0,
    out_now: s.get(x.id)?.out_now ?? 0,
  }));

  const categories: CatalogCategory[] = (cats ?? []).map((c) => ({
    id: c.id,
    code_prefix: c.code_prefix,
    name_fr: c.name_fr,
    name_ar: c.name_ar,
    name_en: c.name_en,
    cut_margin_mm: c.cut_margin_mm,
    kerf_mm: c.kerf_mm,
  }));

  const locations: CatalogLocation[] = (locs ?? []).map((l) => ({ id: l.id, code: l.code, name: l.name }));
  const canManage = staff?.role === "admin" || staff?.role === "manager";
  const canWrite = staff != null && staff.role !== "viewer";
  const name = (x: Named) => nameOf(x, locale);
  const t = await getTranslations("catalog");

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle", { n: items.length })} />
      {canWrite && (
        <Card className="mb-4" title={t("receiveTitle")} action={<span className="text-[12.5px] text-faint">{t("receiveHint")}</span>}>
          <ReceiveForm types={items.map((x) => ({ id: x.id, name: name(x) }))} />
        </Card>
      )}
      <CatalogManager
        items={items}
        categories={categories}
        locations={locations}
        canManage={canManage}
        canWrite={canWrite}
        initialQuery={q}
      />
    </>
  );
}
