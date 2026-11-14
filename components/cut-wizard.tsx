"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Check, CheckCircle2, Minus, Plus, Printer } from "lucide-react";
import { Link } from "@/i18n/routing";
import { GRADE_CLS, GradeBadge, Photo, StatusPill, btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { ITEMS, MIRROR, nameIn, num, type Grade } from "@/lib/data";

// Parent 1200 × 800 mm. The crack runs through the top-right quarter, so two 600 × 400 pieces come from the left half.
const STEPS = ["parent", "reason", "pieces", "leftover", "labels"] as const;
const MAX = 2;
const QUARTER = 0.24; // m² of one 600 × 400 region

export function CutWizard() {
  const t = useTranslations("worker.cut");
  const locale = useLocale();
  const [qty, setQty] = useState(MAX);
  const [grade, setGrade] = useState<Grade>("A");
  const [offcut, setOffcut] = useState(true);
  const [done, setDone] = useState(false);
  const waste = QUARTER * (1 + (MAX - qty) + (offcut ? 0 : 1));
  const labels = qty + (offcut ? 1 : 0);
  const child = nameIn(ITEMS.mirrorSmall, locale);

  if (done)
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="flex flex-1 flex-col px-5 pt-10" role="status">
          <span className="mx-auto grid size-20 place-items-center rounded-full bg-grade-a-bg text-grade-a-fg">
            <CheckCircle2 className="size-11" aria-hidden />
          </span>
          <h1 className="mt-4 text-center text-mtitle">{t("doneTitle")}</h1>
          <p className="mt-1 text-center text-muted">{t("doneQueued", { n: labels })}</p>
          <ul className="mt-6 divide-y divide-border rounded-mcard border border-border bg-surface">
            {Array.from({ length: qty }, (_, i) => (
              <li key={i} className="flex items-center justify-between p-3.5">
                <span><span className="code">{`CE-MIR-00023${i + 1}`}</span> · {child}</span>
                <GradeBadge grade={grade} variant="letter" />
              </li>
            ))}
            {offcut && (
              <li className="flex items-center justify-between p-3.5">
                <span><span className="code">{`CE-MIR-00023${qty + 1}`}</span> · {t("offcutShort")}</span>
                <StatusPill tone="neutral">600 × 400</StatusPill>
              </li>
            )}
            <li className="flex items-center justify-between p-3.5 text-muted">
              <span><span className="code">{MIRROR.code}</span> · {t("parentTransformed")}</span>
            </li>
          </ul>
        </div>
        <div className="grid gap-3 p-4">
          <Link href="/w/scan" className={btn("primary", "lg", "w-full")}>{t("putAway")}</Link>
          <Link href="/w" className={btn("secondary", "lg", "w-full")}>{t("home")}</Link>
        </div>
      </>
    );

  const region = (x: number, y: number, kind: "child" | "offcut" | "waste", label: string) => (
    <g key={`${x}-${y}`}>
      <rect
        x={x + 8}
        y={y + 8}
        width={584}
        height={384}
        rx="10"
        fill={kind === "child" ? "#e6f0ea" : kind === "offcut" ? "#ffffff" : "url(#hatch)"}
        stroke={kind === "waste" ? "#d63b2f" : "var(--color-primary)"}
        strokeWidth="6"
        strokeDasharray={kind === "offcut" ? "22 14" : undefined}
      />
      <text x={x + 300} y={y + 190} textAnchor="middle" fontSize="54" fontWeight="700" fill={kind === "waste" ? "#a1271d" : "#15201b"}>{label}</text>
      <text x={x + 300} y={y + 254} textAnchor="middle" fontSize="40" fill="#5b6862">600 × 400</text>
    </g>
  );

  return (
    <>
      <MobileHeader title={t("title")} />
      <div className="flex-1 space-y-5 px-4 pt-4 pb-4">
        <ol className="flex items-center gap-1.5 overflow-x-auto pb-1 text-[12.5px]">
          {STEPS.map((s, i) => (
            <li key={s} className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold", i < 2 ? "bg-primary-soft text-primary" : i < 4 ? "bg-primary text-white" : "bg-neutral-bg text-faint")}>
              {i < 2 ? <Check className="size-3.5" aria-hidden /> : <span className="tabular-nums">{i + 1}</span>}
              {t(`step.${s}`)}
            </li>
          ))}
        </ol>

        <div className="flex gap-3 rounded-mcard border border-border bg-surface p-3 shadow-card">
          <Photo className="size-16 shrink-0 rounded-control" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold" dir="auto">{nameIn(MIRROR.name, locale)}</div>
            <div className="code text-muted">{MIRROR.code} · 1200 × 800 × 5 mm</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <GradeBadge grade="E" />
              <StatusPill tone="blue">{t("reason")}</StatusPill>
            </div>
          </div>
        </div>

        <section>
          <h2 className="label mb-2">{t("plan")}</h2>
          <div className="rounded-mcard border border-border bg-surface p-3" dir="ltr">
            <svg viewBox="0 0 1200 800" className="w-full" role="img" aria-label={t("planAlt", { n: qty })}>
              <defs>
                <pattern id="hatch" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="28" height="28" fill="#fbe1de" />
                  <line x1="0" y1="0" x2="0" y2="28" stroke="#d63b2f" strokeWidth="6" opacity="0.35" />
                </pattern>
              </defs>
              <rect width="1200" height="800" fill="#f4f5f2" />
              {region(0, 0, qty >= 1 ? "child" : "waste", qty >= 1 ? "1" : t("waste"))}
              {region(0, 400, qty >= 2 ? "child" : "waste", qty >= 2 ? "2" : t("waste"))}
              {region(600, 0, "waste", t("crack"))}
              {region(600, 400, offcut ? "offcut" : "waste", offcut ? t("offcutShort") : t("waste"))}
              <polyline points="625,40 740,95 800,70 960,135 1170,105" fill="none" stroke="#15201b" strokeWidth="5" />
              <line x1="600" y1="0" x2="600" y2="800" stroke="#15201b" strokeWidth="4" strokeDasharray="16 12" />
              <line x1="0" y1="400" x2="1200" y2="400" stroke="#15201b" strokeWidth="4" strokeDasharray="16 12" />
            </svg>
            <div className="mt-2 flex justify-between text-[12.5px] text-faint" dir="ltr">
              <span>1200 mm</span>
              <span>{t("scale")}</span>
            </div>
          </div>
        </section>

        <section>
          <h2 className="label mb-2">{t("children")}</h2>
          <div className="rounded-mcard border border-border bg-surface p-4">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold" dir="auto">{child}</div>
                <div className="text-[13px] text-muted" dir="ltr">600 × 400 × 5 mm</div>
              </div>
              <div className="flex items-center rounded-control border border-border">
                <button type="button" className="grid size-12 place-items-center disabled:opacity-40" onClick={() => setQty(qty - 1)} disabled={qty === 0} aria-label={t("less")}>
                  <Minus className="size-5" aria-hidden />
                </button>
                <span className="w-8 text-center text-[20px] font-bold tabular-nums" aria-live="polite">{qty}</span>
                <button type="button" className="grid size-12 place-items-center disabled:opacity-40" onClick={() => setQty(qty + 1)} disabled={qty === MAX} aria-label={t("more")}>
                  <Plus className="size-5" aria-hidden />
                </button>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2" role="radiogroup" aria-label={t("childGrade")}>
              <span className="me-1 text-[13px] text-muted">{t("childGrade")}</span>
              {(["A", "B"] as Grade[]).map((x) => (
                <button
                  key={x}
                  type="button"
                  role="radio"
                  aria-checked={grade === x}
                  onClick={() => setGrade(x)}
                  className={cn("grid h-12 w-14 place-items-center rounded-control border text-[17px] font-bold", grade === x ? cn(GRADE_CLS[x].pill, "border-transparent ring-2 ring-current") : "border-border")}
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section>
          <h2 className="label mb-2">{t("leftover")}</h2>
          <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={t("leftover")}>
            {[true, false].map((o) => (
              <button
                key={String(o)}
                type="button"
                role="radio"
                aria-checked={offcut === o}
                onClick={() => setOffcut(o)}
                className={cn("min-h-[84px] rounded-mcard border p-3 text-start", offcut === o ? "border-primary bg-primary-soft ring-2 ring-primary" : "border-border bg-surface")}
              >
                <div className="font-bold">{o ? t("keepOffcut") : t("toWaste")}</div>
                <div className="text-[13px] text-muted">{o ? t("keepOffcutHint") : t("toWasteHint")}</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">{t("wasteTotal", { m2: num(waste, 2) })}</p>
        </section>
      </div>

      <div className="sticky bottom-0 border-t border-border bg-surface/95 p-4 backdrop-blur">
        <button type="button" disabled={labels === 0} onClick={() => setDone(true)} className={btn("primary", "lg", "w-full")}>
          <Printer className="size-6" aria-hidden /> {t("print", { n: labels })}
        </button>
      </div>
    </>
  );
}
