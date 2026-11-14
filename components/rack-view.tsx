"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Maximize, MessageCircle, Phone, ZoomIn, ZoomOut } from "lucide-react";
import { Avatar, Card, GRADE_CLS, GradeBadge, Photo, Progress, SlotCard, StatusPill, TimelineItem, btn, cn } from "@/components/ui";
import { ITEMS, PEOPLE, nameIn, type Grade, type Name } from "@/lib/data";

type Slot = { code: string; item?: Name; qty: number; cap: number; grade?: Grade };
type Waiting = { id: string; item: Name; first: string; qty: number; grade: Grade; slot: string };

const s = (lv: number, n: number, item: Name | undefined, qty: number, cap: number, grade?: Grade): Slot => ({
  code: `A-R03-L${lv}-S${n}`, item, qty, cap, grade,
});

// Top level first, as the rack is drawn.
const INITIAL: Slot[] = [
  s(3, 1, ITEMS.napoleon, 24, 24, "A"), s(3, 2, ITEMS.napoleon, 20, 24, "B"), s(3, 3, undefined, 0, 24), s(3, 4, ITEMS.chiavari, 30, 32, "A"),
  s(2, 1, ITEMS.chiavari, 32, 32, "A"), s(2, 2, ITEMS.chiavariClear, 18, 24, "B"), s(2, 3, ITEMS.cover, 40, 60, "B"), s(2, 4, ITEMS.napoleon, 18, 24, "A"),
  s(1, 1, ITEMS.folding, 16, 20, "C"), s(1, 2, undefined, 0, 20), s(1, 3, ITEMS.bench, 6, 8, "B"), s(1, 4, ITEMS.stool, 12, 16, "A"),
];

const WAITING: Waiting[] = [
  { id: "w1", item: ITEMS.napoleon, first: "CE-CHR-000415", qty: 6, grade: "B", slot: "A-R03-L2-S4" },
  { id: "w2", item: ITEMS.chiavari, first: "CE-CHR-000902", qty: 8, grade: "A", slot: "A-R03-L3-S3" },
  { id: "w3", item: ITEMS.stool, first: "CE-CHR-001207", qty: 4, grade: "A", slot: "A-R03-L1-S4" },
];

// Unit list of the selected slot (A-R03-L2-S4): 9 × A, 7 × B, 2 × C.
const SLOT_UNITS: { code: string; grade: Grade }[] = [
  { code: "CE-CHR-000412", grade: "A" },
  { code: "CE-CHR-000413", grade: "A" },
  { code: "CE-CHR-000418", grade: "B" },
  { code: "CE-CHR-000421", grade: "B" },
  { code: "CE-CHR-000433", grade: "C" },
];
const MIX: [Grade, number][] = [["A", 9], ["B", 7], ["C", 2]];

// Illustration geometry (SVG units, 1000 × 640).
const UPRIGHTS = [70, 297, 524, 751, 978];
const BEAMS = [200, 380, 560]; // under level 3, 2, 1
const BAY_W = 209;

