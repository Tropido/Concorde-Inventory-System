import { getTranslations, setRequestLocale } from "next-intl/server";
import { FloorMap } from "@/components/floor-map";
import { KpiTile, PageHeader } from "@/components/ui";
import { mapData } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";

export default async function MapPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { data, occupancy, slots, freeSlots } = await mapData(await createClient());
  const racks = data.zones.flatMap((zone) => zone.racks);
  const floor = data.floor.reduce((a, f) => a + f.pct, 0) / (data.floor.length || 1);
  const t = await getTranslations("map");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label={t("kpiOccupancy")} value={String(occupancy)} unit="%" />
        <KpiTile label={t("kpiFree")} value={String(freeSlots)} badge={{ tone: "neutral", text: t("kpiFreeBadge", { n: slots }) }} />
        <KpiTile label={t("kpiRacks")} value={String(racks.length)} badge={{ tone: "amber", text: t("kpiRacksBadge", { n: racks.filter((r) => r.pct >= 90).length }) }} />
        <KpiTile label={t("kpiFloor")} value={String(Math.round(floor))} unit="%" />
      </div>
      <FloorMap data={data} />
    </>
  );
}
