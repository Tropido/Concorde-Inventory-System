import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { EventReport, type Charge } from "@/components/event-report";
import { KpiTile, PageHeader, StatusPill } from "@/components/ui";
import { EVENT_TONE, num, nameOf, type Named } from "@/lib/data";
import { day } from "@/lib/format";
import { damageEstimate } from "@/lib/queries";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function ReportPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const { data: e } = await supabase.from("event").select("*").eq("code", id.toUpperCase()).maybeSingle();
  if (!e) notFound();
  const staff = await getStaff();
  const TYPE = "item_type(name_fr, name_ar, name_en, replacement_value_tnd, repair_cost_tnd)";
  // shortcut: at most 1,000 dispatched units per event are read (PostgREST page size); paginate beyond that.
  const [{ data: out }, { data: inspections }, { data: decisions }, { data: consumed }] = await Promise.all([
    supabase.from("movement").select(`unit_id, grade, unit:unit_id(code, status, event_id, ${TYPE})`).eq("event_id", e.id).eq("kind", "dispatch").limit(1000),
    supabase.from("inspection").select("unit_id, grade_before, grade_after, grade_reviewed, review_status, damage_tags").eq("event_id", e.id).order("created_at").limit(1000),
    supabase.from("damage_record").select("unit_id, charged_tnd, waived").eq("event_id", e.id),
    supabase.from("movement").select(`quantity, unit:unit_id(${TYPE})`).eq("event_id", e.id).eq("kind", "consume"),
  ]);
  const name = (x: Named) => nameOf(x, locale);
  const lastInspection = new Map((inspections ?? []).map((i) => [i.unit_id, i])); // ordered by time, so the last one wins
  const decision = new Map((decisions ?? []).map((d) => [d.unit_id, d.waived ? null : d.charged_tnd]));
  const units = [...new Map((out ?? []).filter((m) => m.unit?.item_type).map((m) => [m.unit_id, m])).values()];

  // A unit keeps its event until it comes back, also once declared missing or written off.
  const lost = (m: (typeof units)[number]) => m.unit!.event_id === e.id && ["on_event", "missing", "written_off"].includes(m.unit!.status);

  const damages: Charge[] = [];
  const missing: Charge[] = [];
  for (const m of units) {
    const base = { unitId: m.unit_id, code: m.unit!.code, name: name(m.unit!.item_type!), charged: decision.get(m.unit_id) };
    const i = lastInspection.get(m.unit_id);
    if (lost(m)) {
      // Still out: it only counts as missing once declared so, or once returns have started.
      if (m.unit!.status !== "on_event" || e.status === "returned" || e.status === "closed") missing.push({ ...base, estimated: m.unit!.item_type!.replacement_value_tnd });
    } else if (i && i.review_status !== "rejected") {
      const final = i.grade_reviewed ?? i.grade_after;
      const from = m.grade ?? i.grade_before; // the dispatch snapshot
      if (final > from) damages.push({ ...base, from, to: final, tags: i.damage_tags, provisional: i.review_status === "provisional", estimated: damageEstimate(final, m.unit!.item_type!) });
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
        canManage={["admin", "manager"].includes(staff?.role ?? "") && e.status === "returned"}
        damages={damages}
        missing={missing}
        consumables={(consumed ?? []).filter((c) => c.unit?.item_type).map((c) => ({ name: name(c.unit!.item_type!), meters: c.quantity ?? 0, price: c.unit!.item_type!.replacement_value_tnd }))}
      />
    </>
  );
}
