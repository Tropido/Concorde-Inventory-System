import type { CSSProperties } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight, ClipboardCheck, ListChecks, LogOut, PackageCheck, PackageMinus, Ruler, Scissors, Undo2, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/routing";
import { LanguageSwitch } from "@/components/shell";
import { SavePages } from "@/components/offline-sync";
import { cn } from "@/components/ui";
import { ScanBar } from "@/components/worker";
import { LinkPending } from "@/components/motion";
import { signOut } from "@/lib/actions";
import { day } from "@/lib/format";
import { createClient, getStaff } from "@/lib/supabase/server";

export default async function WorkerHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("worker.home");
  const c = await getTranslations("common");
  const staff = (await getStaff())!;
  const supabase = await createClient();
  const count = { count: "exact", head: true } as const;
  // One round trip: units at reception are counted through their location's code (inner join).
  const [picks, out, queue, waiting] = await Promise.all([
    supabase.from("event").select("code", { count: "exact" }).in("status", ["reservation", "picking"]).order("out_date").limit(10),
    supabase.from("unit").select("id", count).eq("status", "on_event"),
    supabase.from("inspection_queue").select("unit_id", count),
    supabase.from("unit").select("id, location:location_id!inner(code)", count).eq("location.code", "LOC-RECEPTION"),
  ]);

  const tasks: { href: string; icon: LucideIcon; tone: string; title: string; sub: string }[] = [
    { href: "/w/pick", icon: PackageMinus, tone: "bg-info-bg text-info-fg", title: t("pickTitle"), sub: t("pickSub", { n: picks.count ?? 0 }) },
    { href: "/w/scan?mode=return", icon: Undo2, tone: "bg-primary-soft text-primary", title: t("returnTitle"), sub: t("returnSub", { n: out.count ?? 0 }) },
    { href: "/w/inspect", icon: ClipboardCheck, tone: "bg-grade-c-bg text-grade-c-fg", title: t("inspectTitle"), sub: t("inspectSub", { n: queue.count ?? 0 }) },
    { href: "/w/scan", icon: PackageCheck, tone: "bg-primary-soft text-primary", title: t("putAwayTitle"), sub: t("putAwaySub", { n: waiting.count ?? 0 }) },
    { href: "/w/cut", icon: Scissors, tone: "bg-grade-f-bg text-grade-f-fg", title: t("cutTitle"), sub: t("cutSub") },
    { href: "/w/consume", icon: Ruler, tone: "bg-grade-f-bg text-grade-f-fg", title: t("consumeTitle"), sub: t("consumeSub") },
    { href: "/w/count", icon: ListChecks, tone: "bg-info-bg text-info-fg", title: t("countTitle"), sub: t("countSub") },
  ];

  return (
    <>
      <div className="flex-1 px-4 pt-5">
        <div className="flex items-center justify-between gap-2">
          <LanguageSwitch className="rounded-full px-3 py-1.5 text-[13px] text-muted hover:bg-surface" />
          <form action={signOut}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="grid size-12 place-items-center rounded-full text-muted hover:bg-surface" aria-label={c("signOut")}>
              <LogOut className="size-5 rtl:-scale-x-100" aria-hidden />
            </button>
          </form>
        </div>
        <h1 className="mt-3 text-mtitle">{t("hello", { name: staff.full_name.split(" ")[0] })}</h1>
        <p className="text-muted">{day(new Date(), locale, true)}</p>

        <SavePages events={(picks.data ?? []).map((e) => e.code)} />
        <h2 className="label mt-6 mb-2">{t("tasks")}</h2>
        <ul className="space-y-3">
          {/* M14: the task cards settle in one after another on arrival (CSS only, ≤ 240 ms in total; static under reduced motion). */}
          {tasks.map(({ href, icon: Icon, tone, title, sub }, i) => (
            <li key={href} className="enter" style={{ "--i": i } as CSSProperties}>
              <Link href={href} className="flex min-h-[80px] items-center gap-4 rounded-mcard border border-border bg-surface p-4 shadow-card transition-colors duration-[var(--t-fast)] active:bg-bg">
                <span className={cn("grid size-12 shrink-0 place-items-center rounded-control", tone)}>
                  <Icon className="size-6" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-bold">{title}</span>
                  <span className="block text-[13.5px] text-muted">{sub}</span>
                </span>
                <LinkPending className="spin-in size-5 shrink-0 text-faint" />
                <ChevronRight className="size-5 shrink-0 text-faint rtl:-scale-x-100" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
        {staff.role !== "worker" && (
          <Link href="/dashboard" className="mt-4 block text-center text-[13px] font-semibold text-primary">{t("desktop")}</Link>
        )}
      </div>
      <ScanBar />
    </>
  );
}
