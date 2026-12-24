import "server-only";
import type { MapData } from "@/components/floor-map";
import { addDays, availableUpTo } from "@/lib/availability";
import { GRADES, TEST_ITEM_REF, type Grade } from "@/lib/data";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

const UNIT = "id, code, grade, grade_provisional, damage_tags, status, item_type(name_fr, name_ar, name_en), location:location_id(code, name)";

export async function unitByCode(supabase: Client, code: string) {
  const { data } = await supabase.from("unit").select(UNIT).eq("code", code.toUpperCase()).maybeSingle();
  return data;
}

export async function unitById(supabase: Client, id: string) {
  const { data } = await supabase.from("unit").select(UNIT).eq("id", id).maybeSingle();
  return data;
}

/** The next unit waiting at reception, for "tap to scan" on phones without a camera reader. */
export async function nextAtReception(supabase: Client) {
  const { data: reception } = await supabase.from("location").select("id").eq("code", "LOC-RECEPTION").maybeSingle();
  if (!reception) return null;
  const { data } = await supabase.from("unit").select(UNIT).eq("location_id", reception.id).order("code").limit(1).maybeSingle();
  return data;
}

export async function suggestSlot(supabase: Client, unitId: string) {
  const { data } = await supabase.rpc("suggest_slot", { p_unit: unitId });
  return data?.[0]?.code ?? null;
}

/**
 * Settings › scan test run: the newest test unit and two slots for its two put-aways. A slot that
 * holds only test units counts as empty, so the same two slots stay listed between the phases.
 */
export async function testRun(supabase: Client) {
  const { data: type } = await supabase.from("item_type").select("id").eq("public_ref", TEST_ITEM_REF).maybeSingle();
  const [{ data: units }, { data: slots }, { data: fill }] = await Promise.all([
    type ? supabase.from("unit").select("code, location_id").eq("item_type_id", type.id).order("code", { ascending: false }) : { data: [] },
    supabase.from("location").select("id, code").eq("kind", "slot").gt("capacity", 0).order("code").limit(5000),
    supabase.from("location_fill").select("location_id, units").gt("units", 0).limit(5000),
  ]);
  const tests = new Map<string, number>();
  for (const u of units ?? []) if (u.location_id) tests.set(u.location_id, (tests.get(u.location_id) ?? 0) + 1);
  const busy = new Set((fill ?? []).filter((f) => f.location_id && (f.units ?? 0) > (tests.get(f.location_id) ?? 0)).map((f) => f.location_id));
  return { unit: units?.[0]?.code ?? null, slots: (slots ?? []).filter((s) => !busy.has(s.id)).slice(0, 2).map((s) => s.code) };
}

/* ---------------------------------------------------------------- occupancy (floor map, dashboard) */

const pct = (used: number, cap: number) => (cap ? Math.round((used / cap) * 100) : 0);

export async function mapData(supabase: Client) {
  const [{ data: locs }, { data: fill }] = await Promise.all([
    supabase.from("location").select("id, code, kind, segment, capacity, parent_id").order("code").limit(5000),
    supabase.from("location_fill").select("location_id, units").limit(5000),
  ]);
  const used = new Map((fill ?? []).map((f) => [f.location_id, f.units ?? 0]));
  const children = (id: string) => (locs ?? []).filter((l) => l.parent_id === id);
  // Slot fills rolled up to racks and zones; a rack's % weighs every slot by its capacity.
  const rackFill = (rackId: string) => {
    const slots = children(rackId).flatMap((lvl) => children(lvl.id));
    return [slots.reduce((a, s) => a + (used.get(s.id) ?? 0), 0), slots.reduce((a, s) => a + (s.capacity ?? 0), 0)];
  };
  const data: MapData = {
    zones: (locs ?? [])
      .filter((zone) => zone.kind === "zone" && children(zone.id).some((c) => c.kind === "rack"))
      .map((zone) => {
        const racks = children(zone.id).filter((c) => c.kind === "rack").map((r) => ({ code: r.code, f: rackFill(r.id) }));
        const sum = racks.reduce((a, r) => [a[0] + r.f[0], a[1] + r.f[1]], [0, 0]);
        return { segment: zone.segment, pct: pct(sum[0], sum[1]), racks: racks.map((r) => ({ code: r.code, pct: pct(r.f[0], r.f[1]) })) };
      }),
    floor: (locs ?? []).filter((l) => l.kind === "floor").map((f) => ({ code: f.code, pct: pct(used.get(f.id) ?? 0, f.capacity ?? 0) })),
    virtual: (locs ?? []).filter((l) => l.kind === "virtual").map((v) => ({ segment: v.segment, units: used.get(v.id) ?? 0 })),
  };
  const slots = (locs ?? []).filter((l) => l.kind === "slot");
  return {
    data,
    occupancy: pct(slots.reduce((a, s) => a + (used.get(s.id) ?? 0), 0), slots.reduce((a, s) => a + (s.capacity ?? 0), 0)),
    slots: slots.length,
    freeSlots: slots.filter((s) => !used.get(s.id)).length,
  };
}

/* ---------------------------------------------------------------- availability */

/**
 * Free units per item type for the window [from, to], counting every open event's lines
 * (widened by the item type's buffer days) except `excludeEvent`'s own. Only units up to `maxGrade`
 * count: the lowest grade the client's rank accepts.
 */
export async function availability(supabase: Client, from: string, to: string, maxGrade: Grade, excludeEvent?: string) {
  const [{ data: stock }, { data: types }, { data: lines }] = await Promise.all([
    supabase.from("item_stock").select("item_type_id, rentable_a, rentable_ab, rentable"),
    supabase.from("item_type").select("id, buffer_days_before, buffer_days_after"),
    supabase.from("reservation_line").select("item_type_id, quantity, event!inner(id, out_date, return_date, status, client(rank_rule(max_grade)))").not("event.status", "in", "(closed,cancelled)"),
  ]);
  const buffer = new Map((types ?? []).map((t) => [t.id, t]));
  return new Map(
    (stock ?? []).map((s) => {
      const b = buffer.get(s.item_type_id!);
      const bookings = (lines ?? [])
        .filter((l) => l.item_type_id === s.item_type_id && l.event.id !== excludeEvent)
        .map((l) => ({ from: addDays(l.event.out_date, -(b?.buffer_days_before ?? 0)), to: addDays(l.event.return_date, b?.buffer_days_after ?? 0), quantity: l.quantity, upTo: GRADES.indexOf(l.event.client.rank_rule.max_grade) }));
      return [s.item_type_id!, availableUpTo([s.rentable_a ?? 0, s.rentable_ab ?? 0, s.rentable ?? 0], bookings, GRADES.indexOf(maxGrade), from, to)];
    }),
  );
}

/** Estimated cost of a grade drop: a broken or unusable unit costs its replacement, anything else a repair. */
export const damageEstimate = (finalGrade: string, type: { replacement_value_tnd: number; repair_cost_tnd: number }) =>
  finalGrade >= "E" ? type.replacement_value_tnd : type.repair_cost_tnd;

/** Short-lived links to private inspection photos; a path with no file gets none. */
export async function photoUrls(supabase: Client, paths: string[]) {
  if (!paths.length) return new Map<string, string>();
  const { data } = await supabase.storage.from("inspections").createSignedUrls(paths, 3600);
  return new Map((data ?? []).filter((d) => d.signedUrl && d.path).map((d) => [d.path!, d.signedUrl]));
}
