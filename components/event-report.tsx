"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Link, useRouter } from "@/i18n/routing";
import { Card, DamageChip, EmptyState, GradeBadge, StatusPill, btn, cn } from "@/components/ui";
import { closeEvent, decideDamage } from "@/lib/actions";
import { num, tnd, type Grade, type Tag } from "@/lib/data";

export type Charge = {
  unitId: string;
  code: string;
  name: string;
  estimated: number;
  /** The saved decision: an amount, null when waived, undefined when not decided yet. */
  charged: number | null | undefined;
  from?: Grade;
  to?: Grade;
  tags?: Tag[];
  provisional?: boolean;
};

/** Damages against the dispatch snapshot, missing units, and the deposit decision that closes the event. */
export function EventReport({
  eventId,
  deposit,
  closed,
  canManage,
  damages,
  missing,
  consumables,
}: {
  eventId: string;
  deposit: number;
  closed: boolean;
  canManage: boolean;
  damages: Charge[];
  missing: Charge[];
  consumables: { name: string; meters: number; price: number }[];
}) {
  const t = useTranslations("report");
  const e = useTranslations("errors");
  const router = useRouter();
  const all = [...damages, ...missing];
  // Undecided lines start at their estimate.
  const [charged, setCharged] = useState<Record<string, number | null>>(() => Object.fromEntries(all.map((c) => [c.unitId, c.charged === undefined ? c.estimated : c.charged])));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const locked = closed || !canManage || pending;
  const deducted = Object.values(charged).reduce<number>((s, v) => s + (v ?? 0), 0);
  const refunded = Math.max(0, deposit - deducted);
  const owed = Math.max(0, deducted - deposit);
  const waiting = damages.some((d) => d.provisional);

  const confirm = () =>
    startTransition(async () => {
      for (const c of all) {
        const r = await decideDamage(eventId, c.unitId, charged[c.unitId]);
        if (!r.ok) return setError(e(r.error));
      }
      const r = await closeEvent(eventId, Math.min(deducted, deposit));
      setError(r.ok ? null : e(r.error));
      router.refresh();
    });

  const chargeCell = (c: Charge) => {
    const v = charged[c.unitId];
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
              onChange={(ev) => setCharged({ ...charged, [c.unitId]: Math.max(0, Number(ev.target.value) || 0) })}
              className="h-9 w-28 rounded-control border border-border bg-surface pe-12 ps-3 text-end tabular-nums disabled:bg-bg"
            />
            <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-[12px] text-faint">TND</span>
          </label>
        )}
        {!closed && canManage && (
          <button type="button" disabled={pending} onClick={() => setCharged({ ...charged, [c.unitId]: v === null ? c.estimated : null })} className={btn("ghost", "sm", "w-24")}>
            {v === null ? t("charge") : t("waive")}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className="grid content-start gap-4 xl:col-span-2">
        <Card title={t("damagesTitle")} action={<span className="text-[12.5px] text-faint">{t("damagesHint")}</span>} pad={false}>
          {damages.length === 0 ? (
            <EmptyState title={t("noDamage")} hint={t("noDamageHint")} />
          ) : (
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
                  {damages.map((c) => (
                    <tr key={c.unitId} className="border-b border-border last:border-0">
                      <td className="px-4 py-3">
                        <div className="font-semibold" dir="auto">{c.name}</div>
                        <Link href={`/units/${c.code}`} className="code text-primary hover:underline">{c.code}</Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5">
                          <GradeBadge grade={c.from!} variant="letter" />
                          <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                          <GradeBadge grade={c.to!} variant="letter" provisional={c.provisional} />
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">{c.tags!.map((tag) => <DamageChip key={tag} tag={tag} on />)}</div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-end tabular-nums text-muted">{tnd(c.estimated)}</td>
                      <td className="px-4 py-3">{chargeCell(c)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={t("missingTitle", { n: missing.length })} action={missing.length > 0 && <StatusPill tone="red">{t("missingBadge")}</StatusPill>} pad={false}>
          {missing.length === 0 ? (
            <p className="border-t border-border px-5 py-4 text-muted">{t("noMissing")}</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {missing.map((c) => (
                <li key={c.unitId} className="flex flex-wrap items-center gap-4 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold" dir="auto">{c.name}</div>
                    <div className="text-[12.5px] text-faint">
                      <Link href={`/units/${c.code}`} className="code text-primary hover:underline">{c.code}</Link> · {t("replacement", { amount: tnd(c.estimated) })}
                    </div>
                  </div>
                  {chargeCell(c)}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {consumables.length > 0 && (
          <Card title={t("consumablesTitle")} pad={false}>
            <table className="w-full">
              <tbody>
                {consumables.map((c) => (
                  <tr key={c.name} className="border-t border-border">
                    <td className="px-5 py-3" dir="auto">{c.name}</td>
                    <td className="px-5 py-3 tabular-nums text-muted">{num(c.meters, 1)} m × {num(c.price, 3)} TND</td>
                    <td className="px-5 py-3 text-end font-semibold tabular-nums">{tnd(c.meters * c.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <div className="grid content-start gap-4">
        <Card title={t("depositTitle")} action={<StatusPill tone={closed ? "green" : "amber"}>{t(closed ? "decided" : "draft")}</StatusPill>}>
          <dl className="space-y-2.5">
            <div className="flex justify-between"><dt className="text-muted">{t("received")}</dt><dd className="font-semibold tabular-nums">{tnd(deposit)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">{t("deducted")}</dt><dd className="font-semibold tabular-nums text-grade-e-fg">− {tnd(deducted)}</dd></div>
            <div className="flex justify-between border-t border-border pt-2.5">
              <dt className="font-semibold">{t("refunded")}</dt>
              <dd className="text-kpi tabular-nums">{num(refunded)} <span className="text-[15px] font-medium text-muted">TND</span></dd>
            </div>
          </dl>
          <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-neutral-bg" aria-hidden>
            <span className="bg-grade-e" style={{ flex: Math.min(deducted, deposit) }} />
            <span className="bg-primary" style={{ flex: refunded }} />
          </div>
          {owed > 0 && <p className="mt-3 font-semibold text-grade-e-fg">{t("owed", { amount: tnd(owed) })}</p>}
          {waiting && !closed && <p className="mt-3 rounded-control bg-grade-c-bg p-3 text-[12.5px] text-grade-c-fg">{t("waitingReview")}</p>}
          {error && <p role="alert" className="mt-3 rounded-control bg-grade-e-bg p-3 font-semibold text-grade-e-fg">{error}</p>}
          <p className="mt-3 text-[12.5px] text-faint">{t("erpNote")}</p>
          {!closed && canManage && (
            <button type="button" disabled={pending} className={btn("primary", "md", "mt-4 w-full")} onClick={confirm}>
              <Check className="size-4" aria-hidden /> {t("confirm")}
            </button>
          )}
        </Card>
      </div>
    </div>
  );
}
