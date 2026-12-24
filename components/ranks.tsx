"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { useRouter } from "@/i18n/routing";
import { StatusPill, field } from "@/components/ui";
import { setClientRank, setRankRule, type Result } from "@/lib/actions";
import { RANKS, type Grade, type Rank } from "@/lib/data";

/** Saves at once on change, shows the refusal if there is one, then reloads the page's data. */
function useSave() {
  const e = useTranslations("errors");
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const save = (work: () => Promise<Result>) =>
    startTransition(async () => {
      const r = await work();
      setError(r.ok ? null : e(r.error));
      router.refresh();
    });
  return { save, pending, alert: error && <p role="alert" className="reveal m-3 rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">{error}</p> };
}

/** Event page: the client's rank, editable by managers. */
export function ClientRank({ clientId, rank, editable }: { clientId: string; rank: Rank; editable: boolean }) {
  const t = useTranslations("event");
  const c = useTranslations("common");
  const { save, pending, alert } = useSave();
  return (
    <div className="mt-3">
      <label className="flex items-center justify-between gap-3">
        <span className="text-muted">{t("rank")}</span>
        {editable ? (
          <select value={rank} disabled={pending} onChange={(ev) => save(() => setClientRank(clientId, ev.target.value as Rank))} className={field("md", "w-36")}>
            {RANKS.map((r) => <option key={r} value={r}>{c(`rank.${r}`)}</option>)}
          </select>
        ) : (
          <span className="font-semibold">{c(`rank.${rank}`)}</span>
        )}
      </label>
      {alert}
    </div>
  );
}

/** Settings: what each rank may rent. Only an admin sees the controls; the database refuses anyone else. */
export function RankRules({ rules, isAdmin }: { rules: { rank: Rank; max_grade: Grade; premium: boolean }[]; isAdmin: boolean }) {
  const t = useTranslations("settings.ranks");
  const c = useTranslations("common");
  const { save, pending, alert } = useSave();
  return (
    <>
      {alert}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px]">
          <thead>
            <tr className="border-y border-border bg-bg/60">
              {(["rank", "maxGrade", "premium"] as const).map((h) => <th key={h} className="label px-5 py-2.5 text-start">{t(`col.${h}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.rank} className="border-b border-border last:border-0">
                <td className="px-5 py-2.5 font-semibold">{c(`rank.${r.rank}`)}</td>
                <td className="px-5 py-2.5">
                  {isAdmin ? (
                    <select value={r.max_grade} disabled={pending} aria-label={`${c(`rank.${r.rank}`)} · ${t("col.maxGrade")}`} onChange={(ev) => save(() => setRankRule(r.rank, ev.target.value as Grade, r.premium))} className={field("md", "w-36")}>
                      {(["A", "B", "C"] as const).map((g) => <option key={g} value={g}>{t(`upTo.${g}`)}</option>)}
                    </select>
                  ) : (
                    t(`upTo.${r.max_grade as "A" | "B" | "C"}`)
                  )}
                </td>
                <td className="px-5 py-2.5">
                  {isAdmin ? (
                    <label className="inline-flex items-center gap-2">
                      <input type="checkbox" checked={r.premium} disabled={pending} aria-label={`${c(`rank.${r.rank}`)} · ${t("col.premium")}`} onChange={(ev) => save(() => setRankRule(r.rank, r.max_grade, ev.target.checked))} className="size-4 accent-primary" />
                      {t(r.premium ? "allowed" : "refused")}
                    </label>
                  ) : (
                    <StatusPill tone={r.premium ? "green" : "neutral"}>{t(r.premium ? "allowed" : "refused")}</StatusPill>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
