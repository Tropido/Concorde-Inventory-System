"use server";

import { redirect } from "next/navigation";
import { GRADES, RANKS, TEST_ITEM_REF, type Grade, type Rank } from "@/lib/data";
import { extractCode, isLocationCode, verdict } from "@/lib/scan";
import * as catalog from "@/lib/server/catalog";
import { closeSession, ctx, openSession } from "@/lib/server/context";
import * as counts from "@/lib/server/counts";
import { codesOfCut, cutUnit } from "@/lib/server/cuts";
import { Refusal, type Ctx, type ErrorKey } from "@/lib/server/db";
import * as events from "@/lib/server/events";
import { addFile } from "@/lib/server/files";
import * as inspections from "@/lib/server/inspections";
import * as locations from "@/lib/server/locations";
import * as movements from "@/lib/server/movements";
import { placeByCode, unitByCode } from "@/lib/server/queries";
import * as receiving from "@/lib/server/receive";
import { UUID, answer, sendInspection, sendMove, text, uuidOf, type MoveKind, type MoveOptions, type Result } from "@/lib/server/scans";
import type { Row } from "@/lib/server/schema";
import * as service from "@/lib/server/service";
import { toUnits } from "@/lib/server/units";
import * as users from "@/lib/server/users";

// What the browser can call. Each action checks its fields and hands them to lib/server, where every
// function checks the role of the signed-in person before anything else.

export type { Result, ScanSource } from "@/lib/server/scans";
export type { CountResult } from "@/lib/server/counts";

const locales = ["fr", "ar", "en"];
const localeOf = (v: FormDataEntryValue | null) => (locales.includes(String(v)) ? String(v) : "fr");
// Same-site paths only, so ?next= cannot send people elsewhere.
const safeNext = (v: FormDataEntryValue | null, locale: string) => {
  const s = String(v ?? "");
  return s.startsWith(`/${locale}/`) && !s.startsWith("//") ? s : null;
};

/** One action by the signed-in person, answered for the screen. */
const act = <T extends object>(where: string, work: (c: Ctx) => Promise<T | void>) => answer(where, async () => work(await ctx()));

/* ---------------------------------------------------------------- session */

export async function signIn(form: FormData) {
  const locale = localeOf(form.get("locale"));
  const next = safeNext(form.get("next"), locale);
  const staff = await openSession(text(form, "email"), String(form.get("password") ?? ""));
  if (typeof staff === "string") redirect(`/${locale}/login?error=${staff}${next ? `&next=${encodeURIComponent(next)}` : ""}`);
  redirect(next ?? `/${locale}/${staff.role === "worker" ? "w" : "dashboard"}`);
}

export async function signOut(form: FormData) {
  await closeSession();
  redirect(`/${localeOf(form.get("locale"))}/login`);
}

/* ---------------------------------------------------------------- scan pop-up */

/** What a gun-scanned code points at. */
export async function lookupCode(raw: string) {
  const code = extractCode(String(raw), "qwerty");
  const c = await ctx();
  if (!code || !c.me) return null;
  if (isLocationCode(code)) {
    const place = await placeByCode(c, code);
    return place && { kind: "location" as const, ...place };
  }
  const u = await unitByCode(c, code);
  if (!u) return null;
  return {
    kind: "unit" as const,
    code: u.code,
    grade: u.grade,
    provisional: u.grade_provisional,
    name: u.item_type,
    location: u.location.code,
    verdict: verdict(u),
  };
}

/* ---------------------------------------------------------------- movements */

/**
 * Records one scan. `id` is the phone's UUID for the action, so a retry after a dropped
 * connection is recognised as the same move instead of a second one.
 */
