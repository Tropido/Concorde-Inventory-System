"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Camera, Check, CheckCircle2, RotateCcw } from "lucide-react";
import { Link } from "@/i18n/routing";
import { DamageChip, GRADE_CLS, GradeBadge, UnitCard, btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { EVENTS, GRADES, MIRROR, TAGS, nameIn, type Grade, type Tag } from "@/lib/data";

export function InspectionForm() {
  const t = useTranslations("worker.inspect");
  const g = useTranslations("grade");
  const locale = useLocale();
  const before = MIRROR.gradeBefore;
  const [grade, setGrade] = useState<Grade | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [photo, setPhoto] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const dropped = grade != null && GRADES.indexOf(grade) > GRADES.indexOf(before);
  // A photo is required when the grade drops or any damage tag is added.
  const photoRequired = dropped || tags.length > 0;
  const canSave = grade != null && (!photoRequired || photo != null);

  const reset = () => {
    if (photo) URL.revokeObjectURL(photo);
    setGrade(null);
    setTags([]);
    setPhoto(null);
    setSaved(false);
  };

  if (saved)
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="flex flex-1 flex-col items-center px-6 pt-10 text-center" role="status">
          <span className="grid size-20 place-items-center rounded-full bg-grade-a-bg text-grade-a-fg">
            <CheckCircle2 className="size-11" aria-hidden />
          </span>
          <h1 className="mt-4 text-mtitle">{t("savedTitle")}</h1>
          <div className="mt-3 flex items-center gap-2">
            <GradeBadge grade={before} variant="letter" />
            <span className="inline-block text-faint rtl:-scale-x-100">→</span>
            <GradeBadge grade={grade!} provisional={dropped} />
          </div>
          <p className="mt-3 text-muted">{dropped ? t("savedProvisional") : t("savedAvailable")}</p>
          <p className="mt-1 text-[13px] text-faint">{t("savedOffline")}</p>
        </div>
        <div className="grid gap-3 p-4">
          <button type="button" onClick={reset} className={btn("primary", "lg", "w-full")}>{t("nextUnit")}</button>
          <Link href="/w" className={btn("secondary", "lg", "w-full")}>{t("home")}</Link>
        </div>
      </>
    );

  return (
    <>
      <MobileHeader title={t("title")} right={<span dir="ltr" className="text-[13px] font-semibold tabular-nums text-muted">4 / 6</span>} />
      <div className="flex-1 space-y-5 px-4 pt-4 pb-4">
        <div>
          <UnitCard name={nameIn(MIRROR.name, locale)} code={MIRROR.code} grade={before} location="R-01" />
          <p className="mt-2 text-[13px] text-muted">{t("context", { event: EVENTS.trabelsi.name, grade: before })}</p>
        </div>

        <button
          type="button"
          onClick={() => {
            setGrade(before);
            setTags([]);
            setSaved(true);
          }}
          className="flex h-[72px] w-full items-center justify-center gap-3 rounded-mcard border-2 border-primary bg-primary-soft text-[18px] font-bold text-primary active:bg-primary active:text-white"
        >
          <Check className="size-6 [stroke-width:2.5]" aria-hidden />
          {t("same", { grade: before, name: g(before) })}
        </button>

        <section>
          <h2 className="label mb-2">{t("orGrade")}</h2>
          <div className="grid grid-cols-3 gap-2.5" role="radiogroup" aria-label={t("orGrade")}>
            {GRADES.map((x) => {
              const on = grade === x;
              return (
                <button
                  key={x}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setGrade(x)}
                  className={cn(
                    "flex h-[76px] flex-col items-center justify-center rounded-mcard border transition-transform active:scale-95",
                    on ? cn(GRADE_CLS[x].pill, "border-transparent ring-[3px] ring-current") : "border-border bg-surface",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-[26px] leading-7 font-bold">
                    <span className={cn("size-3 rounded-full", GRADE_CLS[x].dot)} />
                    {x}
                  </span>
                  <span className={cn("text-[13px]", on ? "font-semibold" : "text-muted")}>{g(x)}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h2 className="label mb-2">{t("tags")}</h2>
          <div className="flex flex-wrap gap-2">
            {TAGS.map((tag) => (
              <DamageChip
                key={tag}
                tag={tag}
                large
                on={tags.includes(tag)}
                onClick={() => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag])}
              />
            ))}
          </div>
        </section>

        <section>
          <label
            className={cn(
              "flex min-h-[88px] cursor-pointer items-center gap-4 rounded-mcard border-2 border-dashed p-4",
              photoRequired && !photo ? "border-grade-e bg-grade-e-bg text-grade-e-fg" : "border-border bg-surface",
            )}
          >
            {photo ? (
              // A local preview of the photo just taken; next/image cannot load blob: URLs.
              <img src={photo} alt={t("photoAdded")} className="size-16 rounded-control object-cover" />
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-control bg-white/70">
                <Camera className="size-7" aria-hidden />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold">
                {photo ? t("photoAdded") : photoRequired ? t("photoRequired") : t("photoOptional")}
              </span>
              <span className="block text-[13px] opacity-80">{photo ? t("photoRetake") : photoRequired ? t("photoWhy") : t("photoHint")}</span>
            </span>
            {photo && <RotateCcw className="size-5 text-muted" aria-hidden />}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (photo) URL.revokeObjectURL(photo);
                setPhoto(URL.createObjectURL(f));
              }}
            />
          </label>
        </section>
      </div>

      <div className="sticky bottom-0 border-t border-border bg-surface/95 p-4 backdrop-blur">
        <button type="button" disabled={!canSave} onClick={() => setSaved(true)} className={btn("primary", "lg", "w-full")}>
          {t("save")}
        </button>
        {!canSave && <p className="mt-2 text-center text-[13px] text-muted">{grade == null ? t("needGrade") : t("needPhoto")}</p>}
      </div>
    </>
  );
}
