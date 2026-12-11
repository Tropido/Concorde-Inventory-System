"use client";

import { useTranslations } from "next-intl";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { Camera, Check, ChevronDown, Scissors, X } from "lucide-react";
import { Link, useRouter } from "@/i18n/routing";
import { Burst } from "@/components/motion";
import { Busy, Card, DamageChip, EmptyState, GRADE_CLS, GradeBadge, Photo, btn, cn } from "@/components/ui";
import { review } from "@/lib/actions";
import { GRADES, tnd, type Grade, type Tag } from "@/lib/data";

export type ReviewRow = {
  id: string;
  code: string;
  name: string;
  from: Grade;
  to: Grade;
  tags: Tag[];
  photos: (string | null)[]; // signed URL, or null when the file is missing
  cost: number;
  by: string;
  event: string | null;
  note: string | null;
  cuttable: boolean;
};

/**
 * Provisional inspections, worst drop first. Each decision is saved at once. Once the server has
 * confirmed it, the row fades out while the refreshed list arrives (M13/M26); when that was the last
 * one, the empty state takes its place with a small one-time burst (M24). Focus stays in the queue.
 */
export function ReviewQueue({ rows, canReview }: { rows: ReviewRow[]; canReview: boolean }) {
  const t = useTranslations("review");
  const e = useTranslations("errors");
  const router = useRouter();
  const [open, setOpen] = useState<string | null>(rows[0]?.id ?? null);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [acting, setActing] = useState<{ id: string; status: string; grade?: Grade } | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [cleared, setCleared] = useState<string | null>(null); // the decision that emptied the queue
  const [said, setSaid] = useState("");
  const [hadRows] = useState(rows.length > 0);
  const queue = useRef<HTMLDivElement>(null);

  const decide = (id: string, status: "approved" | "adjusted" | "rejected", grade?: Grade) => {
    setActing({ id, status, grade });
    startTransition(async () => {
      const r = await review(id, status, grade);
      setError(r.ok ? null : e(r.error));
      setAdjusting(null);
      if (r.ok) {
        setLeaving(id);
        const last = rows.length === 1 && rows[0].id === id;
        if (last) setCleared(id);
        setSaid(last ? t("allDone") : t("decided"));
      }
      router.refresh();
    });
  };

  // The decided row's buttons are gone after the refresh: keep keyboard focus inside the queue.
  // Only after a change of the list, never on first render (focus is not taken on page load).
  const count = useRef(rows.length);
  useEffect(() => {
    if (count.current === rows.length) return;
    count.current = rows.length;
    if (document.activeElement === document.body) queue.current?.focus();
  }, [rows.length]);

  return (
    <Card pad={false} title={t("tableTitle", { n: rows.length })}>
      <p role="status" className="sr-only">{said}</p>
      {error && <p role="alert" className="reveal mx-5 mb-3 rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">{error}</p>}
      <div ref={queue} tabIndex={-1} className="outline-none">
      {rows.length === 0 ? (
        <EmptyState title={t("emptyTitle")} hint={t("emptyHint")} reveal={hadRows}>
          <Burst id={cleared} />
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px]">
            <thead>
              <tr className="border-y border-border bg-bg/60">
                {(["unit", "grades", "tags", "photos", "cost", "by", "actions"] as const).map((h) => (
                  <th key={h} className={cn("label whitespace-nowrap px-4 py-2.5 text-start", h === "actions" && "text-end")}>{t(`col.${h}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const isOpen = open === r.id;
                const gone = leaving === r.id;
                const busy = (status: string) => pending && acting?.id === r.id && acting.status === status;
                return (
                  <Fragment key={r.id}>
                    <tr className={cn("border-b border-border", isOpen && "border-b-0 bg-primary-soft/40", gone && "leave")}>
                      <td className="px-4 py-3">
                        <button type="button" className="flex items-center gap-3 text-start" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen}>
                          <ChevronDown className={cn("size-4 text-faint transition-transform duration-[var(--t-ui)] ease-[var(--ease-out)] motion-reduce:transition-none", !isOpen && "-rotate-90 rtl:rotate-90")} aria-hidden />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold" dir="auto">{r.name}</span>
                            <span className="code text-muted">{r.code}</span>
                          </span>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5">
                          <GradeBadge grade={r.from} variant="letter" />
                          <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                          <GradeBadge grade={r.to} variant="letter" provisional />
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">{r.tags.map((tag) => <DamageChip key={tag} tag={tag} on />)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 text-muted"><Camera className="size-4" aria-hidden /> {r.photos.length}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums">{tnd(r.cost)}</td>
                      <td className="px-4 py-3 text-muted">{r.by}</td>
                      <td className="px-4 py-3">
                        {canReview && (
                          <div className="flex justify-end gap-1.5">
                            <button type="button" disabled={pending} aria-busy={busy("approved")} className={btn("primary", "sm")} onClick={() => decide(r.id, "approved")}>
                              {busy("approved") ? <Busy on /> : <Check className="size-4" aria-hidden />} {t("approve")}
                            </button>
                            <button type="button" disabled={pending} className={btn("secondary", "sm")} aria-expanded={adjusting === r.id} onClick={() => setAdjusting(adjusting === r.id ? null : r.id)}>
                              {t("adjust")}
                            </button>
                            <button type="button" disabled={pending} aria-busy={busy("rejected")} className={btn("dangerGhost", "sm")} onClick={() => decide(r.id, "rejected")}>
                              {busy("rejected") ? <Busy on /> : <X className="size-4" aria-hidden />} {t("reject")}
                            </button>
                          </div>
                        )}
                        {adjusting === r.id && (
                          <div className="reveal mt-2 flex items-center justify-end gap-1" role="group" aria-label={t("adjust")}>
                            {GRADES.map((g) => (
                              <button
                                key={g}
                                type="button"
                                disabled={pending}
                                aria-busy={busy("adjusted") && acting?.grade === g}
                                onClick={() => decide(r.id, "adjusted", g)}
                                className={cn("grid size-8 place-items-center rounded-chip text-[13px] font-bold", GRADE_CLS[g].pill, g === r.to && "ring-2 ring-current")}
                              >
                                {g}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className={cn("border-b border-border bg-primary-soft/40", gone && "leave")}>
                        <td colSpan={7} className="px-4 pb-4">
                          <div className="reveal grid gap-4 ps-7 md:grid-cols-[auto_1fr_minmax(260px,340px)]">
                            <div className="flex gap-2">
                              {r.photos.map((url, i) =>
                                url ? (
                                  // Signed, short-lived storage link: next/image would need the host allow-listed for no gain.
                                  <a key={i} href={url} target="_blank" rel="noreferrer">
                                    <img src={url} alt={t("photo", { n: i + 1 })} className="size-28 rounded-control object-cover" />
                                  </a>
                                ) : (
                                  <Photo key={i} className="size-28 rounded-control" label={t("photo", { n: i + 1 })} />
                                ),
                              )}
                            </div>
                            <div>
                              <div className="label mb-1">{t("note")}</div>
                              <p className="text-muted">{r.note ?? t("noteDefault")}</p>
                              {r.event && <p className="mt-2 text-[12.5px] text-faint">{t("fromEvent", { event: r.event })}</p>}
                              <Link href={`/units/${r.code}`} className="mt-2 inline-block text-[12.5px] font-semibold text-primary">{t("openUnit")}</Link>
                            </div>
                            {r.cuttable && (
                              <div className="rounded-card border border-primary/30 bg-surface p-4">
                                <div className="flex items-center gap-2 font-semibold text-primary">
                                  <Scissors className="size-4" aria-hidden /> {t("suggestTitle")}
                                </div>
                                <p className="mt-1.5">{t("suggestBody")}</p>
                                <Link href={`/w/cut?code=${r.code}`} className={btn("secondary", "sm", "mt-3")}>{t("openWizard")}</Link>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </div>
    </Card>
  );
}
