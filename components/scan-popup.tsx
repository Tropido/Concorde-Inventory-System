"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, KeyRound, MapPin, ScanBarcode, X } from "lucide-react";
import { Link, usePathname } from "@/i18n/routing";
import { btn, UnitCard } from "@/components/ui";
import { lookupCode } from "@/lib/actions";
import { gunKeys } from "@/lib/camera";
import { nameIn } from "@/lib/data";
import { feedback } from "@/lib/feedback";
import { shortLoc } from "@/lib/format";
import { codeFromKeys, extractCode } from "@/lib/scan";
import { loadScannerPrefs } from "@/lib/scanner-prefs";

type Hit = Awaited<ReturnType<typeof lookupCode>>;

/**
 * A gun (HID) scan on any screen opens a pop-up that says what the code is and what to do next.
 * Skipped on the phone scanner and the Settings test bench, which read the gun themselves.
 */
export function ScanPopup() {
  const t = useTranslations("scanPopup");
  const s = useTranslations("worker.scan");
  const locale = useLocale();
  const path = usePathname();
  const skip = useRef(false);
  skip.current = path.startsWith("/w/scan") || path.startsWith("/settings");
  const [code, setCode] = useState<string | null>(null);
  const [hit, setHit] = useState<Hit | undefined>(); // undefined while looking up
  const [unreadable, setUnreadable] = useState(false); // a gun burst that is no code of ours
  const [caps, setCaps] = useState(false);
  const latest = useRef<string | null>(null);
  const close = () => {
    latest.current = null;
    setCode(null);
  };

  useEffect(() => {
    const prefs = loadScannerPrefs();
    const keys = gunKeys(prefs.gunGapMs, 6, (burst, _end, strokes) => {
      // Key positions first (any layout, Caps Lock on or off), then the typed text (phones, odd devices).
      const c = codeFromKeys(strokes) ?? extractCode(burst, prefs.layout);
      latest.current = c;
      setCode(c ?? burst);
      setUnreadable(!c);
      setHit(c ? undefined : null);
      if (!c) return feedback(false, prefs);
      lookupCode(c).then(
        (r) => {
          if (latest.current !== c) return; // a newer scan replaced this one
          setHit(r);
          feedback(!!r && (r.kind === "location" || r.verdict === "ok"), prefs);
        },
        () => latest.current === c && setHit(null),
      );
    });
    const onCaps = (ev: KeyboardEvent | MouseEvent) => setCaps(ev.getModifierState?.("CapsLock") === true);
    const onKey = (ev: KeyboardEvent) => {
      onCaps(ev);
      if (ev.key === "Escape") return close();
      if (skip.current || ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
      keys(ev); // swallows the gun's Enter, so it cannot also click the focused button or link
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onCaps);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onCaps);
    };
  }, []);

  // Scans work with Caps Lock on, but other software may not: a quiet reminder, never a blocker.
  const capsNote = caps && (
    <p role="status" className="fixed bottom-4 z-[60] flex items-center gap-2 rounded-control bg-grade-c-bg px-3 py-2 text-[13px] font-semibold text-grade-c-fg shadow-float end-4">
      <KeyRound className="size-4 shrink-0" aria-hidden /> {t("capsOn")}
    </p>
  );
  if (!code) return capsNote || null;
  const unit = hit?.kind === "unit" ? hit : null;
  const rack = hit?.kind === "location" ? hit.code.match(/^LOC-[A-Z]+-R\d+/)?.[0] : undefined;
  const action = (href: string, label: string, primary = false) => (
    <Link href={href} onClick={close} className={btn(primary ? "primary" : "secondary", "md", "w-full")}>
      {label}
    </Link>
  );

  return (
    <>
    {capsNote}
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
      className="fixed inset-0 z-50 flex items-center justify-center bg-text/45 p-4 backdrop-blur-[2px]"
      onClick={(ev) => ev.target === ev.currentTarget && close()}
    >
      <div className="reveal w-full max-w-md overflow-hidden rounded-card border border-border bg-surface text-text shadow-float">
        <header className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-card">
            <ScanBarcode className="size-4" aria-hidden /> {t("title")}
          </h2>
          <button type="button" autoFocus onClick={close} aria-label={t("close")} className={btn("ghost", "icon")}>
            <X className="size-4" aria-hidden />
          </button>
        </header>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-5" role="status">
          {hit === undefined ? (
            <p className="text-muted">
              <span className="code text-text">{code}</span> · {t("loading")}
            </p>
          ) : hit === null ? (
            unreadable ? (
              <Verdict ok={false} title={t("unreadable")} hint={t("unreadableHint")} code={code.slice(0, 40)} />
            ) : (
              <Verdict ok={false} title={s("reason.unknown")} hint={s("reasonHint.unknown")} code={code} />
            )
          ) : hit.kind === "location" ? (
            <>
              <div className="flex items-center gap-3 rounded-mcard border border-border p-3">
                <MapPin className="size-6 shrink-0 text-primary" aria-hidden />
                <div className="min-w-0">
                  <div className="font-semibold" dir="auto">{hit.name}</div>
                  <div className="code text-muted">{shortLoc(hit.code)}</div>
                </div>
              </div>
              <p className="text-muted">{t("locationHint")}</p>
              {rack && action(`/racks?rack=${rack}`, t("openRack"), true)}
            </>
          ) : (
            unit && (
              <>
                <UnitCard
                  name={unit.name ? nameIn(unit.name, locale) : unit.code}
                  code={unit.code}
                  grade={unit.grade}
                  provisional={unit.provisional}
                  location={unit.location ? shortLoc(unit.location) : "—"}
                />
                {unit.verdict === "ok" ? (
                  <Verdict ok title={t("ready")} hint={t("readyHint")} />
                ) : (
                  <Verdict ok={false} title={s(`reason.${unit.verdict}`, { grade: unit.grade })} hint={s(`reasonHint.${unit.verdict}`)} />
                )}
                <div className="grid gap-2">
                  {unit.verdict === "ok" && action(`/w/scan/ok?code=${unit.code}`, t("putAway"), true)}
                  {(unit.verdict === "provisional" || unit.verdict === "notRentable") && action(`/w/inspect?code=${unit.code}`, t("inspect"), true)}
                  {unit.verdict === "notRentable" && action(`/w/cut?code=${unit.code}`, t("cut"))}
                  {action(`/units/${unit.code}`, t("open"))}
                  {unit.verdict !== "gone" && action(`/labels?codes=${unit.code}`, t("label"))}
                </div>
              </>
            )
          )}
        </div>
      </div>
    </div>
    </>
  );
}

function Verdict({ ok, title, hint, code }: { ok: boolean; title: string; hint: string; code?: string }) {
  const Icon = ok ? Check : AlertTriangle;
  return (
    <div className={ok ? "flex gap-2 rounded-control bg-grade-a-bg p-3 text-grade-a-fg" : "flex gap-2 rounded-control bg-grade-e-bg p-3 text-grade-e-fg"}>
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div>
        <div className="font-semibold">
          {code && <span className="code">{code} · </span>}
          {title}
        </div>
        <div className="text-[13px]">{hint}</div>
      </div>
    </div>
  );
}
