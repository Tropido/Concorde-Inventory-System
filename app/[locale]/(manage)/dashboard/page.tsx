import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, EmptyState, GradeBadge, KpiTile, PageHeader, Progress, StatusPill, btn } from "@/components/ui";
import { EVENT_TONE, num, nameOf, type Named } from "@/lib/data";
import { day } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { dashboard } from "@/lib/server/queries";

const ZONE_KEYS = ["A", "B", "C", "D", "E", "F"];

export default async function Dashboard({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await caller(locale);
  const { map, total, out, service, damages, review, events, toReview, rolls: low } = await dashboard(me);
  const name = (x: Named) => nameOf(x, locale);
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
        <KpiTile label={t("kpiStock")} value={total} />
        <KpiTile label={t("kpiOut")} value={out} badge={{ tone: "blue", text: t("kpiOutBadge", { n: events.filter((e) => e.status === "dispatched").length }) }} />
        <KpiTile label={t("kpiService")} value={service} />
        <KpiTile label={t("kpiDamages")} value={damages} unit="TND" />
        <KpiTile label={t("kpiOccupancy")} value={map.occupancy} unit="%" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={t("eventsTitle")} action={<Link href="/events" className="text-[12.5px] font-semibold text-primary">{t("seeAll")}</Link>} pad={false}>
          {!events.length ? (
            <EmptyState title={ev("noneTitle")} hint={ev("noneHint")} />
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {events.map((e) => {
                const p = e.progress;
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
                        <Progress value={back ? p.returned : p.picked} max={back ? p.dispatched : p.reserved} />
                        <div className="mt-1 text-[12px] tabular-nums text-faint">
                          {back ? t("returned", { done: p.returned, total: p.dispatched }) : t("picked", { done: p.picked, total: p.reserved })}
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
              <span className="text-kpi tabular-nums">{review}</span>
              <span className="text-muted">{t("reviewWaiting")}</span>
            </div>
            <ul className="mt-3 space-y-2">
              {toReview.map((i) => (
                <li key={i.id} className="flex items-center gap-2">
                  <span className="code text-muted">{i.unit.code}</span>
                  <span className="min-w-0 flex-1 truncate" dir="auto">{name(i.unit.item_type)}</span>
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
                      <span className="tabular-nums font-semibold">{t("metersLeft", { m: num(r.remaining_length_m, 1) })}</span>
                    </div>
                    <Progress className="mt-1.5" value={r.remaining_length_m} max={r.low_stock_threshold * 2} tone="red" />
                    <div className="mt-1 text-[12px] text-faint">{t("threshold", { m: r.low_stock_threshold })}</div>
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
