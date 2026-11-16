import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, EmptyState, GradeBadge, KpiTile, PageHeader, Progress, StatusPill, btn } from "@/components/ui";
import { EVENT_TONE, nameIn, num } from "@/lib/data";
import { day } from "@/lib/format";
import { mapData } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

const ZONE_KEYS = ["A", "B", "C", "D", "E", "F"];

export default async function Dashboard({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const count = { count: "exact", head: true } as const;
  const monthStart = `${new Date().toISOString().slice(0, 7)}-01`;
  const [map, { data: stock }, inInspection, { data: events }, { data: progress }, { data: provisional, count: toReview }, { data: rolls }, { data: charges }] = await Promise.all([
    mapData(supabase),
    supabase.from("item_stock").select("total, out_now"),
    supabase.from("unit").select("id", count).in("status", ["in_inspection", "in_service"]),
    supabase.from("event").select("id, code, name, city, out_date, return_date, status").not("status", "in", "(closed,cancelled)").order("out_date").limit(6),
    supabase.from("event_progress").select("*").limit(1000),
    supabase.from("inspection").select("id, grade_before, grade_after, unit(code, item_type(name_fr, name_ar))", { count: "exact" }).eq("review_status", "provisional").order("created_at", { ascending: false }).limit(3),
    supabase.from("unit").select("code, remaining_length_m, item_type(name_fr, name_ar, low_stock_threshold)").not("remaining_length_m", "is", null).not("status", "in", "(transformed,written_off)").order("remaining_length_m").limit(50),
    supabase.from("damage_record").select("charged_tnd").gte("decided_at", monthStart).limit(1000),
  ]);
  const name = (x: { name_fr: string; name_ar: string | null } | null | undefined) => (x ? nameIn({ fr: x.name_fr, ar: x.name_ar ?? undefined }, locale) : "—");
  const prog = new Map((progress ?? []).map((p) => [p.event_id, p]));
  const total = (stock ?? []).reduce((s, x) => s + (x.total ?? 0), 0);
  const out = (stock ?? []).reduce((s, x) => s + (x.out_now ?? 0), 0);
  const low = (rolls ?? []).filter((r) => r.item_type?.low_stock_threshold != null && (r.remaining_length_m ?? 0) < r.item_type.low_stock_threshold);
  const t = await getTranslations("dashboard");
  const ev = await getTranslations("event");
  const z = await getTranslations("zones");

  return (
    <>
      <PageHeader title={t("title")} subtitle={day(new Date(), locale, true)}>
        <Link href="/map" className={btn("secondary")}>{t("openMap")}</Link>
        <Link href="/events" className={btn("primary")}>{t("openEvents")}</Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <KpiTile label={t("kpiStock")} value={num(total)} />
        <KpiTile label={t("kpiOut")} value={num(out)} badge={{ tone: "blue", text: t("kpiOutBadge", { n: (events ?? []).filter((e) => e.status === "dispatched").length }) }} />
        <KpiTile label={t("kpiService")} value={num(inInspection.count ?? 0)} />
        <KpiTile label={t("kpiDamages")} value={num((charges ?? []).reduce((s, c) => s + (c.charged_tnd ?? 0), 0))} unit="TND" />
        <KpiTile label={t("kpiOccupancy")} value={String(map.occupancy)} unit="%" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={t("eventsTitle")} action={<Link href="/events" className="text-[12.5px] font-semibold text-primary">{t("seeAll")}</Link>} pad={false}>
          {!events?.length ? (
            <EmptyState title={ev("noneTitle")} hint={ev("noneHint")} />
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {events.map((e) => {
                const p = prog.get(e.id);
                const back = e.status === "dispatched" || e.status === "returned";
                return (
                  <li key={e.id}>
                    <Link href={`/events/${e.code}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-3.5 hover:bg-bg/60 md:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_8.5rem_1rem]">
                      <span className={`grid size-9 place-items-center rounded-control ${back ? "bg-primary-soft text-primary" : "bg-info-bg text-info-fg"}`}>
                        {back ? <ArrowDownLeft className="size-4 rtl:-scale-x-100" aria-hidden /> : <ArrowUpRight className="size-4 rtl:-scale-x-100" aria-hidden />}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{e.name}</div>
                        <div className="text-[12.5px] text-faint">
                          {back ? `${t("return")} · ${day(e.return_date, locale)}` : `${t("dispatch")} · ${day(e.out_date, locale)}`}{e.city && ` · ${e.city}`}
                        </div>
                      </div>
                      <div className="hidden md:block">
                        <Progress value={back ? (p?.returned ?? 0) : (p?.picked ?? 0)} max={back ? (p?.dispatched ?? 0) : (p?.reserved ?? 0)} />
                        <div className="mt-1 text-[12px] tabular-nums text-faint">
                          {back ? t("returned", { done: p?.returned ?? 0, total: p?.dispatched ?? 0 }) : t("picked", { done: p?.picked ?? 0, total: p?.reserved ?? 0 })}
                        </div>
                      </div>
                      <StatusPill tone={EVENT_TONE[e.status]} className="justify-self-start">{ev(`statusOf.${e.status}`)}</StatusPill>
                      <ChevronRight className="hidden size-4 text-faint md:block rtl:-scale-x-100" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="grid content-start gap-4">
          <Card title={t("reviewTitle")}>
            <div className="flex items-baseline gap-2">
              <span className="text-kpi tabular-nums">{toReview ?? 0}</span>
              <span className="text-muted">{t("reviewWaiting")}</span>
            </div>
            <ul className="mt-3 space-y-2">
              {(provisional ?? []).map((i) => (
                <li key={i.id} className="flex items-center gap-2">
                  <span className="code text-muted">{i.unit?.code}</span>
                  <span className="min-w-0 flex-1 truncate" dir="auto">{name(i.unit?.item_type)}</span>
                  <GradeBadge grade={i.grade_before} variant="letter" />
                  <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                  <GradeBadge grade={i.grade_after} variant="letter" provisional />
                </li>
              ))}
            </ul>
            <Link href="/inspections" className={btn("primary", "md", "mt-4 w-full")}>{t("reviewOpen")}</Link>
          </Card>

          <Card title={t("rollsTitle")}>
            {low.length === 0 ? (
              <p className="text-muted">{t("rollsOk")}</p>
            ) : (
              <ul className="space-y-3">
                {low.map((r) => (
                  <li key={r.code}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate" dir="auto">{name(r.item_type)}</span>
                      <span className="tabular-nums font-semibold">{t("metersLeft", { m: num(r.remaining_length_m ?? 0, 1) })}</span>
                    </div>
                    <Progress className="mt-1.5" value={r.remaining_length_m ?? 0} max={r.item_type!.low_stock_threshold! * 2} tone="red" />
                    <div className="mt-1 text-[12px] text-faint">{t("threshold", { m: r.item_type!.low_stock_threshold! })}</div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card className="xl:col-span-3" title={t("zonesTitle")} action={<Link href="/map" className="text-[12.5px] font-semibold text-primary">{t("seeMap")}</Link>}>
          <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
            {map.data.zones.map((zone) => (
              <li key={zone.segment} className="grid grid-cols-[1.75rem_1fr_2.75rem] items-center gap-3">
                <span className="grid size-7 place-items-center rounded-chip bg-primary-soft text-[12px] font-bold text-primary">{zone.segment}</span>
                <div>
                  <div className="mb-1 truncate text-[12.5px] text-muted">{ZONE_KEYS.includes(zone.segment) ? z(zone.segment as "A") : zone.segment}</div>
                  <Progress value={zone.pct} max={100} />
                </div>
                <span className="text-end font-semibold tabular-nums">{zone.pct} %</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
