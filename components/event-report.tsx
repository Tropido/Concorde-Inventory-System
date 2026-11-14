"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Check, FileText, Pencil } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, DamageChip, GradeBadge, StatusPill, btn, cn } from "@/components/ui";
import { ITEMS, MIRROR, nameIn, num, tnd, type Grade, type Name, type Tag } from "@/lib/data";

type Charge = { code: string; item: Name; estimated: number; from?: Grade; to?: Grade; tags?: Tag[]; lastSeen?: string };

const DAMAGES: Charge[] = [
  { code: MIRROR.code, item: MIRROR.name, from: "B", to: "E", tags: MIRROR.tags, estimated: 480 },
  { code: "CE-TXT-000231", item: ITEMS.tablecloth, from: "A", to: "D", tags: ["stained", "burnt"], estimated: 85 },
  { code: "CE-CHR-000377", item: ITEMS.napoleon, from: "B", to: "D", tags: ["wobbly"], estimated: 45 },
  { code: "CE-TBL-000052", item: ITEMS.roundTable, from: "A", to: "C", tags: ["scratched"], estimated: 60 },
  { code: "CE-GLS-000614", item: ITEMS.glassCrate, from: "B", to: "C", tags: ["shattered"], estimated: 36 },
];
const MISSING: Charge[] = [
  { code: "CE-CHR-000488", item: ITEMS.napoleon, estimated: 180, lastSeen: "07/11/2026" },
  { code: "CE-DEC-000077", item: ITEMS.chandelier, estimated: 260, lastSeen: "07/11/2026" },
];
const CONSUMABLES: [Name, number, number][] = [
  [ITEMS.organza, 36, 4.5],
  [ITEMS.kraft, 20, 1.2],
];
const RECEIVED = 2000;

