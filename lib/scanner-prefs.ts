/**
 * Local device preferences for hardware barcode scanners (YHD-1100LB / USB / Bluetooth HID)
 * and printable label format defaults. Stored in localStorage only (no PII, SSR-safe).
 */

export type HidLayout = "auto" | "qwerty" | "azerty";
export type LabelFormat = "dual-70x35" | "dual-50x25" | "qr-50x25";

export type ScannerPrefs = {
  layout: HidLayout;
  /** Maximum inter-keystroke interval (ms) considered a hardware scanner burst. */
  gunGapMs: number;
  sound: boolean;
  vibrate: boolean;
  batchMode: boolean;
  labelFormat: LabelFormat;
};

export const DEFAULT_SCANNER_PREFS: ScannerPrefs = {
  layout: "auto",
  gunGapMs: 80,
  sound: true,
  vibrate: true,
  batchMode: false,
  labelFormat: "dual-70x35",
};

const STORAGE_KEY = "concorde.scanner.prefs.v1";

export function loadScannerPrefs(): ScannerPrefs {
  if (typeof window === "undefined") return DEFAULT_SCANNER_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SCANNER_PREFS;
    const p = JSON.parse(raw) as Partial<ScannerPrefs>;
    return {
      layout: p.layout === "qwerty" || p.layout === "azerty" || p.layout === "auto" ? p.layout : DEFAULT_SCANNER_PREFS.layout,
      gunGapMs: typeof p.gunGapMs === "number" && p.gunGapMs >= 30 && p.gunGapMs <= 200 ? Math.round(p.gunGapMs) : DEFAULT_SCANNER_PREFS.gunGapMs,
      sound: typeof p.sound === "boolean" ? p.sound : DEFAULT_SCANNER_PREFS.sound,
      vibrate: typeof p.vibrate === "boolean" ? p.vibrate : DEFAULT_SCANNER_PREFS.vibrate,
      batchMode: typeof p.batchMode === "boolean" ? p.batchMode : DEFAULT_SCANNER_PREFS.batchMode,
      labelFormat:
        p.labelFormat === "dual-70x35" || p.labelFormat === "dual-50x25" || p.labelFormat === "qr-50x25"
          ? p.labelFormat
          : DEFAULT_SCANNER_PREFS.labelFormat,
    };
  } catch {
    return DEFAULT_SCANNER_PREFS;
  }
}

export function saveScannerPrefs(prefs: ScannerPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private mode failures.
  }
}
