"use client";

import { useLocale, useTranslations } from "next-intl";
import { Fragment, useState } from "react";
import { Camera, Check, ChevronDown, Scissors, Undo2, X } from "lucide-react";
import { Link } from "@/i18n/routing";
import { Card, DamageChip, EmptyState, GRADE_CLS, GradeBadge, KpiTile, Photo, StatusPill, btn, cn } from "@/components/ui";
import { EVENTS, GRADES, ITEMS, MIRROR, PEOPLE, nameIn, num, tnd, type Grade, type Name, type Tag } from "@/lib/data";

type Row = { code: string; item: Name; from: Grade; to: Grade; tags: Tag[]; photos: number; cost: number; by: string; note?: string };
type Decision = { kind: "approved" | "rejected" } | { kind: "adjusted"; grade: Grade };

// Changed grades first, worst drop first.
const CHANGED: Row[] = [
  { code: MIRROR.code, item: MIRROR.name, from: "B", to: "E", tags: MIRROR.tags, photos: 2, cost: 480, by: PEOPLE.worker },
  { code: "CE-TXT-000231", item: ITEMS.tablecloth, from: "A", to: "D", tags: ["stained", "burnt"], photos: 1, cost: 85, by: PEOPLE.worker },
  { code: "CE-CHR-000377", item: ITEMS.napoleon, from: "B", to: "D", tags: ["wobbly"], photos: 1, cost: 45, by: PEOPLE.worker2 },
  { code: "CE-TBL-000052", item: ITEMS.roundTable, from: "A", to: "C", tags: ["scratched"], photos: 2, cost: 60, by: PEOPLE.worker2 },
  { code: "CE-GLS-000614", item: ITEMS.glassCrate, from: "B", to: "C", tags: ["shattered"], photos: 1, cost: 36, by: PEOPLE.worker, note: "21/24" },
];
const UNCHANGED: { code: string; item: Name; grade: Grade }[] = [
  { code: "CE-CHR-000412", item: ITEMS.napoleon, grade: "A" },
  { code: "CE-CHR-000413", item: ITEMS.napoleon, grade: "A" },
  { code: "CE-CHR-000418", item: ITEMS.napoleon, grade: "B" },
  { code: "CE-TBL-000047", item: ITEMS.roundTable, grade: "A" },
  { code: "CE-TBL-000049", item: ITEMS.roundTable, grade: "B" },
  { code: "CE-TXT-000226", item: ITEMS.tablecloth, grade: "A" },
  { code: "CE-MIR-000199", item: ITEMS.mirror, grade: "A" },
  { code: "CE-DEC-000021", item: ITEMS.chandelier, grade: "B" },
  { code: "CE-GLS-000611", item: ITEMS.glassCrate, grade: "A" },
];

