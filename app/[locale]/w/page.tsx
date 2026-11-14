import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { ChevronRight, ClipboardCheck, PackageCheck, PackageMinus, Scissors, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/routing";
import { LanguageSwitch } from "@/components/shell";
import { GunChip, OfflineBanner, Progress, cn } from "@/components/ui";
import { ScanBar } from "@/components/worker";
import { EVENTS, MIRROR, PEOPLE, TODAY } from "@/lib/data";

export default function WorkerHome({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("worker.home");
  const first = PEOPLE.worker.split(" ")[0];
  const tasks: { href: string; icon: LucideIcon; tone: string; title: string; sub: string; progress?: [number, number] }[] = [
    { href: "/w/pick", icon: PackageMinus, tone: "bg-info-bg text-info-fg", title: t("pickTitle"), sub: t("pickSub", { event: EVENTS.carthage.name, left: 28 }), progress: [84, 112] },
    { href: "/w/inspect", icon: ClipboardCheck, tone: "bg-grade-c-bg text-grade-c-fg", title: t("inspectTitle"), sub: t("inspectSub", { event: EVENTS.trabelsi.name, n: 6 }) },
    { href: "/w/scan", icon: PackageCheck, tone: "bg-primary-soft text-primary", title: t("putAwayTitle"), sub: t("putAwaySub", { n: 18 }) },
    { href: "/w/cut", icon: Scissors, tone: "bg-grade-f-bg text-grade-f-fg", title: t("cutTitle"), sub: t("cutSub", { code: MIRROR.code }) },
  ];

  return (
    <>
      <div className="flex-1 px-4 pt-5">
        <div className="flex items-center justify-between gap-2">
          <GunChip />
          <LanguageSwitch className="rounded-full px-3 py-1.5 text-[13px] text-muted hover:bg-surface" />
        </div>
        <h1 className="mt-5 text-mtitle">{t("hello", { name: first })}</h1>
        <p className="text-muted">{t("date", { date: TODAY })}</p>

        <div className="mt-4">
          <OfflineBanner count={12} />
        </div>

        <h2 className="label mt-6 mb-2">{t("tasks")}</h2>
        <ul className="space-y-3">
          {tasks.map(({ href, icon: Icon, tone, title, sub, progress }) => (
            <li key={href}>
              <Link href={href} className="flex min-h-[88px] items-center gap-4 rounded-mcard border border-border bg-surface p-4 shadow-card active:bg-bg">
                <span className={cn("grid size-12 shrink-0 place-items-center rounded-control", tone)}>
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-bold">{title}</span>
                  <span className="block text-[13.5px] text-muted" dir="auto">{sub}</span>
                  {progress && (
                    <span className="mt-2 flex items-center gap-2">
                      <Progress className="flex-1" value={progress[0]} max={progress[1]} />
                      <span className="text-[12px] tabular-nums text-faint">{progress[0]}/{progress[1]}</span>
                    </span>
                  )}
                </span>
                <ChevronRight className="size-5 shrink-0 text-faint rtl:-scale-x-100" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-center text-[12.5px] text-faint">{t("teamLead", { name: PEOPLE.lead })}</p>
      </div>
      <ScanBar />
    </>
  );
}
