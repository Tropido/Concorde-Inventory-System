"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { useRouter } from "@/i18n/routing";
import { Busy, Card, Progress, StatusPill, btn, field as fieldStyle } from "@/components/ui";
import { setLine } from "@/lib/actions";

export type Line = { itemTypeId: string; name: string; quantity: number; picked: number; free: number };

const field = fieldStyle("md");

/** Reservation lines with their availability for the event's dates; editable until units leave. */
export function EventLines({
  eventId,
  lines,
  types,
  editable,
}: {
  eventId: string;
  lines: Line[];
  types: { id: string; name: string; free: number; premium: boolean; blocked: boolean }[];
  editable: boolean;
}) {
  const t = useTranslations("event");
  const e = useTranslations("errors");
  const router = useRouter();
  const [type, setType] = useState("");
  const [qty, setQty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const save = (itemTypeId: string, quantity: number) =>
    startTransition(async () => {
      const r = await setLine(eventId, itemTypeId, quantity);
      setError(r.ok ? null : e(r.error));
      if (r.ok) setType("");
      router.refresh();
    });
  const offered = types.filter((x) => !lines.some((l) => l.itemTypeId === x.id));

  return (
    <Card title={t("linesTitle")} action={<span className="text-[12.5px] text-faint">{t("linesHint")}</span>} pad={false}>
      {error && <p role="alert" className="reveal mx-5 mb-3 rounded-control bg-grade-e-bg px-3 py-2 font-semibold text-grade-e-fg">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px]">
          <thead>
            <tr className="border-y border-border bg-bg/60">
              {(["line", "qty", "avail", "picked", "status"] as const).map((h) => <th key={h} className="label px-5 py-2.5 text-start">{t(`col.${h}`)}</th>)}
              {editable && <th />}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.itemTypeId} className="border-b border-border">
                <td className="px-5 py-3 font-semibold" dir="auto">{l.name}</td>
                <td className="px-5 py-3">
                  {editable ? (
                    <input
                      type="number"
                      min={Math.max(1, l.picked)}
                      defaultValue={l.quantity}
                      disabled={pending}
                      aria-label={t("col.qty")}
                      onBlur={(ev) => {
                        const v = Math.round(Number(ev.target.value));
                        if (v >= 1 && v !== l.quantity) save(l.itemTypeId, v);
                      }}
                      className={`${field} w-24 tabular-nums`}
                    />
                  ) : (
                    <span className="tabular-nums">× {l.quantity}</span>
                  )}
                </td>
                <td className="px-5 py-3 tabular-nums">{l.free}</td>
                <td className="px-5 py-3">
                  <Progress value={l.picked} max={l.quantity} />
                  <div className="mt-1 text-[12px] tabular-nums text-faint">{l.picked}/{l.quantity}</div>
                </td>
                <td className="px-5 py-3">
                  {l.free >= l.quantity ? <StatusPill tone="green">{t("status.available")}</StatusPill> : <StatusPill tone="red">{t("status.short", { n: l.quantity - Math.max(0, l.free) })}</StatusPill>}
                </td>
                {editable && (
                  <td className="px-3 py-3 text-end">
                    {l.picked === 0 && (
                      <button type="button" disabled={pending} className={btn("ghost", "icon")} aria-label={t("removeLine", { name: l.name })} onClick={() => save(l.itemTypeId, 0)}>
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {lines.length === 0 && (
              <tr><td colSpan={6} className="px-5 py-6 text-center text-muted">{t("noLines")}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {editable && (
        <form
          className="flex flex-wrap items-end gap-3 border-t border-border p-5"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (type && qty >= 1) save(type, qty);
          }}
        >
          <label className="grid min-w-0 flex-1 gap-1.5">
            <span className="label">{t("addItem")}</span>
            <select value={type} onChange={(ev) => setType(ev.target.value)} required className={`${field} w-full`}>
              <option value="">{t("chooseItem")}</option>
              {offered.map((x) => <option key={x.id} value={x.id} disabled={x.blocked}>{x.premium && "★ "}{x.name} — {x.blocked ? t("premiumBlocked") : t("freeCount", { n: x.free })}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">
            <span className="label">{t("col.qty")}</span>
            <input type="number" min={1} value={qty} onChange={(ev) => setQty(Math.round(Number(ev.target.value)))} className={`${field} w-24 tabular-nums`} />
          </label>
          <button type="submit" disabled={pending || !type} aria-busy={pending} className={btn("primary")}><Busy on={pending} />{t("addLine")}</button>
        </form>
      )}
    </Card>
  );
}
