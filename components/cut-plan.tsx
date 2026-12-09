"use client";

import { useId, type PointerEventHandler, type Ref } from "react";
import type { Damage, Line, Mark, PlanRect, Pt, Sheet } from "@/lib/cut";

/**
 * A cut plan drawn to scale in mm: optional photo backdrop, rectangles by use (child, offcut,
 * waste), the damage with its safety margin, blade lines and the worker's points. Read-only on the
 * unit page; the wizard adds pointer handlers and a viewBox for zoom. Always left-to-right, even in
 * Arabic: it is a drawing of the physical piece.
 */
export function CutPlan({
  sheet,
  photo,
  damage,
  margin,
  lines,
  kerf,
  rects,
  labels = "numbers",
  highlight,
  selectedRect,
  marks = [],
  selectedMark,
  handleR = 20,
  draft,
  pending,
  viewBox,
  title,
  svgRef,
  className,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
}: {
  sheet: Sheet;
  photo?: string | null;
  damage: Damage[];
  margin: number;
  lines: Line[];
  kerf: number;
  rects: PlanRect[];
  /** Rectangle numbers (wizard) or the new codes (unit page). */
  labels?: "numbers" | "codes" | "none";
  /** Path of the rectangle to outline (a child's own piece on its unit page). */
  highlight?: string;
  selectedRect?: string;
  marks?: Mark[];
  selectedMark?: number;
  /** Point handle radius in mm, so that it stays about 48 px wide on screen. */
  handleR?: number;
  /** Damage line being drawn. */
  draft?: Pt[];
  /** First tap of a crack. */
  pending?: Pt | null;
  viewBox?: [number, number, number, number];
  title: string;
  svgRef?: Ref<SVGSVGElement>;
  className?: string;
  onPointerDown?: PointerEventHandler<SVGSVGElement>;
  onPointerMove?: PointerEventHandler<SVGSVGElement>;
  onPointerUp?: PointerEventHandler<SVGSVGElement>;
  onPointerCancel?: PointerEventHandler<SVGSVGElement>;
}) {
  const id = useId().replace(/:/g, "");
  const pad = Math.max(sheet.l, sheet.w) * 0.03;
  const vb = viewBox ?? [-pad, -pad, sheet.l + 2 * pad, sheet.w + 2 * pad];
  const zone = Math.max(margin, 0) * 2;
  const font = (l: number, w: number) => Math.max(14, Math.min(Math.min(l, w) / 4, Math.max(sheet.l, sheet.w) / 18));
  let n = 0;

  return (
    <svg
      ref={svgRef}
      direction="ltr"
      viewBox={vb.join(" ")}
      role="img"
      aria-label={title}
      className={className}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      <defs>
        <pattern id={`waste${id}`} width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="24" height="24" fill="#fbe1de" fillOpacity={photo ? 0.75 : 1} />
          <line x1="0" y1="0" x2="0" y2="24" stroke="#d63b2f" strokeWidth="6" opacity="0.4" />
        </pattern>
        <clipPath id={`sheet${id}`}>
          <rect width={sheet.l} height={sheet.w} />
        </clipPath>
      </defs>

      <rect width={sheet.l} height={sheet.w} fill="#eef1ec" />
      {photo && <image href={photo} x="0" y="0" width={sheet.l} height={sheet.w} preserveAspectRatio="none" />}

      {rects.map((r) => (
        <rect
          key={`r${r.path}`}
          x={r.x}
          y={r.y}
          width={r.l}
          height={r.w}
          fill={r.use === "waste" ? `url(#waste${id})` : r.use === "child" ? "#e6f0ea" : "#ffffff"}
          fillOpacity={photo && r.use !== "waste" ? 0.45 : 1}
          stroke={r.use === "waste" ? "#d63b2f" : "var(--color-primary)"}
          strokeWidth={r.path === selectedRect || r.path === highlight ? 4 : 1.5}
          strokeDasharray={r.use === "offcut" ? "8 6" : undefined}
          vectorEffect="non-scaling-stroke"
        />
      ))}

      {/* Damage and its safety margin: the thick translucent stroke is exactly the unusable zone. */}
      <g clipPath={`url(#sheet${id})`}>
        {damage.map((d, i) =>
          d.type === "circle" ? (
            <g key={`d${i}`}>
              <circle cx={d.c[0]} cy={d.c[1]} r={d.r + margin} fill="#d63b2f" fillOpacity="0.22" />
              <circle cx={d.c[0]} cy={d.c[1]} r={d.r} fill="#7a1d16" fillOpacity="0.75" />
            </g>
          ) : (
            <g key={`d${i}`}>
              {zone > 0 && (
                <path d={pathOf(d.points, d.type === "polygon")} fill={d.type === "polygon" ? "#d63b2f" : "none"} fillOpacity="0.22" stroke="#d63b2f" strokeOpacity="0.22" strokeWidth={zone} strokeLinecap="round" strokeLinejoin="round" />
              )}
              <path d={pathOf(d.points, d.type === "polygon")} fill={d.type === "polygon" ? "#7a1d16" : "none"} fillOpacity="0.6" stroke="#7a1d16" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </g>
          ),
        )}
        {draft && draft.length > 0 && <path d={pathOf(draft, false)} fill="none" stroke="#7a1d16" strokeWidth="3" strokeDasharray="6 4" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
      </g>
      {pending && <circle cx={pending[0]} cy={pending[1]} r={handleR / 2} fill="#7a1d16" />}

      {/* Blade lines; with a kerf, the band the blade removes. */}
      {lines.map((l, i) =>
        l.axis === "x" ? (
          <g key={`l${i}`}>
            {kerf > 0 && <rect x={l.at} y={l.from} width={kerf} height={l.to - l.from} fill="#15201b" fillOpacity="0.5" />}
            <line x1={l.at} y1={l.from} x2={l.at} y2={l.to} stroke="#15201b" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </g>
        ) : (
          <g key={`l${i}`}>
            {kerf > 0 && <rect x={l.from} y={l.at} width={l.to - l.from} height={kerf} fill="#15201b" fillOpacity="0.5" />}
            <line x1={l.from} y1={l.at} x2={l.to} y2={l.at} stroke="#15201b" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </g>
        ),
      )}

      <rect width={sheet.l} height={sheet.w} fill="none" stroke="#15201b" strokeWidth="2" vectorEffect="non-scaling-stroke" />

      {labels !== "none" &&
        rects.map((r) => {
          const label = labels === "codes" ? (r.code ?? "") : r.use === "waste" ? "" : String(++n);
          if (!label) return null;
          const f = labels === "codes" ? Math.min(font(r.l, r.w), r.l / 9) : font(r.l, r.w);
          return (
            <text key={`t${r.path}`} x={r.x + r.l / 2} y={r.y + r.w / 2} textAnchor="middle" dominantBaseline="central" fontSize={f} fontWeight="700" fill="#15201b" paintOrder="stroke" stroke="#ffffff" strokeWidth={f / 6} style={{ fontFamily: labels === "codes" ? "ui-monospace, monospace" : undefined }}>
              {label}
            </text>
          );
        })}

      {marks.map((m, i) => (
        <g key={`m${i}`}>
          <circle cx={m.x} cy={m.y} r={handleR} fill={i === selectedMark ? "var(--color-primary)" : "#ffffff"} fillOpacity={i === selectedMark ? 0.9 : 0.75} stroke="var(--color-primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <text x={m.x} y={m.y} textAnchor="middle" dominantBaseline="central" fontSize={handleR} fontWeight="700" fill={i === selectedMark ? "#ffffff" : "var(--color-primary)"}>
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}

const pathOf = (pts: Pt[], closed: boolean) => (pts.length ? `M${pts.map(([x, y]) => `${x} ${y}`).join("L")}${closed ? "Z" : ""}` : "");
