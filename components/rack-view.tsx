"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import { Link, useRouter } from "@/i18n/routing";
import { Card, GRADE_CLS, GradeBadge, Progress, SlotCard, StatusPill, TimelineItem, btn, cn, type MoveKind } from "@/components/ui";
import { ProductVisual } from "@/components/product-visual";
import { putAwayMany } from "@/lib/actions";
import { shortLoc } from "@/lib/format";
import type { Grade } from "@/lib/data";

export type RackSlot = {
  code: string;
  level: number;
  slot: number;
  cap: number;
  qty: number;
  itemTypeId: string | null;
  name: string | null;
  grade: Grade | null;
  mix: [Grade, number][];
  units: { code: string; grade: Grade }[];
};
export type Waiting = { key: string; itemTypeId: string; name: string; grade: Grade; codes: string[]; suggested: string | null };

// Illustration geometry (SVG units, 1000 × 640): 3 levels × 4 slots, top level first.
const UPRIGHTS = [70, 297, 524, 751, 978];
const BEAMS = [200, 380, 560];
const BAY_W = 209;

export function RackView({
  rack,
  racks,
  slots,
  waiting,
  activity,
}: {
  rack: string;
  racks: string[];
  slots: RackSlot[];
  waiting: Waiting[];
  activity: { id: string; kind: MoveKind; title: string; meta: string }[];
}) {
  const t = useTranslations("rack");
  const e = useTranslations("errors");
  const router = useRouter();
  const [sel, setSel] = useState(slots.find((s) => s.qty > 0)?.code ?? slots[0]?.code);
  const [zoom, setZoom] = useState(1);
  const [over, setOver] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const selected = slots.find((s) => s.code === sel);
  const total = slots.reduce((a, s) => [a[0] + s.qty, a[1] + s.cap], [0, 0]);

  function assign(key: string, slotCode: string) {
    const w = waiting.find((x) => x.key === key);
    const target = slots.find((s) => s.code === slotCode) ?? { cap: Infinity, qty: 0 };
    if (!w) return;
    // As many as fit; the database still checks capacity and grade on every move.
    const codes = w.codes.slice(0, Math.max(0, target.cap - target.qty));
    if (!codes.length) {
      setMessage({ ok: false, text: e("full") });
      return;
    }
    startTransition(async () => {
      const r = await putAwayMany(codes.map((unit) => ({ id: crypto.randomUUID(), unit })), slotCode);
      setMessage(r.error ? { ok: false, text: `${t("moved", { n: r.moved, slot: shortLoc(slotCode) })} · ${e(r.error)}` } : { ok: true, text: t("moved", { n: r.moved, slot: shortLoc(slotCode) }) });
      setSel(slotCode);
      router.refresh();
    });
  }

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card pad={false} className="self-start overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2.5">
            <div className="flex overflow-hidden rounded-control border border-border">
              <button type="button" className="grid size-9 place-items-center hover:bg-bg" aria-label={t("zoomIn")} onClick={() => setZoom((z) => Math.min(1.5, z + 0.125))}>
                <ZoomIn className="size-[18px]" aria-hidden />
              </button>
              <button type="button" className="grid size-9 place-items-center border-x border-border hover:bg-bg" aria-label={t("zoomOut")} onClick={() => setZoom((z) => Math.max(0.75, z - 0.125))}>
                <ZoomOut className="size-[18px]" aria-hidden />
              </button>
              <button type="button" className="grid size-9 place-items-center hover:bg-bg" aria-label={t("fit")} onClick={() => setZoom(1)}>
                <Maximize className="size-[18px]" aria-hidden />
              </button>
            </div>
            <span className="text-[12.5px] tabular-nums text-faint">{Math.round(zoom * 100)} %</span>
            <label className="ms-auto flex items-center gap-2 text-[12.5px] text-muted">
              {t("rackPicker")}
              <select
                value={rack}
                onChange={(ev) => router.push(`/racks?rack=${ev.target.value}`)}
                className="code h-9 rounded-control border border-border bg-surface px-2"
              >
                {racks.map((r) => <option key={r} value={r}>{shortLoc(r)}</option>)}
              </select>
            </label>
            <StatusPill tone="neutral">{t("occupancy", { pct: total[1] ? Math.round((total[0] / total[1]) * 100) : 0 })}</StatusPill>
          </div>

          <div className="max-h-[680px] overflow-auto">
            {/* A physical rack does not mirror with the reading direction. */}
            <div dir="ltr" className="relative min-w-[740px]" style={{ zoom }}>
              <RackDrawing slots={slots} />
              {slots.map((x) => {
                const row = 3 - x.level;
                const col = x.slot - 1;
                if (row < 0 || row > 2 || col < 0 || col > 3) return null;
                return (
                  <SlotCard
                    key={x.code}
                    code={shortLoc(x.code)}
                    name={x.qty ? (x.name ?? undefined) : undefined}
                    qty={x.qty}
                    cap={x.cap}
                    grade={x.grade ?? undefined}
                    selected={x.code === sel}
                    assignLabel={t("assign")}
                    disabled={pending}
                    onClick={() => setSel(x.code)}
                    onDragOver={(ev) => {
                      ev.preventDefault();
                      setOver(x.code);
                    }}
                    onDragLeave={() => setOver(null)}
                    onDrop={(ev) => {
                      ev.preventDefault();
                      setOver(null);
                      assign(ev.dataTransfer.getData("text/plain"), x.code);
                    }}
                    className={cn("absolute -translate-x-1/2", over === x.code && "scale-105 ring-2 ring-primary")}
                    style={{ left: `${((UPRIGHTS[col] + 18 + BAY_W / 2) / 1000) * 100}%`, top: `${((BEAMS[row] - 148) / 640) * 100}%` }}
                  />
                );
              })}
            </div>
          </div>
        </Card>

        <div className="grid content-start gap-4">
          {selected && (
            <Card
              title={<span className="code text-[14px]">{shortLoc(selected.code)}</span>}
              action={selected.qty ? <StatusPill tone="green">{t("inUse")}</StatusPill> : <StatusPill tone="neutral">{t("empty")}</StatusPill>}
            >
              {selected.qty ? (
                <>
                  <div className="flex gap-3">
                    <ProductVisual
                      categoryPrefix={selected.units[0]?.code.match(/^CE-([A-Z]{3})-/)?.[1]}
                      name={selected.name}
                      className="size-14 shrink-0 rounded-control border border-border"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold" dir="auto">{selected.name}</div>
                      <div className="text-muted">{t("qty", { qty: selected.qty, cap: selected.cap })}</div>
                    </div>
                  </div>
                  <Progress className="mt-3" value={selected.qty} max={selected.cap} />
                  <div className="label mb-2 mt-4">{t("gradeMix")}</div>
                  <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                    {selected.mix.map(([g, n]) => <span key={g} className={GRADE_CLS[g].dot} style={{ flex: n }} />)}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-3 text-[12.5px] text-muted">
                    {selected.mix.map(([g, n]) => (
                      <span key={g} className="inline-flex items-center gap-1">
                        <GradeBadge grade={g} variant="letter" /> × {n}
                      </span>
                    ))}
                  </div>
                  <div className="label mb-1 mt-4">{t("units")}</div>
                  <ul className="divide-y divide-border">
                    {selected.units.map((u) => (
                      <li key={u.code}>
                        <Link href={`/units/${u.code}`} className="flex items-center justify-between py-1.5 hover:text-primary">
                          <span className="code">{u.code}</span>
                          <GradeBadge grade={u.grade} variant="letter" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                  {selected.qty > selected.units.length && <div className="mt-1 text-[12.5px] text-faint">{t("moreUnits", { n: selected.qty - selected.units.length })}</div>}
                </>
              ) : (
                <p className="text-muted">{t("emptyHint")}</p>
              )}
            </Card>
          )}

          <Card title={t("activity")}>
            {activity.length ? (
              <ol>
                {activity.map((a) => <TimelineItem key={a.id} kind={a.kind} title={a.title} meta={a.meta} />)}
              </ol>
            ) : (
              <p className="text-muted">{t("noActivity")}</p>
            )}
          </Card>
        </div>
      </div>

      <Card className="mt-4" title={t("waitingTitle", { n: waiting.reduce((a, w) => a + w.codes.length, 0) })} action={<span className="text-[12.5px] text-faint">{t("dragHint")}</span>}>
        {message && (
          <p role="status" className={cn("reveal mb-3 rounded-control px-3 py-2 font-semibold", message.ok ? "bg-grade-a-bg text-grade-a-fg" : "bg-grade-e-bg text-grade-e-fg")}>
            {message.text}
          </p>
        )}
        {waiting.length === 0 ? (
          <p className="text-muted">{t("allStored")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {waiting.map((w) => (
              <div
                key={w.key}
                draggable={!pending}
                onDragStart={(ev) => ev.dataTransfer.setData("text/plain", w.key)}
                className="flex cursor-grab gap-3 rounded-card border border-border bg-surface p-3 active:cursor-grabbing"
              >
                {/* The product thumbnail gives way on the narrowest phones so the put-away button keeps its width. */}
                <ProductVisual
                  categoryPrefix={w.codes[0]?.match(/^CE-([A-Z]{3})-/)?.[1]}
                  name={w.name}
                  className="size-16 shrink-0 rounded-control border border-border max-[380px]:hidden"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold" dir="auto">{w.name}</div>
                  <div className="code text-muted">{w.codes[0]}{w.codes.length > 1 && ` +${w.codes.length - 1}`}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <GradeBadge grade={w.grade} />
                    <span className="text-[12.5px] text-muted">× {w.codes.length}</span>
                  </div>
                  {w.suggested ? (
                    <button type="button" disabled={pending} className={btn("primary", "sm", "mt-2.5 w-full")} onClick={() => assign(w.key, w.suggested!)}>
                      {t("assignTo")} <span className="code">{shortLoc(w.suggested)}</span>
                    </button>
                  ) : (
                    <p className="mt-2.5 text-[12.5px] text-faint">{t("noSuggestion")}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

function RackDrawing({ slots }: { slots: RackSlot[] }) {
  return (
    <svg viewBox="0 0 1000 640" className="block w-full" aria-hidden>
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef0ec" />
          <stop offset="1" stopColor="#e2e5df" />
        </linearGradient>
        <linearGradient id="upright" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#3a6dad" />
          <stop offset="1" stopColor="#24497e" />
        </linearGradient>
        <pattern id="holes" width="18" height="14" patternUnits="userSpaceOnUse">
          <rect x="7" y="4" width="4" height="6" rx="1" fill="#1b3a66" opacity="0.55" />
        </pattern>
      </defs>
      <rect width="1000" height="600" fill="url(#wall)" />
      <rect y="600" width="1000" height="40" fill="#d4d8d1" />
      {[100, 300, 500, 700, 900].map((x) => (
        <line key={x} x1={x} y1="600" x2={x + (x - 500) * 0.25} y2="640" stroke="#c4c9c1" strokeWidth="1.5" />
      ))}
      <line x1="0" y1="600" x2="1000" y2="600" stroke="#bfc5bc" strokeWidth="2" />

      {/* Goods on each level: a pallet plus a stack sized by fill. */}
      {slots.map((x) => {
        const row = 3 - x.level;
        const col = x.slot - 1;
        if (!x.qty || row < 0 || row > 2 || col < 0 || col > 3) return null;
        const beam = BEAMS[row];
        const left = UPRIGHTS[col] + 18 + 14;
        const w = BAY_W - 28;
        const h = 18 + Math.min(1, x.qty / (x.cap || 1)) * 74;
        return (
          <g key={x.code}>
            <rect x={left} y={beam - 9} width={w} height="9" fill="#a77b4f" />
            <rect x={left + 6} y={beam - 9 - h} width={w - 12} height={h} rx="3" fill="#d8cfbe" />
            {Array.from({ length: Math.floor(h / 18) }, (_, k) => (
              <line key={k} x1={left + 6} x2={left + w - 6} y1={beam - 9 - (k + 1) * 18} y2={beam - 9 - (k + 1) * 18} stroke="#c3b79f" strokeWidth="1.5" />
            ))}
          </g>
        );
      })}

      {UPRIGHTS.map((x) => (
        <g key={x}>
          <rect x={x} y="30" width="18" height="572" fill="url(#upright)" />
          <rect x={x} y="30" width="18" height="572" fill="url(#holes)" />
          <rect x={x - 6} y="596" width="30" height="7" fill="#1b3a66" />
        </g>
      ))}
      {BEAMS.concat(40).map((y) =>
        UPRIGHTS.slice(0, -1).map((x) => (
          <g key={`${x}-${y}`}>
            <rect x={x + 18} y={y} width={BAY_W} height="14" fill="var(--color-rack-beam)" />
            <rect x={x + 18} y={y} width={BAY_W} height="3" fill="#f39a4c" />
          </g>
        )),
      )}
      {["L3", "L2", "L1"].map((l, i) => (
        <text key={l} x="34" y={BEAMS[i] - 60} textAnchor="middle" fontSize="15" fontWeight="700" fill="#5b6862">{l}</text>
      ))}
      {[1, 2, 3, 4].map((n, i) => (
        <text key={n} x={UPRIGHTS[i] + 18 + BAY_W / 2} y="628" textAnchor="middle" fontSize="14" fontWeight="600" fill="#5b6862">S{n}</text>
      ))}
    </svg>
  );
}
