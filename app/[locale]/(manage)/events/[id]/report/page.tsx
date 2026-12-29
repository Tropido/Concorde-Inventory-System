import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { EventReport, type Charge } from "@/components/event-report";
import { KpiTile, PageHeader, StatusPill } from "@/components/ui";
import { EVENT_TONE, num, nameOf, type Named } from "@/lib/data";
import { day } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { damageEstimate, eventReport } from "@/lib/server/queries";

export default async function ReportPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const me = await caller(locale);
  const found = await eventReport(me, id);
  if (!found) notFound();
  const { event: e, out, inspections, decisions, consumed } = found;
  const { me: staff } = me;
  const name = (x: Named) => nameOf(x, locale);
  const lastInspection = new Map(inspections.map((i) => [i.unit_id, i])); // ordered by time, so the last one wins
  const decision = new Map(decisions.map((d) => [d.unit_id, d.waived ? null : d.charged_tnd]));
  const units = [...new Map(out.map((m) => [m.unit_id, m])).values()];

  // A unit keeps its event until it comes back, also once declared missing or written off.
  const lost = (m: (typeof units)[number]) => m.unit.event_id === e.id && ["on_event", "missing", "written_off"].includes(m.unit.status);

  const damages: Charge[] = [];
  const missing: Charge[] = [];
  for (const m of units) {
    const base = { unitId: m.unit_id, code: m.unit.code, name: name(m.unit.item_type), charged: decision.get(m.unit_id) };
    const i = lastInspection.get(m.unit_id);
    if (lost(m)) {
      // Still out: it only counts as missing once declared so, or once returns have started.
      if (m.unit.status !== "on_event" || e.status === "returned" || e.status === "closed") missing.push({ ...base, estimated: m.unit.item_type.replacement_value_tnd });
    } else if (i && i.review_status !== "rejected") {
      const final = i.grade_reviewed ?? i.grade_after;
      const from = m.grade ?? i.grade_before; // the dispatch snapshot
      if (final > from) damages.push({ ...base, from, to: final, tags: i.damage_tags, provisional: i.review_status === "provisional", estimated: damageEstimate(final, m.unit.item_type) });
    }
  }
  const returned = units.filter((m) => !lost(m)).length;
  const t = await getTranslations("report");
  const ev = await getTranslations("event");

  return (
    <>
      <nav className="mb-2 flex items-center gap-1 text-[12.5px] text-faint" aria-label={ev("breadcrumb")}>
        <Link href="/events" className="hover:text-text">{ev("events")}</Link>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <Link href={`/events/${e.code}`} className="hover:text-text">{e.name}</Link>
      </nav>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{t("title")}<StatusPill tone={EVENT_TONE[e.status]}>{ev(`statusOf.${e.status}`)}</StatusPill></span>}
        subtitle={<>{e.name}{e.city && ` · ${e.city}`} · {day(e.event_date, locale)} · <span className="code">{e.code}</span></>}
      />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label={t("kpiOut")} value={units.length} />
        <KpiTile label={t("kpiBack")} value={returned} />
        <KpiTile label={t("kpiMissing")} value={missing.length} badge={missing.length ? { tone: "red", text: t("missingBadge") } : undefined} />
        <KpiTile label={t("kpiDamages")} value={damages.reduce((s, d) => s + d.estimated, 0)} unit="TND" />
      </div>
      <EventReport
        key={e.status}
        eventId={e.id}
        deposit={e.deposit_tnd}
        closed={e.status === "closed"}
        canManage={["admin", "manager"].includes(staff.role) && e.status === "returned"}
        damages={damages}
        missing={missing}
        consumables={(consumed ?? []).filter((c) => c.unit?.item_type).map((c) => ({ name: name(c.unit!.item_type!), meters: c.quantity ?? 0, price: c.unit!.item_type!.replacement_value_tnd }))}
      />
    </>
  );
}
