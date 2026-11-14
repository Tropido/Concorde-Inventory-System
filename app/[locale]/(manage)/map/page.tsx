import { getTranslations, setRequestLocale } from "next-intl/server";
import { FloorMap, type MapData } from "@/components/floor-map";
import { KpiTile, PageHeader } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";

const pct = (used: number, cap: number) => (cap ? Math.round((used / cap) * 100) : 0);

export default async function MapPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const supabase = await createClient();
  const [{ data: locs }, { data: fill }] = await Promise.all([
    supabase.from("location").select("id, code, kind, segment, capacity, parent_id").order("code").limit(5000),
    supabase.from("location_fill").select("location_id, units").limit(5000),
  ]);
  const used = new Map((fill ?? []).map((f) => [f.location_id, f.units]));
  const children = (id: string) => (locs ?? []).filter((l) => l.parent_id === id);

  // Roll slot fills up to racks and zones (rack % weighs every slot by its capacity).
  const rackFill = (rackId: string) => {
    const slots = children(rackId).flatMap((lvl) => children(lvl.id));
    return [slots.reduce((a, s) => a + (used.get(s.id) ?? 0), 0), slots.reduce((a, s) => a + (s.capacity ?? 0), 0)];
  };
  const zones = (locs ?? []).filter((l) => l.kind === "zone");
  const data: MapData = {
    zones: zones
      .filter((zone) => children(zone.id).some((c) => c.kind === "rack"))
      .map((zone) => {
        const racks = children(zone.id).filter((c) => c.kind === "rack").map((r) => ({ code: r.code, f: rackFill(r.id) }));
        const sum = racks.reduce((a, r) => [a[0] + r.f[0], a[1] + r.f[1]], [0, 0]);
        return { segment: zone.segment, pct: pct(sum[0], sum[1]), racks: racks.map((r) => ({ code: r.code, pct: pct(r.f[0], r.f[1]) })) };
      }),
    floor: (locs ?? []).filter((l) => l.kind === "floor").map((f) => ({ code: f.code, pct: pct(used.get(f.id) ?? 0, f.capacity ?? 0) })),
    virtual: (locs ?? []).filter((l) => l.kind === "virtual").map((v) => ({ segment: v.segment, units: used.get(v.id) ?? 0 })),
  };

  const slots = (locs ?? []).filter((l) => l.kind === "slot");
  const slotUsed = slots.reduce((a, s) => a + (used.get(s.id) ?? 0), 0);
  const slotCap = slots.reduce((a, s) => a + (s.capacity ?? 0), 0);
  const free = slots.filter((s) => !used.get(s.id)).length;
  const racks = data.zones.flatMap((zone) => zone.racks);
  const floorUsed = data.floor.reduce((a, f) => a + f.pct, 0) / (data.floor.length || 1);

  const t = await getTranslations("map");
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiTile label={t("kpiOccupancy")} value={String(pct(slotUsed, slotCap))} unit="%" />
        <KpiTile label={t("kpiFree")} value={String(free)} badge={{ tone: "neutral", text: t("kpiFreeBadge", { n: slots.length }) }} />
        <KpiTile label={t("kpiRacks")} value={String(racks.length)} badge={{ tone: "amber", text: t("kpiRacksBadge", { n: racks.filter((r) => r.pct >= 90).length }) }} />
        <KpiTile label={t("kpiFloor")} value={String(Math.round(floorUsed))} unit="%" />
      </div>
      <FloorMap data={data} />
    </>
  );
}
