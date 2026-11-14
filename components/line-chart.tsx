"use client";

import { useState } from "react";

/** Thin single-series line chart with a hover crosshair. Time runs left to right in every language. */
export function LineChart({ values, labels, unit, caption }: { values: number[]; labels: string[]; unit: string; caption: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 220, L = 34, R = 12, T = 12, B = 26;
  const max = Math.ceil(Math.max(...values) / 10) * 10;
  const ticks = Array.from({ length: max / 10 + 1 }, (_, i) => i * 10);
  const x = (i: number) => L + (i * (W - L - R)) / (values.length - 1);
  const y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  const area = `${path} L${x(values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;

  return (
    <div dir="ltr" className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none"
        role="img"
        aria-label={caption}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * W;
          setHover(Math.max(0, Math.min(values.length - 1, Math.round(((px - L) / (W - L - R)) * (values.length - 1)))));
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e3e6e1" strokeDasharray={t ? "3 4" : undefined} />
            <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#6b7770">{t}</text>
          </g>
        ))}
        {labels.map((l, i) =>
          i % 2 === 1 || i === labels.length - 1 ? (
            <text key={l} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#6b7770">{l}</text>
          ) : null,
        )}
        <path d={area} fill="var(--color-primary)" opacity="0.07" />
        <path d={path} fill="none" stroke="var(--color-primary)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {hover != null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={y(0)} stroke="#5b6862" strokeWidth="1" />
            <circle cx={x(hover)} cy={y(values[hover])} r="5" fill="var(--color-primary)" stroke="#fff" strokeWidth="2" />
          </>
        )}
        <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r="4" fill="var(--color-primary)" stroke="#fff" strokeWidth="2" />
      </svg>
      {hover != null && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-chip border border-border bg-surface px-2.5 py-1.5 text-[12px] shadow-float"
          style={{ left: `${(x(hover) / W) * 100}%` }}
        >
          <div className="text-faint">{labels[hover]}</div>
          <div className="font-semibold tabular-nums">{values[hover]} {unit}</div>
        </div>
      )}
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {labels.map((l, i) => (
            <tr key={l}><th>{l}</th><td>{values[i]} {unit}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