export async function move(id: string, unitCode: string, kind: MoveKind, opts: MoveOptions = {}): Promise<Result> {
  return act("move", (c) => sendMove(c, id, unitCode, kind, opts));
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

/** Fields: see sendInspection. */
export async function inspect(form: FormData): Promise<Result> {
  return act("inspect", (c) => sendInspection(c, form));
}

export async function review(id: string, status: "approved" | "adjusted" | "rejected", grade?: Grade): Promise<Result> {
  return act("review", async (c) => {
    if (!["approved", "adjusted", "rejected"].includes(status) || (status === "adjusted" && !GRADES.includes(grade!))) throw new Refusal("failed");
    await inspections.review(c, uuidOf(id), status, status === "adjusted" ? grade : undefined);
  });
}

/* ---------------------------------------------------------------- events */

export async function createEvent(form: FormData) {
  const locale = localeOf(form.get("locale"));
  const made = await act("createEvent", async (c) => {
    const client = text(form, "client");
    if (!client || !text(form, "name")) throw new Refusal("invalidFields");
    const code = await events.createEvent(c, {
      client: { name: client, type: text(form, "clientType") as Row["client"]["type"], rank: RANKS.find((r) => r === text(form, "rank")), phone: text(form, "phone") || null },
      name: text(form, "name"),
      kind: (text(form, "kind") || "wedding") as Row["event"]["kind"],
      venue: text(form, "venue") || null,
      city: text(form, "city") || null,
      out_date: text(form, "out"),
      event_date: text(form, "date"),
      return_date: text(form, "return"),
      deposit_millimes: toUnits(Math.max(0, Number(form.get("deposit")) || 0), 3),
      deposit_received_at: form.get("depositReceived") ? new Date().toISOString().slice(0, 10) : null,
    });
    return { code };
  });
  redirect(`/${locale}/events${made.ok ? `/${made.code}` : "?error=1"}`);
}

/** Sets a reservation line's quantity; 0 removes the line. */
export async function setLine(eventId: string, itemTypeId: string, quantity: number): Promise<Result> {
  return act("setLine", async (c) => {
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 5000) throw new Refusal("failed");
    await events.setLine(c, uuidOf(eventId), uuidOf(itemTypeId), quantity);
  });
}

export async function setClientRank(clientId: string, rank: Rank): Promise<Result> {
  return act("setClientRank", async (c) => {
    if (!RANKS.includes(rank)) throw new Refusal("failed");
    await events.setClientRank(c, uuidOf(clientId), rank);
  });
}

/** Settings: the lowest grade a rank accepts and whether it may book premium items (admin). */
export async function setRankRule(rank: Rank, maxGrade: Grade, premium: boolean): Promise<Result> {
  return act("setRankRule", async (c) => {
    if (!RANKS.includes(rank) || !["A", "B", "C"].includes(maxGrade)) throw new Refusal("failed");
    await events.setRankRule(c, rank, maxGrade as "A" | "B" | "C", Boolean(premium));
  });
}

/** The manager's charge for one damaged or missing unit; null waives it. */
export async function decideDamage(eventId: string, unitId: string, charged: number | null): Promise<Result> {
  return act("decideDamage", async (c) => {
    if (charged !== null && !(charged >= 0 && charged < 1e7)) throw new Refusal("failed");
    await events.decideDamage(c, uuidOf(eventId), uuidOf(unitId), charged === null ? null : toUnits(charged, 3));
  });
}

/** Closes the event with the amount kept from the deposit. */
export async function closeEvent(eventId: string, deducted: number): Promise<Result> {
  return act("closeEvent", async (c) => {
    if (!(deducted >= 0 && deducted < 1e7)) throw new Refusal("failed");
    await events.closeEvent(c, uuidOf(eventId), toUnits(deducted, 3));
  });
}

/* ---------------------------------------------------------------- cutting */

/**
 * Cut from the wizard's plan. Fields: id (client UUID, also the plan's id), parent (code), plan (JSON,
 * see lib/cut.ts), photo (optional JPEG, straightened and compressed on the phone).
 * cutUnit checks the plan and fills in the new codes.
 */
