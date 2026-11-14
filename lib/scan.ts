/**
 * A camera or gun may send a bare code or the label's full URL (…/i/CE-CHR-000412).
 * Returns the unit (CE-…) or location (LOC-…) code it carries, upper-cased, or null.
 */
export function extractCode(raw: string): string | null {
  const m = raw.trim().match(/\b(CE-[A-Z]{3}-\d{6}|LOC-[A-Z0-9]+(?:-[A-Z0-9]+)*)\b/i);
  return m ? m[1].toUpperCase() : null;
}

export const isLocationCode = (code: string) => code.startsWith("LOC-");

type Grade = "A" | "B" | "C" | "D" | "E" | "F";
export type Verdict = "ok" | "provisional" | "notRentable" | "gone";

/**
 * Same rule the database enforces on put-away and pick (movement_before_insert):
 * a provisional grade or D–F is refused; transformed and written-off units are gone.
 */
export function verdict(u: { status: string; grade: Grade; grade_provisional: boolean }): Verdict {
  if (u.status === "transformed" || u.status === "written_off") return "gone";
  if (u.grade_provisional) return "provisional";
  if (u.grade > "C") return "notRentable";
  return "ok";
}
