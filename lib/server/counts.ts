import { Refusal, allow, change, newId, q, type Ctx, type ErrorKey, type Tx } from "./db.ts";
import { recordMovement } from "./movements.ts";
import type { Json, Row } from "./schema.ts";

type Exception = Row["scan_exception"];
const report = (t: Tx, c: Ctx, x: Pick<Exception, "kind" | "unit_code" | "detail" | "reason"> & Partial<Pick<Exception, "id" | "happened_at">>) =>
  t.insert("scan_exception", { id: newId(), happened_at: t.now, ...x, unit_code: x.unit_code.slice(0, 40), reported_by: c.me!.id, created_at: t.now, resolved_at: null, resolved_by: null });

/** Files a refused offline scan for the team lead. The same scan sent again is already there. */
export async function reportException(c: Ctx, x: { id: string; unit_code: string; detail: Json; reason: ErrorKey; happened_at: string }) {
  allow(c, "write");
  await change(c, async (t) => {
    const [[known]] = await t.read(q("scan_exception", "id = ?", x.id));
    if (!known) report(t, c, { kind: "sync", ...x });
  });
}

export async function resolveException(c: Ctx, id: string) {
  const me = allow(c, "lead");
  await change(c, async (t) => {
    const [[x]] = await t.read(q("scan_exception", "id = ?", id));
    if (!x) throw new Refusal("forbidden");
    t.update("scan_exception", x, { resolved_at: t.now, resolved_by: me.id });
  });
}

export type CountResult = { expected: number; missing: string[]; moved: string[]; refused: { code: string; reason: ErrorKey }[] };

/**
 * Compares what was scanned in a slot with what the app expects there. Units found here are moved
 * here; units not found, and units that cannot be here, go to the exceptions list.
 */
export async function countSlot(c: Ctx, id: string, slotCode: string, codes: string[]): Promise<CountResult> {
  const me = allow(c, "write");
  return change(c, async (t) => {
    const list = JSON.stringify(codes);
    const [[done], [slot], here, scanned, open] = await t.read(
      q("slot_count", "id = ?", id),
      q("location", "code = ? and kind in ('slot', 'floor')", slotCode),
      q("unit", "location_id = (select id from location where code = ?) and status not in ('transformed', 'written_off')", slotCode),
      q("unit", "code in (select value from json_each(?))", list),
      q("scan_exception", "reason = 'countMissing' and resolved_at is null"),
    );
    if (done) return done.result as CountResult;
    if (!slot || codes.length > 500) throw new Refusal("unknownSlot");
    const expected = here.map((u) => u.code).sort();
    const missing = expected.filter((x) => !codes.includes(x));
    const moved: string[] = [];
    const refused: CountResult["refused"] = [];
    for (const code of [...new Set(codes)].filter((x) => !expected.includes(x)).sort()) {
      try {
        const unit = scanned.find((u) => u.code === code);
        if (!unit) throw new Refusal("unknownUnit");
        recordMovement(t, c, { kind: "count_adjust" }, { unit, to: slot });
        moved.push(code);
      } catch (err) {
        if (!(err instanceof Refusal)) throw err;
        const reason = err.hint as ErrorKey;
        refused.push({ code, reason });
        report(t, c, { kind: "count", unit_code: code || "—", detail: { slot: slotCode }, reason });
      }
    }
    for (const code of missing) if (!open.some((x) => x.unit_code === code)) report(t, c, { kind: "count", unit_code: code, detail: { slot: slotCode }, reason: "countMissing" });
    // Seen again: an earlier "not found" about these units is settled.
    for (const x of open) if (codes.includes(x.unit_code)) t.update("scan_exception", x, { resolved_at: t.now, resolved_by: me.id });
    const result: CountResult = { expected: expected.length, missing, moved, refused };
    t.insert("slot_count", { id, location_id: slot.id, result, counted_by: me.id, created_at: t.now });
    return result;
  });
}
