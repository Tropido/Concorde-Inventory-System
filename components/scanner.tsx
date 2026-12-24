"use client";

import { useTranslations } from "next-intl";
import { useEffect, useReducer, useRef, useState, useTransition, type ReactNode } from "react";
import { AlertTriangle, Bug, Camera, CameraOff, Check, Flashlight, Keyboard, LoaderCircle, Lock, MapPin, RefreshCw, ScanBarcode, ShieldAlert, SwitchCamera } from "lucide-react";
import { useRouter } from "@/i18n/routing";
import { btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import type { ScanSource } from "@/lib/actions";
import { aimCrop, cameraReducer, gunKeys, isIOS, isLive, isRepeat, videoConstraints, type CameraState } from "@/lib/camera";
import { loadDecoder, type Decoder } from "@/lib/decoder";
import { feedback, unlockAudio } from "@/lib/feedback";
import { shortLoc } from "@/lib/format";
import { record } from "@/lib/offline";
import { codeFromKeys, extractCode, isLocationCode } from "@/lib/scan";
import { DEFAULT_SCANNER_PREFS, loadScannerPrefs } from "@/lib/scanner-prefs";

export { feedback };

type DecoderState = "off" | "loading" | Decoder["kind"] | "failed";
type Caps = MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] };

/**
 * Universal scan. Three inputs feed the same handler: the phone camera (native BarcodeDetector, or
 * the zxing-wasm decoder on iPhone), a Bluetooth gun (it types fast and ends with Enter) and the
 * typed code. With `target` set, it is the second half of a put-away: scanning a slot label records
 * the move. Add ?debug=1 to the URL (always on in development) for the camera diagnostics panel.
 */
