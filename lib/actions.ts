"use server";

import { redirect } from "next/navigation";
import { createClient, getStaff } from "@/lib/supabase/server";

const locales = ["fr", "ar"];
const localeOf = (v: FormDataEntryValue | null) => (locales.includes(String(v)) ? String(v) : "fr");
// Same-site paths only, so ?next= cannot send people elsewhere.
const safeNext = (v: FormDataEntryValue | null, locale: string) => {
  const s = String(v ?? "");
  return s.startsWith(`/${locale}/`) && !s.startsWith("//") ? s : null;
};

export async function signIn(form: FormData) {
  const locale = localeOf(form.get("locale"));
  const next = safeNext(form.get("next"), locale);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(),
    password: String(form.get("password") ?? ""),
  });
  const back = (code: string) => `/${locale}/login?error=${code}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  if (error) redirect(back("credentials"));
  const staff = await getStaff();
  if (!staff) {
    await supabase.auth.signOut();
    redirect(back("inactive"));
  }
  redirect(next ?? `/${locale}/${staff.role === "worker" ? "w" : "dashboard"}`);
}

export type PutAwayResult =
  | { ok: true }
  | { ok: false; error: "unknownUnit" | "unknownSlot" | "full" | "notRentable" | "container" | "forbidden" | "failed" };

/**
 * Records a put-away. `id` is the phone's UUID for this action, so a retry after a dropped
 * connection is recognised as the same move instead of a second one.
 */
export async function putAway(id: string, unitCode: string, slotCode: string, clientTime: string): Promise<PutAwayResult> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const [{ data: unit }, { data: slot }] = await Promise.all([
    supabase.from("unit").select("id").eq("code", unitCode).maybeSingle(),
    supabase.from("location").select("id").eq("code", slotCode).maybeSingle(),
  ]);
  if (!unit) return { ok: false, error: "unknownUnit" };
  if (!slot) return { ok: false, error: "unknownSlot" };
  const time = Number.isNaN(Date.parse(clientTime)) ? null : clientTime;
  const { error } = await supabase
    .from("movement")
    .insert({ id, unit_id: unit.id, kind: "put_away", to_location_id: slot.id, client_time: time });
  if (!error || error.code === "23505") return { ok: true };
  if (error.hint === "full") return { ok: false, error: "full" };
  if (error.hint === "not_rentable") return { ok: false, error: "notRentable" };
  if (error.message.includes("cannot hold units")) return { ok: false, error: "container" };
  if (error.code === "42501") return { ok: false, error: "forbidden" };
  console.error("putAway", error);
  return { ok: false, error: "failed" };
}

/** Puts several units in one slot (rack view "assign"), stopping at the first refusal, e.g. a full slot. */
export async function putAwayMany(moves: { id: string; unit: string }[], slotCode: string) {
  let moved = 0;
  for (const m of moves.slice(0, 100)) {
    const r = await putAway(m.id, m.unit, slotCode, new Date().toISOString());
    if (!r.ok) return { moved, error: r.error };
    moved++;
  }
  return { moved, error: null };
}

export async function signOut(form: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/${localeOf(form.get("locale"))}/login`);
}
