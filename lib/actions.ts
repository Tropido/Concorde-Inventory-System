"use server";

import { redirect } from "next/navigation";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { GRADES, PASSWORD_MIN, TAGS, type Grade, type Tag } from "@/lib/data";
import type { Database } from "@/lib/supabase/database.types";
import { createClient, getStaff } from "@/lib/supabase/server";
import fr from "@/messages/fr.json";

type ErrorKey = keyof typeof fr.errors;
export type Result = { ok: true } | { ok: false; error: ErrorKey };
type Enums = Database["public"]["Enums"];
type Json = Database["public"]["Tables"]["transformation"]["Row"]["plan"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const locales = ["fr", "ar"];
const localeOf = (v: FormDataEntryValue | null) => (locales.includes(String(v)) ? String(v) : "fr");
// Same-site paths only, so ?next= cannot send people elsewhere.
const safeNext = (v: FormDataEntryValue | null, locale: string) => {
  const s = String(v ?? "");
  return s.startsWith(`/${locale}/`) && !s.startsWith("//") ? s : null;
};
const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/** Database refusals carry the message key as their hint (see the migrations). */
function fail(where: string, error: { code?: string; hint?: string | null; message: string }): Result {
  if (error.hint && error.hint in fr.errors) return { ok: false, error: error.hint as ErrorKey };
  if (error.message.includes("cannot hold units")) return { ok: false, error: "container" };
  if (error.code === "42501") return { ok: false, error: "forbidden" };
  console.error(where, error);
  return { ok: false, error: "failed" };
}

/* ---------------------------------------------------------------- session */

export async function signIn(form: FormData) {
  const locale = localeOf(form.get("locale"));
  const next = safeNext(form.get("next"), locale);
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: text(form, "email"), password: String(form.get("password") ?? "") });
  const back = (code: string) => `/${locale}/login?error=${code}${next ? `&next=${encodeURIComponent(next)}` : ""}`;
  if (error) redirect(back("credentials"));
  const staff = await getStaff();
  if (!staff) {
    await supabase.auth.signOut();
    redirect(back("inactive"));
  }
  redirect(next ?? `/${locale}/${staff.role === "worker" ? "w" : "dashboard"}`);
}

export async function signOut(form: FormData) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(`/${localeOf(form.get("locale"))}/login`);
}

/* ---------------------------------------------------------------- movements */

// Where each scan sends the unit; a put-away goes to the scanned slot.
const DEST = { pick: "LOC-DISPATCH", dispatch: "LOC-EVENTS", return: "LOC-INSPECTION", workshop: "LOC-WORKSHOP" } as const;

/**
 * Records one scan. `id` is the phone's UUID for the action, so a retry after a dropped
 * connection is recognised as the same move instead of a second one.
 */
export async function move(
  id: string,
  unitCode: string,
  kind: "put_away" | "pick" | "dispatch" | "return" | "workshop",
  opts: { slot?: string; event?: string } = {},
): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const [{ data: unit }, { data: to }, { data: event }] = await Promise.all([
    supabase.from("unit").select("id").eq("code", unitCode).maybeSingle(),
    supabase.from("location").select("id").eq("code", kind === "put_away" ? (opts.slot ?? "") : DEST[kind]).maybeSingle(),
    opts.event ? supabase.from("event").select("id").eq("code", opts.event).maybeSingle() : { data: null },
  ]);
  if (!unit) return { ok: false, error: "unknownUnit" };
  if (!to) return { ok: false, error: "unknownSlot" };
  if (kind === "pick" && !event) return { ok: false, error: "eventClosed" };
  const { error } = await supabase.from("movement").insert({
    id,
    unit_id: unit.id,
    kind: kind === "workshop" ? "move" : kind,
    to_location_id: to.id,
    event_id: kind === "pick" ? event!.id : null,
    client_time: new Date().toISOString(),
  });
  return !error || error.code === "23505" ? { ok: true } : fail("move", error);
}

/** Puts several units in one slot (rack view "assign"), stopping at the first refusal, e.g. a full slot. */
export async function putAwayMany(moves: { id: string; unit: string }[], slot: string) {
  let moved = 0;
  for (const m of moves.slice(0, 100)) {
    const r = await move(m.id, m.unit, "put_away", { slot });
    if (!r.ok) return { moved, error: r.error };
    moved++;
  }
  return { moved, error: null };
}

/* ---------------------------------------------------------------- inspections */

