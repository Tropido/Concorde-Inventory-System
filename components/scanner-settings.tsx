"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Keyboard, Printer, ScanBarcode, Smartphone, TriangleAlert, Volume2 } from "lucide-react";
import { Card, StatusPill, btn, cn, field } from "@/components/ui";
import { code128Svg } from "@/lib/barcode";
import { gunBuffer } from "@/lib/camera";
import { feedback, unlockAudio } from "@/lib/feedback";
import { detectScanFormat, extractCode } from "@/lib/scan";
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
  avgGapMs: number;
  at: string;
};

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
  const timesRef = useRef<number[]>([]);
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

  const recordScan = (raw: string, avgGapMs: number) => {
    const direct = extractCode(raw, "qwerty");
    const resolved = extractCode(raw, prefs.layout);
    const azertyRemapped = !direct && !!resolved;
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
        avgGapMs: Math.round(avgGapMs),
        at: new Date().toLocaleTimeString(locale === "ar" ? "ar-TN" : "fr-FR"),
      },
      ...prev.slice(0, 7),
    ]);
  };

  useEffect(() => {
    if (!listening) return;
    const feed = gunBuffer(prefs.gunGapMs, 4);
    timesRef.current = [];
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLSelectElement) return;
      const now = performance.now();
      if (ev.key === "Enter") {
        const burst = feed(ev.key, now);
        const ts = timesRef.current;
        timesRef.current = [];
        if (burst) {
          ev.preventDefault();
          const avg = ts.length > 1 ? (ts[ts.length - 1] - ts[0]) / (ts.length - 1) : 0;
          recordScan(burst, avg);
        }
        return;
      }
      if (ev.key.length === 1) {
        if (timesRef.current.length && now - timesRef.current[timesRef.current.length - 1] > prefs.gunGapMs) {
          timesRef.current = [];
        }
        timesRef.current.push(now);
        feed(ev.key, now);
      }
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
              onClick={() => {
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
              recordScan(manual, 0);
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
                    {l.avgGapMs > 0 && <span className="tabular-nums text-faint">{t("msPerChar", { ms: l.avgGapMs })}</span>}
                    <span className="tabular-nums text-faint">{l.at}</span>
                  </span>
                </li>
              ))}
            </ul>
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
