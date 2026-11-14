import { useTranslations } from "next-intl";
import { ArrowLeft, ScanLine } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "@/i18n/routing";
import { btn, cn } from "@/components/ui";

export function MobileHeader({ title, back = "/w", right, dark }: { title: string; back?: string; right?: ReactNode; dark?: boolean }) {
  const t = useTranslations("common");
  return (
    <header className={cn("sticky top-0 z-10 flex h-16 items-center gap-2 px-2", dark ? "text-white" : "border-b border-border bg-surface")}>
      <Link href={back} className={cn("grid size-12 place-items-center rounded-full", dark ? "hover:bg-white/10" : "hover:bg-bg")} aria-label={t("back")}>
        <ArrowLeft className="size-6 rtl:-scale-x-100" aria-hidden />
      </Link>
      <h1 className="flex-1 truncate text-[17px] font-bold">{title}</h1>
      {right && <div className="pe-2">{right}</div>}
    </header>
  );
}

/** The one main action on worker screens: a huge Scan button pinned to the bottom. */
export function ScanBar({ href = "/w/scan", label }: { href?: string; label?: string }) {
  const t = useTranslations("common");
  return (
    <div className="sticky bottom-0 mt-auto bg-gradient-to-t from-bg via-bg to-bg/0 px-4 pb-5 pt-6">
      <Link href={href} className={btn("primary", "xl", "w-full shadow-float")}>
        <ScanLine className="size-7" aria-hidden /> {label ?? t("scan")}
      </Link>
    </div>
  );
}