/** Fields: id (client UUID), unit (code), grade, tags…, note, photos… (JPEG files compressed on the phone). */
export async function inspect(form: FormData): Promise<Result> {
  const id = text(form, "id");
  const grade = text(form, "grade") as Grade;
  const tags = form.getAll("tags").map(String) as Tag[];
  const photos = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 4);
  if (!UUID.test(id) || !GRADES.includes(grade) || tags.some((t) => !TAGS.includes(t))) return { ok: false, error: "failed" };
  if (photos.some((p) => p.size > 1_500_000 || !p.type.startsWith("image/"))) return { ok: false, error: "photoTooBig" };

  const supabase = await createClient();
  const { data: unit } = await supabase.from("unit").select("id, code").eq("code", text(form, "unit")).maybeSingle();
  if (!unit) return { ok: false, error: "unknownUnit" };
  const paths: string[] = [];
  for (const [i, photo] of photos.entries()) {
    const path = `${unit.code}/${id}-${i + 1}.jpg`;
    const { error } = await supabase.storage.from("inspections").upload(path, photo, { contentType: photo.type });
    // A replay finds its photo already there: that is the same upload, not a failure.
    if (error && !/exists/i.test(error.message)) return fail("inspect upload", error);
    paths.push(path);
  }
  const { error } = await supabase.from("inspection").insert({
    id,
    unit_id: unit.id,
    grade_after: grade,
    damage_tags: tags,
    photos: paths,
    note: text(form, "note").slice(0, 1000) || null,
    client_time: new Date().toISOString(),
  });
  return !error || error.code === "23505" ? { ok: true } : fail("inspect", error);
}

