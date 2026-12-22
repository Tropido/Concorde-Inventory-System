"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, FlaskConical, Keyboard, Printer, ScanBarcode, Smartphone, TriangleAlert, Volume2 } from "lucide-react";
import { useRouter } from "@/i18n/routing";
import { Card, StatusPill, btn, cn, field } from "@/components/ui";
import { code128Svg } from "@/lib/barcode";
import { createTestUnit } from "@/lib/actions";
import { gunKeys, type GunEnd } from "@/lib/camera";
import { feedback, unlockAudio } from "@/lib/feedback";
import { codeFromKeys, detectScanFormat, extractCode, type Stroke } from "@/lib/scan";
import {
  DEFAULT_SCANNER_PREFS,
  loadScannerPrefs,
  saveScannerPrefs,
  type HidLayout,
  type LabelFormat,
  type ScannerPrefs,
} from "@/lib/scanner-prefs";

type ScanLog = {
  id: number;
  raw: string;
  resolved: string | null;
  format: ReturnType<typeof detectScanFormat>;
  azertyRemapped: boolean;
  byKeys: boolean; // read from the key positions (layout and Caps Lock proof)
  avgGapMs: number;
  end: GunEnd | "typed";
  at: string;
};
/** One keydown as the page received it, with the ms since the previous one. */
type RawKey = { id: number; key: string; code: string; dt: number };

/**
 * Scanner & Hardware Settings (Roadmap V2 §2.3):
 * Configures HID barcode readers (e.g. Yuhengda YHD-1100LB / EHD 1100LB in 1D laser Bluetooth,
 * 2.4 GHz USB dongle or wired mode), tests live keystroke bursts, warns on AZERTY layout drift,
 * and prints a dual-format (QR + Code 128) test strip.
 */
