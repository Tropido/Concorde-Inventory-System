"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { CheckCircle2, X } from "lucide-react";
import { Scanner } from "@/components/scanner";
import { Busy, btn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { countSlot, type CountResult } from "@/lib/actions";
import { shortLoc } from "@/lib/format";
import { isLocationCode } from "@/lib/scan";

/**
 * Cycle count: scan a slot, then everything in it. The expected number is only shown afterwards, so
 * the worker counts what is there, not what the app says.
 */
export function CountSlot() {
  const t = useTranslations("worker.count");
  const e = useTranslations("errors");
  const s = useTranslations("worker.scan");
  const [slot, setSlot] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [result, setResult] = useState<CountResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = useRef<string | null>(null);

  const restart = () => {
    setSlot(null);
    setCodes([]);
    setResult(null);
    setError(null);
    id.current = null;
  };
  const save = () => {
    id.current ??= crypto.randomUUID(); // resent after a dropped connection: the same count
    startTransition(async () => {
      const r = await countSlot(id.current!, slot!, codes).catch(() => ({ ok: false, error: "failed" }) as const);
      setError(r.ok ? null : e(r.error));
      if (r.ok) setResult(r.count!);
    });
  };

  if (result) {
    const clean = !result.missing.length && !result.moved.length && !result.refused.length;
    const list = (title: string, items: string[]) =>
      items.length > 0 && (
        <section className="rounded-mcard border border-border bg-surface p-4">
          <h2 className="font-bold">{title}</h2>
          <ul className="mt-2 space-y-1">{items.map((x) => <li key={x} className="code">{x}</li>)}</ul>
        </section>
      );
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="reveal flex-1 space-y-4 px-4 pt-6" role="status">
          <div className="text-center">
            <CheckCircle2 className="mx-auto size-14 text-grade-a-fg" aria-hidden />
            <h1 className="mt-3 text-mtitle">{t(clean ? "clean" : "differences")}</h1>
            <p className="text-muted"><span className="code">{shortLoc(slot!)}</span> · {t("summary", { found: codes.length, expected: result.expected })}</p>
          </div>
          {list(t("missing"), result.missing)}
          {list(t("moved"), result.moved)}
          {list(t("refused"), result.refused.map((r) => `${r.code} · ${e(r.reason)}`))}
        </div>
        <div className="p-4"><button type="button" onClick={restart} className={btn("primary", "lg", "w-full")}>{t("nextSlot")}</button></div>
      </>
    );
  }

  return (
    <Scanner
      collect={{
        title: slot ? t("titleUnits", { slot: shortLoc(slot) }) : t("title"),
        hint: t(slot ? "aimUnits" : "aimSlot"),
        onCode: (code) => {
          if (pending) return s("wait");
          setError(null);
          if (!slot) {
            if (!isLocationCode(code)) return t("slotFirst");
            setSlot(code);
          } else if (isLocationCode(code)) return t("finishFirst", { slot: shortLoc(slot) });
          else setCodes((c) => (c.includes(code) ? c : [...c, code]));
          return null;
        },
      }}
    >
      {slot && (
        <div className="mt-auto space-y-3 p-4">
          {error && <p role="alert" className="rounded-control bg-grade-e-fg p-3 font-semibold">{error}</p>}
          <div className="flex items-baseline justify-between" role="status">
            <span className="font-semibold">{t("counted")}</span>
            <span className="text-[28px] font-bold tabular-nums">{codes.length}</span>
          </div>
          <ul className="flex max-h-28 flex-wrap gap-2 overflow-y-auto">
            {codes.map((c) => (
              <li key={c}>
                <button type="button" disabled={pending} onClick={() => setCodes((x) => x.filter((y) => y !== c))} aria-label={t("removeCode", { code: c })} className="flex h-9 items-center gap-1.5 rounded-control bg-white/10 px-2.5">
                  <span className="code">{c}</span> <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" disabled={pending} onClick={save} aria-busy={pending} className={btn("primary", "lg", "w-full")}><Busy on={pending} />{t(codes.length ? "finish" : "finishEmpty")}</button>
          <button type="button" disabled={pending} onClick={restart} className="h-12 w-full font-semibold text-white/80">{t("cancel")}</button>
        </div>
      )}
    </Scanner>
  );
}
