"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Check, Flashlight, Keyboard } from "lucide-react";
import { useRouter } from "@/i18n/routing";
import { GunChip, btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { ITEMS, SCANS, nameIn } from "@/lib/data";

/** A gun or the camera may send the label's full URL (…/i/CE-CHR-000412); keep just the code. */
export const extractCode = (raw: string) => (raw.match(/CE-[A-Z]{3}-\d{6}/i)?.[0] ?? raw.trim()).toUpperCase();

export function Scanner() {
  const t = useTranslations("worker.scan");
  const locale = useLocale();
  const router = useRouter();
  const [torch, setTorch] = useState(false);
  const [typing, setTyping] = useState(false);
  const [code, setCode] = useState("");

  const go = (c: string) => {
    const s = SCANS[c];
    router.push(s && !s.refused ? `/w/scan/ok?code=${c}` : `/w/scan/refused?code=${encodeURIComponent(c)}`);
  };

  return (
    <div className="flex min-h-full flex-1 flex-col bg-[#0e1512] text-white">
      <MobileHeader title={t("title")} dark right={<GunChip dark />} />
      <button
        type="button"
        onClick={() => go("CE-CHR-000415")}
        className={cn("relative mx-4 mt-2 aspect-square overflow-hidden rounded-mcard", torch ? "bg-[radial-gradient(circle_at_50%_40%,#56635c,#1d2622)]" : "bg-[radial-gradient(circle_at_50%_40%,#2b3530,#121916)]")}
        aria-label={t("simulate")}
      >
        <span className="absolute inset-[18%]">
          {["start-0 top-0 border-s-4 border-t-4 rounded-ss-xl", "end-0 top-0 border-e-4 border-t-4 rounded-se-xl", "start-0 bottom-0 border-s-4 border-b-4 rounded-es-xl", "end-0 bottom-0 border-e-4 border-b-4 rounded-ee-xl"].map((c) => (
            <span key={c} className={cn("absolute size-10 border-white", c)} />
          ))}
          <span className="absolute inset-x-3 top-3 h-0.5 animate-[scan-line_2.4s_ease-in-out_infinite] bg-grade-a shadow-[0_0_12px_2px_rgb(46_154_94/0.7)]" />
        </span>
        <span className="absolute inset-x-0 bottom-4 text-center text-[14px] text-white/80">{t("aim")}</span>
      </button>
      <p className="mt-2 text-center text-[12px] text-white/50">{t("simulateHint")}</p>

      <div className="mt-4 grid grid-cols-2 gap-3 px-4">
        <button type="button" aria-pressed={torch} onClick={() => setTorch(!torch)} className={cn("flex h-14 items-center justify-center gap-2 rounded-control font-semibold", torch ? "bg-white text-[#0e1512]" : "bg-white/10")}>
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
            if (code.trim()) go(extractCode(code));
          }}
        >
          <input
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="CE-CHR-000412"
            aria-label={t("type")}
            dir="ltr"
            autoCapitalize="characters"
            className="h-16 min-w-0 flex-1 rounded-control bg-white px-4 font-mono text-[16px] text-text"
          />
          <button type="submit" className={btn("primary", "lg")}>{t("ok")}</button>
        </form>
      )}

      <div className="mt-auto p-4">
        <div className="label mb-2 text-white/60">{t("last")}</div>
        <div className="flex items-center gap-3 rounded-mcard bg-white/8 p-3">
          <span className="grid size-10 place-items-center rounded-full bg-grade-a text-white"><Check className="size-5" aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold" dir="auto">{nameIn(ITEMS.napoleon, locale)}</div>
            <div className="code text-white/60">CE-CHR-000412 · 10:42</div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Workers should not need to read the screen: vibration plus a beep on every scan result. */
export function ScanFeedback({ ok }: { ok: boolean }) {
  useEffect(() => {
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
      if (ok) beep(0, 1320);
      else {
        beep(0, 220);
        beep(0.2, 220);
      }
      setTimeout(() => ctx.close(), 600);
    } catch {
      // Audio can be blocked until the first user gesture; vibration still fires.
    }
  }, [ok]);
  return null;
}
