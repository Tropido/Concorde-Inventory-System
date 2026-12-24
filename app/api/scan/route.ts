import { inspect, move, type ScanSource } from "@/lib/actions";
import { createClient, getStaff } from "@/lib/supabase/server";

const KINDS = ["put_away", "pick", "dispatch", "return"] as const;

/**
 * One worker scan from lib/offline.ts, sent at once or replayed later. A refused replay has nobody in
 * front of the screen any more, so it is filed for the team lead. Any status but 200 keeps the scan
 * on the phone.
 */
export async function POST(request: Request) {
  const staff = await getStaff();
  if (!staff) return Response.json(null, { status: 401 });
  const form = await request.formData();
  const get = (k: string) => String(form.get(k) ?? "");
  if (get("user") !== staff.id) return Response.json(null, { status: 409 }); // someone else signed in on this phone

  const kind = KINDS.find((k) => k === get("kind"));
  const inspection = get("action") === "inspect";
  if (!inspection && !kind) return Response.json({ ok: false, error: "failed" });
  const age = Number(get("age"));
  const result = inspection
    ? await inspect(form)
    : await move(get("id"), get("unit"), kind!, { slot: get("slot") || undefined, event: get("event") || undefined, source: get("source") as ScanSource, age });
  if (result.ok || get("replay") !== "1") return Response.json(result);

  const detail = inspection ? { action: "inspect", grade: get("grade"), tags: form.getAll("tags").map(String).slice(0, 12) } : { action: kind, slot: get("slot"), event: get("event") };
  const supabase = await createClient();
  const { error } = await supabase.from("scan_exception").insert({
    id: get("id"),
    kind: "sync",
    unit_code: get("unit").slice(0, 40) || "—",
    detail,
    reason: result.error,
    happened_at: new Date(Date.now() - (age > 0 ? age : 0)).toISOString(),
  });
  if (error && error.code !== "23505") {
    console.error("scan_exception", error);
    return Response.json(null, { status: 503 });
  }
  return Response.json({ ok: true, refused: true });
}
