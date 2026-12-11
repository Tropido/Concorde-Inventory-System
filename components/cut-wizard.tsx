"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from "react";
import { AlertTriangle, CheckCircle2, Circle, CornerDownRight, Eraser, Expand, Hand, Minus, PenLine, Printer, Redo2, Scissors, Sparkles, Spline, Trash2, Undo2, Zap } from "lucide-react";
import { Link } from "@/i18n/routing";
import { CutPlan } from "@/components/cut-plan";
import { PhotoAlign, type AlignedPhoto } from "@/components/photo-align";
import { Burst } from "@/components/motion";
import { Busy, GRADE_CLS, GradeBadge, Steps, btn, cn, field as fieldStyle } from "@/components/ui";
import { MobileHeader } from "@/components/worker";
import { cutWithPlan } from "@/lib/actions";
import {
  addMark, autoPlan, buildPlan, checkPlan, cornerDamage, crackDamage, edgeDamage, freeDamage, holeDamage, leafAt, marksToCuts, moveMark,
  nearestCorner, planRects, removeMark, sizeMatch, summary, toggleLine, withCodes,
  type Assign, type CatalogSize, type Damage, type Grade, type Mark, type Pt,
} from "@/lib/cut";
import { num } from "@/lib/data";
import { stepDirection } from "@/lib/motion";

type Tool = "free" | "points" | "corner" | "edge" | "crack" | "hole";
type Doc = { damage: Damage[]; marks: Mark[]; chosen: Record<string, Assign> };
type VB = [number, number, number, number];

const STEPS = ["piece", "damage", "cuts", "pieces"] as const;
const TOOLS: { id: Tool; Icon: typeof PenLine }[] = [
  { id: "free", Icon: PenLine },
  { id: "points", Icon: Spline },
  { id: "corner", Icon: CornerDownRight },
  { id: "edge", Icon: Minus },
  { id: "crack", Icon: Zap },
  { id: "hole", Icon: Circle },
];
const field = fieldStyle("lg", "w-full tabular-nums");
const readMm = (s: string) => Number(s.replace(",", "."));

/**
 * Cut wizard (phone). 1 piece and optional photo straightened onto its outline, 2 damage with a
 * safety margin, 3 guillotine cuts from points (tap: a vertical and a horizontal line run to the
 * edges or earlier cuts) or the auto-plan, 4 what each rectangle becomes. The plan is saved with
 * the cut (cut_unit) and drawn again on the unit pages. Geometry: lib/cut.ts.
 */