export function ScannerSettings() {
  const t = useTranslations("settings.scanner");
  const l = useTranslations("labels");
  const locale = useLocale();
  const [prefs, setPrefs] = useState<ScannerPrefs>(DEFAULT_SCANNER_PREFS);
  const [loaded, setLoaded] = useState(false);
  const [listening, setListening] = useState(false);
  const [logs, setLogs] = useState<ScanLog[]>([]);
  const [manual, setManual] = useState("");
  const [raw, setRaw] = useState<RawKey[]>([]);
  const nextId = useRef(1);

  useEffect(() => {
    setPrefs(loadScannerPrefs());
    setLoaded(true);
  }, []);

  const update = (patch: Partial<ScannerPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveScannerPrefs(next);
      return next;
    });
  };

  const recordScan = (raw: string, avgGapMs: number, end: ScanLog["end"], strokes: Stroke[] = []) => {
    const direct = extractCode(raw, "qwerty");
    const byKeys = codeFromKeys(strokes);
    const resolved = byKeys ?? extractCode(raw, prefs.layout);
    const azertyRemapped = !byKeys && !direct && !!resolved;
    const format = detectScanFormat(raw, prefs.layout);
    if (prefs.sound || prefs.vibrate) {
      unlockAudio();
      feedback(!!resolved, { sound: prefs.sound, vibrate: prefs.vibrate });
    }
    setLogs((prev) => [
      {
        id: nextId.current++,
        raw,
        resolved,
        format,
        azertyRemapped,
        byKeys: !!byKeys && byKeys !== direct,
        avgGapMs: Math.round(avgGapMs),
        end,
        at: new Date().toLocaleTimeString(locale === "ar" ? "ar-TN" : "fr-FR"),
      },
      ...prev.slice(0, 7),
    ]);
  };

  useEffect(() => {
    if (!listening) return;
    let chars: number[] = []; // times of the current burst's characters, for the ms/char figure
    let prev = 0;
    const keys = gunKeys(prefs.gunGapMs, 4, (burst, end, strokes) => {
      const avg = chars.length > 1 ? (chars[chars.length - 1] - chars[0]) / (chars.length - 1) : 0;
      chars = [];
      recordScan(burst, avg, end, strokes);
    });
    const onKey = (ev: KeyboardEvent) => {
      const dt = prev ? Math.round(ev.timeStamp - prev) : 0;
      prev = ev.timeStamp;
      setRaw((r) => [{ id: nextId.current++, key: ev.key, code: ev.code, dt }, ...r].slice(0, 60));
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
      if (ev.key.length === 1) {
        if (chars.length && ev.timeStamp - chars[chars.length - 1] > prefs.gunGapMs) chars = [];
        chars.push(ev.timeStamp);
      }
      keys(ev);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listening, prefs.gunGapMs, prefs.layout, prefs.sound, prefs.vibrate]);

  const sampleUnitSvg = useMemo(() => code128Svg("CE-CHR-000412", { height: 42, quietModules: 10 }), []);
  const sampleLocSvg = useMemo(() => code128Svg("LOC-A-R03-L2-S4", { height: 42, quietModules: 10 }), []);

  return (
    <div className="space-y-4">
      <Card
        title={t("title")}
        action={
          <StatusPill tone={logs.length > 0 ? "green" : "neutral"}>
            <ScanBarcode className="size-3.5" aria-hidden />
            {logs.length > 0 ? t("hidDetected", { n: logs.length }) : t("hidStandby")}
          </StatusPill>
        }
      >
        <p className="text-[13px] text-muted">{t("intro")}</p>
        <PcKeyboard />

        {/* Device settings */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1.5">
            <span className="label">{t("layoutLabel")}</span>
            <select
              value={prefs.layout}
              disabled={!loaded}
              onChange={(ev) => update({ layout: ev.target.value as HidLayout })}
              className={field("md", "w-full")}
            >
              <option value="auto">{t("layout.auto")}</option>
              <option value="qwerty">{t("layout.qwerty")}</option>
              <option value="azerty">{t("layout.azerty")}</option>
            </select>
          </label>

          <label className="grid gap-1.5">
            <span className="label">{t("gapLabel")}</span>
            <input
              type="number"
              min={30}
              max={200}
              step={10}
              disabled={!loaded}
              value={prefs.gunGapMs}
              onChange={(ev) => update({ gunGapMs: Math.max(30, Math.min(200, Number(ev.target.value) || 80)) })}
              className={field("md", "w-full tabular-nums")}
            />
          </label>

          <label className="grid gap-1.5">
            <span className="label">{t("defaultLabel")}</span>
            <select
              value={prefs.labelFormat}
              disabled={!loaded}
              onChange={(ev) => update({ labelFormat: ev.target.value as LabelFormat })}
              className={field("md", "w-full")}
            >
              <option value="dual-70x35">{l("format.dual-70x35")}</option>
              <option value="dual-50x25">{l("format.dual-50x25")}</option>
              <option value="qr-50x25">{l("format.qr-50x25")}</option>
            </select>
          </label>

          <div className="flex flex-col justify-end gap-2 pb-1">
            <label className="inline-flex items-center gap-2 text-[13px] font-medium">
              <input type="checkbox" checked={prefs.sound} onChange={(ev) => update({ sound: ev.target.checked })} className="size-4 accent-primary" />
              <Volume2 className="size-4 text-muted" aria-hidden />
              <span>{t("sound")}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-[13px] font-medium">
              <input type="checkbox" checked={prefs.vibrate} onChange={(ev) => update({ vibrate: ev.target.checked })} className="size-4 accent-primary" />
              <Smartphone className="size-4 text-muted" aria-hidden />
              <span>{t("vibrate")}</span>
            </label>
          </div>
        </div>

        {/* Interactive test bench */}
        <div className="mt-5 rounded-card border border-border bg-bg/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold">{t("testTitle")}</h3>
              <p className="text-[12.5px] text-muted">{t("testHint")}</p>
            </div>
            <button
              type="button"
              aria-pressed={listening}
              onClick={(ev) => {
                ev.currentTarget.blur(); // so the gun's Enter cannot press this button again
                unlockAudio();
                setListening((v) => !v);
              }}
              className={btn(listening ? "primary" : "secondary", "sm")}
            >
              <Keyboard className="size-4" aria-hidden />
              {listening ? t("stopTest") : t("startTest")}
            </button>
          </div>

          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(ev) => {
              ev.preventDefault();
              if (!manual.trim()) return;
              recordScan(manual, 0, "typed");
              setManual("");
            }}
          >
            <input
              value={manual}
              onChange={(ev) => setManual(ev.target.value)}
              placeholder="CE-CHR-000412 · CE)CHR)ààà'&é"
              aria-label={t("simulatePlaceholder")}
              dir="ltr"
              className={field("md", "min-w-[220px] flex-1 font-mono")}
            />
            <button type="submit" className={btn("secondary", "md")}>
              {t("simulateBtn")}
            </button>
          </form>

          {logs.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-control border border-border bg-surface">
              {logs.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12.5px]">
                  <span className="flex items-center gap-2">
                    {l.resolved ? (
                      <CheckCircle2 className="size-4 shrink-0 text-grade-a" aria-hidden />
                    ) : (
                      <TriangleAlert className="size-4 shrink-0 text-grade-e" aria-hidden />
                    )}
                    <span className="code font-semibold">{l.resolved ?? t("unrecognized")}</span>
                    <span className="code text-faint">({l.raw})</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {l.azertyRemapped && <StatusPill tone="amber">{t("azertyFixed")}</StatusPill>}
                    {l.byKeys && <StatusPill tone="amber">{t("byKeys")}</StatusPill>}
                    {l.end !== "typed" && <StatusPill tone={l.end === "pause" ? "amber" : "neutral"}>{t(`end.${l.end}`)}</StatusPill>}
                    {l.avgGapMs > 0 && <span className="tabular-nums text-faint">{t("msPerChar", { ms: l.avgGapMs })}</span>}
                    <span className="tabular-nums text-faint">{l.at}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {listening && (
            <div className="mt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="label">{t("rawTitle")}</span>
                {raw.length > 0 && (
                  <button type="button" onClick={() => setRaw([])} className={btn("ghost", "sm")}>
                    {t("rawClear")}
                  </button>
                )}
              </div>
              <p className="text-[12px] text-faint">{t("rawHint", { gap: prefs.gunGapMs })}</p>
              <div dir="ltr" className="mt-2 flex min-h-10 flex-wrap gap-1 rounded-control border border-border bg-surface p-2 font-mono text-[11.5px]">
                {raw.length === 0 ? (
                  <span className="text-faint">{t("rawEmpty")}</span>
                ) : (
                  [...raw].reverse().map((k) => (
                    <span
                      key={k.id}
                      title={k.code}
                      className={cn("rounded px-1.5 py-0.5", k.key.length === 1 ? "bg-bg" : "bg-primary/10 font-semibold text-primary", k.dt > prefs.gunGapMs && "ring-1 ring-grade-e")}
                    >
                      {k.key === " " ? "␣" : k.key}
                      <span className="ms-1 text-faint">+{k.dt}</span>
                    </span>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Printable hardware test strip (Code 128 samples for YHD-1100LB verification) */}
        <div className="mt-5 grid gap-4 border-t border-border pt-4 lg:grid-cols-2">
          <div>
            <h3 className="text-[14px] font-semibold">{t("guideTitle")}</h3>
            <ul className="mt-2 list-disc space-y-1 ps-5 text-[12.5px] text-muted">
              <li>{t("guide1")}</li>
              <li>{t("guide2")}</li>
              <li>{t("guide3")}</li>
              <li>{t("guide4")}</li>
            </ul>
          </div>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="label">{t("sampleStrip")}</span>
              <button type="button" onClick={() => window.print()} className={cn(btn("ghost", "sm"), "print:hidden")}>
                <Printer className="size-3.5" aria-hidden /> {t("printStrip")}
              </button>
            </div>
            <div dir="ltr" className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-control border border-border bg-white p-2.5">
                <div className="code mb-1 text-[12px] font-bold">CE-CHR-000412</div>
                <div className="h-10 w-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: sampleUnitSvg }} />
              </div>
              <div className="rounded-control border border-border bg-white p-2.5">
                <div className="code mb-1 text-[12px] font-bold">LOC-A-R03-L2-S4</div>
                <div className="h-10 w-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: sampleLocSvg }} />
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}

/** Settings › scan test run: receives one fresh test unit, then the page shows its labels. */
export function NewTestUnit() {
  const t = useTranslations("settings.testRun");
  const e = useTranslations("errors");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError(null);
          const r = await createTestUnit();
          if (r.ok) router.refresh();
          else setError(e(r.error));
          setPending(false);
        }}
        className={btn("primary", "md")}
      >
        <FlaskConical className="size-4" aria-hidden /> {t("create")}
      </button>
      {error && <span role="alert" className="text-[13px] font-semibold text-grade-e-fg">{error}</span>}
    </div>
  );
}

/**
 * What this PC's keyboard is set to, so people can check it before scanning. Scans no longer depend
 * on it (codeFromKeys), but other software the gun types into does. The layout needs Chrome or Edge.
 */
function PcKeyboard() {
  const t = useTranslations("settings.scanner.pc");
  const [layout, setLayout] = useState<"azerty" | "qwerty" | "other" | "unknown">("unknown");
  const [caps, setCaps] = useState<boolean | null>(null);
  useEffect(() => {
    const kb = (navigator as { keyboard?: { getLayoutMap?(): Promise<Map<string, string>> } }).keyboard;
    kb?.getLayoutMap?.()
      .then((m) => setLayout(m.get("KeyQ") === "a" ? "azerty" : m.get("KeyQ") === "q" ? "qwerty" : "other"))
      .catch(() => {});
    const onCaps = (ev: KeyboardEvent | MouseEvent) => setCaps(ev.getModifierState?.("CapsLock") === true);
    window.addEventListener("keydown", onCaps);
    window.addEventListener("mousedown", onCaps);
    return () => {
      window.removeEventListener("keydown", onCaps);
      window.removeEventListener("mousedown", onCaps);
    };
  }, []);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
      <span className="label">{t("title")}</span>
      <StatusPill tone={layout === "azerty" ? "green" : layout === "unknown" ? "neutral" : "amber"}>{t(`layout.${layout}`)}</StatusPill>
      <StatusPill tone={caps === null ? "neutral" : caps ? "amber" : "green"}>{t(caps === null ? "capsUnknown" : caps ? "capsOn" : "capsOff")}</StatusPill>
      <span className="text-faint">{t("hint")}</span>
    </div>
  );
}
