"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ChevronRight, DoorOpen, Hammer, PackageCheck, Sofa, Truck } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, StatusPill, cn } from "@/components/ui";
import { num } from "@/lib/data";

type ZoneKey = "A" | "B" | "C" | "D" | "E" | "F";
// Rack occupancy % per zone (R01, R02, …). Zone A rack R03 is the one drawn in the rack view.
const ZONES: Record<ZoneKey, number[]> = {
  A: [86, 92, 66, 96, 90, 86],
  B: [70, 58, 66, 62],
  C: [74, 79, 62, 69],
  D: [55, 63, 49, 65],
  E: [81, 72, 84, 71],
  F: [44, 52, 39, 58, 52],
};
const avg = (a: number[]) => Math.round(a.reduce((s, v) => s + v, 0) / a.length);

const STEPS = [
  { min: 90, cls: "bg-occ-5 text-white" },
  { min: 75, cls: "bg-occ-4 text-white" },
  { min: 60, cls: "bg-occ-3 text-text" },
  { min: 40, cls: "bg-occ-2 text-text" },
  { min: 0, cls: "bg-occ-1 text-text" },
];
export const occClass = (p: number) => STEPS.find((s) => p >= s.min)!.cls;

const VIRTUAL = [
  { key: "receiving", n: 24 },
  { key: "inspection", n: 31 },
  { key: "quarantine", n: 6 },
  { key: "workshop", n: 19 },
  { key: "providers", n: 12 },
  { key: "events", n: 1246 },
  { key: "missing", n: 2 },
] as const;

