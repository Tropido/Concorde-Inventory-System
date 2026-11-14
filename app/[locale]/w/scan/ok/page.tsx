import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check, ScanLine } from "lucide-react";
import { Link, redirect } from "@/i18n/routing";
import { ScanFeedback } from "@/components/scanner";
import { UnitCard } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { SCANS, nameIn } from "@/lib/data";

export default async function ScanOk({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ code?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { code = "CE-CHR-000415" } = await searchParams;
  const s = SCANS[code];
  if (!s?.slot) return redirect({ href: `/w/scan/refused?code=${encodeURIComponent(code)}`, locale });
  const t = await getTranslations("worker.scan");
  const [zone, rack, level, slot] = s.slot.split("-");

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
      <UnitCard className="mx-4 mt-6" name={nameIn(s.item, locale)} code={code} grade={s.grade} location="R-01" />
      <div className="mx-4 mt-3 rounded-mcard bg-white/12 p-4">
        <div className="text-[12px] font-semibold tracking-[0.06em] text-white/75 uppercase">{t("suggested")}</div>
        <div className="code mt-1 text-[26px] leading-8 font-bold">{s.slot}</div>
        <div className="text-white/80">{t("slotParts", { zone, rack: rack.slice(1), level: level.slice(1), slot: slot.slice(1) })}</div>
      </div>
      <div className="mt-auto p-4">
        <Link href="/w" className="flex h-[76px] w-full items-center justify-center gap-3 rounded-mcard bg-white text-[18px] font-bold text-grade-a-fg shadow-float">
          <ScanLine className="size-7" aria-hidden /> {t("scanSlot")}
        </Link>
      </div>
    </div>
  );
}