export function ReviewQueue() {
  const t = useTranslations("review");
  const locale = useLocale();
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [open, setOpen] = useState<string | null>(MIRROR.code);
  const [adjusting, setAdjusting] = useState<string | null>(null);
  const [unchangedOpen, setUnchangedOpen] = useState(false);
  const [unchangedDone, setUnchangedDone] = useState(false);

  const decide = (code: string, d: Decision | null) => {
    const next = { ...decisions };
    if (d) next[code] = d;
    else delete next[code];
    setDecisions(next);
    setAdjusting(null);
  };
  const left = CHANGED.filter((r) => !decisions[r.code]).length + (unchangedDone ? 0 : UNCHANGED.length);
  const cost = CHANGED.filter((r) => decisions[r.code]?.kind !== "rejected").reduce((s, r) => s + r.cost, 0);

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label={t("kpiLeft")} value={String(left)} />
        <KpiTile label={t("kpiChanged")} value={String(CHANGED.length)} badge={{ tone: "amber", text: t("kpiChangedBadge") }} />
        <KpiTile label={t("kpiUnchanged")} value={String(UNCHANGED.length)} badge={{ tone: "green", text: t("kpiUnchangedBadge") }} />
        <KpiTile label={t("kpiCost")} value={num(cost)} unit="TND" />
      </div>

      <Card
        pad={false}
        title={t("tableTitle", { event: EVENTS.trabelsi.name })}
        action={
          !unchangedDone && (
            <button type="button" className={btn("secondary", "sm")} onClick={() => setUnchangedDone(true)}>
              <Check className="size-4" aria-hidden /> {t("approveUnchanged", { n: UNCHANGED.length })}
            </button>
          )
        }
      >
        {left === 0 ? (
          <EmptyState title={t("emptyTitle")} hint={t("emptyHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px]">
              <thead>
                <tr className="border-y border-border bg-bg/60">
                  {["unit", "grades", "tags", "photos", "cost", "by", "actions"].map((h) => (
                    <th key={h} className={cn("label whitespace-nowrap px-4 py-2.5 text-start", h === "actions" && "text-end")}>{t(`col.${h}` as "col.unit")}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CHANGED.map((r) => {
                  const d = decisions[r.code];
                  const isOpen = open === r.code;
                  return (
                    <Fragment key={r.code}>
                      <tr className={cn("border-b border-border", isOpen && "border-b-0 bg-primary-soft/40", d && "opacity-70")}>
                        <td className="px-4 py-3">
                          <button type="button" className="flex items-center gap-3 text-start" onClick={() => setOpen(isOpen ? null : r.code)} aria-expanded={isOpen}>
                            <ChevronDown className={cn("size-4 text-faint transition-transform", !isOpen && "-rotate-90 rtl:rotate-90")} aria-hidden />
                            <Photo className="size-10 shrink-0 rounded-chip" />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold" dir="auto">{nameIn(r.item, locale)}</span>
                              <span className="code text-muted">{r.code}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1.5">
                            <GradeBadge grade={r.from} variant="letter" />
                            <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                            <GradeBadge grade={d?.kind === "adjusted" ? d.grade : r.to} variant="letter" provisional={!d} />
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {r.tags.map((tag) => <DamageChip key={tag} tag={tag} on />)}
                            {r.note && <span className="text-[12px] text-muted">{t("crateCount", { count: r.note })}</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 text-muted"><Camera className="size-4" aria-hidden /> {r.photos}</span>
                        </td>
                        <td className="px-4 py-3 font-semibold tabular-nums">{tnd(r.cost)}</td>
                        <td className="px-4 py-3 text-muted">{r.by}</td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            {d ? (
                              <>
                                <StatusPill tone={d.kind === "rejected" ? "red" : d.kind === "adjusted" ? "blue" : "green"}>
                                  {d.kind === "adjusted" ? t("adjustedTo", { grade: d.grade }) : t(d.kind)}
                                </StatusPill>
                                <button type="button" className={btn("ghost", "icon")} onClick={() => decide(r.code, null)} aria-label={t("undo")}>
                                  <Undo2 className="size-4" aria-hidden />
                                </button>
                              </>
                            ) : (
                              <>
                                <button type="button" className={btn("primary", "sm")} onClick={() => decide(r.code, { kind: "approved" })}>
                                  <Check className="size-4" aria-hidden /> {t("approve")}
                                </button>
                                <button type="button" className={btn("secondary", "sm")} aria-expanded={adjusting === r.code} onClick={() => setAdjusting(adjusting === r.code ? null : r.code)}>
                                  {t("adjust")}
                                </button>
                                <button type="button" className={btn("dangerGhost", "sm")} onClick={() => decide(r.code, { kind: "rejected" })}>
                                  <X className="size-4" aria-hidden /> {t("reject")}
                                </button>
                              </>
                            )}
                          </div>
                          {adjusting === r.code && (
                            <div className="mt-2 flex items-center justify-end gap-1" role="group" aria-label={t("adjust")}>
                              {GRADES.map((g) => (
                                <button
                                  key={g}
                                  type="button"
                                  onClick={() => decide(r.code, { kind: "adjusted", grade: g })}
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
                        <tr className="border-b border-border bg-primary-soft/40">
                          <td colSpan={7} className="px-4 pb-4">
                            <div className="grid gap-4 ps-7 md:grid-cols-[auto_1fr_minmax(280px,360px)]">
                              <div className="flex gap-2">
                                {Array.from({ length: r.photos }, (_, i) => <Photo key={i} className="size-28 rounded-control" label={t("photo", { n: i + 1 })} />)}
                              </div>
                              <div>
                                <div className="label mb-1">{t("note")}</div>
                                <p className="text-muted">{t(r.code === MIRROR.code ? "noteMirror" : "noteDefault")}</p>
                                <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
                                  {t("snapshot")} <GradeBadge grade={r.from} />
                                </div>
                              </div>
                              {r.code === MIRROR.code && (
                                <div className="rounded-card border border-primary/30 bg-surface p-4">
                                  <div className="flex items-center gap-2 font-semibold text-primary">
                                    <Scissors className="size-4" aria-hidden /> {t("suggestTitle")}
                                  </div>
                                  <p className="mt-1.5">{t("suggestBody", { item: nameIn(ITEMS.mirrorSmall, locale) })}</p>
                                  <p className="mt-1 text-[12.5px] text-faint">{t("suggestValue", { amount: tnd(280) })}</p>
                                  <Link href="/w/cut" className={btn("primary", "sm", "mt-3")}>{t("openWizard")}</Link>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
                {!unchangedDone && (
                  <>
                    <tr className="border-b border-border">
                      <td colSpan={7} className="px-4 py-3">
                        <button type="button" className="flex items-center gap-3 font-semibold text-muted" onClick={() => setUnchangedOpen(!unchangedOpen)} aria-expanded={unchangedOpen}>
                          <ChevronDown className={cn("size-4 transition-transform", !unchangedOpen && "-rotate-90 rtl:rotate-90")} aria-hidden />
                          {t("unchanged", { n: UNCHANGED.length })}
                        </button>
                      </td>
                    </tr>
                    {unchangedOpen &&
                      UNCHANGED.map((u) => (
                        <tr key={u.code} className="border-b border-border text-muted">
                          <td className="px-4 py-2 ps-11">
                            <span className="code me-3">{u.code}</span>
                            <span dir="auto">{nameIn(u.item, locale)}</span>
                          </td>
                          <td className="px-4 py-2">
                            <span className="inline-flex items-center gap-1.5">
                              <GradeBadge grade={u.grade} variant="letter" />
                              <span className="inline-block text-faint rtl:-scale-x-100">→</span>
                              <GradeBadge grade={u.grade} variant="letter" />
                            </span>
                          </td>
                          <td colSpan={5} className="px-4 py-2 text-[12.5px]">{t("sameAsBefore")}</td>
                        </tr>
                      ))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}

