"use server";

import { redirect } from "next/navigation";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { GRADES, PASSWORD_MIN, RANKS, TAGS, TEST_ITEM_REF, type Grade, type Rank, type Tag } from "@/lib/data";
import { unitByCode } from "@/lib/queries";
import { extractCode, isLocationCode, verdict } from "@/lib/scan";
import type { Database } from "@/lib/supabase/database.types";
import { createClient, getStaff } from "@/lib/supabase/server";
import fr from "@/messages/fr.json";

type ErrorKey = keyof typeof fr.errors;
export type Result = { ok: true } | { ok: false; error: ErrorKey };
type Enums = Database["public"]["Enums"];
type Json = Database["public"]["Tables"]["transformation"]["Row"]["plan"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const locales = ["fr", "ar", "en"];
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

/* ---------------------------------------------------------------- scan pop-up */

/** What a gun-scanned code points at, read with the user's own rights (RLS). */
export async function lookupCode(raw: string) {
  const code = extractCode(raw, "qwerty");
  if (!code) return null;
  const supabase = await createClient();
  if (isLocationCode(code)) {
    const { data } = await supabase.from("location").select("code, name").eq("code", code).maybeSingle();
    return data && { kind: "location" as const, ...data };
  }
  const u = await unitByCode(supabase, code);
  if (!u) return null;
  return {
    kind: "unit" as const,
    code: u.code,
    grade: u.grade,
    provisional: u.grade_provisional,
    name: u.item_type,
    location: u.location?.code ?? null,
    verdict: verdict(u),
  };
}

/* ---------------------------------------------------------------- movements */

// When the scan was made: `age` ms ago for one that waited on the phone (at most 60 days).
const madeAt = (age = 0) => new Date(Date.now() - (age > 0 ? Math.min(age, 60 * 86_400_000) : 0)).toISOString();

// The input that made a scan, stored in movement.device_id (the unit history shows it).
const SCAN_SOURCES = ["camera-qr", "camera-code128", "gun", "typed"] as const;
export type ScanSource = (typeof SCAN_SOURCES)[number];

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
  opts: { slot?: string; event?: string; source?: ScanSource; age?: number } = {},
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
    client_time: madeAt(opts.age),
    device_id: SCAN_SOURCES.find((s) => s === opts.source) ?? null,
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

/** Fields: id (client UUID), unit (code), grade, tags…, note, age (ms since it was made), photos… (JPEG files compressed on the phone). */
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
    client_time: madeAt(Number(form.get("age"))),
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
    const created = await supabase.from("client").insert({ name: clientName, type, rank: RANKS.find((r) => r === text(form, "rank")), phone: text(form, "phone") || null }).select("id").single();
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

export async function setClientRank(clientId: string, rank: Rank): Promise<Result> {
  if (!UUID.test(clientId) || !RANKS.includes(rank)) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("client").update({ rank }).eq("id", clientId).select("id");
  if (error) return fail("setClientRank", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

/** Settings: the lowest grade a rank accepts and whether it may book premium items (admin under RLS). */
export async function setRankRule(rank: Rank, maxGrade: Grade, premium: boolean): Promise<Result> {
  if (!RANKS.includes(rank) || !["A", "B", "C"].includes(maxGrade)) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("rank_rule").update({ max_grade: maxGrade, premium: Boolean(premium) }).eq("rank", rank).select("rank");
  if (error) return fail("setRankRule", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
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

const PREFIX_RE = /^[A-Z]{3}$/;
const TRACKING_MODES: Enums["tracking_mode"][] = ["unit", "material", "roll", "crate"];
const UOMS = ["pc", "m2", "m"] as const;

export type ItemTypeInput = {
  category_id: string;
  name_fr: string;
  name_ar?: string | null;
  name_en?: string | null;
  tracking_mode: Enums["tracking_mode"];
  consumable: boolean;
  premium?: boolean;
  uom: "pc" | "m2" | "m";
  length_mm?: number | null;
  width_mm?: number | null;
  thickness_mm?: number | null;
  replacement_value_tnd: number;
  repair_cost_tnd: number;
  home_location_id?: string | null;
  buffer_days_before: number;
  buffer_days_after: number;
  low_stock_threshold?: number | null;
  public_ref?: string | null;
};

function sanitizeItemType(input: ItemTypeInput) {
  const name_fr = (input.name_fr ?? "").trim().slice(0, 160);
  if (!name_fr || !TRACKING_MODES.includes(input.tracking_mode) || !UOMS.includes(input.uom)) return null;
  const optPosInt = (v: number | null | undefined) => {
    if (v === null || v === undefined || Number.isNaN(v)) return null;
    const n = Math.round(v);
    return n > 0 && n <= 100_000 ? n : undefined;
  };
  const nonNeg = (v: number | null | undefined, fallback: number | null) => {
    if (v === null || v === undefined || Number.isNaN(v)) return fallback;
    return Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v * 1000) / 1000 : undefined;
  };
  const length_mm = optPosInt(input.length_mm);
  const width_mm = optPosInt(input.width_mm);
  const thickness_mm = optPosInt(input.thickness_mm);
  const replacement_value_tnd = nonNeg(input.replacement_value_tnd, 0);
  const repair_cost_tnd = nonNeg(input.repair_cost_tnd, 0);
  const low_stock_threshold = nonNeg(input.low_stock_threshold, null);
  const buffer_days_before = Math.round(input.buffer_days_before ?? 0);
  const buffer_days_after = Math.round(input.buffer_days_after ?? 0);
  if (
    length_mm === undefined ||
    width_mm === undefined ||
    thickness_mm === undefined ||
    replacement_value_tnd === undefined ||
    replacement_value_tnd === null ||
    repair_cost_tnd === undefined ||
    repair_cost_tnd === null ||
    low_stock_threshold === undefined ||
    !Number.isFinite(buffer_days_before) ||
    !Number.isFinite(buffer_days_after) ||
    buffer_days_before < 0 ||
    buffer_days_before > 30 ||
    buffer_days_after < 0 ||
    buffer_days_after > 30
  ) {
    return null;
  }
  const home = input.home_location_id && UUID.test(input.home_location_id) ? input.home_location_id : null;
  const pubRef = (input.public_ref ?? "").trim().slice(0, 120) || null;
  return {
    name_fr,
    name_ar: (input.name_ar ?? "").trim().slice(0, 160) || null,
    name_en: (input.name_en ?? "").trim().slice(0, 160) || null,
    tracking_mode: input.tracking_mode,
    consumable: Boolean(input.consumable) || input.tracking_mode === "roll",
    premium: Boolean(input.premium),
    uom: input.uom,
    length_mm,
    width_mm,
    thickness_mm,
    replacement_value_tnd,
    repair_cost_tnd,
    home_location_id: home,
    buffer_days_before,
    buffer_days_after,
    low_stock_threshold,
    public_ref: pubRef,
  };
}

/** Creates a catalogue item type (manager/admin under RLS), optionally receiving initial physical units. */
export async function createItemType(
  input: ItemTypeInput,
  initialReceive?: { quantity: number; grade: Grade },
): Promise<Result & { id?: string; codes?: string[]; receiveError?: ErrorKey }> {
  if (!UUID.test(input.category_id)) return { ok: false, error: "failed" };
  const clean = sanitizeItemType(input);
  if (!clean) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("item_type")
    .insert({ category_id: input.category_id, ...clean })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, error: "duplicateRef" };
    return fail("createItemType", error);
  }
  if (initialReceive && initialReceive.quantity > 0) {
    const rec = await receive(data.id, initialReceive.quantity, initialReceive.grade);
    if (!rec.ok) return { ok: true, id: data.id, receiveError: rec.error };
    return { ok: true, id: data.id, codes: rec.codes };
  }
  return { ok: true, id: data.id };
}

/** Updates an existing catalogue item type (manager/admin under RLS; preserves category code prefix). */
export async function updateItemType(id: string, input: Omit<ItemTypeInput, "category_id">): Promise<Result> {
  if (!UUID.test(id)) return { ok: false, error: "failed" };
  const clean = sanitizeItemType({ ...input, category_id: id });
  if (!clean) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("item_type").update(clean).eq("id", id).select("id");
  if (error) {
    if (error.code === "23505") return { ok: false, error: "duplicateRef" };
    return fail("updateItemType", error);
  }
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

/** Creates a new inventory category with a unique 3-letter code prefix (manager/admin under RLS). */
export async function createCategory(input: {
  code_prefix: string;
  name_fr: string;
  name_ar?: string | null;
  name_en?: string | null;
  cut_margin_mm?: number;
  kerf_mm?: number;
}): Promise<Result & { id?: string }> {
  const prefix = (input.code_prefix ?? "").trim().toUpperCase();
  const name_fr = (input.name_fr ?? "").trim().slice(0, 120);
  if (!PREFIX_RE.test(prefix) || !name_fr) return { ok: false, error: "invalidFields" };
  const margin = Math.round(input.cut_margin_mm ?? 10);
  const kerf = Math.round((input.kerf_mm ?? 0) * 10) / 10;
  if (!Number.isFinite(margin) || !Number.isFinite(kerf) || margin < 0 || margin > 200 || kerf < 0 || kerf > 10) return { ok: false, error: "invalidFields" };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("item_category")
    .insert({
      code_prefix: prefix,
      name_fr,
      name_ar: (input.name_ar ?? "").trim().slice(0, 120) || null,
      name_en: (input.name_en ?? "").trim().slice(0, 120) || null,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { ok: false, error: "duplicatePrefix" };
    return fail("createCategory", error);
  }
  if (margin !== 10 || kerf !== 0) {
    const { error: updErr } = await supabase.from("item_category").update({ cut_margin_mm: margin, kerf_mm: kerf }).eq("id", data.id);
    if (updErr) return fail("createCategory margin/kerf", updErr);
  }
  return { ok: true, id: data.id };
}

/** Updates category names and material cutting defaults without altering code_prefix (code integrity). */
export async function updateCategory(
  id: string,
  input: { name_fr: string; name_ar?: string | null; name_en?: string | null; cut_margin_mm: number; kerf_mm: number },
): Promise<Result> {
  const name_fr = (input.name_fr ?? "").trim().slice(0, 120);
  const margin = Math.round(input.cut_margin_mm);
  const kerf = Math.round(input.kerf_mm * 10) / 10;
  if (!UUID.test(id) || !name_fr || !Number.isFinite(margin) || !Number.isFinite(kerf) || margin < 0 || margin > 200 || kerf < 0 || kerf > 10) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("item_category")
    .update({
      name_fr,
      name_ar: (input.name_ar ?? "").trim().slice(0, 120) || null,
      name_en: (input.name_en ?? "").trim().slice(0, 120) || null,
      cut_margin_mm: margin,
      kerf_mm: kerf,
    })
    .eq("id", id)
    .select("id");
  if (error) return fail("updateCategory", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

/** Batch imports validated CSV item types (up to 500 rows per batch, enforced under RLS can_manage()). */
export async function importItemTypes(
  rows: (Omit<ItemTypeInput, "category_id" | "home_location_id"> & { category_prefix: string })[],
): Promise<Result & { imported?: number }> {
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { data: cats, error: catErr } = await supabase.from("item_category").select("id, code_prefix");
  if (catErr) return fail("importItemTypes cats", catErr);
  const byPrefix = new Map((cats ?? []).map((c) => [c.code_prefix.toUpperCase(), c.id]));

  const payload = [];
  for (const r of rows) {
    const category_id = byPrefix.get((r.category_prefix ?? "").toUpperCase());
    if (!category_id) return { ok: false, error: "invalidFields" };
    const clean = sanitizeItemType({ ...r, category_id, home_location_id: null });
    if (!clean) return { ok: false, error: "invalidFields" };
    payload.push({ category_id, ...clean });
  }
  const { data, error } = await supabase.from("item_type").insert(payload).select("id");
  if (error) {
    if (error.code === "23505") return { ok: false, error: "duplicateRef" };
    return fail("importItemTypes", error);
  }
  return { ok: true, imported: data.length };
}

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

/** Settings › scan test run: one fresh unit of the test item type (created on first use). */
export async function createTestUnit(): Promise<Result & { codes?: string[] }> {
  const supabase = await createClient();
  const { data: type } = await supabase.from("item_type").select("id").eq("public_ref", TEST_ITEM_REF).maybeSingle();
  if (type) return receive(type.id, 1, "A");
  const { data: category } = await supabase.from("item_category").select("id").order("code_prefix").limit(1).maybeSingle();
  if (!category) return { ok: false, error: "failed" };
  const made = await createItemType(
    {
      category_id: category.id,
      name_fr: "TEST · Unité de test scan (QR + code-barres)",
      name_ar: "اختبار · وحدة اختبار المسح",
      tracking_mode: "unit",
      consumable: false,
      uom: "pc",
      replacement_value_tnd: 0,
      repair_cost_tnd: 0,
      buffer_days_before: 0,
      buffer_days_after: 0,
      public_ref: TEST_ITEM_REF,
    },
    { quantity: 1, grade: "A" },
  );
  return made.ok && made.codes ? { ok: true, codes: made.codes } : { ok: false, error: made.ok ? (made.receiveError ?? "failed") : made.error };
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

/* ---------------------------------------------------------------- exceptions, missing units, write-offs (team lead) */

const uuid = (form: FormData, key: string) => (UUID.test(text(form, key)) ? text(form, key) : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** An empty field is null; anything else must be a number in range, or the form is refused (undefined). */
const numberIn = (form: FormData, key: string, min: number, max: number) => {
  const raw = text(form, key).replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};

export async function resolveException(form: FormData): Promise<Result> {
  const id = uuid(form, "exception");
  const staff = await getStaff();
  if (!id || !staff) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("scan_exception").update({ resolved_at: new Date().toISOString(), resolved_by: staff.id }).eq("id", id).select("id");
  if (error) return fail("resolveException", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

/** Declares a unit missing, or takes it out of the stock for good. Fields: id, unit (code), to (missing | write_off), note. */
export async function removeUnit(form: FormData): Promise<Result> {
  const id = uuid(form, "id");
  const missing = text(form, "to") === "missing";
  if (!id || (!missing && text(form, "to") !== "write_off")) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const code = text(form, "unit").toUpperCase();
  const [{ data: unit }, { data: to }, staff] = await Promise.all([
    supabase.from("unit").select("id").eq("code", code).maybeSingle(),
    supabase.from("location").select("id").eq("code", missing ? "LOC-MISSING" : "LOC-WRITTENOFF").single(),
    getStaff(),
  ]);
  if (!unit) return { ok: false, error: "unknownUnit" };
  const { error } = await supabase
    .from("movement")
    .insert({ id, unit_id: unit.id, kind: missing ? "count_adjust" : "write_off", to_location_id: to!.id, note: text(form, "note").slice(0, 500) || null });
  if (error && error.code !== "23505") return fail("removeUnit", error);
  // "Not found in its slot" is settled by either answer.
  const { error: open } = await supabase
    .from("scan_exception")
    .update({ resolved_at: new Date().toISOString(), resolved_by: staff!.id })
    .eq("unit_code", code)
    .eq("reason", "countMissing")
    .is("resolved_at", null);
  return open ? fail("removeUnit exceptions", open) : { ok: true };
}

/* ---------------------------------------------------------------- repairs and cleaning (team lead) */

export async function addProvider(form: FormData): Promise<Result> {
  const name = text(form, "name").slice(0, 120);
  const service = ["repair", "cleaning", "both"].find((s) => s === text(form, "service"));
  if (!name || !service) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  // The database gives the provider its own location; the placeholder id is replaced there.
  const { error } = await supabase
    .from("provider")
    .insert({ name, service, phone: text(form, "phone").slice(0, 40) || null, address: text(form, "address").slice(0, 200) || null } as Database["public"]["Tables"]["provider"]["Insert"]);
  return error ? fail("addProvider", error) : { ok: true };
}

/** Fields: id, kind, provider (empty: our workshop), unit… (codes), more (codes typed or scanned), expected, estimate, reason. */
export async function openServiceOrder(form: FormData): Promise<Result> {
  const id = uuid(form, "id");
  const kind = ["repair", "cleaning"].find((k) => k === text(form, "kind"));
  const estimate = numberIn(form, "estimate", 0, 1e7);
  const expected = text(form, "expected");
  const typed = text(form, "more").split(/[\s,;]+/).filter(Boolean).map((x) => extractCode(x, "qwerty") ?? x);
  const units = [...new Set([...form.getAll("unit").map(String), ...typed])];
  if (!id || !kind || estimate === undefined || (expected && !DATE.test(expected)) || !units.length || units.length > 200) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_service_order", {
    p_id: id,
    p_kind: kind,
    p_units: units,
    // The generated types do not know these arguments accept null.
    p_provider: uuid(form, "provider") as string,
    p_expected: (expected || null) as string,
    p_estimate: estimate as number,
    p_reason: (text(form, "reason").slice(0, 500) || null) as string,
  });
  return !error || error.code === "23505" ? { ok: true } : fail("openServiceOrder", error);
}

export async function returnServiceUnit(form: FormData): Promise<Result> {
  const order = uuid(form, "order");
  const unit = uuid(form, "unit");
  const grade = GRADES.find((g) => g === text(form, "grade"));
  if (!order || !unit || !grade) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("return_service_unit", { p_order: order, p_unit: unit, p_grade: grade });
  return error ? fail("returnServiceUnit", error) : { ok: true };
}

export async function setServiceCost(form: FormData): Promise<Result> {
  const order = uuid(form, "order");
  const cost = numberIn(form, "cost", 0, 1e7);
  if (!order || cost === undefined) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("service_order").update({ actual_cost_tnd: cost }).eq("id", order).select("id");
  if (error) return fail("setServiceCost", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

/* ---------------------------------------------------------------- kits (manager) */

export async function addKit(form: FormData): Promise<Result> {
  const name_fr = text(form, "name_fr").slice(0, 160);
  if (!name_fr) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { error } = await supabase.from("kit").insert({ name_fr, name_ar: text(form, "name_ar").slice(0, 160) || null });
  return error ? fail("addKit", error) : { ok: true };
}

/** Sets the quantity of one item type in a kit; 0 removes it. */
export async function setKitLine(form: FormData): Promise<Result> {
  const kit_id = uuid(form, "kit");
  const item_type_id = uuid(form, "item");
  const quantity = numberIn(form, "quantity", 0, 5000);
  if (!kit_id || !item_type_id || quantity == null || !Number.isInteger(quantity)) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const line = supabase.from("kit_line");
  const { data: existing } = await line.select("id").eq("kit_id", kit_id).eq("item_type_id", item_type_id).maybeSingle();
  if (!existing && !quantity) return { ok: true };
  const { error } = !existing
    ? await line.insert({ kit_id, item_type_id, quantity })
    : quantity
      ? await line.update({ quantity }).eq("id", existing.id)
      : await line.delete().eq("id", existing.id);
  return error ? fail("setKitLine", error) : { ok: true };
}

export async function archiveKit(form: FormData): Promise<Result> {
  const id = uuid(form, "kit");
  if (!id) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("kit").update({ archived: true }).eq("id", id).select("id");
  if (error) return fail("archiveKit", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

export async function reserveKit(form: FormData): Promise<Result> {
  const event = uuid(form, "event");
  const kit = uuid(form, "kit");
  const times = numberIn(form, "times", 1, 1000);
  if (!event || !kit || !times || !Number.isInteger(times)) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reserve_kit", { p_event: event, p_kit: kit, p_times: times });
  return error ? fail("reserveKit", error) : { ok: true };
}

/* ---------------------------------------------------------------- locations (manager) */

export async function addRack(form: FormData): Promise<Result> {
  const zone = uuid(form, "zone");
  const [levels, slots, capacity] = [numberIn(form, "levels", 1, 10), numberIn(form, "slots", 1, 20), numberIn(form, "capacity", 1, 10_000)];
  if (!zone || ![levels, slots, capacity].every(Number.isInteger)) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("add_rack", { p_zone: zone, p_levels: levels!, p_slots: slots!, p_capacity: capacity! });
  return error ? fail("addRack", error) : { ok: true };
}

export async function setCapacity(form: FormData): Promise<Result> {
  const id = uuid(form, "location");
  const capacity = numberIn(form, "capacity", 1, 10_000);
  if (!id || !Number.isInteger(capacity)) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("location").update({ capacity }).eq("id", id).select("id");
  if (error) return fail("setCapacity", error);
  return data.length ? { ok: true } : { ok: false, error: "forbidden" };
}

/* ---------------------------------------------------------------- counts and consumables (worker) */

export type CountResult = { expected: number; missing: string[]; moved: string[]; refused: { code: string; reason: ErrorKey }[] };

export async function countSlot(id: string, slot: string, codes: string[]): Promise<Result & { count?: CountResult }> {
  if (!UUID.test(id) || !Array.isArray(codes) || codes.length > 500) return { ok: false, error: "failed" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("count_slot", { p_id: id, p_slot: slot, p_codes: codes.map(String) });
  return error ? fail("countSlot", error) : { ok: true, count: data as unknown as CountResult };
}

/** Metres taken from a roll, for an event or for the warehouse. Fields: id, unit (code), metres, event (code, may be empty). */
export async function consume(form: FormData): Promise<Result> {
  const id = uuid(form, "id");
  const metres = numberIn(form, "metres", 0.01, 100_000);
  if (!id || !metres) return { ok: false, error: "invalidFields" };
  const supabase = await createClient();
  const [{ data: unit }, { data: event }] = await Promise.all([
    supabase.from("unit").select("id").eq("code", text(form, "unit")).maybeSingle(),
    supabase.from("event").select("id").eq("code", text(form, "event")).maybeSingle(),
  ]);
  if (!unit) return { ok: false, error: "unknownUnit" };
  if (text(form, "event") && !event) return { ok: false, error: "eventClosed" };
  const { error } = await supabase.from("movement").insert({ id, unit_id: unit.id, kind: "consume", quantity: metres, event_id: event?.id ?? null });
  return !error || error.code === "23505" ? { ok: true } : fail("consume", error);
}