export async function review(id: string, status: "approved" | "adjusted" | "rejected", grade?: Grade): Promise<Result> {
  if (!UUID.test(id) || (status === "adjusted" && !GRADES.includes(grade!))) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("inspection")
    .update({ review_status: status, grade_reviewed: status === "adjusted" ? grade : null })
    .eq("id", id)
    .select("id");
  if (error) return fail("review", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" }; // RLS hides the row from non-leads
}

/* ---------------------------------------------------------------- events */

export async function createEvent(form: FormData) {
  const locale = localeOf(form.get("locale"));
  const back = `/${locale}/events?error=1`;
  const supabase = await createClient();
  const clientName = text(form, "client");
  const type = text(form, "clientType") as Enums["client_type"];
  if (!clientName || !text(form, "name")) redirect(back);

  let { data: client } = await supabase.from("client").select("id").eq("name", clientName).limit(1).maybeSingle();
  if (!client) {
    const created = await supabase.from("client").insert({ name: clientName, type, phone: text(form, "phone") || null }).select("id").single();
    if (created.error) {
      console.error("createEvent client", created.error);
      redirect(back);
    }
    client = created.data;
  }
  const { data: event, error } = await supabase
    .from("event")
    .insert({
      client_id: client.id,
      name: text(form, "name"),
      kind: text(form, "kind") || "wedding",
      venue: text(form, "venue") || null,
      city: text(form, "city") || null,
      out_date: text(form, "out"),
      event_date: text(form, "date"),
      return_date: text(form, "return"),
      deposit_tnd: Math.max(0, Number(form.get("deposit")) || 0),
      deposit_received_at: form.get("depositReceived") ? new Date().toISOString().slice(0, 10) : null,
    })
    .select("code")
    .single();
  if (error) {
    console.error("createEvent", error);
    redirect(back);
  }
  redirect(`/${locale}/events/${event.code}`);
}

/** Sets a reservation line's quantity; 0 removes the line. */
export async function setLine(eventId: string, itemTypeId: string, quantity: number): Promise<Result> {
  if (!UUID.test(eventId) || !UUID.test(itemTypeId) || !Number.isInteger(quantity) || quantity < 0 || quantity > 5000) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const line = supabase.from("reservation_line");
  const { data: existing } = await line.select("id").eq("event_id", eventId).eq("item_type_id", itemTypeId).maybeSingle();
  const { error } = !existing
    ? quantity
      ? await line.insert({ event_id: eventId, item_type_id: itemTypeId, quantity })
      : { error: null }
    : quantity
      ? await line.update({ quantity }).eq("id", existing.id)
      : await line.delete().eq("id", existing.id);
  return error ? fail("setLine", error) : { ok: true };
}

/** The manager's charge for one damaged or missing unit; null waives it. */
export async function decideDamage(eventId: string, unitId: string, charged: number | null): Promise<Result> {
  if (!UUID.test(eventId) || !UUID.test(unitId) || (charged !== null && !(charged >= 0 && charged < 1e7))) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const staff = await getStaff();
  const row = { charged_tnd: charged, waived: charged === null, decided_by: staff?.id, decided_at: new Date().toISOString() };
  const { data: existing } = await supabase.from("damage_record").select("id").eq("event_id", eventId).eq("unit_id", unitId).maybeSingle();
  const { error } = existing
    ? await supabase.from("damage_record").update(row).eq("id", existing.id)
    : await supabase.from("damage_record").insert({ event_id: eventId, unit_id: unitId, charged_tnd: charged, waived: charged === null });
  return error ? fail("decideDamage", error) : { ok: true };
}

/** Closes the event with the amount kept from the deposit. */
export async function closeEvent(eventId: string, deducted: number): Promise<Result> {
  if (!UUID.test(eventId) || !(deducted >= 0 && deducted < 1e7)) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("event").update({ status: "closed", deposit_deducted_tnd: deducted }).eq("id", eventId).select("id");
  if (error) return fail("closeEvent", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

/* ---------------------------------------------------------------- cutting */

/**
 * Cut from the wizard's plan. Fields: id (client UUID, also the plan's id), parent (code), plan (JSON,
 * see lib/cut.ts), photo (optional JPEG, straightened and compressed on the phone).
 * The database checks the plan and fills in the new codes (cut_unit).
 */
export async function cutWithPlan(form: FormData): Promise<Result & { codes?: string[] }> {
  const id = text(form, "id");
  const raw = String(form.get("plan") ?? "");
  const photo = form.get("photo");
  if (!UUID.test(id) || raw.length > 60_000) return { ok: false, error: "badPlan" };
  let plan: Record<string, unknown>;
  try {
    plan = JSON.parse(raw);
  } catch {
    return { ok: false, error: "badPlan" };
  }
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) return { ok: false, error: "badPlan" };
  if (photo instanceof File && photo.size > 0 && (photo.size > 1_500_000 || !photo.type.startsWith("image/"))) return { ok: false, error: "photoTooBig" };

  const supabase = await createClient();
  const { data: parent } = await supabase.from("unit").select("id, code").eq("code", text(form, "parent")).maybeSingle();
  if (!parent) return { ok: false, error: "unknownUnit" };
  plan.photo = null;
  if (photo instanceof File && photo.size > 0) {
    const path = `${parent.code}/${id}.jpg`;
    const { error } = await supabase.storage.from("cuts").upload(path, photo, { contentType: photo.type });
    // A replay finds its photo already there: that is the same upload, not a failure.
    if (error && !/exists/i.test(error.message)) return fail("cut upload", error);
    plan.photo = path;
  }
  const { data, error } = await supabase.rpc("cut_unit", { p_id: id, p_parent: parent.id, p_children: [], p_plan: plan as Json });
  if (!error) return { ok: true, codes: data };
  if (error.code !== "23505") return fail("cutWithPlan", error);
  // Sent twice (dropped connection): the first one went through; return its codes.
  const { data: done } = await supabase.from("transformation").select("plan").eq("id", id).maybeSingle();
  const rects = ((done?.plan as { rects?: { code?: string }[] } | undefined)?.rects ?? []).flatMap((r) => (r.code ? [r.code] : []));
  return { ok: true, codes: rects };
}

/* ---------------------------------------------------------------- catalogue */

/** Creates `quantity` labelled units of an item type at reception. */
export async function receive(itemTypeId: string, quantity: number, grade: Grade): Promise<Result & { codes?: string[] }> {
  if (!UUID.test(itemTypeId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 200 || !GRADES.includes(grade)) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data: reception } = await supabase.from("location").select("id").eq("code", "LOC-RECEPTION").maybeSingle();
  if (!reception) return { ok: false, error: "unknownSlot" };
  const { data, error } = await supabase
    .from("unit")
    .insert(Array.from({ length: quantity }, () => ({ item_type_id: itemTypeId, location_id: reception.id, grade })))
    .select("code");
  return error ? fail("receive", error) : { ok: true, codes: data.map((u) => u.code).sort() };
}

/* ---------------------------------------------------------------- staff accounts (admin) */

// The secret key bypasses RLS, so every use is behind this admin check.
async function adminClient() {
  const staff = await getStaff();
  if (staff?.role !== "admin") return null;
  return createServiceClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const ROLES: Enums["app_role"][] = ["admin", "manager", "team_lead", "worker", "viewer"];

export async function createUser(form: FormData): Promise<Result> {
  const admin = await adminClient();
  if (!admin) return { ok: false, error: "forbidden" };
  const role = text(form, "role") as Enums["app_role"];
  const password = String(form.get("password") ?? "");
  if (!ROLES.includes(role) || password.length < PASSWORD_MIN || !text(form, "name")) return { ok: false, error: "weakPassword" };
  const { data, error } = await admin.auth.admin.createUser({
    email: text(form, "email"),
    password,
    email_confirm: true,
    user_metadata: { full_name: text(form, "name") },
  });
  if (error) return { ok: false, error: /already/i.test(error.message) ? "emailTaken" : "failed" };
  const language = ["fr", "en", "ar"].includes(text(form, "language")) ? text(form, "language") : "fr";
  const { error: roleError } = await admin.from("app_user").update({ role, language }).eq("id", data.user.id);
  return roleError ? fail("createUser", roleError) : { ok: true };
}

export async function setUser(id: string, role: Enums["app_role"], active: boolean): Promise<Result> {
  const staff = await getStaff();
  if (!UUID.test(id) || !ROLES.includes(role)) return { ok: false, error: "failed" };
  // An admin cannot lock themselves out.
  if (staff?.id === id && (role !== "admin" || !active)) return { ok: false, error: "forbidden" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("app_user").update({ role, active }).eq("id", id).select("id");
  if (error) return fail("setUser", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}
