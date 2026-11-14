import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { RackView } from "@/components/rack-view";
import { PageHeader } from "@/components/ui";

export default function RacksPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("rack");
  const z = useTranslations("zones");
  return (
    <>
      <nav className="mb-2 flex items-center gap-1 text-[12.5px] text-faint" aria-label={t("breadcrumb")}>
        <Link href="/map" className="hover:text-text">{t("warehouse")}</Link>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span>{`A · ${z("A")}`}</span>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span className="code text-text">A-R03</span>
      </nav>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <RackView />
    </>
  );
}
