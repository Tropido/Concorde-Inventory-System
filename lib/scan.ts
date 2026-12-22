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

/** A key the gun pressed: its position (KeyboardEvent.code) and Shift. The PC's layout and Caps Lock change neither. */
export type Stroke = { code: string; shift: boolean };

const US_SHIFTED_DIGITS = ")!@#$%^&*(";
const FR_DIGIT_ROW = "à&é\"'(-è_ç"; // AZERTY number row without Shift; with Shift it types the digits
const FR_LETTER = { Q: "A", A: "Q", W: "Z", Z: "W", M: "," } as Record<string, string>; // AZERTY letters that moved

/** What a gun set to United States ("us") or France ("fr") means by pressing this key. */
function gunChar(lang: "us" | "fr", code: string, shift: boolean): string {
  const letter = code.match(/^Key([A-Z])$/)?.[1];
  if (letter) {
    const c = lang === "fr" ? (FR_LETTER[letter] ?? letter) : letter;
    return shift ? c : c.toLowerCase();
  }
  const digit = code.match(/^Digit(\d)$/)?.[1];
  if (digit) return lang === "us" ? (shift ? US_SHIFTED_DIGITS[+digit] : digit) : shift ? digit : FR_DIGIT_ROW[+digit];
  const pad = code.match(/^Numpad(\d)$/)?.[1];
  if (pad) return pad;
  if (code === "NumpadSubtract") return "-";
  if (code === "Minus") return lang === "us" ? (shift ? "_" : "-") : shift ? "°" : ")";
  if (code === "Semicolon" && lang === "fr") return shift ? "M" : "m";
  return "\u0000"; // a key no code uses: the reading fails
}

/**
 * Reads a gun burst from the keys pressed instead of the characters typed, so the PC's layout
 * (AZERTY or QWERTY) and Caps Lock do not matter. Tries the gun set to United States and to France,
 * each with Shift as sent and inverted (some guns invert it to follow Caps Lock); a unit or
 * location code comes out of only one of those readings.
 */
export function codeFromKeys(strokes: Stroke[]): string | null {
  if (!strokes.length || strokes.some((s) => !s.code)) return null; // a device that reports no key positions
  for (const lang of ["us", "fr"] as const) {
    for (const flip of [false, true]) {
      const code = extractCode(strokes.map((s) => gunChar(lang, s.code, s.shift !== flip)).join(""), "qwerty");
      if (code) return code;
    }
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
