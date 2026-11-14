import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check, ScanLine } from "lucide-react";
import { Link, redirect } from "@/i18n/routing";
import { ScanFeedback } from "@/components/scanner";
import { UnitCard } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { nameIn } from "@/lib/data";
import { shortLoc } from "@/lib/format";
import { nextAtReception, suggestSlot, unitByCode } from "@/lib/queries";
import { verdict } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";

export default async function ScanOk({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code } = await searchParams;
  const supabase = await createClient();
  const unit = code ? await unitByCode(supabase, code) : await nextAtReception(supabase);
  if (!unit && !code) return redirect({ href: "/w/scan", locale }); // nothing waiting at reception
  if (!unit || verdict(unit) !== "ok") return redirect({ href: `/w/scan/refused?code=${encodeURIComponent(code ?? "")}`, locale });

  const t = await getTranslations("worker.scan");
  const suggested = await suggestSlot(supabase, unit.id);
  const [zone, rack, level, slot] = suggested ? shortLoc(suggested).split("-") : [];

  return (
    <div className="flex flex-1 flex-col bg-grade-a-fg text-white">
      <ScanFeedback ok />
      <MobileHeader dark title={t("putAway")} back="/w/scan" />
      <div className="flex animate-[flash-in_0.25s_ease-out] flex-col items-center px-6 pt-2 text-center" role="status">
        <span className="grid size-24 place-items-center rounded-full bg-white text-grade-a-fg">
          <Check className="size-14 [stroke-width:2.75]" aria-hidden />
        </span>
        <h2 className="mt-4 text-[28px] leading-9 font-bold">{t("okHeadline")}</h2>
      </div>
      <UnitCard
        className="mx-4 mt-6"
        name={unit.item_type ? nameIn({ fr: unit.item_type.name_fr, ar: unit.item_type.name_ar ?? undefined }, locale) : unit.code}
        code={unit.code}
        grade={unit.grade}
        location={unit.location ? shortLoc(unit.location.code) : "—"}
      />
      <div className="mx-4 mt-3 rounded-mcard bg-white/12 p-4">
        <div className="text-[12px] font-semibold tracking-[0.06em] text-white/75 uppercase">{t("suggested")}</div>
        {suggested ? (
          <>
            <div className="code mt-1 text-[26px] leading-8 font-bold">{shortLoc(suggested)}</div>
            {slot && <div className="text-white/80">{t("slotParts", { zone, rack: rack.slice(1), level: level.slice(1), slot: slot.slice(1) })}</div>}
          </>
        ) : (
          <div className="mt-1 font-semibold">{t("noSuggestion")}</div>
        )}
      </div>
      <div className="mt-auto p-4">
        <Link href={`/w/scan?unit=${unit.code}`} className="flex h-[76px] w-full items-center justify-center gap-3 rounded-mcard bg-white text-[18px] font-bold text-grade-a-fg shadow-float">
          <ScanLine className="size-7" aria-hidden /> {t("scanSlot")}
        </Link>
      </div>
    </div>
  );
}
