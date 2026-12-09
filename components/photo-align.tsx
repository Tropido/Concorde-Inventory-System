"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Check, LoaderCircle, Trash2 } from "lucide-react";
import { btn, cn } from "@/components/ui";
import { apply, convex, homography, outputSize, type Pt } from "@/lib/homography";

export type AlignedPhoto = { blob: Blob; url: string; corners: Pt[] };

/** Largest side of the photo kept on the phone while aligning (a 12 MP photo is shrunk first). */
const SOURCE_MAX = 1600;
/** The straightened photo aims at about 200 KB, like the inspection photos. */
const TARGET_BYTES = 220_000;

/**
 * Photo of the piece, straightened onto its outline: the worker drags handles 1–4 onto the piece's
 * corners (top-left, top-right, bottom-right, bottom-left) and the photo is warped to the piece's
 * exact proportions, so it lines up with the plan drawn to scale.
 */
export function PhotoAlign({ sheet, value, onChange }: { sheet: { l: number; w: number }; value: AlignedPhoto | null; onChange: (p: AlignedPhoto | null) => void }) {
  const t = useTranslations("worker.cut");
  const input = useRef<HTMLInputElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [source, setSource] = useState<{ canvas: HTMLCanvasElement; url: string; w: number; h: number } | null>(null);
  const [corners, setCorners] = useState<Pt[]>([]);
  const [drag, setDrag] = useState<number | null>(null);
  const [error, setError] = useState<"photoBad" | "photoCrossed" | null>(null);
  const [working, setWorking] = useState(false);
  const [px, setPx] = useState(1); // photo px per screen px, for 48 px handles

  useEffect(() => {
    if (!svg.current || !source) return;
    const ro = new ResizeObserver(() => svg.current && setPx(source.w / Math.max(1, svg.current.clientWidth)));
    ro.observe(svg.current);
    return () => ro.disconnect();
  }, [source]);

  const load = async (file: File) => {
    setError(null);
    try {
      // HEIC opens here on recent iPhones; anything the browser cannot decode asks for a new photo.
      const bitmap = await createImageBitmap(file);
      const k = Math.min(1, SOURCE_MAX / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * k);
      canvas.height = Math.round(bitmap.height * k);
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const url = canvas.toDataURL("image/jpeg", 0.85);
      const [w, h] = [canvas.width, canvas.height];
      setSource({ canvas, url, w, h });
      const ix = w * 0.12;
      const iy = h * 0.12;
      setCorners([[ix, iy], [w - ix, iy], [w - ix, h - iy], [ix, h - iy]]);
    } catch {
      setError("photoBad");
    }
  };

  const toPhoto = (e: React.PointerEvent): Pt => {
    const s = svg.current!;
    const p = s.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const q = p.matrixTransform(s.getScreenCTM()!.inverse());
    return [Math.min(source!.w, Math.max(0, q.x)), Math.min(source!.h, Math.max(0, q.y))];
  };

  const straighten = async () => {
    if (!source) return;
    if (!convex(corners)) return setError("photoCrossed");
    setWorking(true);
    setError(null);
    await new Promise((r) => setTimeout(r, 20)); // let the spinner paint
    try {
      const [W, H] = outputSize(sheet.l, sheet.w);
      const h = homography([[0, 0], [W, 0], [W, H], [0, H]], corners);
      if (!h) throw new Error("flat");
      const src = source.canvas.getContext("2d")!.getImageData(0, 0, source.w, source.h).data;
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const ctx = out.getContext("2d")!;
      const img = ctx.createImageData(W, H);
      const d = img.data;
      // Each output pixel fetches its colour from the photo (bilinear).
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const [sx, sy] = apply(h, [x + 0.5, y + 0.5]);
          const x0 = Math.min(source.w - 2, Math.max(0, Math.floor(sx - 0.5)));
          const y0 = Math.min(source.h - 2, Math.max(0, Math.floor(sy - 0.5)));
          const fx = Math.min(1, Math.max(0, sx - 0.5 - x0));
          const fy = Math.min(1, Math.max(0, sy - 0.5 - y0));
          const i00 = (y0 * source.w + x0) * 4;
          const i10 = i00 + 4;
          const i01 = i00 + source.w * 4;
          const i11 = i01 + 4;
          const o = (y * W + x) * 4;
          for (let c = 0; c < 3; c++)
            d[o + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy) + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
          d[o + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
      let blob: Blob | null = null;
      for (const q of [0.8, 0.7, 0.6, 0.5]) {
        blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/jpeg", q));
        if (blob && blob.size <= TARGET_BYTES) break;
      }
      if (!blob) throw new Error("encode");
      if (value) URL.revokeObjectURL(value.url);
      onChange({ blob, url: URL.createObjectURL(blob), corners: corners.map(([x, y]) => [Math.round((x / source.w) * 1000) / 1000, Math.round((y / source.h) * 1000) / 1000]) });
      setSource(null);
    } catch {
      setError("photoBad");
    } finally {
      setWorking(false);
    }
  };

  const r = 24 * px;
  return (
    <div className="rounded-mcard border border-border bg-surface p-3.5">
      <div className="font-semibold">{t("photo")}</div>
      <p className="mt-0.5 text-[13px] text-muted">{source ? t("photoAlignHint") : value ? t("photoDone") : t("photoHint")}</p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void load(f);
        }}
      />

      {source && (
        <div className="mt-3">
          <svg
            ref={svg}
            direction="ltr"
            viewBox={`0 0 ${source.w} ${source.h}`}
            className="w-full touch-none rounded-control bg-black select-none"
            onPointerDown={(e) => {
              const p = toPhoto(e);
              const i = corners.findIndex((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < r * 1.6);
              if (i < 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              setDrag(i);
            }}
            onPointerMove={(e) => drag !== null && setCorners((cs) => cs.map((c, j) => (j === drag ? toPhoto(e) : c)))}
            onPointerUp={() => setDrag(null)}
            onPointerCancel={() => setDrag(null)}
          >
            <image href={source.url} width={source.w} height={source.h} />
            <polygon points={corners.map((c) => c.join(",")).join(" ")} fill="#2e9a5e" fillOpacity="0.15" stroke="#2e9a5e" strokeWidth={3 * px} />
            {corners.map(([x, y], i) => (
              <g key={i}>
                <circle cx={x} cy={y} r={r} fill={drag === i ? "#2e9a5e" : "#ffffff"} fillOpacity="0.85" stroke="#1f5c45" strokeWidth={3 * px} />
                <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={r} fontWeight="700" fill={drag === i ? "#ffffff" : "#1f5c45"}>
                  {i + 1}
                </text>
              </g>
            ))}
          </svg>
          <button type="button" onClick={straighten} disabled={working} className={btn("primary", "lg", "mt-3 w-full")}>
            {working ? <LoaderCircle className="size-6 animate-spin" aria-hidden /> : <Check className="size-6" aria-hidden />} {working ? t("photoWorking") : t("photoStraighten")}
          </button>
        </div>
      )}

      {!source && value && (
        <img src={value.url} alt="" className="mt-3 w-full rounded-control border border-border" style={{ aspectRatio: `${sheet.l} / ${sheet.w}` }} />
      )}

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-control bg-grade-e-bg p-3 font-semibold text-grade-e-fg">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /> {t(error)}
        </p>
      )}

      <div className={cn("mt-3 grid gap-2", value || source ? "grid-cols-2" : "grid-cols-1")}>
        <button type="button" onClick={() => input.current?.click()} className={btn("secondary", "lg", "w-full")}>
          <Camera className="size-6" aria-hidden /> {value || source ? t("photoRetake") : t("photoTake")}
        </button>
        {(value || source) && (
          <button
            type="button"
            onClick={() => {
              if (value) URL.revokeObjectURL(value.url);
              setSource(null);
              onChange(null);
            }}
            className={btn("secondary", "lg", "w-full")}
          >
            <Trash2 className="size-6" aria-hidden /> {t("photoRemove")}
          </button>
        )}
      </div>
    </div>
  );
}