export async function cutWithPlan(form: FormData): Promise<Result & { codes?: string[] }> {
  return act("cutWithPlan", async (c) => {
    const id = uuidOf(text(form, "id"), "badPlan");
    const raw = String(form.get("plan") ?? "");
    const photo = form.get("photo");
    if (raw.length > 60_000) throw new Refusal("badPlan");
    let plan: Record<string, unknown>;
    try {
      plan = JSON.parse(raw);
    } catch {
      throw new Refusal("badPlan");
    }
    if (!plan || typeof plan !== "object" || Array.isArray(plan)) throw new Refusal("badPlan");
    const parent = await unitByCode(c, text(form, "parent"));
    if (!parent) throw new Refusal("unknownUnit");
    plan.photo = photo instanceof File && photo.size > 0 ? await addFile(c, "cuts", `${parent.code}/${id}.jpg`, photo) : null;
    try {
      return { codes: await cutUnit(c, id, parent.code, plan) };
    } catch (err) {
      // Sent twice (dropped connection): the first one went through; return its codes.
      if (err instanceof Refusal && err.hint === "duplicate") return { codes: await codesOfCut(c, id) };
      throw err;
    }
  });
}

/* ---------------------------------------------------------------- catalogue */

const PREFIX_RE = /^[A-Z]{3}$/;
type TrackingMode = Row["item_type"]["tracking_mode"];
const TRACKING_MODES: TrackingMode[] = ["unit", "material", "roll", "crate"];
const UOMS = ["pc", "m2", "m"] as const;

