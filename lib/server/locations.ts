import { Refusal, allow, change, newId, q, type Ctx, type Tx } from "./db.ts";
import type { Row } from "./schema.ts";

type Location = Row["location"];

/** location_code: LOC-A-R03-L2-S4, built from the parent chain. */
export function insertLocation(t: Tx, l: Pick<Location, "kind" | "segment"> & Partial<Pick<Location, "name" | "capacity" | "sort">>, parent: Location | null): Location {
  return t.insert("location", {
    id: newId(), parent_id: parent?.id ?? null, kind: l.kind, segment: l.segment, code: `${parent?.code ?? "LOC"}-${l.segment}`,
    name: l.name ?? null, capacity: l.capacity ?? null, sort: l.sort ?? 0, created_at: t.now,
  });
}

/** Adds the zone's next rack with all its levels and slots. */
export async function addRack(c: Ctx, zoneId: string, levels: number, slots: number, capacity: number): Promise<string> {
  allow(c, "manage");
  const within = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
  if (!within(levels, 10) || !within(slots, 20) || !within(capacity, 10_000)) throw new Refusal("invalidFields");
  return change(c, async (t) => {
    const [[zone], racks] = await t.read(q("location", "id = ? and kind = 'zone'", zoneId), q("location", "parent_id = ? and kind = 'rack'", zoneId));
    if (!zone) throw new Refusal("unknownSlot");
    const n = Math.max(0, ...racks.map((r) => Number(r.segment.match(/^R(\d+)$/)?.[1] ?? 0))) + 1;
    const rack = insertLocation(t, { kind: "rack", segment: `R${String(n).padStart(2, "0")}`, sort: n }, zone);
    for (let i = 1; i <= levels; i++) {
      const level = insertLocation(t, { kind: "level", segment: `L${i}`, sort: i }, rack);
      for (let s = 1; s <= slots; s++) insertLocation(t, { kind: "slot", segment: `S${s}`, sort: s, capacity }, level);
    }
    return rack.code;
  });
}

export async function setCapacity(c: Ctx, id: string, capacity: number) {
  allow(c, "manage");
  await change(c, async (t) => {
    const [[place]] = await t.read(q("location", "id = ?", id));
    if (!place) throw new Refusal("forbidden");
    t.update("location", place, { capacity });
  });
}
