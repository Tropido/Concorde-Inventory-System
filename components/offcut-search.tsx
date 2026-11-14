"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Scissors, Search } from "lucide-react";
import { Card, EmptyState, Progress, StatusPill, cn } from "@/components/ui";
import { PIECES, matchOffcuts, type Finish, type Material, type Request } from "@/lib/offcuts";

const MATERIALS: Material[] = ["glass", "mirror", "oak", "mdf"];
const FINISHES: Finish[] = ["clear", "frosted", "white", "natural"];
const thicknesses = (m: Material) => [...new Set(PIECES.filter((p) => p.material === m).map((p) => p.thickness))].sort((a, b) => a - b);

const field = "h-10 w-full rounded-control border border-border bg-surface px-3 focus:outline-2 focus:outline-primary";

export function OffcutSearch() {
  const t = useTranslations("materials");
  const [req, setReq] = useState<Request>({ material: "glass", thickness: 5, l: 400, w: 500, finish: "clear", qty: 12 });
  const { found, covered, cutsLeft } = matchOffcuts(PIECES, req);
  const set = (patch: Partial<Request>) => setReq({ ...req, ...patch });
  // One scale for every card so sizes compare at a glance.
  const scale = 150 / Math.max(...found.map((p) => Math.max(p.l, p.w)), req.l, req.w);
  const num = (v: string) => Math.max(0, Number(v) || 0);

  return (
    <div className="grid gap-4">
      <Card title={t("searchTitle")}>
        <form className="grid items-end gap-3 md:grid-cols-3 xl:grid-cols-6" onSubmit={(e) => e.preventDefault()}>
          <label className="grid gap-1.5">
            <span className="label">{t("material")}</span>
            <select className={field} value={req.material} onChange={(e) => {
              const material = e.target.value as Material;
              set({ material, thickness: thicknesses(material)[0], finish: undefined });
            }}>
              {MATERIALS.map((m) => <option key={m} value={m}>{t(`m.${m}`)}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">
            <span className="label">{t("thickness")}</span>
            <select className={field} value={req.thickness} onChange={(e) => set({ thickness: Number(e.target.value) })}>
              {thicknesses(req.material).map((th) => <option key={th} value={th}>{th} mm</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">
            <span className="label">{t("minLength")}</span>
            <input className={field} type="number" inputMode="numeric" min={0} step={10} value={req.l} onChange={(e) => set({ l: num(e.target.value) })} />
          </label>
          <label className="grid gap-1.5">
            <span className="label">{t("minWidth")}</span>
            <input className={field} type="number" inputMode="numeric" min={0} step={10} value={req.w} onChange={(e) => set({ w: num(e.target.value) })} />
          </label>
          <label className="grid gap-1.5">
            <span className="label">{t("finish")}</span>
            <select className={field} value={req.finish ?? ""} onChange={(e) => set({ finish: (e.target.value || undefined) as Finish | undefined })}>
              <option value="">{t("anyFinish")}</option>
              {FINISHES.map((f) => <option key={f} value={f}>{t(`f.${f}`)}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">
            <span className="label">{t("qty")}</span>
            <input className={field} type="number" inputMode="numeric" min={1} value={req.qty} onChange={(e) => set({ qty: Math.max(1, num(e.target.value)) })} />
          </label>
        </form>
        <p className="mt-3 flex items-center gap-2 text-muted">
          <Search className="size-4" aria-hidden />
          {t("query", { qty: req.qty, material: t(`m.${req.material}`), th: req.thickness, l: req.l, w: req.w })}
        </p>
      </Card>

      <Card
        title={t("results", { n: found.length })}
        action={<span className="text-[12.5px] text-faint">{t("smallestFirst")}</span>}
      >
        <div className="mb-5 rounded-control bg-bg p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="text-card">
              {t("covered", { covered, qty: req.qty })}
            </div>
            {cutsLeft > 0 ? (
              <StatusPill tone="amber"><Scissors className="size-3.5" aria-hidden /> {t("cutsLeft", { n: cutsLeft })}</StatusPill>
            ) : (
              <StatusPill tone="green">{t("allCovered")}</StatusPill>
            )}
          </div>
          <Progress className="mt-3" value={covered} max={req.qty} tone={cutsLeft ? "amber" : "primary"} />
        </div>

        {found.length === 0 ? (
          <EmptyState title={t("noneTitle")} hint={t("noneHint")} />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {found.map((p, i) => {
              const used = i < covered;
              const long = Math.max(p.l, p.w), short = Math.min(p.l, p.w);
              const rl = Math.max(req.l, req.w), rs = Math.min(req.l, req.w);
              return (
                <li key={p.code} className={cn("rounded-card border p-3", used ? "border-primary/40 bg-surface" : "border-border bg-bg/60 opacity-75")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="code">{p.code}</span>
                    <StatusPill tone={used ? "green" : "neutral"}>{used ? t("use", { n: i + 1 }) : t("spare")}</StatusPill>
                  </div>
                  <svg viewBox="0 0 160 160" className="mt-2 h-36 w-full" aria-label={`${long} × ${short} mm`} role="img">
                    <rect x="4" y={156 - short * scale} width={long * scale} height={short * scale} rx="2" fill="#e6f0ea" stroke="var(--color-primary)" strokeWidth="1.5" />
                    <rect x="4" y={156 - rs * scale} width={rl * scale} height={rs * scale} fill="none" stroke="#5b6862" strokeDasharray="4 3" strokeWidth="1" />
                  </svg>
                  <div className="font-semibold tabular-nums" dir="ltr">{long} × {short} mm</div>
                  <div className="text-[12.5px] text-faint">{t("area", { m2: ((p.l * p.w) / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) })} · {t(`f.${p.finish}`)}</div>
                  {p.madeFor && <div className="mt-1.5 truncate text-[12px] text-muted">{t("madeFor", { what: p.madeFor })}</div>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-4 flex items-center gap-2 text-[12.5px] text-faint">
          <span className="inline-block h-0 w-5 border-t border-dashed border-muted" aria-hidden /> {t("legend")}
        </p>
      </Card>
    </div>
  );
}