export function CutWizard({
  parent,
  types,
  defaults,
}: {
  parent: { code: string; name: string; typeId: string; l: number; w: number; t: number | null; grade: Grade };
  types: { id: string; name: string; l: number | null; w: number | null }[];
  defaults: { margin: number; kerf: number };
}) {
  const t = useTranslations("worker.cut");
  const e = useTranslations("errors");
  const c = useTranslations("common");
  const sheet = useMemo(() => ({ l: parent.l, w: parent.w }), [parent.l, parent.w]);
  // Catalogue sizes of the same material, largest first; the parent's own size is not a child.
  const sizes: CatalogSize[] = useMemo(
    () =>
      types
        .filter((x): x is typeof x & { l: number; w: number } => !!x.l && !!x.w && !(Math.max(x.l, x.w) === sheet.l && Math.min(x.l, x.w) === sheet.w))
        .map((x) => ({ id: x.id, l: Math.max(x.l, x.w), w: Math.min(x.l, x.w) }))
        .sort((a, b) => b.l * b.w - a.l * a.w),
    [types, sheet],
  );

  const [step, setStepRaw] = useState(0);
  // Direction of the last step change: the next step's controls slide in from that side (M09).
  const [dir, setDir] = useState<-1 | 0 | 1>(0);
  const setStep = (next: number) => {
    setDir(stepDirection(step, next));
    setStepRaw(next);
  };
  const [photo, setPhoto] = useState<AlignedPhoto | null>(null);
  const [showPhoto, setShowPhoto] = useState(true);
  const [margin, setMargin] = useState(defaults.margin);
  const [kerf, setKerf] = useState(defaults.kerf);
  const [doc, setDoc] = useState<Doc>({ damage: [], marks: [], chosen: {} });
  const past = useRef<Doc[]>([]);
  const future = useRef<Doc[]>([]);
  const [, bump] = useState(0);
  const commit = (next: Doc) => {
    past.current.push(doc);
    future.current = [];
    setDoc(next);
  };
  const undo = () => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(doc);
    setDoc(prev);
  };
  const redo = () => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(doc);
    setDoc(next);
  };

  const [tool, setTool] = useState<Tool>("free");
  const [draft, setDraft] = useState<Pt[]>([]);
  const [pending, setPending] = useState<Pt | null>(null);
  const [selMark, setSelMark] = useState<number | null>(null);
  const [selRect, setSelRect] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending2, startTransition] = useTransition();
  const id = useRef(crypto.randomUUID());

  const { leaves, lines } = useMemo(() => buildPlan(sheet, marksToCuts(doc.marks), kerf), [sheet, doc.marks, kerf]);
  const rects = useMemo(() => planRects(leaves, doc.damage, margin, sizes, doc.chosen), [leaves, doc.damage, margin, sizes, doc.chosen]);
  const sum = summary(sheet, rects);
  const number = useMemo(() => {
    let n = 0;
    return Object.fromEntries(rects.map((r) => [r.path, r.use === "waste" ? 0 : ++n]));
  }, [rects]);
  const typeName = (tid?: string) => types.find((x) => x.id === tid)?.name ?? "";

  /* ---------------------------------------------------------------- zoom and pan */

  const svg = useRef<SVGSVGElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pad = Math.max(sheet.l, sheet.w) * 0.03;
  const fit: VB = useMemo(() => [-pad, -pad, sheet.l + 2 * pad, sheet.w + 2 * pad], [pad, sheet]);
  const [vb, setVb] = useState<VB>(fit);
  const [pxW, setPxW] = useState(360);
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPxW(el.clientWidth || 360));
    ro.observe(el);
    // Safari: pinching the plan must zoom the plan, not the page.
    const stop = (ev: Event) => ev.preventDefault();
    el.addEventListener("gesturestart", stop);
    el.addEventListener("gesturechange", stop);
    return () => {
      ro.disconnect();
      el.removeEventListener("gesturestart", stop);
      el.removeEventListener("gesturechange", stop);
    };
  }, [step]);
  const mmPerPx = vb[2] / pxW;
  const handleR = 24 * mmPerPx; // 48 px wide on screen at any zoom

  const toMm = (clientX: number, clientY: number): Pt => {
    const s = svg.current!;
    const p = s.createSVGPoint();
    p.x = clientX;
    p.y = clientY;
    const q = p.matrixTransform(s.getScreenCTM()!.inverse());
    return [q.x, q.y];
  };
  const inSheet = ([x, y]: Pt): Pt => [Math.round(Math.min(sheet.l, Math.max(0, x)) * 10) / 10, Math.round(Math.min(sheet.w, Math.max(0, y)) * 10) / 10];

  // One finger: the step's tool (tap, draw, drag a point) or pan; two fingers: pinch zoom and pan.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ start: { x: number; y: number }; moved: boolean; captured: boolean; pinch?: { d: number; mid: Pt; vb: VB; mm: Pt }; pan?: VB } | null>(null);
  // The point being dragged; the undo snapshot is taken on its first move, not on a plain tap.
  const drag = useRef<{ i: number; saved: boolean } | null>(null);

  const press = (p: Pt): boolean => {
    if (step === 1 && tool === "free") {
      setDraft([inSheet(p)]);
      return true;
    }
    if (step === 2) {
      const i = doc.marks.findIndex((m) => Math.hypot(m.x - p[0], m.y - p[1]) <= handleR * 1.2);
      if (i >= 0) {
        drag.current = { i, saved: false };
        setSelMark(i);
        return true;
      }
    }
    return false;
  };
  const dragTo = (p: Pt) => {
    if (step === 1 && tool === "free") setDraft((d) => [...d, inSheet(p)]);
    const dm = drag.current;
    if (step === 2 && dm) {
      if (!dm.saved) {
        past.current.push(doc);
        future.current = [];
        dm.saved = true;
      }
      setDoc((d) => ({ ...d, marks: moveMark(sheet, d.marks, dm.i, p[0], p[1], kerf) }));
    }
  };
  const release = () => {
    if (step === 1 && tool === "free") {
      if (draft.length > 1) commit({ ...doc, damage: [...doc.damage, freeDamage(draft)] });
      setDraft([]);
    }
    drag.current = null;
    bump((n) => n + 1); // the undo button reads the history ref
  };
  const tap = (raw: Pt) => {
    const p = inSheet(raw);
    if (step === 1) {
      if (tool === "points") setDraft((d) => [...d, p]);
      else if (tool === "corner") commit({ ...doc, damage: [...doc.damage, cornerDamage(sheet, nearestCorner(sheet, p))] });
      else if (tool === "edge") commit({ ...doc, damage: [...doc.damage, edgeDamage(sheet, p)] });
      else if (tool === "hole") commit({ ...doc, damage: [...doc.damage, holeDamage(p)] });
      else if (tool === "crack") {
        if (!pending) setPending(p);
        else {
          commit({ ...doc, damage: [...doc.damage, crackDamage(sheet, pending, p)] });
          setPending(null);
        }
      }
    } else if (step === 2) {
      const i = doc.marks.findIndex((m) => Math.hypot(m.x - p[0], m.y - p[1]) <= handleR * 1.2);
      if (i >= 0) return setSelMark(i);
      const next = addMark(sheet, doc.marks, p[0], p[1], kerf);
      if (next) {
        commit({ ...doc, marks: next });
        setSelMark(next.length - 1);
      }
    } else if (step === 3) {
      const leaf = leafAt(leaves, p[0], p[1]);
      if (leaf) {
        setSelRect(leaf.path);
        document.getElementById(`rect-${leaf.path}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    }
  };

  const onPointerDown = (ev: React.PointerEvent<SVGSVGElement>) => {
    ev.currentTarget.setPointerCapture(ev.pointerId);
    pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.current.size === 1) {
      gesture.current = { start: { x: ev.clientX, y: ev.clientY }, moved: false, captured: press(toMm(ev.clientX, ev.clientY)) };
    } else if (pointers.current.size === 2) {
      if (gesture.current?.captured) release();
      const [a, b] = [...pointers.current.values()];
      const mid: Pt = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      gesture.current = { start: { x: mid[0], y: mid[1] }, moved: true, captured: false, pinch: { d: Math.hypot(a.x - b.x, a.y - b.y), mid, vb, mm: toMm(...mid) } };
    }
  };
  const onPointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (!pointers.current.has(ev.pointerId)) return;
    pointers.current.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.pinch && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = svg.current!.getBoundingClientRect();
      const w = Math.min(fit[2] * 1.2, Math.max(fit[2] / 12, (g.pinch.vb[2] * g.pinch.d) / Math.max(d, 1)));
      const h = (w * g.pinch.vb[3]) / g.pinch.vb[2];
      const mid: Pt = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      // Keep the mm point that was under the fingers under them.
      setVb([g.pinch.mm[0] - ((mid[0] - rect.left) / rect.width) * w, g.pinch.mm[1] - ((mid[1] - rect.top) / rect.height) * h, w, h]);
      return;
    }
    if (!g.moved && Math.hypot(ev.clientX - g.start.x, ev.clientY - g.start.y) > 8) {
      g.moved = true;
      g.pan = vb;
    }
    if (g.captured) dragTo(toMm(ev.clientX, ev.clientY));
    else if (g.moved && g.pan) {
      const rect = svg.current!.getBoundingClientRect();
      const k = g.pan[2] / rect.width;
      setVb([g.pan[0] - (ev.clientX - g.start.x) * k, g.pan[1] - (ev.clientY - g.start.y) * k, g.pan[2], g.pan[3]]);
    }
  };
  const onPointerUp = (ev: React.PointerEvent<SVGSVGElement>) => {
    const g = gesture.current;
    const single = pointers.current.size === 1;
    pointers.current.delete(ev.pointerId);
    if (!g || !single) {
      if (pointers.current.size === 0) gesture.current = null;
      return;
    }
    if (g.captured) release();
    else if (!g.moved && !g.pinch) tap(toMm(ev.clientX, ev.clientY));
    gesture.current = null;
  };
  const onWheel = (ev: React.WheelEvent) => {
    const m = toMm(ev.clientX, ev.clientY);
    const k = ev.deltaY > 0 ? 1.15 : 1 / 1.15;
    const w = Math.min(fit[2] * 1.2, Math.max(fit[2] / 12, vb[2] * k));
    const h = (w * vb[3]) / vb[2];
    setVb([m[0] - ((m[0] - vb[0]) * w) / vb[2], m[1] - ((m[1] - vb[1]) * h) / vb[3], w, h]);
  };

  /* ---------------------------------------------------------------- actions */

  const runAuto = () => {
    const marks = autoPlan(sheet, doc.damage, margin, kerf, sizes);
    setNotice(marks.length ? null : t("autoNone"));
    commit({ ...doc, marks, chosen: {} });
    setSelMark(null);
  };
  const setUse = (path: string, a: Assign) => commit({ ...doc, chosen: { ...doc.chosen, [path]: a } });

  const submit = () => {
    const err = checkPlan(sheet, rects);
    if (err) return setError(sum.pieces ? e(err) : t("nothingKept"));
    setError(null);
    const plan = {
      v: 1,
      sheet: { l: sheet.l, w: sheet.w, t: parent.t },
      corners: photo?.corners ?? null,
      margin,
      kerf,
      damage: doc.damage,
      marks: doc.marks,
      cuts: lines.map((l) => ({ path: l.path, axis: l.axis, at: l.at })),
      rects: rects.map(({ path, x, y, l, w, use, damaged, item_type_id, grade }) => ({ path, x, y, l, w, use, damaged, ...(use === "child" ? { item_type_id } : {}), ...(use !== "waste" ? { grade: grade ?? "B" } : {}) })),
    };
    const form = new FormData();
    form.set("id", id.current);
    form.set("parent", parent.code);
    form.set("plan", JSON.stringify(plan));
    if (photo) form.set("photo", new File([photo.blob], "piece.jpg", { type: "image/jpeg" }));
    startTransition(async () => {
      const r = await cutWithPlan(form);
      if (r.ok) setCodes(r.codes ?? []);
      else setError(e(r.error));
    });
  };

  /* ---------------------------------------------------------------- done */

  if (codes) {
    const coded = withCodes(rects, codes).filter((r) => r.code);
    return (
      <>
        <MobileHeader title={t("title")} />
        <div className="reveal flex flex-1 flex-col px-5 pt-8" role="status">
          {/* The cut is saved (the server answered with the new codes): one small burst, once (M24). */}
          <span className="relative mx-auto grid size-20 place-items-center rounded-full bg-grade-a-bg text-grade-a-fg">
            <CheckCircle2 className="size-11" aria-hidden />
            <Burst id={id.current} />
          </span>
          <h1 className="mt-4 text-center text-mtitle">{t("doneTitle")}</h1>
          <p className="mt-1 text-center text-muted">{t("doneHint")}</p>
          <ul className="mt-6 divide-y divide-border rounded-mcard border border-border bg-surface">
            {coded.map((r) => (
              <li key={r.code} className="flex items-center justify-between gap-3 p-3.5">
                <div className="min-w-0">
                  <span className="code">{r.code}</span>
                  <div className="truncate text-[13px] text-muted" dir="auto">
                    {r.use === "offcut" ? t("use.offcut") : typeName(r.item_type_id)} · <span dir="ltr">{t("dims", { l: Math.round(Math.max(r.l, r.w)), w: Math.round(Math.min(r.l, r.w)) })}</span>
                  </div>
                </div>
                <GradeBadge grade={r.grade ?? "B"} variant="letter" />
              </li>
            ))}
            <li className="p-3.5 text-muted">
              <span className="code">{parent.code}</span> · {t("parentTransformed")}
            </li>
          </ul>
        </div>
        <div className="grid gap-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {codes.length > 0 && (
            <Link href={`/labels?codes=${codes.join(",")}`} className={btn("primary", "lg", "w-full")}>
              <Printer className="size-6" aria-hidden /> {t("print", { n: codes.length })}
            </Link>
          )}
          <Link href="/w/scan" className={btn("secondary", "lg", "w-full")}>{t("putAway")}</Link>
        </div>
      </>
    );
  }

  /* ---------------------------------------------------------------- steps */

  const mark = selMark !== null ? doc.marks[selMark] : undefined;
  const stepName = STEPS[step];
  const planView = step > 0 && (
    <div ref={stage} className="relative rounded-mcard border border-border bg-surface" onWheel={onWheel}>
      <CutPlan
        svgRef={svg}
        sheet={sheet}
        photo={showPhoto ? photo?.url : null}
        damage={doc.damage}
        margin={step === 1 || step === 3 || doc.damage.length ? margin : 0}
        lines={step >= 2 ? lines : []}
        kerf={kerf}
        rects={step >= 2 ? rects : []}
        labels={step === 3 ? "numbers" : "none"}
        selectedRect={step === 3 ? (selRect ?? undefined) : undefined}
        marks={step === 2 ? doc.marks : []}
        selectedMark={selMark ?? undefined}
        handleR={handleR}
        draft={draft}
        pending={pending}
        viewBox={vb}
        title={t("planAlt")}
        className="block max-h-[52dvh] w-full touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      {/* Below the drawing, not over it: a button on the plan would hide a corner from taps. */}
      <div className="flex items-center gap-2 border-t border-border py-1 ps-3 pe-1 text-[12px] text-faint">
        <span className="shrink-0" dir="ltr">{sheet.l} × {sheet.w}{parent.t ? ` × ${parent.t}` : ""} mm</span>
        <span className="flex min-w-0 flex-1 items-center gap-1"><Hand className="size-3.5 shrink-0" aria-hidden /> {t("zoomHint")}</span>
        <button type="button" onClick={() => setVb(fit)} aria-label={t("fit")} className="grid size-12 shrink-0 place-items-center rounded-control text-muted hover:bg-bg">
          <Expand className="size-5" aria-hidden />
        </button>
      </div>
    </div>
  );

  const history = (
    <div className="flex gap-2">
      <button type="button" onClick={undo} disabled={!past.current.length} className={btn("secondary", "tap", "flex-1")}><Undo2 className="size-5 rtl:-scale-x-100" aria-hidden /> {t("undo")}</button>
      <button type="button" onClick={redo} disabled={!future.current.length} className={btn("secondary", "tap", "flex-1")}><Redo2 className="size-5 rtl:-scale-x-100" aria-hidden /> {t("redo")}</button>
    </div>
  );

  return (
    <>
      <MobileHeader title={t("title")} back="/w/cut" />
      <div className="px-4 pt-3">
        <Steps size="sm" labels={STEPS.map((s) => t(`steps.${s}`))} current={step} doneLabel={c("stepDone")} label={t("stepOf", { n: step + 1 })} />
      </div>

      <div className="flex-1 space-y-4 px-4 pt-3 pb-4">
        {stepName === "piece" && (
          <div key="piece" className="step-in space-y-4" style={{ "--step-dir": dir } as CSSProperties}>
            <div className="rounded-mcard border border-border bg-surface p-3.5 shadow-card">
              <div className="truncate font-semibold" dir="auto">{parent.name}</div>
              <div className="code text-muted" dir="ltr">{parent.code} · {parent.l} × {parent.w}{parent.t ? ` × ${parent.t}` : ""} mm</div>
              <div className="mt-1.5"><GradeBadge grade={parent.grade} /></div>
            </div>
            <PhotoAlign sheet={sheet} value={photo} onChange={setPhoto} />
          </div>
        )}

        {planView}

        {stepName === "damage" && (
          <div key="damage" className="step-in space-y-4" style={{ "--step-dir": dir } as CSSProperties}>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("steps.damage")}>
              {TOOLS.map(({ id: tid, Icon }) => (
                <button
                  key={tid}
                  type="button"
                  role="radio"
                  aria-checked={tool === tid}
                  onClick={() => {
                    setTool(tid);
                    setDraft([]);
                    setPending(null);
                  }}
                  className={cn("flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-control border px-1 py-1.5 text-[12.5px] font-semibold", tool === tid ? "border-primary bg-primary-soft text-primary ring-2 ring-primary" : "border-border bg-surface")}
                >
                  <Icon className="size-5" aria-hidden /> {t(`tools.${tid}`)}
                </button>
              ))}
            </div>
            <p className="text-[13px] text-muted">{t(`toolHint.${tool}`)}</p>
            {tool === "points" && draft.length > 1 && (
              <button type="button" onClick={() => { commit({ ...doc, damage: [...doc.damage, freeDamage(draft)] }); setDraft([]); }} className={btn("primary", "lg", "w-full")}>
                {t("finishLine")}
              </button>
            )}
            <label className="grid gap-1">
              <span className="text-[13px] text-muted">{t("margin")}</span>
              <input type="text" inputMode="decimal" value={margin} onChange={(ev) => setMargin(Math.max(0, Math.min(200, readMm(ev.target.value) || 0)))} className={field} />
            </label>
            {history}
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] text-muted">{doc.damage.length ? t("damageCount", { n: doc.damage.length }) : t("noDamage")}</p>
              {doc.damage.length > 0 && (
                <button type="button" onClick={() => commit({ ...doc, damage: [] })} className={btn("dangerGhost", "tap")}><Eraser className="size-5" aria-hidden /> {t("clear")}</button>
              )}
            </div>
          </div>
        )}

        {stepName === "cuts" && (
          <div key="cuts" className="step-in space-y-4" style={{ "--step-dir": dir } as CSSProperties}>
            <p className="text-[13px] text-muted">{t("cutsHint")}</p>
            <button type="button" onClick={runAuto} className={btn("secondary", "lg", "w-full")}>
              <Sparkles className="size-6" aria-hidden /> {t("auto")}
            </button>
            {notice && <p role="status" className="rounded-control bg-grade-c-bg p-3 text-[14px] font-semibold text-grade-c-fg">{notice}</p>}
            {mark && selMark !== null ? (
              <div className="rounded-mcard border border-primary bg-surface p-3.5">
                <div className="font-semibold">{t("point", { n: selMark + 1 })}</div>
                <div className="mt-2 grid grid-cols-2 gap-2.5">
                  {(["x", "y"] as const).map((k) => (
                    <label key={k} className="grid gap-1">
                      <span className="text-[13px] text-muted">{t(k === "x" ? "pointX" : "pointY")}</span>
                      <input
                        key={`${selMark}-${k}-${mark[k]}`}
                        type="text"
                        inputMode="decimal"
                        defaultValue={mark[k]}
                        onBlur={(ev) => {
                          const v = readMm(ev.target.value);
                          if (!Number.isFinite(v)) return;
                          commit({ ...doc, marks: moveMark(sheet, doc.marks, selMark, k === "x" ? v : mark.x, k === "y" ? v : mark.y, kerf, 0.1) });
                        }}
                        onKeyDown={(ev) => ev.key === "Enter" && (ev.target as HTMLInputElement).blur()}
                        className={field}
                        dir="ltr"
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {(["v", "h"] as const).map((k) => (
                    <button key={k} type="button" aria-pressed={mark[k]} onClick={() => { const next = toggleLine(doc.marks, selMark, k); commit({ ...doc, marks: next }); if (next.length < doc.marks.length && !next[selMark]) setSelMark(null); }} className={cn("h-12 rounded-control border text-[14px] font-semibold", mark[k] ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface text-muted")}>
                      {t(k === "v" ? "lineV" : "lineH")}
                    </button>
                  ))}
                  <button type="button" onClick={() => { commit({ ...doc, marks: removeMark(doc.marks, selMark) }); setSelMark(null); }} className={btn("dangerGhost", "tap")}>
                    <Trash2 className="size-5" aria-hidden /> {t("remove")}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[13px] text-muted">{t("noPoint")}</p>
            )}
            <label className="grid gap-1">
              <span className="text-[13px] text-muted">{t("kerf")}</span>
              <input type="text" inputMode="decimal" value={kerf} onChange={(ev) => setKerf(Math.max(0, Math.min(10, readMm(ev.target.value) || 0)))} className={field} />
            </label>
            {history}
          </div>
        )}

        {stepName === "pieces" && (
          <div key="pieces" className="step-in space-y-4" style={{ "--step-dir": dir } as CSSProperties}>
            <p className="text-[13px] text-muted">{t("piecesHint")}</p>
            <ul className="space-y-2.5">
              {rects.map((r, i) => {
                const match = sizeMatch(r, sizes);
                const options = [...types].sort((a, b) => Number(b.id === match?.id) - Number(a.id === match?.id));
                return (
                  <li key={r.path} id={`rect-${r.path}`} className={cn("rounded-mcard border bg-surface p-3.5", selRect === r.path ? "border-primary ring-2 ring-primary" : "border-border")}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold">
                        {number[r.path] ? <span className="me-2 inline-grid size-7 place-items-center rounded-full bg-primary text-[13px] text-white">{number[r.path]}</span> : null}
                        <span dir="ltr">{t("dims", { l: Math.round(r.l), w: Math.round(r.w) })}</span>
                      </div>
                      <span className="text-[12px] text-faint">{t("rect", { n: i + 1 })}</span>
                    </div>
                    {r.damaged ? (
                      <p className="mt-2 flex items-center gap-2 rounded-control bg-grade-e-bg p-2.5 text-[14px] font-semibold text-grade-e-fg">
                        <AlertTriangle className="size-5 shrink-0" aria-hidden /> {t("touchesDamage")}
                      </p>
                    ) : (
                      <>
                        <div className="mt-2 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label={t("rect", { n: i + 1 })}>
                          {(["child", "offcut", "waste"] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              role="radio"
                              aria-checked={r.use === u}
                              onClick={() => setUse(r.path, u === "child" ? { use: "child", item_type_id: r.item_type_id ?? match?.id ?? types[0]?.id, grade: r.grade ?? "A" } : u === "offcut" ? { use: "offcut", grade: r.grade ?? "B" } : { use: "waste" })}
                              className={cn("h-12 rounded-control border text-[14px] font-semibold", r.use === u ? (u === "waste" ? "border-grade-e bg-grade-e-bg text-grade-e-fg" : "border-primary bg-primary-soft text-primary") : "border-border")}
                            >
                              {t(`use.${u}`)}
                            </button>
                          ))}
                        </div>
                        {r.use === "child" && (
                          <label className="mt-2 grid gap-1">
                            <span className="text-[13px] text-muted">{t("childType")}</span>
                            <select value={r.item_type_id} onChange={(ev) => setUse(r.path, { use: "child", item_type_id: ev.target.value, grade: r.grade ?? "A" })} className={field}>
                              {options.map((x) => (
                                <option key={x.id} value={x.id}>{x.name}{x.id === match?.id ? ` · ${t("exactSize")}` : ""}</option>
                              ))}
                            </select>
                            {match?.id !== r.item_type_id && <span className="text-[12.5px] font-semibold text-grade-c-fg">{t("sizeMismatch")}</span>}
                          </label>
                        )}
                        {r.use !== "waste" && (
                          <div className="mt-2 flex items-center gap-2" role="radiogroup" aria-label={t("childGrade")}>
                            <span className="me-1 text-[13px] text-muted">{t("childGrade")}</span>
                            {(["A", "B", "C"] as Grade[]).map((g) => (
                              <button key={g} type="button" role="radio" aria-checked={(r.grade ?? "B") === g} onClick={() => setUse(r.path, { ...(r.use === "child" ? { use: "child", item_type_id: r.item_type_id } : { use: "offcut" }), grade: g })} className={cn("grid size-12 place-items-center rounded-control border text-[17px] font-bold", (r.grade ?? "B") === g ? cn(GRADE_CLS[g].pill, "border-transparent ring-2 ring-current") : "border-border")}>
                                {g}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 border-t border-border bg-surface/95 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] backdrop-blur">
        {step >= 2 && (
          <p className="mb-2 text-center text-[13.5px] font-semibold" aria-live="polite">
            {t("summary", { n: sum.pieces, usable: num(sum.usable_mm2 / 1e6, 2), waste: num(sum.waste_mm2 / 1e6, 2) })}
          </p>
        )}
        {photo && step > 0 && (
          <label className="mb-2 flex items-center justify-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={showPhoto} onChange={(ev) => setShowPhoto(ev.target.checked)} className="size-5 accent-[var(--color-primary)]" /> {t("photoShow")}
          </label>
        )}
        {error && (
          <p role="alert" className="reveal mb-3 flex items-start gap-2 rounded-control bg-grade-e-bg p-3 font-semibold text-grade-e-fg">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {error}
          </p>
        )}
        <div className="flex gap-3">
          {step > 0 && (
            <button type="button" onClick={() => { setStep(step - 1); setError(null); }} className={btn("secondary", "lg", "flex-1")}>{t("back")}</button>
          )}
          {step < 3 ? (
            <button type="button" onClick={() => { setStep(step + 1); setDraft([]); setPending(null); setError(null); }} className={btn("primary", "lg", "flex-[2]")}>{t("next")}</button>
          ) : (
            <button type="button" disabled={pending2 || sum.pieces === 0} aria-busy={pending2} onClick={submit} className={btn("primary", "lg", "flex-[2]")}>
              {pending2 ? <Busy on className="size-6" /> : <Scissors className="size-6" aria-hidden />} {t("confirm", { n: sum.pieces })}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
