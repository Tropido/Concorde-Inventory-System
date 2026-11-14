import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EventReport } from "@/components/event-report";
import { KpiTile, PageHeader, StatusPill } from "@/components/ui";
import { EVENTS, num } from "@/lib/data";

export default async function ReportPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (id !== EVENTS.trabelsi.id) notFound();
  const t = await getTranslations("report");
  const e = EVENTS.trabelsi;
  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{t("title")}<StatusPill tone="blue">{t("stepClosing")}</StatusPill></span>}
        subtitle={<>{e.name} · {e.city} · {e.date} · <span className="code">{e.id}</span> · {t("returnedOn", { date: "10/11/2026" })}</>}
      />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label={t("kpiOut")} value="198" />
        <KpiTile label={t("kpiBack")} value="196" badge={{ tone: "green", text: t("kpiBackBadge") }} />
        <KpiTile label={t("kpiMissing")} value="2" badge={{ tone: "red", text: t("kpiMissingBadge") }} />
        <KpiTile label={t("kpiDamages")} value={num(706)} unit="TND" badge={{ tone: "amber", text: t("kpiDamagesBadge") }} />
      </div>
      <EventReport />
    </>
  );
}
