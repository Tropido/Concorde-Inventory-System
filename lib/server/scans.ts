import { GRADES, TAGS, type Grade, type Tag } from "../data.ts";
import { Refusal, allow, isConstraint, stamp, type Ctx, type ErrorKey } from "./db.ts";
import { addFile } from "./files.ts";
import { inspect } from "./inspections.ts";
import { move } from "./movements.ts";
import { unitByCode } from "./queries.ts";

// What a phone sends, checked and handed to the rules. Used by lib/actions.ts and app/api/scan.

export type Result = { ok: true } | { ok: false; error: ErrorKey };
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The phone's id for an action, in the one spelling the database knows. */
export const uuidOf = (v: unknown, hint: ErrorKey = "failed") => {
  if (typeof v !== "string" || !UUID.test(v)) throw new Refusal(hint);
  return v.toLowerCase();
};
export const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

/** Work as an answer for the screen. An action already recorded is a success: it was sent twice. */
export async function answer<T extends object>(where: string, work: () => Promise<T | void>): Promise<({ ok: true } & T) | { ok: false; error: ErrorKey }> {
  try {
    return { ok: true, ...((await work()) as T) };
  } catch (err) {
    if (err instanceof Refusal) return err.hint === "duplicate" ? ({ ok: true } as { ok: true } & T) : { ok: false, error: err.hint };
    // Only the reason: the statement would show names and addresses in the log.
    console.error(where, isConstraint(err) ? String(err) : err);
    return { ok: false, error: "failed" };
  }
}

// When the scan was made: `age` ms ago for one that waited on the phone (at most 60 days).
export const madeAt = (age = 0) => stamp(Date.now() - (age > 0 ? Math.min(age, 60 * 86_400_000) : 0));

// The input that made a scan, stored in movement.device_id (the unit history shows it).
const SCAN_SOURCES = ["camera-qr", "camera-code128", "gun", "typed"] as const;
export type ScanSource = (typeof SCAN_SOURCES)[number];

// Where each scan sends the unit; a put-away goes to the scanned slot.
const DEST = { pick: "LOC-DISPATCH", dispatch: "LOC-EVENTS", return: "LOC-INSPECTION", workshop: "LOC-WORKSHOP" } as const;
export type MoveKind = "put_away" | keyof typeof DEST;
export type MoveOptions = { slot?: string; event?: string; source?: ScanSource; age?: number };

export async function sendMove(c: Ctx, id: string, unit: string, kind: MoveKind, opts: MoveOptions = {}) {
  allow(c, "write");
  const to = kind === "put_away" ? opts.slot : Object.hasOwn(DEST, kind) ? DEST[kind] : null;
  if (!to) throw new Refusal("unknownSlot");
  await move(c, {
    id: uuidOf(id),
    unit: String(unit),
    kind: kind === "workshop" ? "move" : kind,
    to: String(to),
    event: kind === "pick" ? (opts.event ? String(opts.event) : null) : null,
    client_time: madeAt(opts.age),
    device_id: SCAN_SOURCES.find((s) => s === opts.source) ?? null,
  });
}

/** Fields: id (client UUID), unit (code), grade, tags…, note, age (ms since it was made), photos… (compressed on the phone). */
export async function sendInspection(c: Ctx, form: FormData) {
  allow(c, "write");
  const id = uuidOf(text(form, "id"));
  const grade = text(form, "grade") as Grade;
  const tags = form.getAll("tags").map(String) as Tag[];
  if (!GRADES.includes(grade) || tags.some((t) => !TAGS.includes(t))) throw new Refusal("failed");
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 4);
  const code = text(form, "unit");
  const photos: string[] = [];
  if (files.length) {
    const unit = await unitByCode(c, code);
    if (!unit) throw new Refusal("unknownUnit");
    for (const [i, file] of files.entries()) photos.push(await addFile(c, "inspections", `${unit.code}/${id}-${i + 1}.jpg`, file));
  }
  await inspect(c, code, { id, grade_after: grade, damage_tags: tags, photos, note: text(form, "note").slice(0, 1000) || null, client_time: madeAt(Number(form.get("age"))) });
}
