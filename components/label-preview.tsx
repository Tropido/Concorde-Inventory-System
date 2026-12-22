import QRCode from "qrcode";
import { code128Svg } from "@/lib/barcode";
import type { LabelFormat } from "@/lib/scanner-prefs";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/**
 * Dual-format label preview (Roadmap V2 §2.1):
 * - qr-50x25: classic 50 × 25 mm QR + printed code + item name
 * - dual-50x25: 50 × 25 mm QR + Code 128 linear barcode + printed code
 * - dual-70x35: 70 × 35 mm wider dual-format label optimized for 1D laser scanners (YHD-1100LB)
 * All payloads resolve to the same physical unit code.
 */
export async function LabelPreview({
  code,
  name,
  format = "dual-70x35",
}: {
  code: string;
  name: string;
  format?: LabelFormat;
}) {
  const qrPayload = code.startsWith("LOC-") ? code : `${APP_URL}/i/${code}`;
  const qrSvg = await QRCode.toString(qrPayload, { type: "svg", margin: 0, errorCorrectionLevel: "M" });

  if (format === "qr-50x25") {
    return (
      <div dir="ltr" className="flex aspect-[50/25] w-full max-w-[320px] gap-3 rounded-[6px] border border-border bg-white p-3 text-text shadow-card">
        <div className="aspect-square h-full shrink-0 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        <div className="flex min-w-0 flex-col">
          <div className="font-mono text-[16px] leading-tight font-bold tracking-tight">{code}</div>
          <div className="mt-1 line-clamp-2 text-[12px] leading-snug">{name}</div>
          <div className="mt-auto text-[10px] font-semibold tracking-wide text-faint uppercase">Concorde Events</div>
        </div>
      </div>
    );
  }

  const barSvg = code128Svg(code, { height: format === "dual-70x35" ? 42 : 30, quietModules: 10, ariaLabel: `Code 128 ${code}` });

  if (format === "dual-50x25") {
    return (
      <div dir="ltr" className="flex aspect-[50/25] w-full max-w-[340px] flex-col justify-between rounded-[6px] border border-border bg-white p-2.5 text-text shadow-card">
        <div className="flex min-h-0 items-center gap-2.5">
          <div className="size-12 shrink-0 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-[14px] leading-tight font-bold tracking-tight">{code}</div>
            <div className="mt-0.5 line-clamp-1 text-[11px] leading-tight text-muted">{name}</div>
          </div>
        </div>
        <div className="mt-1.5 h-8 w-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: barSvg }} />
      </div>
    );
  }

  // dual-70x35 (default): generous bar height & quiet zones for 1D laser readers (YHD-1100LB / EHD 1100LB)
  return (
    <div dir="ltr" className="flex aspect-[70/35] w-full max-w-[380px] flex-col justify-between rounded-[6px] border border-border bg-white p-3 text-text shadow-card">
      <div className="flex items-start gap-3">
        <div className="size-16 shrink-0 [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="font-mono text-[16px] leading-tight font-bold tracking-tight">{code}</div>
          <div className="mt-0.5 line-clamp-2 text-[12px] leading-snug text-muted">{name}</div>
          <div className="mt-1 text-[9.5px] font-semibold tracking-wider text-faint uppercase">Concorde Events · QR + Code 128</div>
        </div>
      </div>
      <div className="mt-2 h-11 w-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: barSvg }} />
    </div>
  );
}
