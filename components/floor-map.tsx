"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ChevronRight, DoorOpen, Hammer, PackageCheck, Sofa, Truck } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, cn } from "@/components/ui";
import { num } from "@/lib/data";
import { shortLoc } from "@/lib/format";

export type MapData = {
  zones: { segment: string; pct: number; racks: { code: string; pct: number }[] }[];
  floor: { code: string; pct: number }[];
  virtual: { segment: string; units: number }[];
};

const STEPS = [
  { min: 90, cls: "bg-occ-5 text-white" },
  { min: 75, cls: "bg-occ-4 text-white" },
  { min: 60, cls: "bg-occ-3 text-text" },
  { min: 40, cls: "bg-occ-2 text-text" },
  { min: 0, cls: "bg-occ-1 text-text" },
];
export const occClass = (p: number) => STEPS.find((s) => p >= s.min)!.cls;

const ZONE_KEYS = ["A", "B", "C", "D", "E", "F"] as const;
const VIRTUAL_KEYS = ["RECEPTION", "INSPECTION", "QUARANTINE", "WORKSHOP", "DISPATCH", "EVENTS", "MISSING", "WRITTENOFF"] as const;
type ZoneKey = (typeof ZONE_KEYS)[number];
const isZone = (s: string): s is ZoneKey => (ZONE_KEYS as readonly string[]).includes(s);

export function FloorMap({ data }: { data: MapData }) {
  const t = useTranslations("map");
  const z = useTranslations("zones");
  const zones = data.zones.filter((x) => isZone(x.segment));
  const [sel, setSel] = useState(zones[0]?.segment ?? "A");
  const selected = zones.find((x) => x.segment === sel);
  const units = (seg: string) => data.virtual.find((v) => v.segment === seg)?.units ?? 0;
  const zoneName = (seg: string) => (isZone(seg) ? z(seg) : seg);

  return (
    <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
      <Card title={t("zoneList")} pad={false} className="self-start">
        <ul className="border-t border-border">
          {zones.map((zone) => (
            <li key={zone.segment} className="border-b border-border last:border-0">
              <button
                type="button"
                onClick={() => setSel(zone.segment)}
                aria-expanded={sel === zone.segment}
                className={cn("flex w-full items-center gap-3 px-5 py-3 text-start", sel === zone.segment ? "bg-primary-soft" : "hover:bg-bg")}
              >
                <span className={cn("grid size-7 place-items-center rounded-chip text-[12px] font-bold", occClass(zone.pct))}>{zone.segment}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{zoneName(zone.segment)}</span>
                  <span className="text-[12px] text-faint">{t("racks", { n: zone.racks.length })}</span>
                </span>
                <span className="font-semibold tabular-nums">{zone.pct} %</span>
              </button>
              {sel === zone.segment && (
                <ul className="grid grid-cols-2 gap-2 bg-primary-soft/50 px-5 pb-4 pt-1">
                  {zone.racks.map((r) => (
                    <li key={r.code}>
                      <Link href={`/racks?rack=${r.code}`} className="flex items-center justify-between rounded-chip border border-border bg-surface px-2.5 py-1.5 hover:border-primary/40 hover:text-primary">
                        <span className="code">{shortLoc(r.code)}</span>
                        <span className="tabular-nums">{r.pct} %</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <div className="border-t border-border px-5 py-4">
          <div className="label mb-2">{t("virtual")}</div>
          <ul className="space-y-1.5">
            {VIRTUAL_KEYS.map((v) => (
              <li key={v} className="flex items-center justify-between">
                <span className="text-muted">{t(`v.${v}`)}</span>
                <span className="font-semibold tabular-nums">{num(units(v))}</span>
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
              {zones.map((zone) => (
                <div
                  key={zone.segment}
                  className={cn(
                    "col-span-4 flex flex-col rounded-control border bg-surface p-3 transition-shadow",
                    sel === zone.segment ? "border-primary shadow-float ring-2 ring-primary" : "border-border",
                  )}
                >
                  <button type="button" onClick={() => setSel(zone.segment)} aria-pressed={sel === zone.segment} className="mb-2 flex items-center gap-2 text-start">
                    <span className="grid size-6 place-items-center rounded-[6px] bg-text text-[12px] font-bold text-white">{zone.segment}</span>
                    <span className="flex-1 truncate font-semibold">{zoneName(zone.segment)}</span>
                    <span className="text-[12px] font-semibold tabular-nums text-muted">{zone.pct} %</span>
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    {zone.racks.map((r) => (
                      <Link
                        key={r.code}
                        href={`/racks?rack=${r.code}`}
                        className={cn("flex h-8 items-center justify-between rounded-[5px] px-2 text-[11.5px] font-semibold hover:ring-2 hover:ring-primary", occClass(r.pct))}
                      >
                        <span>{r.code.split("-").pop()}</span>
                        <span className="tabular-nums">{r.pct}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}

              <div className="col-span-12 flex items-center gap-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
                <span className="h-px flex-1 border-t border-dashed border-faint/50" />
                {t("aisle")}
                <span className="h-px flex-1 border-t border-dashed border-faint/50" />
              </div>

              <Area className="col-span-4" icon={<Sofa className="size-4" />} title={z("floor")} meta={t("floorMeta", { n: data.floor.length })}>
                <div className="grid grid-cols-4 gap-1.5">
                  {data.floor.map((f) => (
                    <span key={f.code} className={cn("h-10 rounded-[5px] text-center text-[11px] font-semibold leading-10", occClass(f.pct))}>
                      {f.code.split("-").pop()}
                    </span>
                  ))}
                </div>
              </Area>
              <Area className="col-span-2" icon={<Hammer className="size-4" />} title={z("W")} meta={t("units", { n: units("WORKSHOP") })} />
              <Area className="col-span-3" icon={<PackageCheck className="size-4" />} title={z("R")} meta={t("rMeta", { r: units("RECEPTION"), i: units("INSPECTION") })} />
              <Area className="col-span-3 border-info/40 bg-info-bg/50" icon={<Truck className="size-4" />} title={z("X")} meta={t("units", { n: units("DISPATCH") })}>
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
        {selected && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted">{t("selected", { zone: zoneName(selected.segment), racks: selected.racks.length, pct: selected.pct })}</p>
            {selected.racks[0] && (
              <Link href={`/racks?rack=${selected.racks[0].code}`} className="inline-flex items-center gap-1 font-semibold text-primary">
                {t("openRack", { rack: shortLoc(selected.racks[0].code) })} <ChevronRight className="size-4 rtl:-scale-x-100" aria-hidden />
              </Link>
            )}
          </div>
        )}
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