export function RackView() {
  const t = useTranslations("rack");
  const locale = useLocale();
  const [slots, setSlots] = useState(INITIAL);
  const [waiting, setWaiting] = useState(WAITING);
  const [sel, setSel] = useState("A-R03-L2-S4");
  const [zoom, setZoom] = useState(1);
  const [over, setOver] = useState<string | null>(null);
  const selected = slots.find((x) => x.code === sel)!;

  function assign(id: string, code: string) {
    const w = waiting.find((x) => x.id === id);
    const target = slots.find((x) => x.code === code);
    if (!w || !target) return;
    // A slot holds one item type; refuse a different one or an overflow.
    if ((target.item && target.item !== w.item) || target.qty + w.qty > target.cap) return;
    setSlots(slots.map((x) => (x.code === code ? { ...x, item: w.item, qty: x.qty + w.qty, grade: x.grade ?? w.grade } : x)));
    setWaiting(waiting.filter((x) => x.id !== id));
    setSel(code);
  }

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card pad={false} className="self-start overflow-hidden">
          <div className="flex items-center gap-3 border-b border-border px-4 py-2.5">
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
            <StatusPill tone="neutral" className="ms-auto">
              {t("occupancy", { pct: Math.round((slots.reduce((a, x) => a + x.qty, 0) / slots.reduce((a, x) => a + x.cap, 0)) * 100) })}
            </StatusPill>
          </div>

          <div className="max-h-[680px] overflow-auto">
            {/* A physical rack does not mirror with the reading direction. */}
            <div dir="ltr" className="relative min-w-[740px]" style={{ zoom }}>
              <RackDrawing slots={slots} />
              {slots.map((x, i) => {
                const col = i % 4;
                const row = Math.floor(i / 4);
                const left = ((UPRIGHTS[col] + 18 + BAY_W / 2) / 1000) * 100;
                const top = ((BEAMS[row] - 148) / 640) * 100;
                return (
                  <SlotCard
                    key={x.code}
                    code={x.code}
                    name={x.item && nameIn(x.item, locale)}
                    qty={x.qty}
                    cap={x.cap}
                    grade={x.grade}
                    selected={x.code === sel}
                    assignLabel={t("assign")}
                    onClick={() => setSel(x.code)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOver(x.code);
                    }}
                    onDragLeave={() => setOver(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setOver(null);
                      assign(e.dataTransfer.getData("text/plain"), x.code);
                    }}
                    className={cn("absolute -translate-x-1/2", over === x.code && "scale-105 ring-2 ring-primary")}
                    style={{ left: `${left}%`, top: `${top}%` }}
                  />
                );
              })}
            </div>
          </div>
        </Card>

        <div className="grid content-start gap-4">
          <Card title={<span className="code text-[14px]">{selected.code}</span>} action={selected.item ? <StatusPill tone="green">{t("inUse")}</StatusPill> : <StatusPill tone="neutral">{t("empty")}</StatusPill>}>
            {selected.item ? (
              <>
                <div className="flex gap-3">
                  <Photo className="size-14 shrink-0 rounded-control" />
                  <div className="min-w-0">
                    <div className="font-semibold" dir="auto">{nameIn(selected.item, locale)}</div>
                    <div className="text-muted">{t("qty", { qty: selected.qty, cap: selected.cap })}</div>
                  </div>
                </div>
                <Progress className="mt-3" value={selected.qty} max={selected.cap} />
                {selected.code === "A-R03-L2-S4" && (
                  <>
                    <div className="label mb-2 mt-4">{t("gradeMix")}</div>
                    <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                      {MIX.map(([g, n]) => (
                        <span key={g} className={GRADE_CLS[g].dot} style={{ flex: n }} />
                      ))}
                    </div>
                    <div className="mt-2 flex gap-3 text-[12.5px] text-muted">
                      {MIX.map(([g, n]) => (
                        <span key={g} className="inline-flex items-center gap-1">
                          <GradeBadge grade={g} variant="letter" /> × {n}
                        </span>
                      ))}
                    </div>
                    <div className="label mb-1 mt-4">{t("units")}</div>
                    <ul className="divide-y divide-border">
                      {SLOT_UNITS.map((u) => (
                        <li key={u.code} className="flex items-center justify-between py-1.5">
                          <span className="code">{u.code}</span>
                          <GradeBadge grade={u.grade} variant="letter" />
                        </li>
                      ))}
                    </ul>
                    <div className="mt-1 text-[12.5px] text-faint">{t("moreUnits", { n: selected.qty - SLOT_UNITS.length })}</div>
                  </>
                )}
              </>
            ) : (
              <p className="text-muted">{t("emptyHint")}</p>
            )}
          </Card>

          <Card title={t("zoneLead")}>
            <div className="flex items-center gap-3">
              <Avatar name={PEOPLE.lead} />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{PEOPLE.lead}</div>
                <div className="text-[12.5px] text-faint">{t("leadRole")}</div>
              </div>
              <a href={`tel:${PEOPLE.leadPhone.replace(/\s/g, "")}`} className={btn("secondary", "icon")} aria-label={t("call")}>
                <Phone className="size-4" aria-hidden />
              </a>
              <a href={`https://wa.me/${PEOPLE.leadPhone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className={btn("secondary", "icon")} aria-label="WhatsApp">
                <MessageCircle className="size-4" aria-hidden />
              </a>
            </div>
            <div className="code mt-2 text-muted">{PEOPLE.leadPhone}</div>
          </Card>

          <Card title={t("activity")}>
            <ol>
              <TimelineItem kind="put_away" title={t("act1")} meta={`10:42 · ${PEOPLE.worker}`} />
              <TimelineItem kind="pick" title={t("act2")} meta={`09:15 · ${PEOPLE.worker2}`} />
              <TimelineItem kind="inspect" title={t("act3")} meta={`${t("yesterday")} 17:30 · ${PEOPLE.worker}`}>
                <GradeBadge grade="B" variant="letter" /> <span className="inline-block rtl:-scale-x-100">→</span> <GradeBadge grade="D" variant="letter" provisional />
              </TimelineItem>
              <TimelineItem kind="count" title={t("act4")} meta={`${t("yesterday")} 15:02 · ${PEOPLE.lead}`} />
            </ol>
          </Card>
        </div>
      </div>

      <Card className="mt-4" title={t("waitingTitle", { n: waiting.length })} action={<span className="text-[12.5px] text-faint">{t("dragHint")}</span>}>
        {waiting.length === 0 ? (
          <p className="text-muted">{t("allStored")}</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            {waiting.map((w) => (
              <div
                key={w.id}
                draggable
                onDragStart={(e) => e.dataTransfer.setData("text/plain", w.id)}
                className="flex cursor-grab gap-3 rounded-card border border-border bg-surface p-3 active:cursor-grabbing"
              >
                <Photo className="size-16 shrink-0 rounded-control" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold" dir="auto">{nameIn(w.item, locale)}</div>
                  <div className="code text-muted">{w.first} +{w.qty - 1}</div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <GradeBadge grade={w.grade} />
                    <span className="text-[12.5px] text-muted">× {w.qty}</span>
                  </div>
                  <button type="button" className={btn("primary", "sm", "mt-2.5 w-full")} onClick={() => assign(w.id, w.slot)}>
                    {t("assignTo")} <span className="code">{w.slot}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

function RackDrawing({ slots }: { slots: Slot[] }) {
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
      {slots.map((x, i) => {
        if (!x.qty) return null;
        const col = i % 4;
        const beam = BEAMS[Math.floor(i / 4)];
        const left = UPRIGHTS[col] + 18 + 14;
        const w = BAY_W - 28;
        const h = 18 + (x.qty / x.cap) * 74;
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
