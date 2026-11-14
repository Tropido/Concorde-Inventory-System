import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { ReviewQueue } from "@/components/review-queue";
import { PageHeader } from "@/components/ui";
import { PEOPLE, TODAY } from "@/lib/data";

export default function InspectionsPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("review");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle", { date: TODAY, lead: PEOPLE.lead })} />
      <ReviewQueue />
    </>
  );
}
