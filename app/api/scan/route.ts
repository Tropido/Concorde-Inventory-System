import { ctx } from "@/lib/server/context";
import { reportException } from "@/lib/server/counts";
import { Refusal, isConstraint, stamp, type ErrorKey } from "@/lib/server/db";
import { sendInspection, sendMove, type MoveKind, type ScanSource } from "@/lib/server/scans";

const KINDS = ["put_away", "pick", "dispatch", "return"] as const satisfies readonly MoveKind[];

/**
 * One worker scan from lib/offline.ts, sent at once or replayed later. A refused replay has nobody in
 * front of the screen any more, so it is filed for the team lead. Any status but 200 keeps the scan
 * on the phone, and so does a database out of reach: only a real refusal is filed.
 */
export async function POST(request: Request) {
  try {
    const c = await ctx();
    if (!c.me) return Response.json(null, { status: 401 });
    const form = await request.formData();
    const get = (k: string) => String(form.get(k) ?? "");
    if (get("user") !== c.me.id) return Response.json(null, { status: 409 }); // someone else signed in on this phone

    const kind = KINDS.find((k) => k === get("kind"));
    const inspection = get("action") === "inspect";
    if (!inspection && !kind) return Response.json({ ok: false, error: "failed" });
    const age = Number(get("age"));
    let error: ErrorKey;
    try {
      if (inspection) await sendInspection(c, form);
      else await sendMove(c, get("id"), get("unit"), kind!, { slot: get("slot") || undefined, event: get("event") || undefined, source: get("source") as ScanSource, age });
      return Response.json({ ok: true });
    } catch (err) {
      if (err instanceof Refusal) {
        if (err.hint === "duplicate") return Response.json({ ok: true });
        error = err.hint;
      } else if (isConstraint(err)) error = "failed";
      else throw err;
    }
    if (get("replay") !== "1") return Response.json({ ok: false, error });

    await reportException(c, {
      id: get("id").toLowerCase(),
      unit_code: get("unit").slice(0, 40) || "—",
      detail: inspection ? { action: "inspect", grade: get("grade"), tags: form.getAll("tags").map(String).slice(0, 12) } : { action: kind!, slot: get("slot"), event: get("event") },
      reason: error,
      happened_at: stamp(Date.now() - (age > 0 ? age : 0)),
    });
    return Response.json({ ok: true, refused: true });
  } catch (err) {
    console.error("scan", err instanceof Refusal || isConstraint(err) ? String(err) : err);
    return Response.json(null, { status: 503 });
  }
}