export function Scanner({
  target,
  done,
  mode,
  forward,
  collect,
  children,
}: {
  /** The parent keeps the codes (cycle count): returns a refusal to show, or null when the code is accepted. */
  collect?: { title: string; hint: string; onCode: (code: string) => string | null };
  children?: ReactNode;
  /** Another screen asked for a unit: the scanned code opens `href?code=…` (cut wizard). */
  forward?: { href: string; title: string; back: string };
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
  const [cam, dispatch] = useReducer(cameraReducer, "idle" as CameraState);
  const camRef = useRef(cam);
  camRef.current = cam;
  const controls = useRef<{ start(): void } | null>(null);
  const cameras = useRef<string[]>([]);
  const device = useRef<string | undefined>(undefined);
  const [caps, setCaps] = useState({ torch: false, cameras: 0 });
  const [torch, setTorch] = useState(false);
  const decoder = useRef<Decoder | null>(null);
  const [decoderState, setDecoderState] = useState<DecoderState>("off");
  const [decoderTry, setDecoderTry] = useState(0);
  const [platform, setPlatform] = useState({ ios: false, standalone: false });
  const [flash, setFlash] = useState<{ ok: boolean; n: number } | null>(null);
  const [debug, setDebug] = useState(false);
  const debugRef = useRef(false);
  const [info, setInfo] = useState<Record<string, string>>({});
  const note = (patch: Record<string, string>) => debugRef.current && setInfo((i) => ({ ...i, ...patch }));
  const noteRef = useRef(note);
  noteRef.current = note;
  // Last camera events with their time in seconds, for the diagnostics panel.
  const trail = useRef<string[]>([]);
  const logRef = useRef((event: string) => {
    if (!debugRef.current) return;
    trail.current = [...trail.current.slice(-11), `${(performance.now() / 1000).toFixed(1)} ${event}`];
    setInfo((i) => ({ ...i, events: trail.current.join("\n") }));
  });

  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  // One UUID per put-away attempt: resending after a dropped connection cannot move the unit twice.
  const moveId = useRef<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [queued, setQueued] = useState(false); // the last scan waits on the phone
  // The unit whose slot is scanned next. Without a signal it is chosen here, with no page change.
  const [held, setHeld] = useState(target?.code ?? null);
  const seen = useRef({ code: "", at: 0 });
  const prefsRef = useRef(DEFAULT_SCANNER_PREFS);
  const [hidCount, setHidCount] = useState(0);

  /** Sound and vibration where the phone allows them, plus a full-screen flash that always shows. */
  const signal = (ok: boolean) => {
    feedback(ok, { sound: prefsRef.current.sound, vibrate: prefsRef.current.vibrate });
    setFlash((f) => ({ ok, n: (f?.n ?? 0) + 1 }));
  };

  /** `source` is kept on the movement, so the unit history shows which input made each step. */
  const handle = (raw: string, source: ScanSource) => {
    // Only HID barcode gun bursts undergo AZERTY→QWERTY remapping; camera & typed inputs are already clean.
    const layout = source === "gun" ? prefsRef.current.layout : "qwerty";
    const typed = source === "typed";
    const code = extractCode(raw, layout) ?? (typed ? extractCode(`LOC-${raw.trim()}`, "qwerty") : null);
    if (!code) {
      // A gun burst that is no code of ours: say so instead of staying silent.
      if (source === "gun") {
        signal(false);
        setError(t("gunUnknown", { raw: raw.slice(0, 40) }));
      }
      return;
    }
    const now = Date.now();
    if (!typed && isRepeat(seen.current, code, now)) return;
    if (busy.current) {
      // The previous scan is still being saved: say so, so the worker scans this one again.
      if (mode && code !== seen.current.code) {
        signal(false);
        setError(t("wait"));
      }
      return;
    }
    seen.current = { code, at: now };
    setError(null);
    if (collect) {
      const refusal = collect.onCode(code);
      signal(!refusal);
      setError(refusal);
      if (!refusal) setText("");
    } else if (forward) {
      if (isLocationCode(code)) {
        signal(false);
        setError(t("scanUnitFirst"));
        return;
      }
      busy.current = true;
      signal(true);
      router.push(`${forward.href}?code=${code}`);
    } else if (!isLocationCode(code) && mode) {
      busy.current = true;
      startTransition(async () => {
        const r = await record({ id: crypto.randomUUID(), action: "move", unit: code, kind: mode.kind, event: mode.event, source });
        signal(r.ok);
        if (r.ok) {
          setLast(code);
          setQueued(r.queued);
          setText("");
          if (!r.queued) router.refresh(); // offline it would reload the page
        } else setError(`${code} · ${e(r.error)}`);
        busy.current = false;
      });
    } else if (!isLocationCode(code) && !navigator.onLine) {
      signal(true);
      setHeld(code);
      setText("");
    } else if (!isLocationCode(code)) {
      busy.current = true;
      router.push(`/w/scan/ok?code=${code}`);
    } else if (!held) {
      signal(false);
      setError(t("scanUnitFirst"));
    } else {
      busy.current = true;
      moveId.current ??= crypto.randomUUID();
      startTransition(async () => {
        const r = await record({ id: moveId.current!, action: "move", unit: held, kind: "put_away", slot: code, source });
        signal(r.ok);
        if (r.ok && r.queued) {
          moveId.current = null;
          setLast(`${held} → ${shortLoc(code)}`);
          setQueued(true);
          setHeld(null);
          setText("");
          busy.current = false;
        } else if (r.ok) {
          moveId.current = null;
          router.replace(`/w/scan?done=${held}&slot=${code}`);
        } else {
          setError(e(r.error));
          busy.current = false;
        }
      });
    }
  };
  const handleRef = useRef(handle);
  handleRef.current = handle;

  // Platform, diagnostics switch, and audio unlock on the first tap or gun keystroke (iOS rule).
  useEffect(() => {
    const on = process.env.NODE_ENV === "development" || new URLSearchParams(location.search).get("debug") === "1";
    debugRef.current = on;
    setDebug(on);
    // The service worker sends an unfinished put-away here when its page cannot be loaded.
    const hold = extractCode(new URLSearchParams(location.search).get("hold") ?? "", "qwerty");
    if (hold && !isLocationCode(hold)) setHeld(hold);
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setPlatform({ ios: isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints), standalone });
    noteRef.current({ secure: String(isSecureContext), standalone: String(standalone), ua: navigator.userAgent });
    window.addEventListener("pointerdown", unlockAudio, true);
    window.addEventListener("keydown", unlockAudio, true);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio, true);
      window.removeEventListener("keydown", unlockAudio, true);
    };
  }, []);

  // Camera stream: started on mount, stopped when the page is hidden (background, screen lock,
  // another tab) and started again on return. iOS ends the track itself in those cases.
  useEffect(() => {
    let stream: MediaStream | null = null;
    let gen = 0; // each start gets a number; results of an older start are dropped
    let opening: Promise<unknown> = Promise.resolve(); // the last getUserMedia call, settled or not
    let restarts: number[] = [];
    const log = logRef.current;
    const stop = () => {
      gen++;
      stream?.getTracks().forEach((x) => x.stop());
      stream = null;
      track.current = null;
      if (video.current) video.current.srcObject = null;
    };
    const start = async () => {
      stop();
      const my = gen;
      const api = !!navigator.mediaDevices?.getUserMedia;
      dispatch({ type: "start", secure: isSecureContext, api });
      log(`start #${my}`);
      if (!isSecureContext || !api) return;
      const constraints = videoConstraints(device.current);
      noteRef.current({ constraints: JSON.stringify(constraints), error: "" });
      try {
        // Never two camera requests at once: a quick restart (or React's double start in
        // development) waits for the previous request, whose stream is then closed unused.
        await opening.catch(() => {});
        if (my !== gen) return;
        const request = navigator.mediaDevices.getUserMedia({ video: constraints, audio: false });
        opening = request;
        const s = await request;
        if (my !== gen) return s.getTracks().forEach((x) => x.stop());
        log(`stream #${my}`);
        stream = s;
        const tr = s.getVideoTracks()[0];
        track.current = tr ?? null;
        tr?.addEventListener("ended", () => {
          log(`ended #${my}`);
          if (my === gen) ended();
        });
        tr?.addEventListener("mute", () => log("mute"));
        tr?.addEventListener("unmute", () => {
          log("unmute");
          void video.current?.play().catch(() => {}); // after a call or Control Center
        });
        const c = (tr?.getCapabilities?.() ?? {}) as Caps;
        if (c.focusMode?.includes("continuous")) tr.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
        cameras.current = inputs.map((d) => d.deviceId).filter(Boolean);
        setCaps({ torch: c.torch === true, cameras: cameras.current.length });
        setTorch(false);
        const st = tr?.getSettings();
        noteRef.current({ settings: st ? `${st.width}×${st.height} ${st.facingMode ?? ""} ${st.frameRate ?? ""}fps` : "", cameras: String(inputs.length), torch: String(c.torch === true) });
        const v = video.current;
        if (my !== gen || !v) return;
        v.srcObject = s;
        try {
          await v.play();
          if (my === gen) {
            log(`playing #${my}`);
            dispatch({ type: "playing" });
          }
        } catch (err) {
          // iOS sometimes refuses to start the video without a tap: show the button.
          if (my === gen) {
            log(`play blocked: ${(err as Error).name}`);
            noteRef.current({ error: `play: ${(err as Error).name}` });
            dispatch({ type: "playBlocked" });
          }
        }
      } catch (err) {
        if (my !== gen) return;
        log(`error #${my}: ${(err as Error).name}`);
        noteRef.current({ error: `${(err as Error).name}: ${(err as Error).message}` });
        dispatch({ type: "error", name: (err as Error).name });
      }
    };
    // The track ended while the page is visible (camera taken by another app, iOS interruption):
    // restart, but give up after 3 tries in 30 s and leave the restart button.
    const ended = () => {
      stop();
      dispatch({ type: "ended" });
      if (document.hidden) return;
      const now = Date.now();
      restarts = restarts.filter((x) => now - x < 30_000);
      if (restarts.length >= 3) return;
      restarts.push(now);
      setTimeout(() => !document.hidden && camRef.current === "paused" && start(), 500);
    };
    const hide = () => {
      if (!isLive(camRef.current)) return;
      log("hidden");
      stop();
      dispatch({ type: "hidden" });
    };
    const show = () => {
      if (document.hidden || camRef.current !== "paused") return;
      log("visible");
      start();
    };
    const onVisibility = () => (document.hidden ? hide() : show());
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    controls.current = { start };
    start();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
      controls.current = null;
      stop();
    };
  }, []);

  // Decoder: loaded only where a camera can run, once per page load (lib/decoder caches it).
  useEffect(() => {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) return;
    let alive = true;
    setDecoderState("loading");
    loadDecoder().then(
      (d) => {
        if (!alive) return;
        decoder.current = d;
        setDecoderState(d.kind);
        noteRef.current({ decoder: `${d.kind} (${d.formats.join(", ")})` });
      },
      (err) => {
        if (!alive) return;
        setDecoderState("failed");
        noteRef.current({ decoder: "failed", error: `decoder: ${String(err)}` });
      },
    );
    return () => {
      alive = false;
    };
  }, [decoderTry]);

  // Decode loop: a crop of the aiming square every 220 ms, skipped while a scan is saving.
  useEffect(() => {
    const d = decoder.current;
    if (cam !== "on" || !d) return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let stopped = false;
    let timer = 0;
    let reads = 0;
    const tick = async () => {
      const v = video.current;
      if (v && ctx && !busy.current && !document.hidden && v.readyState >= 2 && v.videoWidth) {
        const c = aimCrop(v.videoWidth, v.videoHeight);
        if (canvas.width !== c.out) canvas.width = canvas.height = c.out;
        ctx.drawImage(v, c.sx, c.sy, c.size, c.size, 0, 0, c.out, c.out);
        const t0 = performance.now();
        try {
          const [hit] = await d.detect(canvas);
          if (debugRef.current && ++reads % 5 === 0) noteRef.current({ decode: `${reads} reads · ${Math.round(performance.now() - t0)} ms · ${c.size}px→${c.out}px` });
          if (hit && !stopped) {
            noteRef.current({ last: `${hit.format} ${hit.rawValue}` });
            handleRef.current(hit.rawValue, hit.format === "qr_code" ? "camera-qr" : "camera-code128");
          }
        } catch {
          // A frame that cannot be read is skipped.
        }
      }
      if (!stopped) timer = window.setTimeout(tick, 220);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [cam, decoderState]);

  // Gun / HID barcode reader (e.g. YHD-1100LB): fast keystroke burst ending with Enter.
  useEffect(() => {
    const prefs = loadScannerPrefs();
    prefsRef.current = prefs;
    const keys = gunKeys(prefs.gunGapMs, 6, (text, _end, strokes) => {
      setHidCount((n) => n + 1);
      noteRef.current({ hid: text });
      handleRef.current(codeFromKeys(strokes) ?? text, "gun"); // key positions first: layout and Caps Lock proof
    });
    const onKey = (ev: KeyboardEvent) => {
      if (ev.target instanceof HTMLInputElement) return; // the typed field submits on its own
      keys(ev);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleTorch = () => {
    const next = !torch;
    setTorch(next);
    track.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).catch(() => setTorch(false));
  };

  const switchCamera = () => {
    const ids = cameras.current;
    if (ids.length < 2) return;
    const i = ids.indexOf(track.current?.getSettings().deviceId ?? device.current ?? "");
    device.current = ids[(i + 1) % ids.length];
    controls.current?.start();
  };

  const tapToStart = () => {
    unlockAudio();
    video.current
      ?.play()
      .then(() => dispatch({ type: "playing" }))
      .catch(() => controls.current?.start());
  };

  const retry = () => controls.current?.start();
  const off = OFF[cam];
  const offHint =
    cam === "denied" ? (platform.ios ? (platform.standalone ? t("camera.deniedStandalone") : t("camera.deniedIos")) : t("camera.deniedChrome")) : off.hint && t(off.hint);
  const showTorch = caps.torch && cam === "on";
  const showSwitch = caps.cameras > 1 && cam === "on";
  const tools = 1 + Number(showTorch) + Number(showSwitch);

  return (
    <div className="flex min-h-full flex-1 flex-col bg-[#0e1512] text-white">
      <MobileHeader title={collect?.title ?? forward?.title ?? mode?.title ?? (held ? t("titleSlot") : t("title"))} dark back={forward?.back ?? mode?.back ?? (target ? `/w/scan/ok?code=${target.code}` : "/w")} />

      {hidCount > 0 && (
        <div className="mx-4 mb-2 flex items-center justify-center gap-1.5 rounded-full bg-grade-a/20 px-3 py-1 text-[12px] font-semibold text-grade-a-bg">
          <ScanBarcode className="size-3.5" aria-hidden />
          <span>{t("hidDetected", { n: hidCount })}</span>
        </div>
      )}

      {held && held !== target?.code && (
        <div className="mx-4 mb-3 rounded-mcard bg-white/10 p-3.5 font-semibold">
          <span className="code">{held}</span> · {t("heldHint")}
        </div>
      )}
      {target && held === target.code && (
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

      <div className="relative mx-4 aspect-square overflow-hidden rounded-mcard bg-[radial-gradient(circle_at_50%_40%,#2b3530,#121916)]">
        <video ref={video} muted playsInline autoPlay aria-hidden className={cn("absolute inset-0 size-full object-cover", cam !== "on" && "opacity-0")} />
        {cam === "on" ? (
          <>
            <span className="absolute inset-[18%]">
              {["start-0 top-0 border-s-4 border-t-4 rounded-ss-xl", "end-0 top-0 border-e-4 border-t-4 rounded-se-xl", "start-0 bottom-0 border-s-4 border-b-4 rounded-es-xl", "end-0 bottom-0 border-e-4 border-b-4 rounded-ee-xl"].map((c) => (
                <span key={c} className={cn("absolute size-10 border-white", c)} />
              ))}
              {decoder.current && <span className="absolute inset-x-3 top-3 h-0.5 animate-[scan-line_2.4s_ease-in-out_infinite] bg-grade-a shadow-[0_0_12px_2px_rgb(46_154_94/0.7)]" />}
            </span>
            <span className="absolute inset-x-4 bottom-4 flex flex-col items-center gap-2 text-center text-[14px] text-white/85">
              {decoderState === "failed" ? (
                <>
                  <span className="font-semibold">{t("camera.decoderFailed")}</span>
                  <button type="button" onClick={() => setDecoderTry((n) => n + 1)} className="flex h-12 items-center gap-2 rounded-control bg-white/15 px-4 font-semibold">
                    <RefreshCw className="size-5" aria-hidden /> {t("camera.retry")}
                  </button>
                </>
              ) : decoderState === "loading" ? (
                <span className="flex items-center gap-2"><LoaderCircle className="size-4 animate-spin" aria-hidden /> {t("camera.decoderLoading")}</span>
              ) : pending ? (
                t("saving")
              ) : (
                (collect?.hint ?? mode?.hint ?? (held ? t("aimSlot") : t("aim")))
              )}
            </span>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
            <off.Icon className={cn("size-10 text-white/80", cam === "idle" && "animate-spin")} aria-hidden />
            <p className="text-[17px] leading-6 font-bold">{t(off.title)}</p>
            {offHint && <p className="text-[13px] leading-5 text-white/75">{offHint}</p>}
            {cam === "needsTap" ? (
              <button type="button" onClick={tapToStart} className={btn("primary", "lg", "mt-2 w-full")}>
                <Camera className="size-6" aria-hidden /> {t("camera.start")}
              </button>
            ) : (
              off.retry && (
                <button type="button" onClick={retry} className="mt-2 flex h-12 items-center gap-2 rounded-control bg-white/15 px-5 font-semibold">
                  <RefreshCw className="size-5" aria-hidden /> {t("camera.retry")}
                </button>
              )
            )}
          </div>
        )}
      </div>
      {cam !== "on" && <p className="mx-4 mt-2 text-center text-[13px] text-white/65">{mode ? t("cameraOffUnit") : held ? t("cameraOffSlot") : t("cameraOff")}</p>}

      {error && (
        <p role="alert" className="mx-4 mt-3 flex items-start gap-2 rounded-control bg-grade-e-fg p-3 font-semibold">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {error}
        </p>
      )}

      <div className={cn("mt-4 grid gap-3 px-4", tools === 3 ? "grid-cols-3" : tools === 2 ? "grid-cols-2" : "grid-cols-1")}>
        {showTorch && (
          <button type="button" aria-pressed={torch} onClick={toggleTorch} className={cn("flex h-14 items-center justify-center gap-2 rounded-control font-semibold", torch ? "bg-white text-[#0e1512]" : "bg-white/10")}>
            <Flashlight className="size-5" aria-hidden /> {t("torch")}
          </button>
        )}
        {showSwitch && (
          <button type="button" onClick={switchCamera} aria-label={t("camera.switch")} className="flex h-14 items-center justify-center gap-2 rounded-control bg-white/10 font-semibold">
            <SwitchCamera className="size-5" aria-hidden /> {tools === 3 ? null : t("camera.switch")}
          </button>
        )}
        <button type="button" aria-expanded={typing} onClick={() => setTyping(!typing)} className="flex h-14 items-center justify-center gap-2 rounded-control bg-white/10 font-semibold">
          <Keyboard className="size-5" aria-hidden /> {t("type")}
        </button>
      </div>

      {typing && (
        <form
          className="mt-3 flex gap-2 px-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            handle(text, "typed");
          }}
        >
          <input
            autoFocus
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            placeholder={held ? "A-R03-L2-S4" : "CE-CHR-000412"}
            aria-label={t("type")}
            dir="ltr"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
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
              {last ? <><span className="code" dir="ltr">{last}</span>{queued && <span className="block text-[12.5px] font-normal text-white/70">{t("queued")}</span>}</> : done && t.rich("done", { unit: done.unit, slot: shortLoc(done.slot), code: (c) => <span className="code">{c}</span> })}
            </div>
          </div>
        </div>
      )}

      {children}

      {debug && (
        <details className={cn("mx-4 mb-4 rounded-control bg-white/8 p-3 text-[11px] text-white/80", !(done || last || children) && "mt-auto")}>
          <summary className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold"><Bug className="size-4" aria-hidden /> {t("camera.debug")}</summary>
          <dl dir="ltr" className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono break-all">
            {Object.entries({ state: cam, decoder: decoderState, ios: String(platform.ios), ...info }).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-white/50">{k}</dt>
                <dd className="whitespace-pre-line">{v || "—"}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {flash && (
        <div key={flash.n} aria-hidden className={cn("pointer-events-none fixed inset-0 z-50 animate-[scan-flash_0.7s_ease-out_forwards]", flash.ok ? "bg-grade-a" : "bg-grade-e")} />
      )}
    </div>
  );
}

/** What the viewfinder shows while the camera is not running (the denied hint depends on the phone). */
const OFF = {
  idle: { Icon: LoaderCircle, title: "camera.idle", hint: "", retry: false },
  asking: { Icon: Camera, title: "camera.asking", hint: "camera.askingHint", retry: false },
  needsTap: { Icon: Camera, title: "camera.needsTap", hint: "", retry: false },
  on: { Icon: Camera, title: "camera.idle", hint: "", retry: false },
  paused: { Icon: Camera, title: "camera.paused", hint: "camera.pausedHint", retry: true },
  denied: { Icon: Lock, title: "camera.denied", hint: "", retry: true },
  notFound: { Icon: CameraOff, title: "camera.notFound", hint: "", retry: true },
  busy: { Icon: CameraOff, title: "camera.busy", hint: "camera.busyHint", retry: true },
  insecure: { Icon: ShieldAlert, title: "camera.insecure", hint: "camera.insecureHint", retry: false },
  unsupported: { Icon: CameraOff, title: "camera.unsupported", hint: "", retry: false },
  failed: { Icon: CameraOff, title: "camera.failed", hint: "", retry: true },
} as const satisfies Record<CameraState, { Icon: unknown; title: `camera.${string}`; hint: `camera.${string}` | ""; retry: boolean }>;

export function ScanFeedback({ ok }: { ok: boolean }) {
  useEffect(() => feedback(ok), [ok]);
  return null;
}