export function FloorMap() {
  const t = useTranslations("map");
  const z = useTranslations("zones");
  const [sel, setSel] = useState<ZoneKey>("A");

  return (
    <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
      <Card title={t("zoneList")} pad={false} className="self-start">
        <ul className="border-t border-border">
          {(Object.keys(ZONES) as ZoneKey[]).map((k) => (
            <li key={k} className="border-b border-border last:border-0">
              <button
                type="button"
                onClick={() => setSel(k)}
                aria-expanded={sel === k}
                className={cn("flex w-full items-center gap-3 px-5 py-3 text-start", sel === k ? "bg-primary-soft" : "hover:bg-bg")}
              >
                <span className={cn("grid size-7 place-items-center rounded-chip text-[12px] font-bold", occClass(avg(ZONES[k])))}>{k}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{z(k)}</span>
                  <span className="text-[12px] text-faint">{t("racks", { n: ZONES[k].length })}</span>
                </span>
                <span className="font-semibold tabular-nums">{avg(ZONES[k])} %</span>
              </button>
              {sel === k && (
                <ul className="grid grid-cols-2 gap-2 bg-primary-soft/50 px-5 pb-4 pt-1">
                  {ZONES[k].map((p, i) => {
                    const code = `${k}-R0${i + 1}`;
                    const body = (
                      <>
                        <span className="code">{code}</span>
                        <span className="tabular-nums">{p} %</span>
                      </>
                    );
                    const cls = "flex items-center justify-between rounded-chip border border-border bg-surface px-2.5 py-1.5";
                    return (
                      <li key={code}>
                        {code === "A-R03" ? (
                          <Link href="/racks" className={cn(cls, "border-primary/40 font-semibold text-primary hover:bg-primary-soft")}>{body}</Link>
                        ) : (
                          <span className={cn(cls, "text-muted")}>{body}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <div className="border-t border-border px-5 py-4">
          <div className="label mb-2">{t("virtual")}</div>
          <ul className="space-y-1.5">
            {VIRTUAL.map((v) => (
              <li key={v.key} className="flex items-center justify-between">
                <span className="text-muted">{t(`v.${v.key}`)}</span>
                <span className="font-semibold tabular-nums">{num(v.n)}</span>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      <Card
        title={t("planTitle")}
        action={
          <div className="flex items-center gap-1.5 text-[12px] text-muted" aria-label={t("legend")}>
            {[...STEPS].reverse().map((s, i, a) => (
              <span key={s.min} className="flex items-center gap-1">
                <span className={cn("size-3 rounded-[3px]", s.cls.split(" ")[0])} />
                {i === a.length - 1 ? `≥${s.min}` : `${s.min}–${a[i + 1].min - 1}`}
              </span>
            ))}
            <span>%</span>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <div className="relative min-w-[760px] rounded-card border-2 border-text/70 bg-[#fafbf9] p-4">
            <div className="grid grid-cols-12 gap-3">
              {(Object.keys(ZONES) as ZoneKey[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSel(k)}
                  aria-pressed={sel === k}
                  className={cn(
                    "col-span-4 flex flex-col rounded-control border bg-surface p-3 text-start transition-shadow",
                    sel === k ? "border-primary shadow-float ring-2 ring-primary" : "border-border hover:shadow-card",
                  )}
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="grid size-6 place-items-center rounded-[6px] bg-text text-[12px] font-bold text-white">{k}</span>
                    <span className="flex-1 truncate font-semibold">{z(k)}</span>
                    <span className="text-[12px] font-semibold tabular-nums text-muted">{avg(ZONES[k])} %</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ZONES[k].map((p, i) => (
                      <span key={i} className={cn("flex h-8 items-center justify-between rounded-[5px] px-2 text-[11.5px] font-semibold", occClass(p))}>
                        <span>R0{i + 1}</span>
                        <span className="tabular-nums">{p}</span>
                      </span>
                    ))}
                  </div>
                </button>
              ))}

              <div className="col-span-12 flex items-center gap-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
                <span className="h-px flex-1 border-t border-dashed border-faint/50" />
                {t("aisle")}
                <span className="h-px flex-1 border-t border-dashed border-faint/50" />
              </div>

              <Area className="col-span-4" icon={<Sofa className="size-4" />} title={z("floor")} meta={t("floorMeta")}>
                <div className="grid grid-cols-4 gap-1.5">
                  {[72, 64, 55, 58].map((p, i) => (
                    <span key={i} className={cn("h-10 rounded-[5px] text-center text-[11px] font-semibold leading-10", occClass(p))}>S{i + 1}</span>
                  ))}
                </div>
              </Area>
              <Area className="col-span-2" icon={<Hammer className="size-4" />} title={z("W")} meta={t("units", { n: 19 })} />
              <Area className="col-span-3" icon={<PackageCheck className="size-4" />} title={z("R")} meta={t("rMeta")} />
              <Area className="col-span-3 border-info/40 bg-info-bg/50" icon={<Truck className="size-4" />} title={z("X")} meta={t("xMeta")}>
                <div className="flex gap-1.5 text-info-fg">
                  {[1, 2, 3].map((d) => (
                    <span key={d} className="flex flex-1 items-center justify-center gap-1 rounded-[5px] border border-info/40 bg-surface py-1.5 text-[11px] font-semibold">
                      <DoorOpen className="size-3.5" aria-hidden /> {d}
                    </span>
                  ))}
                </div>
              </Area>
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted">
            {t("selected", { zone: z(sel), racks: ZONES[sel].length, pct: avg(ZONES[sel]) })}
          </p>
          {sel === "A" ? (
            <Link href="/racks" className="inline-flex items-center gap-1 font-semibold text-primary">
              {t("openRack")} <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
            </Link>
          ) : (
            <StatusPill tone="neutral">{t("notDrawn")}</StatusPill>
          )}
        </div>
      </Card>
    </div>
  );
}

function Area({ className, icon, title, meta, children }: { className: string; icon: React.ReactNode; title: string; meta: string; children?: React.ReactNode }) {
  return (
    <div className={cn("rounded-control border border-dashed border-border bg-surface/70 p-3", className)}>
      <div className="mb-2 flex items-center gap-2 text-muted">
        {icon}
        <span className="font-semibold text-text">{title}</span>
      </div>
      <div className="mb-2 text-[12px] text-faint">{meta}</div>
      {children}
    </div>
  );
}
