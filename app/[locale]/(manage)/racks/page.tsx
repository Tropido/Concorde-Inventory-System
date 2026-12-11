import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { RackView, type RackSlot, type Waiting } from "@/components/rack-view";
import { PageHeader } from "@/components/ui";
import { GRADES, nameIn, type Grade } from "@/lib/data";
import { day, shortLoc, time } from "@/lib/format";
import { suggestSlot } from "@/lib/queries";
import { verdict } from "@/lib/scan";
import { createClient } from "@/lib/supabase/server";

export default async function RacksPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ rack?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { rack: rackCode = "LOC-A-R03" } = await searchParams;
  const supabase = await createClient();
  const name = (x: { name_fr: string; name_ar: string | null } | null) => (x ? nameIn({ fr: x.name_fr, ar: x.name_ar ?? undefined }, locale) : "—");

  // Two independent chains run side by side: this rack's slots and contents, and the units waiting at
  // reception with their suggested slots. Each round trip to the database is paid once, not in a row.
  const rackChain = async () => {
    const { data: rack } = await supabase.from("location").select("id, code, zone:parent_id(segment, name)").eq("code", rackCode).eq("kind", "rack").maybeSingle();
    if (!rack) return null;
    const { data: levels } = await supabase.from("location").select("id, segment").eq("parent_id", rack.id);
    const { data: slotRows } = await supabase
      .from("location")
      .select("id, code, segment, capacity, parent_id")
      .in("parent_id", (levels ?? []).map((l) => l.id));
    const slotIds = (slotRows ?? []).map((s) => s.id);
    const [{ data: units }, { data: activity }] = await Promise.all([
      supabase
        .from("unit")
        .select("code, grade, location_id, item_type_id, item_type(name_fr, name_ar)")
        .in("location_id", slotIds)
        .not("status", "in", "(transformed,written_off)")
        .order("code"),
      supabase
        .from("movement")
        .select("id, kind, server_time, unit:unit_id(code), to:to_location_id(code), user:user_id(full_name)")
        .or(`to_location_id.in.(${slotIds.join(",")}),from_location_id.in.(${slotIds.join(",")})`)
        .order("server_time", { ascending: false })
        .limit(5),
    ]);
    return { rack, levels, slotRows, units, activity };
  };
  // Units at reception that may go on a shelf, grouped by item and grade, each group with a suggested slot.
  const waitingChain = async (): Promise<Waiting[]> => {
    const { data: waitingUnits } = await supabase
      .from("unit")
      .select("id, code, grade, grade_provisional, status, item_type_id, item_type(name_fr, name_ar), location:location_id!inner(code)")
      .eq("location.code", "LOC-RECEPTION")
      .order("code")
      .limit(300);
    const groups = new Map<string, { units: NonNullable<typeof waitingUnits> }>();
    (waitingUnits ?? [])
      .filter((u) => verdict(u) === "ok")
      .forEach((u) => {
        const key = `${u.item_type_id}:${u.grade}`;
        groups.set(key, { units: [...(groups.get(key)?.units ?? []), u] });
      });
    return Promise.all(
      [...groups.entries()].map(async ([key, g]) => ({
        key,
        itemTypeId: g.units[0].item_type_id,
        name: name(g.units[0].item_type),
        grade: g.units[0].grade,
        codes: g.units.map((u) => u.code),
        suggested: await suggestSlot(supabase, g.units[0].id),
      })),
    );
  };
  const [rackData, { data: racks }, waiting] = await Promise.all([
    rackChain(),
    supabase.from("location").select("code").eq("kind", "rack").order("code"),
    waitingChain(),
  ]);
  if (!rackData) notFound();
  const { rack, levels, slotRows, units, activity } = rackData;

  // ponytail: the drawing is the 3 levels × 4 slots rack of the design; other layouts need a second drawing.
  const levelOf = new Map((levels ?? []).map((l) => [l.id, Number(l.segment.slice(1))]));
  const slots: RackSlot[] = (slotRows ?? [])
    .map((s) => {
      const here = (units ?? []).filter((u) => u.location_id === s.id);
      const byType = new Map<string, number>();
      here.forEach((u) => byType.set(u.item_type_id, (byType.get(u.item_type_id) ?? 0) + 1));
      const main = [...byType.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const mix = GRADES.map((g) => [g, here.filter((u) => u.grade === g).length] as [Grade, number]).filter(([, n]) => n > 0);
      return {
        code: s.code,
        level: levelOf.get(s.parent_id!) ?? 0,
        slot: Number(s.segment.slice(1)),
        cap: s.capacity ?? 0,
        qty: here.length,
        itemTypeId: main ?? null,
        name: main ? name(here.find((u) => u.item_type_id === main)!.item_type) + (byType.size > 1 ? " +" : "") : null,
        grade: [...mix].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null, // most common grade
        mix,
        units: here.slice(0, 6).map((u) => ({ code: u.code, grade: u.grade })),
      };
    })
    .sort((a, b) => b.level - a.level || a.slot - b.slot);

  const t = await getTranslations("rack");
  const k = await getTranslations("unit.kind");
  const zone = rack.zone as { segment: string; name: string | null } | null;
  return (
    <>
      <nav className="mb-2 flex items-center gap-1 text-[12.5px] text-faint" aria-label={t("breadcrumb")}>
        <Link href="/map" className="hover:text-text">{t("warehouse")}</Link>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span>{zone ? `${zone.segment} · ${zone.name ?? ""}` : ""}</span>
        <ChevronRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
        <span className="code text-text">{shortLoc(rack.code)}</span>
      </nav>
      <PageHeader title={t("title")} subtitle={t("subtitle", { rack: shortLoc(rack.code) })} />
      <RackView
        key={rack.code}
        rack={rack.code}
        racks={(racks ?? []).map((r) => r.code)}
        slots={slots}
        waiting={waiting}
        activity={(activity ?? []).map((a) => ({
          id: a.id,
          kind: a.kind,
          title: `${k(a.kind)} · ${a.unit?.code ?? ""}${a.to ? ` → ${shortLoc(a.to.code)}` : ""}`,
          meta: `${day(a.server_time, locale)} ${time(a.server_time)} · ${a.user?.full_name ?? t("system")}`,
        }))}
      />
    </>
  );
}