export type ItemTypeInput = {
  category_id: string;
  name_fr: string;
  name_ar?: string | null;
  name_en?: string | null;
  tracking_mode: TrackingMode;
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
const optional = (v: string | null | undefined, max: number) => (v ?? "").trim().slice(0, max) || null;

/** The fields of an item type ready to store, or a refusal. */
function cleanItemType(input: Omit<ItemTypeInput, "category_id">): catalog.ItemTypeFields {
  const refuse = (): never => {
    throw new Refusal("invalidFields");
  };
  const name_fr = (input.name_fr ?? "").trim().slice(0, 160);
  if (!name_fr || !TRACKING_MODES.includes(input.tracking_mode) || !UOMS.includes(input.uom)) refuse();
  const missing = (v: number | null | undefined): v is null | undefined => v === null || v === undefined || Number.isNaN(v);
  const size = (v: number | null | undefined) => {
    if (missing(v)) return null;
    const n = Math.round(v);
    return n > 0 && n <= 100_000 ? n : refuse();
  };
  const amount = (v: number | null | undefined) => (missing(v) ? null : v >= 0 && v < 1e9 ? toUnits(v, 3) : refuse());
  const days = (v: number | undefined) => {
    const n = Math.round(v ?? 0);
    return n >= 0 && n <= 30 ? n : refuse();
  };
  return {
    name_fr,
    name_ar: optional(input.name_ar, 160),
    name_en: optional(input.name_en, 160),
    tracking_mode: input.tracking_mode,
    consumable: Boolean(input.consumable) || input.tracking_mode === "roll",
    premium: Boolean(input.premium),
    uom: input.uom,
    length_mm: size(input.length_mm),
    width_mm: size(input.width_mm),
    thickness_mm: size(input.thickness_mm),
    replacement_value_millimes: amount(input.replacement_value_tnd) ?? 0,
    repair_cost_millimes: amount(input.repair_cost_tnd) ?? 0,
    home_location_id: input.home_location_id && UUID.test(input.home_location_id) ? input.home_location_id.toLowerCase() : null,
    buffer_days_before: days(input.buffer_days_before),
    buffer_days_after: days(input.buffer_days_after),
    low_stock_threshold_milli: amount(input.low_stock_threshold),
    public_ref: optional(input.public_ref, 120),
  };
}

/** Creates a catalogue item type (manager), optionally receiving initial physical units. */
export async function createItemType(
  input: ItemTypeInput,
  initialReceive?: { quantity: number; grade: Grade },
): Promise<Result & { id?: string; codes?: string[]; receiveError?: ErrorKey }> {
  return act("createItemType", async (c): Promise<{ id: string; codes?: string[]; receiveError?: ErrorKey }> => {
    const [id] = await catalog.createItemTypes(c, [{ category_id: uuidOf(input.category_id), ...cleanItemType(input) }]);
    if (!initialReceive || !(initialReceive.quantity > 0)) return { id };
    const rec = await receive(id, initialReceive.quantity, initialReceive.grade);
    return rec.ok ? { id, codes: rec.codes } : { id, receiveError: rec.error };
  });
}

/** Updates an item type (manager); its category, and with it the code prefix, stays. */
export async function updateItemType(id: string, input: Omit<ItemTypeInput, "category_id">): Promise<Result> {
  return act("updateItemType", (c) => catalog.updateItemType(c, uuidOf(id), cleanItemType(input)));
}

type CategoryInput = { name_fr: string; name_ar?: string | null; name_en?: string | null; cut_margin_mm?: number; kerf_mm?: number };
function cleanCategory(input: CategoryInput) {
  const name_fr = (input.name_fr ?? "").trim().slice(0, 120);
  const margin = Math.round(input.cut_margin_mm ?? 10);
  const kerf = toUnits(Number(input.kerf_mm ?? 0), 1);
  if (!name_fr || !(margin >= 0 && margin <= 200) || !(kerf >= 0 && kerf <= 100)) throw new Refusal("invalidFields");
  return { name_fr, name_ar: optional(input.name_ar, 120), name_en: optional(input.name_en, 120), cut_margin_mm: margin, kerf_tenth_mm: kerf };
}

/** Creates a category with a unique 3-letter code prefix (manager). */
export async function createCategory(input: CategoryInput & { code_prefix: string }): Promise<Result & { id?: string }> {
  return act("createCategory", async (c) => {
    const prefix = (input.code_prefix ?? "").trim().toUpperCase();
    if (!PREFIX_RE.test(prefix)) throw new Refusal("invalidFields");
    return { id: await catalog.createCategory(c, prefix, cleanCategory(input)) };
  });
}

/** Updates category names and cutting defaults; the code prefix stays (code integrity). */
export async function updateCategory(id: string, input: CategoryInput & { cut_margin_mm: number; kerf_mm: number }): Promise<Result> {
  return act("updateCategory", (c) => catalog.updateCategory(c, uuidOf(id, "invalidFields"), cleanCategory(input)));
}

/** Imports checked CSV item types, all or none (manager, up to 500 rows). */
export async function importItemTypes(
  rows: (Omit<ItemTypeInput, "category_id" | "home_location_id"> & { category_prefix: string })[],
): Promise<Result & { imported?: number }> {
  return act("importItemTypes", async (c) => {
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > 500) throw new Refusal("invalidFields");
    const byPrefix = new Map((await catalog.categoryIds(c)).map((k) => [k.code_prefix, k.id]));
    const list = rows.map((r) => {
      const category_id = byPrefix.get((r.category_prefix ?? "").toUpperCase());
      if (!category_id) throw new Refusal("invalidFields");
      return { category_id, ...cleanItemType({ ...r, home_location_id: null }) };
    });
    return { imported: (await catalog.createItemTypes(c, list)).length };
  });
}

/** Creates `quantity` labelled units of an item type at reception. */
export async function receive(itemTypeId: string, quantity: number, grade: Grade): Promise<Result & { codes?: string[] }> {
  return act("receive", async (c) => {
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200 || !GRADES.includes(grade)) throw new Refusal("failed");
    return { codes: await receiving.receive(c, uuidOf(itemTypeId), quantity, grade) };
  });
}

