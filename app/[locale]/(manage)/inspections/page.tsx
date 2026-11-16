import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReviewQueue, type ReviewRow } from "@/components/review-queue";
import { KpiTile, PageHeader } from "@/components/ui";
import { GRADES, nameIn, num } from "@/lib/data";
import { day } from "@/lib/format";
import { damageEstimate, photoUrls } from "@/lib/queries";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function InspectionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const staff = await getStaff();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ data }, { count: reviewed }] = await Promise.all([
    supabase
      .from("inspection")
      .select(
        "id, grade_before, grade_after, damage_tags, photos, note, inspector:inspector_id(full_name), event(name), unit(code, item_type(name_fr, name_ar, tracking_mode, replacement_value_tnd, repair_cost_tnd))",
      )
      .eq("review_status", "provisional")
      .limit(300),
    supabase.from("inspection").select("id", { count: "exact", head: true }).neq("review_status", "provisional").gte("reviewed_at", since),
  ]);
  const urls = await photoUrls(supabase, (data ?? []).flatMap((i) => i.photos));
  const drop = (i: { grade_before: string; grade_after: string }) => GRADES.indexOf(i.grade_after as "A") - GRADES.indexOf(i.grade_before as "A");
  const rows: ReviewRow[] = (data ?? [])
    .filter((i) => i.unit?.item_type)
    .sort((a, b) => drop(b) - drop(a))
    .map((i) => ({
      id: i.id,
      code: i.unit!.code,
      name: nameIn({ fr: i.unit!.item_type!.name_fr, ar: i.unit!.item_type!.name_ar ?? undefined }, locale),
      from: i.grade_before,
      to: i.grade_after,
      tags: i.damage_tags,
      photos: i.photos.map((p) => urls.get(p) ?? null),
      cost: i.grade_after > i.grade_before ? damageEstimate(i.grade_after, i.unit!.item_type!) : 0,
      by: i.inspector?.full_name ?? "—",
      event: i.event?.name ?? null,
      note: i.note,
      cuttable: i.unit!.item_type!.tracking_mode === "material" && i.grade_after >= "D",
    }));

  const t = await getTranslations("review");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle", { date: day(new Date(), locale) })} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-3">
        <KpiTile label={t("kpiLeft")} value={String(rows.length)} badge={rows.length ? { tone: "amber", text: t("kpiLeftBadge") } : undefined} />
        <KpiTile label={t("kpiReviewed")} value={String(reviewed ?? 0)} />
        <KpiTile label={t("kpiCost")} value={num(rows.reduce((s, r) => s + r.cost, 0))} unit="TND" />
      </div>
      <ReviewQueue rows={rows} canReview={["admin", "manager", "team_lead"].includes(staff?.role ?? "")} />
    </>
  );
}
