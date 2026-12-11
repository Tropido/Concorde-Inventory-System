"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { AlertTriangle, Camera, Check, CheckCircle2, RotateCcw } from "lucide-react";
import { Link, useRouter } from "@/i18n/routing";
import { Busy, DamageChip, GRADE_CLS, GradeBadge, UnitCard, btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { inspect } from "@/lib/actions";
import { GRADES, TAGS, type Grade, type Tag } from "@/lib/data";

// Photos are shrunk on the phone (about 200 KB) before they travel over mobile data.
async function compress(file: File): Promise<Blob> {
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1280 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * k);
    canvas.height = Math.round(img.height * k);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.7));
  } catch {
    return file; // a format the browser cannot decode is sent as is; the server checks its size
  }
}

export function InspectionForm({
  unit,
  context,
  left,
}: {
  unit: { code: string; name: string; grade: Grade; location: string };
  context: string | null;
  left: number;
}) {
  const t = useTranslations("worker.inspect");
  const g = useTranslations("grade");
  const e = useTranslations("errors");
  const router = useRouter();
  const before = unit.grade;
  const [grade, setGrade] = useState<Grade | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [saved, setSaved] = useState<Grade | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // One UUID per inspection: sending it again after a dropped connection cannot record it twice.
  const id = useRef(crypto.randomUUID());

  const dropped = (x: Grade | null) => x != null && GRADES.indexOf(x) > GRADES.indexOf(before);
  // A photo is required when the grade drops or any damage tag is added.
  const photoRequired = dropped(grade) || tags.length > 0;
  const canSave = grade != null && (!photoRequired || photo != null) && !pending;

  const save = (finalGrade: Grade, finalTags: Tag[]) => {
    const form = new FormData();
    form.set("id", id.current);
    form.set("unit", unit.code);
    form.set("grade", finalGrade);
    finalTags.forEach((tag) => form.append("tags", tag));
    if (photo) form.append("photos", photo.blob, "photo.jpg");
    setError(null);
    startTransition(async () => {
      const r = await inspect(form);
      if (r.ok) setSaved(finalGrade);
      else setError(e(r.error));
    });
  };

  if (saved)
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="reveal flex flex-1 flex-col items-center px-6 pt-10 text-center" role="status">
          <span className="grid size-20 place-items-center rounded-full bg-grade-a-bg text-grade-a-fg">
            <CheckCircle2 className="size-11" aria-hidden />
          </span>
          <h1 className="mt-4 text-mtitle">{t("savedTitle")}</h1>
          <div className="mt-3 flex items-center gap-2">
            <GradeBadge grade={before} variant="letter" />
            <span className="inline-block text-faint rtl:-scale-x-100">→</span>
            <GradeBadge grade={saved} />
          </div>
          <p className="mt-3 text-muted">{dropped(saved) || tags.length ? t("savedProvisional") : t("savedAvailable")}</p>
        </div>
        <div className="grid gap-3 p-4">
          {/* A full reload gives the next unit a fresh form and a fresh UUID. */}
          <button type="button" onClick={() => router.refresh()} className={btn("primary", "lg", "w-full")}>{t("nextUnit")}</button>
          <Link href="/w" className={btn("secondary", "lg", "w-full")}>{t("home")}</Link>
        </div>
      </>
    );

  return (
    <>
      <MobileHeader title={t("title")} right={left > 0 && <span dir="ltr" className="text-[13px] font-semibold tabular-nums text-muted">{t("left", { n: left })}</span>} />
      <div className="flex-1 space-y-5 px-4 pt-4 pb-4">
        <div>
          <UnitCard name={unit.name} code={unit.code} grade={before} location={unit.location} />
          {context && <p className="mt-2 text-[13px] text-muted">{t("context", { event: context, grade: before })}</p>}
        </div>

        <button
          type="button"
          disabled={pending}
          onClick={() => save(before, [])}
          className="flex h-[72px] w-full items-center justify-center gap-3 rounded-mcard border-2 border-primary bg-primary-soft text-[18px] font-bold text-primary active:bg-primary active:text-white disabled:opacity-50"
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
              <DamageChip key={tag} tag={tag} large on={tags.includes(tag)} onClick={() => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag])} />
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
              <img src={photo.url} alt={t("photoAdded")} className="size-16 rounded-control object-cover" />
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-control bg-white/70">
                <Camera className="size-7" aria-hidden />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold">{photo ? t("photoAdded") : photoRequired ? t("photoRequired") : t("photoOptional")}</span>
              <span className="block text-[13px] opacity-80">{photo ? t("photoRetake") : photoRequired ? t("photoWhy") : t("photoHint")}</span>
            </span>
            {photo && <RotateCcw className="size-5 text-muted" aria-hidden />}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={async (ev) => {
                const f = ev.target.files?.[0];
                if (!f) return;
                const blob = await compress(f);
                if (photo) URL.revokeObjectURL(photo.url);
                setPhoto({ blob, url: URL.createObjectURL(blob) });
              }}
            />
          </label>
        </section>
      </div>

      <div className="sticky bottom-0 border-t border-border bg-surface/95 p-4 backdrop-blur">
        {error && (
          <p role="alert" className="reveal mb-3 flex items-start gap-2 rounded-control bg-grade-e-bg p-3 font-semibold text-grade-e-fg">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {error}
          </p>
        )}
        <button type="button" disabled={!canSave} aria-busy={pending} onClick={() => save(grade!, tags)} className={btn("primary", "lg", "w-full")}>
          <Busy on={pending} className="size-5" />
          {pending ? t("saving") : t("save")}
        </button>
        {!canSave && !pending && <p className="mt-2 text-center text-[13px] text-muted">{grade == null ? t("needGrade") : t("needPhoto")}</p>}
      </div>
    </>
  );
}
