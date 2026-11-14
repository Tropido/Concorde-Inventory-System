import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, GradeBadge, KpiTile, PageHeader, Progress, StatusPill, btn } from "@/components/ui";
import { LineChart } from "@/components/line-chart";
import { EVENTS, ITEMS, MIRROR, TODAY, num, type Grade, type Tone } from "@/lib/data";

// Only events that have a drawn screen are links.
const MOVES: { kind: "out" | "in"; event: (typeof EVENTS)[keyof typeof EVENTS]; done: number; total: number; tone: Tone; status: string; href?: string }[] = [
  { kind: "out", event: EVENTS.carthage, done: 84, total: 112, tone: "amber", status: "picking" },
  { kind: "out", event: EVENTS.atlas, done: 40, total: 40, tone: "green", status: "ready" },
  { kind: "in", event: EVENTS.trabelsi, done: 196, total: 198, tone: "red", status: "missing2", href: `/events/${EVENTS.trabelsi.id}/report` },
  { kind: "in", event: EVENTS.medina, done: 0, total: 64, tone: "blue", status: "expected" },
];

const CHANGED: { code: string; name: string; from: Grade; to: Grade }[] = [
  { code: MIRROR.code, name: MIRROR.name.fr, from: "B", to: "E" },
  { code: "CE-TXT-000231", name: ITEMS.tablecloth.fr, from: "A", to: "D" },
  { code: "CE-CHR-000377", name: ITEMS.napoleon.fr, from: "B", to: "D" },
];

const ROLLS = [
  { name: ITEMS.organza.fr, left: 12, min: 30, tone: "red" as const },
  { name: ITEMS.kraft.fr, left: 8, min: 20, tone: "red" as const },
  { name: ITEMS.tulle.fr, left: 18, min: 25, tone: "amber" as const },
];

const ZONES = [
  { z: "A", pct: 86 }, { z: "B", pct: 64 }, { z: "C", pct: 71 }, { z: "D", pct: 58 }, { z: "E", pct: 77 }, { z: "F", pct: 49 },
];

const WEEKS = Array.from({ length: 12 }, (_, i) => `S${35 + i}`);
const UTILISATION = [18, 22, 25, 21, 30, 34, 28, 26, 31, 36, 33, 26];

export default function Dashboard({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("dashboard");
  const z = useTranslations("zones");

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle", { date: TODAY })}>
        <Link href="/map" className={btn("secondary")}>{t("openMap")}</Link>
        <Link href={`/events/${EVENTS.benSalah.id}`} className={btn("primary")}>{t("nextEvent")}</Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <KpiTile label={t("kpiStock")} value={num(4812)} badge={{ tone: "green", text: t("kpiStockBadge") }} bars={[40, 44, 43, 47, 46, 50, 52]} />
        <KpiTile label={t("kpiOut")} value={num(1246)} badge={{ tone: "blue", text: t("kpiOutBadge") }} />
        <KpiTile label={t("kpiService")} value="87" badge={{ tone: "amber", text: t("kpiServiceBadge") }} />
        <KpiTile label={t("kpiDamages")} value={num(3420)} unit="TND" badge={{ tone: "red", text: t("kpiDamagesBadge") }} />
        <KpiTile label={t("kpiOccupancy")} value="72" unit="%" bars={[61, 64, 66, 70, 69, 71, 72]} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={t("todayTitle")} action={<span className="text-muted">{t("todayCount")}</span>} pad={false}>
          <ul className="divide-y divide-border border-t border-border">
            {MOVES.map((m) => (
              <li key={m.event.id}>
                <Row href={m.href}>
                  <span className={`grid size-9 place-items-center rounded-control ${m.kind === "out" ? "bg-info-bg text-info-fg" : "bg-primary-soft text-primary"}`}>
                    {m.kind === "out" ? <ArrowUpRight className="size-4 rtl:-scale-x-100" aria-hidden /> : <ArrowDownLeft className="size-4 rtl:-scale-x-100" aria-hidden />}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{m.event.name}</div>
                    <div className="text-[12.5px] text-faint">
                      {t(m.kind === "out" ? "dispatch" : "return")} · {m.event.city} · {m.event.date}
                    </div>
                  </div>
                  <div className="hidden md:block">
                    <Progress value={m.done} max={m.total} tone={m.tone === "red" ? "red" : m.tone === "amber" ? "amber" : "primary"} />
                    <div className="mt-1 text-[12px] tabular-nums text-faint">
                      {t(m.kind === "out" ? "picked" : "returned", { done: m.done, total: m.total })}
                    </div>
                  </div>
                  <StatusPill tone={m.tone}>{t(`status.${m.status}` as "status.ready")}</StatusPill>
                  <ChevronRight className={`hidden size-4 md:block rtl:-scale-x-100 ${m.href ? "text-faint" : "invisible"}`} aria-hidden />
                </Row>
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid gap-4">
          <Card title={t("reviewTitle")} action={<StatusPill tone="amber">{t("reviewChanged")}</StatusPill>}>
            <div className="flex items-baseline gap-2">
              <span className="text-kpi tabular-nums">14</span>
              <span className="text-muted">{t("reviewWaiting")}</span>
            </div>
            <ul className="mt-3 space-y-2">
              {CHANGED.map((c) => (
                <li key={c.code} className="flex items-center gap-2">
                  <span className="code text-muted">{c.code}</span>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  <GradeBadge grade={c.from} variant="letter" />
                  <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                  <GradeBadge grade={c.to} variant="letter" provisional />
                </li>
              ))}
            </ul>
            <Link href="/inspections" className={btn("primary", "md", "mt-4 w-full")}>{t("reviewOpen")}</Link>
          </Card>

          <Card title={t("rollsTitle")}>
            <ul className="space-y-3">
              {ROLLS.map((r) => (
                <li key={r.name}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{r.name}</span>
                    <span className="tabular-nums font-semibold">{t("metersLeft", { m: r.left })}</span>
                  </div>
                  <Progress className="mt-1.5" value={r.left} max={r.min * 2} tone={r.tone} />
                  <div className="mt-1 text-[12px] text-faint">{t("threshold", { m: r.min })}</div>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card className="xl:col-span-2" title={t("utilTitle")} action={<span className="text-[12.5px] text-faint">{t("utilHint")}</span>}>
          <LineChart values={UTILISATION} labels={WEEKS} unit="%" caption={t("utilTitle")} />
        </Card>

        <Card title={t("zonesTitle")} action={<Link href="/map" className="text-[12.5px] font-semibold text-primary">{t("seeMap")}</Link>}>
          <ul className="space-y-3">
            {ZONES.map(({ z: zone, pct }) => (
              <li key={zone} className="grid grid-cols-[1.75rem_1fr_2.75rem] items-center gap-3">
                <span className="grid size-7 place-items-center rounded-chip bg-primary-soft text-[12px] font-bold text-primary">{zone}</span>
                <div>
                  <div className="mb-1 truncate text-[12.5px] text-muted">{z(zone as "A")}</div>
                  <Progress value={pct} max={100} />
                </div>
                <span className="text-end font-semibold tabular-nums">{pct} %</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

function Row({ href, children }: { href?: string; children: React.ReactNode }) {
  const cls = "grid grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-3.5 md:grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_8.5rem_1rem] [&>*:nth-child(4)]:justify-self-start";
  return href ? (
    <Link href={href} className={`${cls} hover:bg-bg/60`}>{children}</Link>
  ) : (
    <div className={cls}>{children}</div>
  );
}
