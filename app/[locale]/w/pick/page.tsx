import { useLocale, useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Check, MapPin } from "lucide-react";
import { Progress, StatusPill, cn } from "@/components/ui";
import { MobileHeader, ScanBar } from "@/components/worker";
import { EVENTS, ITEMS, nameIn, type Name } from "@/lib/data";

type Line = { item: Name; slot: string; done: number; total: number };
// Route order: A → B → C → F.
const ROUTE: { zone: "A" | "B" | "C" | "F"; lines: Line[] }[] = [
  { zone: "A", lines: [
    { item: ITEMS.chiavari, slot: "A-R03-L2-S1", done: 50, total: 50 },
    { item: ITEMS.napoleon, slot: "A-R03-L2-S4", done: 12, total: 24 },
  ] },
  { zone: "B", lines: [
    { item: ITEMS.roundTable, slot: "B-R01-L1-S2", done: 8, total: 12 },
    { item: ITEMS.cocktail, slot: "B-R02-L1-S1", done: 6, total: 6 },
  ] },
  { zone: "C", lines: [
    { item: ITEMS.mirror, slot: "C-R02-L1-S2", done: 2, total: 4 },
    { item: ITEMS.glassCrate, slot: "C-R04-L2-S3", done: 6, total: 6 },
  ] },
  { zone: "F", lines: [{ item: ITEMS.chandelier, slot: "F-R01-L3-S2", done: 0, total: 10 }] },
];
const NEXT = "A-R03-L2-S4";

export default function PickPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("worker.pick");
  const z = useTranslations("zones");
  const locale = useLocale();
  const all = ROUTE.flatMap((r) => r.lines);
  const done = all.reduce((s, l) => s + l.done, 0);
  const total = all.reduce((s, l) => s + l.total, 0);

  return (
    <>
      <MobileHeader title={t("title")} />
      <div className="flex-1 px-4 pt-4">
        <h1 className="text-mtitle">{EVENTS.carthage.name}</h1>
        <p className="text-muted">{t("sub", { city: EVENTS.carthage.city, date: EVENTS.carthage.date })}</p>
        <div className="mt-4 rounded-mcard border border-border bg-surface p-4 shadow-card">
          <div className="flex items-baseline justify-between">
            <span className="text-[26px] leading-8 font-bold tabular-nums">{done}<span className="text-[17px] font-semibold text-faint">/{total}</span></span>
            <span className="font-semibold tabular-nums text-muted">{Math.round((done / total) * 100)} %</span>
          </div>
          <Progress className="mt-2" thick value={done} max={total} />
          <div className="mt-2 flex justify-between text-[13px] text-muted">
            <span>{t("scanned", { n: done })}</span>
            <span>{t("remaining", { n: total - done })}</span>
          </div>
        </div>

        {ROUTE.map(({ zone, lines }) => (
          <section key={zone} className="mt-5">
            <h2 className="mb-2 flex items-center gap-2">
              <span className="grid size-7 place-items-center rounded-chip bg-text text-[13px] font-bold text-white">{zone}</span>
              <span className="font-bold">{z(zone)}</span>
            </h2>
            <ul className="space-y-2">
              {lines.map((l) => {
                const complete = l.done === l.total;
                const next = l.slot === NEXT;
                return (
                  <li
                    key={l.slot}
                    aria-current={next ? "step" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-mcard border bg-surface p-3.5",
                      next ? "border-primary shadow-float ring-2 ring-primary" : "border-border",
                      complete && "opacity-60",
                    )}
                  >
                    <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", complete ? "bg-grade-a text-white" : "bg-bg text-muted")}>
                      {complete ? <Check className="size-5 [stroke-width:2.5]" aria-hidden /> : <MapPin className="size-5" aria-hidden />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold" dir="auto">{nameIn(l.item, locale)}</span>
                        {next && <StatusPill tone="green">{t("next")}</StatusPill>}
                      </div>
                      <div className="code text-muted">{l.slot}</div>
                    </div>
                    <span className={cn("text-[17px] font-bold tabular-nums", complete ? "text-grade-a-fg" : "text-text")}>
                      {l.done}/{l.total}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      <ScanBar label={t("scanNext")} />
    </>
  );
}
