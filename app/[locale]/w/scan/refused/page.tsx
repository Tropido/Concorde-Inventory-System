import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowRight, ScanLine, X } from "lucide-react";
import { Link, redirect } from "@/i18n/routing";
import { ScanFeedback } from "@/components/scanner";
import { UnitCard } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { nameIn } from "@/lib/data";
import { shortLoc } from "@/lib/format";
import { unitByCode } from "@/lib/queries";
import { verdict } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";

// Where a refused unit goes instead of a shelf.
const INSTEAD = { provisional: "LOC-INSPECTION", notRentable: "LOC-WORKSHOP" } as const;

export default async function ScanRefused({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code = "" } = await searchParams;
  const unit = code ? await unitByCode(await createClient(), code) : null;
  const why = unit ? verdict(unit) : "unknown";
  if (why === "ok") return redirect({ href: `/w/scan/ok?code=${code}`, locale });
  const t = await getTranslations("worker.scan");
  const instead = why === "provisional" || why === "notRentable" ? INSTEAD[why] : null;

  return (
    <div className="flex flex-1 flex-col bg-grade-e-fg text-white">
      <ScanFeedback ok={false} />
      <MobileHeader dark title={t("title")} back="/w/scan" />
      <div className="flex animate-[flash-in_0.25s_ease-out] flex-col items-center px-6 pt-2 text-center" role="alert">
        <span className="grid size-24 place-items-center rounded-full bg-white text-grade-e-fg">
          <X className="size-14 [stroke-width:2.75]" aria-hidden />
        </span>
        <h2 className="mt-4 text-[28px] leading-9 font-bold">{t("refusedHeadline")}</h2>
        <p className="mt-1 text-[17px] font-semibold">{t(`reason.${why}`, { grade: unit?.grade ?? "" })}</p>
        <p className="mt-1 text-white/80">{t(`reasonHint.${why}`)}</p>
      </div>
      {unit ? (
        <UnitCard
          className="mx-4 mt-6"
          name={unit.item_type ? nameIn({ fr: unit.item_type.name_fr, ar: unit.item_type.name_ar ?? undefined }, locale) : unit.code}
          code={unit.code}
          grade={unit.grade}
          provisional={unit.grade_provisional}
          location={unit.location ? shortLoc(unit.location.code) : "—"}
        />
      ) : (
        code && <div className="code mx-4 mt-6 rounded-mcard bg-white/12 p-4 text-center text-[18px]">{code}</div>
      )}
      {instead && (
        <div className="mx-4 mt-3 rounded-mcard bg-white/12 p-4">
          <div className="text-[12px] font-semibold tracking-[0.06em] text-white/75 uppercase">{t("instead")}</div>
          <div className="mt-1 flex items-center gap-2">
            <ArrowRight className="size-5 rtl:-scale-x-100" aria-hidden />
            <span className="code text-[24px] leading-8 font-bold">{shortLoc(instead)}</span>
          </div>
        </div>
      )}
      <div className="mt-auto p-4">
        <Link href="/w/scan" className="flex h-[76px] w-full items-center justify-center gap-3 rounded-mcard bg-white text-[18px] font-bold text-grade-e-fg shadow-float">
          <ScanLine className="size-7" aria-hidden /> {t("scanAnother")}
        </Link>
      </div>
    </div>
  );
}