/** Settings › scan test run: one fresh unit of the test item type (created on first use). */
export async function createTestUnit(): Promise<Result & { codes?: string[] }> {
  return act("createTestUnit", async (c) => {
    let id = await catalog.testItemType(c);
    if (!id) {
      const [category] = await catalog.categoryIds(c);
      if (!category) throw new Refusal("failed");
      [id] = await catalog.createItemTypes(c, [
        {
          category_id: category.id,
          ...cleanItemType({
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
          }),
        },
      ]);
    }
    return { codes: await receiving.receive(c, id, 1, "A") };
  });
}

/* ---------------------------------------------------------------- staff accounts (admin) */

type Role = Row["app_user"]["role"];

export async function createUser(form: FormData): Promise<Result> {
  return act("createUser", (c) =>
    users.createUser(c, {
      email: text(form, "email"),
      password: String(form.get("password") ?? ""),
      name: text(form, "name"),
      role: text(form, "role") as Role,
      language: localeOf(form.get("language")) as Row["app_user"]["language"],
    }),
  );
}

export async function setUser(id: string, role: Role, active: boolean): Promise<Result> {
  return act("setUser", (c) => users.setUser(c, uuidOf(id), role, Boolean(active)));
}

/* ---------------------------------------------------------------- exceptions, missing units, write-offs (team lead) */

const uuid = (form: FormData, key: string, hint: ErrorKey = "failed") => uuidOf(text(form, key), hint);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** An empty field is null; anything else must be a number in range, or the form is refused. */
const numberIn = (form: FormData, key: string, min: number, max: number) => {
  const raw = text(form, key).replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  if (!(Number.isFinite(n) && n >= min && n <= max)) throw new Refusal("invalidFields");
  return n;
};
/** A whole number that must be there. */
const wholeIn = (form: FormData, key: string, min: number, max: number) => {
  const n = numberIn(form, key, min, max);
  if (n === null || !Number.isInteger(n)) throw new Refusal("invalidFields");
  return n;
};

export async function resolveException(form: FormData): Promise<Result> {
  return act("resolveException", (c) => counts.resolveException(c, uuid(form, "exception")));
}

/** Declares a unit missing, or takes it out of the stock for good. Fields: id, unit (code), to (missing | write_off), note. */
export async function removeUnit(form: FormData): Promise<Result> {
  return act("removeUnit", async (c) => {
    const missing = text(form, "to") === "missing";
    if (!missing && text(form, "to") !== "write_off") throw new Refusal("failed");
    await movements.move(c, {
      id: uuid(form, "id"),
      unit: text(form, "unit").toUpperCase(),
      kind: missing ? "count_adjust" : "write_off",
      to: missing ? "LOC-MISSING" : "LOC-WRITTENOFF",
      note: text(form, "note").slice(0, 500) || null,
    });
  });
}

/* ---------------------------------------------------------------- repairs and cleaning (team lead) */

export async function addProvider(form: FormData): Promise<Result> {
  return act("addProvider", async (c) => {
    const name = text(form, "name").slice(0, 120);
    const kind = (["repair", "cleaning", "both"] as const).find((s) => s === text(form, "service"));
    if (!name || !kind) throw new Refusal("invalidFields");
    await service.addProvider(c, { name, service: kind, phone: text(form, "phone").slice(0, 40) || null, address: text(form, "address").slice(0, 200) || null });
  });
}

/** Fields: id, kind, provider (empty: our workshop), unit… (codes), more (codes typed or scanned), expected, estimate, reason. */
export async function openServiceOrder(form: FormData): Promise<Result> {
  return act("openServiceOrder", async (c) => {
    const kind = (["repair", "cleaning"] as const).find((k) => k === text(form, "kind"));
    const estimate = numberIn(form, "estimate", 0, 1e7);
    const expected = text(form, "expected");
    const typed = text(form, "more").split(/[\s,;]+/).filter(Boolean).map((x) => extractCode(x, "qwerty") ?? x);
    const units = [...new Set([...form.getAll("unit").map(String), ...typed])];
    if (!kind || (expected && !DATE.test(expected)) || !units.length || units.length > 200) throw new Refusal("invalidFields");
    await service.openServiceOrder(c, {
      id: uuid(form, "id", "invalidFields"),
      kind,
      units,
      provider_id: UUID.test(text(form, "provider")) ? uuid(form, "provider") : null,
      expected_return: expected || null,
      estimated_cost_millimes: estimate === null ? null : toUnits(estimate, 3),
      reason: text(form, "reason").slice(0, 500) || null,
    });
  });
}