export function EventReport() {
  const t = useTranslations("report");
  const locale = useLocale();
  // Manager's decision per line: the charged amount, or null when waived.
  const [charged, setCharged] = useState<Record<string, number | null>>(() => ({
    ...Object.fromEntries([...DAMAGES, ...MISSING].map((c) => [c.code, c.estimated])),
    "CE-TBL-000052": null,
  }));
  const [locked, setLocked] = useState(false);
  const deducted = Object.values(charged).reduce<number>((s, v) => s + (v ?? 0), 0);
  const refunded = Math.max(0, RECEIVED - deducted);
  const owed = Math.max(0, deducted - RECEIVED);

  const chargeCell = (c: Charge) => {
    const v = charged[c.code];
    return (
      <div className="flex items-center justify-end gap-2">
        {v === null ? (
          <StatusPill tone="neutral">{t("waived")}</StatusPill>
        ) : (
          <label className="relative">
            <span className="sr-only">{t("chargedFor", { code: c.code })}</span>
            <input
              type="number"
              min={0}
              inputMode="numeric"
              disabled={locked}
              value={v}
              onChange={(e) => setCharged({ ...charged, [c.code]: Math.max(0, Number(e.target.value) || 0) })}
              className="h-9 w-28 rounded-control border border-border bg-surface pe-12 ps-3 text-end tabular-nums disabled:bg-bg"
            />
            <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">TND</span>
          </label>
        )}
        <button
          type="button"
          disabled={locked}
          onClick={() => setCharged({ ...charged, [c.code]: v === null ? c.estimated : null })}
          className={btn("ghost", "sm", "w-24")}
        >
          {v === null ? t("charge") : t("waive")}
        </button>
      </div>
    );
  };

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="grid content-start gap-4 xl:col-span-2">
        <Card title={t("damagesTitle")} action={<span className="text-[12.5px] text-faint">{t("damagesHint")}</span>} pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead>
                <tr className="border-y border-border bg-bg/60">
                  {(["unit", "grades", "tags", "estimated", "charged"] as const).map((h) => (
                    <th key={h} className={cn("label whitespace-nowrap px-4 py-2.5 text-start", (h === "estimated" || h === "charged") && "text-end")}>{t(`col.${h}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {DAMAGES.map((c) => (
                  <tr key={c.code} className="border-b border-border last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-semibold" dir="auto">{nameIn(c.item, locale)}</div>
                      {c.code === MIRROR.code ? (
                        <Link href={`/units/${c.code}`} className="code text-primary hover:underline">{c.code}</Link>
                      ) : (
                        <span className="code text-muted">{c.code}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5">
                        <GradeBadge grade={c.from!} variant="letter" />
                        <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                        <GradeBadge grade={c.to!} variant="letter" />
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">{c.tags!.map((tag) => <DamageChip key={tag} tag={tag} on />)}</div>
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums text-muted">{tnd(c.estimated)}</td>
                    <td className="px-4 py-3">{chargeCell(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title={t("missingTitle", { n: MISSING.length })} action={<StatusPill tone="red">{t("missingBadge")}</StatusPill>} pad={false}>
          <ul className="divide-y divide-border border-t border-border">
            {MISSING.map((c) => (
              <li key={c.code} className="flex flex-wrap items-center gap-4 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold" dir="auto">{nameIn(c.item, locale)}</div>
                  <div className="text-[12.5px] text-faint">
                    <span className="code">{c.code}</span> · {t("lastSeen", { date: c.lastSeen! })} · {t("replacement", { amount: tnd(c.estimated) })}
                  </div>
                </div>
                {chargeCell(c)}
              </li>
            ))}
          </ul>
          <p className="border-t border-border px-5 py-3 text-[12.5px] text-faint">{t("missingRule")}</p>
        </Card>

        <Card title={t("consumablesTitle")} pad={false}>
          <table className="w-full">
            <tbody>
              {CONSUMABLES.map(([item, m, price]) => (
                <tr key={item.fr} className="border-t border-border">
                  <td className="px-5 py-3" dir="auto">{nameIn(item, locale)}</td>
                  <td className="px-5 py-3 tabular-nums text-muted">{num(m)} m × {num(price, 3)} TND</td>
                  <td className="px-5 py-3 text-end font-semibold tabular-nums">{tnd(m * price)}</td>
                </tr>
              ))}
              <tr className="border-t border-border bg-bg/60">
                <td className="px-5 py-3 font-semibold" colSpan={2}>{t("consumablesTotal")}</td>
                <td className="px-5 py-3 text-end font-semibold tabular-nums">{tnd(CONSUMABLES.reduce((s, [, m, p]) => s + m * p, 0))}</td>
              </tr>
            </tbody>
          </table>
        </Card>
      </div>

      <div className="grid content-start gap-4">
        <Card title={t("depositTitle")} action={locked ? <StatusPill tone="green">{t("decided")}</StatusPill> : <StatusPill tone="amber">{t("draft")}</StatusPill>}>
          <dl className="space-y-2.5">
            <div className="flex justify-between"><dt className="text-muted">{t("received")}</dt><dd className="font-semibold tabular-nums">{tnd(RECEIVED)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t("deducted")}</dt><dd className="font-semibold tabular-nums text-grade-e-fg">− {tnd(deducted)}</dd></div>
            <div className="flex justify-between border-t border-border pt-2.5">
              <dt className="font-semibold">{t("refunded")}</dt>
              <dd className="text-kpi tabular-nums">{num(refunded)} <span className="text-[15px] font-medium text-muted">TND</span></dd>
            </div>
          </dl>
          {/* Deducted vs refunded share of the deposit. */}
          <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-neutral-bg" aria-hidden>
            <span className="bg-grade-e" style={{ flex: Math.min(deducted, RECEIVED) }} />
            <span className="bg-primary" style={{ flex: refunded }} />
          </div>
          {owed > 0 && <p className="mt-3 font-semibold text-grade-e-fg">{t("owed", { amount: tnd(owed) })}</p>}
          <p className="mt-3 text-[12.5px] text-faint">{t("erpNote")}</p>
          {locked ? (
            <button type="button" className={btn("secondary", "md", "mt-4 w-full")} onClick={() => setLocked(false)}>
              <Pencil className="size-4" aria-hidden /> {t("edit")}
            </button>
          ) : (
            <button type="button" className={btn("primary", "md", "mt-4 w-full")} onClick={() => setLocked(true)}>
              <Check className="size-4" aria-hidden /> {t("confirm")}
            </button>
          )}
        </Card>

        <Card title={t("documents")} pad={false}>
          <ul className="divide-y divide-border border-t border-border">
            {(
              [
                ["deliveryNote", "07/11/2026", "green"],
                ["returnNote", "10/11/2026", "green"],
                ["reportPdf", "—", "amber"],
              ] as const
            ).map(([k, date, tone]) => (
              <li key={k} className="flex items-center gap-3 px-5 py-3">
                <span className="grid size-9 place-items-center rounded-control bg-bg text-muted"><FileText className="size-4" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{t(`doc.${k}`)}</div>
                  <div className="text-[12.5px] text-faint">PDF · {date}</div>
                </div>
                <StatusPill tone={tone}>{t(tone === "green" ? "generated" : "draft")}</StatusPill>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
