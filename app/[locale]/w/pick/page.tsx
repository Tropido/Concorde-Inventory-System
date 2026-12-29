import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check, ChevronRight, MapPin, ScanLine, Truck } from "lucide-react";
import { Link } from "@/i18n/routing";
import { EmptyState, Progress, StatusPill, btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { nameOf } from "@/lib/data";
import { day, shortLoc } from "@/lib/format";
import { caller } from "@/lib/server/context";
import { eventsToPick, pickList } from "@/lib/server/queries";

export default async function PickPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ event?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { event: code } = await searchParams;
  const me = await caller(locale);
  const t = await getTranslations("worker.pick");

  if (!code) {
    const events = await eventsToPick(me);
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="flex-1 px-4 pt-4">
          {!events.length ? (
            <EmptyState title={t("noneTitle")} hint={t("noneHint")} />
          ) : (
            <ul className="space-y-3">
              {events.map((e) => (
                <li key={e.id}>
                  <Link href={`/w/pick?event=${e.code}`} className="flex min-h-[88px] items-center gap-4 rounded-mcard border border-border bg-surface p-4 shadow-card active:bg-bg">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-bold">{e.name}</span>
                      <span className="block text-[13.5px] text-muted">{t("sub", { city: e.city ?? "—", date: day(e.out_date, locale) })}</span>
                      <span className="mt-2 flex items-center gap-2">
                        <Progress className="flex-1" value={e.progress.picked} max={e.progress.reserved} />
                        <span className="text-[12px] tabular-nums text-faint">{e.progress.picked}/{e.progress.reserved}</span>
                      </span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-faint rtl:-scale-x-100" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </>
    );
  }

  const list = await pickList(me, code);
  if (!list) return <><MobileHeader title={t("title")} back="/w/pick" /><div className="flex-1 pt-10"><EmptyState title={t("noneTitle")} hint={t("noneHint")} /></div></>;
  const { event: e, lines, picked, stock } = list;
  const where = (typeId: string, home?: string | null) => {
    const at = stock.filter((s) => s.item_type_id === typeId); // most units first
    return at.find((s) => s.code === home)?.code ?? at[0]?.code ?? null;
  };
  const rows = lines
    .map((l) => ({
      id: l.item_type_id,
      name: nameOf(l.item_type, locale),
      slot: where(l.item_type_id, l.item_type.home?.code),
      done: picked.filter((u) => u.item_type_id === l.item_type_id).length,
      total: l.quantity,
    }))
    // Route order: by slot code, so the walk goes zone by zone, rack by rack.
    .sort((a, b) => (a.slot ?? "~").localeCompare(b.slot ?? "~"));
  const done = rows.reduce((s, r) => s + Math.min(r.done, r.total), 0);
  const total = rows.reduce((s, r) => s + r.total, 0);
  const next = rows.find((r) => r.done < r.total)?.id;
  const loaded = picked.filter((u) => u.status === "on_event").length;
  const open = e.status === "reservation" || e.status === "picking";

  return (
    <>
      <MobileHeader title={t("title")} back="/w/pick" />
      <div className="flex-1 px-4 pt-4">
        <h1 className="text-mtitle">{e.name}</h1>
        <p className="text-muted">{t("sub", { city: e.city ?? "—", date: day(e.out_date, locale) })}</p>
        <div className="mt-4 rounded-mcard border border-border bg-surface p-4 shadow-card">
          <div className="flex items-baseline justify-between">
            <span className="text-[26px] leading-8 font-bold tabular-nums">{done}<span className="text-[17px] font-semibold text-faint">/{total}</span></span>
            <span className="font-semibold tabular-nums text-muted">{total ? Math.round((done / total) * 100) : 0} %</span>
          </div>
          <Progress className="mt-2" thick value={done} max={total} />
          <div className="mt-2 flex justify-between text-[13px] text-muted">
            <span>{t("scanned", { n: done })}</span>
            <span>{t("loaded", { n: loaded })}</span>
          </div>
        </div>

        <ul className="mt-5 space-y-2">
          {rows.map((l) => {
            const complete = l.done >= l.total;
            return (
              <li
                key={l.id}
                aria-current={l.id === next ? "step" : undefined}
                className={cn("flex items-center gap-3 rounded-mcard border bg-surface p-3.5", l.id === next ? "border-primary shadow-float ring-2 ring-primary" : "border-border", complete && "opacity-60")}
              >
                <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", complete ? "bg-grade-a text-white" : "bg-bg text-muted")}>
                  {complete ? <Check className="size-5 [stroke-width:2.5]" aria-hidden /> : <MapPin className="size-5" aria-hidden />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold" dir="auto">{l.name}</span>
                    {l.id === next && <StatusPill tone="green">{t("next")}</StatusPill>}
                  </div>
                  <div className="code text-muted">{l.slot ? shortLoc(l.slot) : t("noStock")}</div>
                </div>
                <span className={cn("text-[17px] font-bold tabular-nums", complete ? "text-grade-a-fg" : "text-text")}>{l.done}/{l.total}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="sticky bottom-0 mt-auto grid gap-3 bg-gradient-to-t from-bg via-bg to-bg/0 px-4 pb-5 pt-6">
        {open && done < total && (
          <Link href={`/w/scan?mode=pick&event=${e.code}`} className={btn("primary", "xl", "w-full shadow-float")}>
            <ScanLine className="size-7" aria-hidden /> {t("scanNext")}
          </Link>
        )}
        {done > loaded && (
          <Link href={`/w/scan?mode=dispatch&event=${e.code}`} className={btn(done < total && open ? "secondary" : "primary", "lg", "w-full")}>
            <Truck className="size-6" aria-hidden /> {t("load", { n: done - loaded })}
          </Link>
        )}
      </div>
    </>
  );
}
