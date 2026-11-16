"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangle, Check, Flashlight, Keyboard, MapPin } from "lucide-react";
import { useRouter } from "@/i18n/routing";
import { btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { move } from "@/lib/actions";
import { shortLoc } from "@/lib/format";
import { extractCode, isLocationCode } from "@/lib/scan";

type Detector = { detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorCtor = new (options: { formats: string[] }) => Detector;

/**
 * Universal scan. Three inputs feed the same handler: the phone camera (BarcodeDetector), a Bluetooth
 * gun (it types fast and ends with Enter) and the typed code. With `target` set, it is the second
 * half of a put-away: scanning a slot label records the move.
 */
export function Scanner({
  target,
  done,
  mode,
}: {
  target?: { code: string; name: string; suggested: string | null };
  done?: { unit: string; slot: string };
  /** Pick, dispatch or return: every unit scan is recorded at once and the scanner stays open. */
  mode?: { kind: "pick" | "dispatch" | "return"; event?: string; title: string; hint: string; back: string };
}) {
  const t = useTranslations("worker.scan");
  const e = useTranslations("errors");
  const router = useRouter();
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack | null>(null);
  const [camera, setCamera] = useState<"starting" | "on" | "off">("starting");
  const [torch, setTorch] = useState(false);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  // One UUID per put-away attempt: resending after a dropped connection cannot move the unit twice.
  const moveId = useRef<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  // The camera reads the same label several times a second: one scan per code every 3 s.
  const seen = useRef({ code: "", at: 0 });

  const handle = (raw: string) => {
    const code = extractCode(raw) ?? extractCode(`LOC-${raw.trim()}`);
    if (!code) return;
    if (busy.current) {
      // The previous scan is still being saved: say so, so the worker scans this one again.
      if (mode && code !== seen.current.code) {
        feedback(false);
        setError(t("wait"));
      }
      return;
    }
    setError(null);
    if (!isLocationCode(code) && mode) {
      if (seen.current.code === code && Date.now() - seen.current.at < 3000) return;
      seen.current = { code, at: Date.now() };
      busy.current = true;
      startTransition(async () => {
        const r = await move(crypto.randomUUID(), code, mode.kind, { event: mode.event });
        feedback(r.ok);
        if (r.ok) {
          setLast(code);
          setText("");
          router.refresh();
        } else setError(`${code} · ${e(r.error)}`);
        busy.current = false;
      });
    } else if (!isLocationCode(code)) {
      busy.current = true;
      router.push(`/w/scan/ok?code=${code}`);
    } else if (!target) {
      feedback(false);
      setError(t("scanUnitFirst"));
    } else {
      busy.current = true;
      moveId.current ??= crypto.randomUUID();
      startTransition(async () => {
        const r = await move(moveId.current!, target.code, "put_away", { slot: code });
        feedback(r.ok);
        if (r.ok) {
          moveId.current = null;
          router.replace(`/w/scan?done=${target.code}&slot=${code}`);
        } else {
          setError(e(r.error));
          busy.current = false;
        }
      });
    }
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;

  // Camera: rear lens, a QR read every 250 ms. No BarcodeDetector (iOS, Firefox) → gun or typing.
  useEffect(() => {
    const Ctor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) {
      setCamera("off");
      return;
    }
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    (async () => {
      try {
        const detector = new Ctor({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (stopped || !video.current) return;
        track.current = stream.getVideoTracks()[0] ?? null;
        video.current.srcObject = stream;
        await video.current.play();
        setCamera("on");
        const tick = async () => {
          if (stopped || !video.current) return;
          try {
            const [hit] = await detector.detect(video.current);
            if (hit?.rawValue) handleRef.current(hit.rawValue);
          } catch {
            // A frame that cannot be read is skipped.
          }
          timer = window.setTimeout(tick, 250);
        };
        tick();
      } catch {
        setCamera("off");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((x) => x.stop());
    };
  }, []);

  // Gun: keystrokes less than 80 ms apart, ending with Enter. People type slower than that.
  useEffect(() => {
    let buffer = "";
    let last = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return; // the typed field submits on its own
      const now = performance.now();
      if (now - last > 80) buffer = "";
      last = now;
      if (e.key === "Enter") {
        if (buffer.length >= 6) handleRef.current(buffer);
        buffer = "";
      } else if (e.key.length === 1) buffer += e.key;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleTorch = () => {
    const next = !torch;
    setTorch(next);
    track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).catch(() => {});
  };

  return (
    <div className="flex min-h-full flex-1 flex-col bg-[#0e1512] text-white">
      <MobileHeader title={mode?.title ?? (target ? t("titleSlot") : t("title"))} dark back={mode?.back ?? (target ? `/w/scan/ok?code=${target.code}` : "/w")} />

      {target && (
        <div className="mx-4 mb-3 rounded-mcard bg-white/10 p-3.5">
          <div className="text-[13px] text-white/70" dir="auto">
            <span className="code text-white">{target.code}</span> · {target.name}
          </div>
          <div className="mt-1 flex items-center gap-2">
            <MapPin className="size-5 text-grade-a" aria-hidden />
            {target.suggested ? (
              <span className="code text-[22px] leading-7 font-bold">{shortLoc(target.suggested)}</span>
            ) : (
              <span className="font-semibold">{t("noSuggestion")}</span>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={camera === "on" || !!target || !!mode}
        onClick={() => router.push("/w/scan/ok")}
        className={cn("relative mx-4 aspect-square overflow-hidden rounded-mcard", torch && camera !== "on" ? "bg-[radial-gradient(circle_at_50%_40%,#56635c,#1d2622)]" : "bg-[radial-gradient(circle_at_50%_40%,#2b3530,#121916)]")}
        aria-label={t("aim")}
      >
        <video ref={video} muted playsInline className={cn("absolute inset-0 size-full object-cover", camera !== "on" && "hidden")} />
        <span className="absolute inset-[18%]">
          {["start-0 top-0 border-s-4 border-t-4 rounded-ss-xl", "end-0 top-0 border-e-4 border-t-4 rounded-se-xl", "start-0 bottom-0 border-s-4 border-b-4 rounded-es-xl", "end-0 bottom-0 border-e-4 border-b-4 rounded-ee-xl"].map((c) => (
            <span key={c} className={cn("absolute size-10 border-white", c)} />
          ))}
          <span className="absolute inset-x-3 top-3 h-0.5 animate-[scan-line_2.4s_ease-in-out_infinite] bg-grade-a shadow-[0_0_12px_2px_rgb(46_154_94/0.7)]" />
        </span>
        <span className="absolute inset-x-0 bottom-4 text-center text-[14px] text-white/80">
          {pending ? t("saving") : (mode?.hint ?? (target ? t("aimSlot") : t("aim")))}
        </span>
      </button>
      {camera === "off" && <p className="mx-4 mt-2 text-center text-[12px] text-white/55">{mode ? t("cameraOffUnit") : target ? t("cameraOffSlot") : t("cameraOff")}</p>}

      {error && (
        <p role="alert" className="mx-4 mt-3 flex items-start gap-2 rounded-control bg-grade-e-fg p-3 font-semibold">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {error}
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 px-4">
        <button type="button" aria-pressed={torch} onClick={toggleTorch} className={cn("flex h-14 items-center justify-center gap-2 rounded-control font-semibold", torch ? "bg-white text-[#0e1512]" : "bg-white/10")}>
          <Flashlight className="size-5" aria-hidden /> {t("torch")}
        </button>
        <button type="button" aria-expanded={typing} onClick={() => setTyping(!typing)} className="flex h-14 items-center justify-center gap-2 rounded-control bg-white/10 font-semibold">
          <Keyboard className="size-5" aria-hidden /> {t("type")}
        </button>
      </div>

      {typing && (
        <form
          className="mt-3 flex gap-2 px-4"
          onSubmit={(e) => {
            e.preventDefault();
            handle(text);
          }}
        >
          <input
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={target ? "A-R03-L2-S4" : "CE-CHR-000412"}
            aria-label={t("type")}
            dir="ltr"
            autoCapitalize="characters"
            className="h-16 min-w-0 flex-1 rounded-control bg-white px-4 font-mono text-[16px] text-text"
          />
          <button type="submit" className={btn("primary", "lg")}>{t("ok")}</button>
        </form>
      )}

      {(done || last) && (
        <div className="mt-auto p-4" role="status">
          <div className="label mb-2 text-white/60">{t("last")}</div>
          <div className="flex items-center gap-3 rounded-mcard bg-white/8 p-3">
            <span className="grid size-10 place-items-center rounded-full bg-grade-a text-white"><Check className="size-5" aria-hidden /></span>
            <div className="min-w-0 flex-1 font-semibold">
              {last ? <span className="code">{last}</span> : done && t.rich("done", { unit: done.unit, slot: shortLoc(done.slot), code: (c) => <span className="code">{c}</span> })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Workers should not need to read the screen: a vibration and a beep on every scan result. */
export function feedback(ok: boolean) {
  navigator.vibrate?.(ok ? 80 : [120, 60, 120]);
  try {
    const ctx = new AudioContext();
    const beep = (at: number, freq: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.2, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.15);
    };
    beep(0, ok ? 1320 : 220);
    if (!ok) beep(0.2, 220);
    setTimeout(() => ctx.close(), 600);
  } catch {
    // Audio can be blocked until the first gesture; the vibration still fires.
  }
}

export function ScanFeedback({ ok }: { ok: boolean }) {
  useEffect(() => feedback(ok), [ok]);
  return null;
}