export async function returnServiceUnit(form: FormData): Promise<Result> {
  return act("returnServiceUnit", async (c) => {
    const grade = GRADES.find((g) => g === text(form, "grade"));
    if (!grade) throw new Refusal("failed");
    await service.returnServiceUnit(c, uuid(form, "order"), uuid(form, "unit"), grade);
  });
}

export async function setServiceCost(form: FormData): Promise<Result> {
  return act("setServiceCost", async (c) => {
    const cost = numberIn(form, "cost", 0, 1e7);
    await service.setServiceCost(c, uuid(form, "order", "invalidFields"), cost === null ? null : toUnits(cost, 3));
  });
}

/* ---------------------------------------------------------------- kits (manager) */

export async function addKit(form: FormData): Promise<Result> {
  return act("addKit", async (c) => {
    const name_fr = text(form, "name_fr").slice(0, 160);
    if (!name_fr) throw new Refusal("invalidFields");
    await catalog.addKit(c, name_fr, text(form, "name_ar").slice(0, 160) || null);
  });
}

/** Sets the quantity of one item type in a kit; 0 removes it. */
export async function setKitLine(form: FormData): Promise<Result> {
  return act("setKitLine", (c) => catalog.setKitLine(c, uuid(form, "kit", "invalidFields"), uuid(form, "item", "invalidFields"), wholeIn(form, "quantity", 0, 5000)));
}

export async function archiveKit(form: FormData): Promise<Result> {
  return act("archiveKit", (c) => catalog.archiveKit(c, uuid(form, "kit")));
}

export async function reserveKit(form: FormData): Promise<Result> {
  return act("reserveKit", (c) => events.reserveKit(c, uuid(form, "event", "invalidFields"), uuid(form, "kit", "invalidFields"), wholeIn(form, "times", 1, 1000)));
}

/* ---------------------------------------------------------------- locations (manager) */

export async function addRack(form: FormData): Promise<Result> {
  return act("addRack", async (c) => {
    await locations.addRack(c, uuid(form, "zone", "invalidFields"), wholeIn(form, "levels", 1, 10), wholeIn(form, "slots", 1, 20), wholeIn(form, "capacity", 1, 10_000));
  });
}

export async function setCapacity(form: FormData): Promise<Result> {
  return act("setCapacity", (c) => locations.setCapacity(c, uuid(form, "location", "invalidFields"), wholeIn(form, "capacity", 1, 10_000)));
}

/* ---------------------------------------------------------------- counts and consumables (worker) */

export async function countSlot(id: string, slot: string, codes: string[]): Promise<Result & { count?: counts.CountResult }> {
  return act("countSlot", async (c) => {
    if (!Array.isArray(codes) || codes.length > 500) throw new Refusal("failed");
    return { count: await counts.countSlot(c, uuidOf(id), String(slot), codes.map(String)) };
  });
}

/** Metres taken from a roll, for an event or for the warehouse. Fields: id, unit (code), metres, event (code, may be empty). */
export async function consume(form: FormData): Promise<Result> {
  return act("consume", async (c) => {
    const metres = numberIn(form, "metres", 0.01, 100_000);
    if (!metres) throw new Refusal("invalidFields");
    await movements.move(c, { id: uuid(form, "id", "invalidFields"), unit: text(form, "unit"), kind: "consume", to: null, event: text(form, "event") || null, quantity_milli: toUnits(metres, 3) });
  });
}
