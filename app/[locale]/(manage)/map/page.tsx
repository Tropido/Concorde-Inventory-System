import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { FloorMap } from "@/components/floor-map";
import { KpiTile, PageHeader } from "@/components/ui";

export default function MapPage({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale(use(params).locale);
  const t = useTranslations("map");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label={t("kpiOccupancy")} value="72" unit="%" bars={[61, 64, 66, 70, 69, 71, 72]} />
        <KpiTile label={t("kpiFree")} value="148" badge={{ tone: "neutral", text: t("kpiFreeBadge") }} />
        <KpiTile label={t("kpiRacks")} value="27" badge={{ tone: "amber", text: t("kpiRacksBadge") }} />
        <KpiTile label={t("kpiFloor")} value="62" unit="%" />
      </div>
      <FloorMap />
    </>
  );
}
