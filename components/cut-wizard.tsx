"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Minus, Plus, Printer, Scissors } from "lucide-react";
import { Link } from "@/i18n/routing";
import { GRADE_CLS, GradeBadge, StatusPill, btn, cn } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { cut } from "@/lib/actions";
import { layout } from "@/lib/cut";
import { num, type Grade } from "@/lib/data";

const field = "h-12 w-full rounded-control border border-border bg-surface px-3 text-[16px] tabular-nums focus:outline-2 focus:outline-primary";

export function CutWizard({
  parent,
  types,
}: {
  parent: { code: string; name: string; typeId: string; l: number; w: number; t: number | null; grade: Grade };
  types: { id: string; name: string; l: number | null; w: number | null }[];
}) {
  const t = useTranslations("worker.cut");
  const e = useTranslations("errors");
  const first = types.find((x) => x.id !== parent.typeId && x.l && x.w && x.l * x.w < parent.l * parent.w) ?? types[0];
  const [type, setType] = useState(first?.id ?? "");
  const [l, setL] = useState(first?.l ?? Math.round(parent.l / 2));
  const [w, setW] = useState(first?.w ?? Math.round(parent.w / 2));
  const [qty, setQty] = useState(1);
  const [grade, setGrade] = useState<Grade>("A");
  const [offcut, setOffcut] = useState(false);
  const [ol, setOl] = useState(Math.round(parent.l / 2));
  const [ow, setOw] = useState(Math.round(parent.w / 2));
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = useRef(crypto.randomUUID());

  const pieces = [{ l, w, qty }, ...(offcut ? [{ l: ol, w: ow, qty: 1 }] : [])];
  const rects = layout(parent.l, parent.w, pieces);
  const used = pieces.reduce((s, p) => s + p.l * p.w * p.qty, 0);
  const waste = Math.max(0, parent.l * parent.w - used) / 1e6;

  const submit = () =>
    startTransition(async () => {
      const r = await cut(id.current, parent.code, [
        { item_type_id: type, length_mm: l, width_mm: w, grade, qty, offcut: false },
        // A stored offcut keeps the parent's item type and its real dimensions.
        ...(offcut ? [{ item_type_id: parent.typeId, length_mm: ol, width_mm: ow, grade, qty: 1, offcut: true }] : []),
      ]);
      if (r.ok) setCodes(r.codes ?? []);
      else setError(e(r.error));
    });

  if (codes)
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="flex flex-1 flex-col px-5 pt-10" role="status">
          <span className="mx-auto grid size-20 place-items-center rounded-full bg-grade-a-bg text-grade-a-fg">
            <CheckCircle2 className="size-11" aria-hidden />
          </span>
          <h1 className="mt-4 text-center text-mtitle">{t("doneTitle")}</h1>
          <p className="mt-1 text-center text-muted">{t("doneHint")}</p>
          <ul className="mt-6 divide-y divide-border rounded-mcard border border-border bg-surface">
            {codes.map((c) => (
              <li key={c} className="flex items-center justify-between p-3.5">
                <span className="code">{c}</span>
                <GradeBadge grade={grade} variant="letter" />
              </li>
            ))}
            <li className="flex items-center justify-between p-3.5 text-muted">
              <span><span className="code">{parent.code}</span> · {t("parentTransformed")}</span>
            </li>
          </ul>
        </div>
        <div className="grid gap-3 p-4">
          {codes.length > 0 && (
            <Link href={`/labels?codes=${codes.join(",")}`} className={btn("primary", "lg", "w-full")}>
              <Printer className="size-6" aria-hidden /> {t("print", { n: codes.length })}
            </Link>
          )}
          <Link href="/w/scan" className={btn("secondary", "lg", "w-full")}>{t("putAway")}</Link>
        </div>
      </>
    );

  const dims = (label: string, a: number, setA: (n: number) => void, b: number, setB: (n: number) => void) => (
    <div className="mt-3 grid grid-cols-2 gap-2.5">
      <label className="grid gap-1"><span className="text-[13px] text-muted">{t("length")}</span>
        <input type="number" inputMode="numeric" min={1} step={10} value={a} onChange={(ev) => setA(Math.max(0, Math.round(Number(ev.target.value))))} className={field} aria-label={`${label} · ${t("length")}`} />
      </label>
      <label className="grid gap-1"><span className="text-[13px] text-muted">{t("width")}</span>
        <input type="number" inputMode="numeric" min={1} step={10} value={b} onChange={(ev) => setB(Math.max(0, Math.round(Number(ev.target.value))))} className={field} aria-label={`${label} · ${t("width")}`} />
      </label>
    </div>
  );

  return (
    <>
      <MobileHeader title={t("title")} back="/w/cut" />
      <div className="flex-1 space-y-5 px-4 pt-4 pb-4">
        <div className="rounded-mcard border border-border bg-surface p-3.5 shadow-card">
          <div className="truncate font-semibold" dir="auto">{parent.name}</div>
          <div className="code text-muted" dir="ltr">{parent.code} · {parent.l} × {parent.w}{parent.t ? ` × ${parent.t}` : ""} mm</div>
          <div className="mt-1.5"><GradeBadge grade={parent.grade} /></div>
        </div>

        <section>
          <h2 className="label mb-2">{t("plan")}</h2>
          <div className="rounded-mcard border border-border bg-surface p-3" dir="ltr">
            <svg viewBox={`0 0 ${parent.l} ${parent.w}`} className="w-full" role="img" aria-label={t("planAlt", { n: qty })}>
              <defs>
                <pattern id="hatch" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width="28" height="28" fill="#fbe1de" />
                  <line x1="0" y1="0" x2="0" y2="28" stroke="#d63b2f" strokeWidth="6" opacity="0.35" />
                </pattern>
              </defs>
              {/* Whatever no piece covers is waste. */}
              <rect width={parent.l} height={parent.w} fill="url(#hatch)" />
              {rects?.map((r, i) => {
                const isOffcut = offcut && r.piece === 1;
                return (
                  <g key={i}>
                    <rect x={r.x + 4} y={r.y + 4} width={r.l - 8} height={r.w - 8} rx="8" fill={isOffcut ? "#ffffff" : "#e6f0ea"} stroke="var(--color-primary)" strokeWidth="6" strokeDasharray={isOffcut ? "22 14" : undefined} />
                    <text x={r.x + r.l / 2} y={r.y + r.w / 2} textAnchor="middle" dominantBaseline="middle" fontSize={Math.min(r.l, r.w) / 5} fontWeight="700" fill="#15201b">
                      {isOffcut ? t("offcutShort") : `${r.l} × ${r.w}`}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="mt-2 flex justify-between text-[12.5px] text-faint">
              <span>{parent.l} × {parent.w} mm</span>
              <span>{t("scale")}</span>
            </div>
          </div>
          {!rects && (
            <p role="alert" className="mt-2 flex items-start gap-2 rounded-control bg-grade-e-bg p-3 font-semibold text-grade-e-fg">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {e("tooBig")}
            </p>
          )}
        </section>

        <section>
          <h2 className="label mb-2">{t("children")}</h2>
          <div className="rounded-mcard border border-border bg-surface p-4">
            <label className="grid gap-1">
              <span className="text-[13px] text-muted">{t("childType")}</span>
              <select
                value={type}
                onChange={(ev) => {
                  const x = types.find((y) => y.id === ev.target.value);
                  setType(ev.target.value);
                  if (x?.l && x.w) {
                    setL(x.l);
                    setW(x.w);
                  }
                }}
                className={field}
              >
                {types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            {dims(t("children"), l, setL, w, setW)}
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2" role="radiogroup" aria-label={t("childGrade")}>
                <span className="me-1 text-[13px] text-muted">{t("childGrade")}</span>
                {(["A", "B", "C"] as Grade[]).map((x) => (
                  <button key={x} type="button" role="radio" aria-checked={grade === x} onClick={() => setGrade(x)} className={cn("grid size-12 place-items-center rounded-control border text-[17px] font-bold", grade === x ? cn(GRADE_CLS[x].pill, "border-transparent ring-2 ring-current") : "border-border")}>
                    {x}
                  </button>
                ))}
              </div>
              <div className="flex items-center rounded-control border border-border">
                <button type="button" className="grid size-12 place-items-center disabled:opacity-40" onClick={() => setQty(qty - 1)} disabled={qty <= 1} aria-label={t("less")}>
                  <Minus className="size-5" aria-hidden />
                </button>
                <span className="w-8 text-center text-[20px] font-bold tabular-nums" aria-live="polite">{qty}</span>
                <button type="button" className="grid size-12 place-items-center disabled:opacity-40" onClick={() => setQty(qty + 1)} disabled={qty >= 50} aria-label={t("more")}>
                  <Plus className="size-5" aria-hidden />
                </button>
              </div>
            </div>
          </div>
        </section>

        <section>
          <h2 className="label mb-2">{t("leftover")}</h2>
          <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label={t("leftover")}>
            {[true, false].map((o) => (
              <button key={String(o)} type="button" role="radio" aria-checked={offcut === o} onClick={() => setOffcut(o)} className={cn("min-h-[84px] rounded-mcard border p-3 text-start", offcut === o ? "border-primary bg-primary-soft ring-2 ring-primary" : "border-border bg-surface")}>
                <div className="font-bold">{o ? t("keepOffcut") : t("toWaste")}</div>
                <div className="text-[13px] text-muted">{o ? t("keepOffcutHint") : t("toWasteHint")}</div>
              </button>
            ))}
          </div>
          {offcut && dims(t("keepOffcut"), ol, setOl, ow, setOw)}
          <div className="mt-2 flex items-center gap-2 text-[13px] text-muted">
            <StatusPill tone={waste > 0 ? "amber" : "green"}>{t("wasteTotal", { m2: num(waste, 2) })}</StatusPill>
          </div>
        </section>
      </div>

      <div className="sticky bottom-0 border-t border-border bg-surface/95 p-4 backdrop-blur">
        {error && (
          <p role="alert" className="mb-3 flex items-start gap-2 rounded-control bg-grade-e-bg p-3 font-semibold text-grade-e-fg">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {error}
          </p>
        )}
        <button type="button" disabled={!rects || !type || pending} onClick={submit} className={btn("primary", "lg", "w-full")}>
          <Scissors className="size-6" aria-hidden /> {t("confirm", { n: qty + (offcut ? 1 : 0) })}
        </button>
      </div>
    </>
  );
}
