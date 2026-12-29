import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReviewQueue, type ReviewRow } from "@/components/review-queue";
import { KpiTile, PageHeader } from "@/components/ui";
import { GRADES, num, nameOf } from "@/lib/data";
import { day } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { fileUrls } from "@/lib/server/files";
import { damageEstimate, reviewQueue } from "@/lib/server/queries";

export default async function InspectionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await caller(locale);
  const { me: staff } = me;
  const { waiting, reviewed } = await reviewQueue(me);
  const paths = waiting.flatMap((i) => i.photos);
  const urls = new Map((await fileUrls(me, "inspections", paths)).map((url, n) => [paths[n], url]));
  const drop = (i: { grade_before: string; grade_after: string }) => GRADES.indexOf(i.grade_after as "A") - GRADES.indexOf(i.grade_before as "A");
  const rows: ReviewRow[] = waiting
    .sort((a, b) => drop(b) - drop(a))
    .map((i) => ({
      id: i.id,
      code: i.unit.code,
      name: nameOf(i.unit.item_type, locale),
      from: i.grade_before,
      to: i.grade_after,
      tags: i.damage_tags,
      photos: i.photos.map((p) => urls.get(p) ?? null),
      cost: i.grade_after > i.grade_before ? damageEstimate(i.grade_after, i.unit.item_type) : 0,
      by: i.inspector?.full_name ?? "—",
      event: i.event?.name ?? null,
      note: i.note,
      cuttable: i.unit.item_type.tracking_mode === "material" && i.grade_after >= "D",
    }));

  const t = await getTranslations("review");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle", { date: day(new Date(), locale) })} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-3">
        <KpiTile label={t("kpiLeft")} value={rows.length} badge={rows.length ? { tone: "amber", text: t("kpiLeftBadge") } : undefined} />
        <KpiTile label={t("kpiReviewed")} value={reviewed} />
        <KpiTile label={t("kpiCost")} value={rows.reduce((s, r) => s + r.cost, 0)} unit="TND" />
      </div>
      <ReviewQueue rows={rows} canReview={["admin", "manager", "team_lead"].includes(staff.role)} />
    </>
  );
}
