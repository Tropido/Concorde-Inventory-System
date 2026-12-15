/**
 * A camera or gun may send a bare code (Code 128) or the label's full URL (QR: …/i/CE-CHR-000412).
 * Also compensates for French AZERTY keyboard layouts receiving US-HID scanner keystrokes.
 * Returns the unit (CE-…) or location (LOC-…) code it carries, upper-cased, or null.
 */

const AZERTY_TO_QWERTY: Record<string, string> = {
  "&": "1",
  "é": "2",
  '"': "3",
  "'": "4",
  "(": "5",
  "-": "6",
  "è": "7",
  "_": "8",
  "ç": "9",
  "à": "0",
  ")": "-",
  "°": "-",
  "§": "/",
  ":": "/",
  "!": "/",
  "q": "a",
  "Q": "A",
  "a": "q",
  "A": "Q",
  "z": "w",
  "Z": "W",
  "w": "z",
  "W": "Z",
  ",": "m",
  "?": "M",
};

/** Maps a US-HID scanner string that was typed through a French AZERTY OS keyboard layout. */
export function remapAzertyHid(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    out += AZERTY_TO_QWERTY[ch] ?? ch;
  }
  return out;
}

const CODE_RE = /\b(CE-[A-Z]{3}-\d{6}|LOC-[A-Z0-9]+(?:-[A-Z0-9]+)*)\b/i;

export function extractCode(raw: string, layout: "auto" | "qwerty" | "azerty" = "auto"): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (layout !== "azerty") {
    const direct = trimmed.match(CODE_RE);
    if (direct) return direct[1].toUpperCase();
  }
  if (layout === "azerty" || layout === "auto") {
    const remapped = remapAzertyHid(trimmed);
    const m = remapped.match(CODE_RE);
    if (m) return m[1].toUpperCase();
  }
  return null;
}

export function detectScanFormat(raw: string, layout: "auto" | "qwerty" | "azerty" = "auto"): "qr-url" | "code128-unit" | "code128-location" | "unknown" {
  const trimmed = raw.trim();
  const code = extractCode(trimmed, layout);
  if (!code) return "unknown";
  const normalized = layout === "azerty" ? remapAzertyHid(trimmed) : trimmed;
  if (/^https?:\/\//i.test(normalized) || /\/i\/CE-/i.test(normalized)) return "qr-url";
  return isLocationCode(code) ? "code128-location" : "code128-unit";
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
