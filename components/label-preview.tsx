import QRCode from "qrcode";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/** 50 × 25 mm label: QR (links to /i/<code>), the code in large type, the item name. */
export async function LabelPreview({ code, name }: { code: string; name: string }) {
  const svg = await QRCode.toString(`${APP_URL}/i/${code}`, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  return (
    <div dir="ltr" className="flex aspect-[50/25] w-full max-w-[320px] gap-3 rounded-[6px] border border-border bg-white p-3 shadow-card">
      <div className="aspect-square h-full [&>svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="flex min-w-0 flex-col">
        <div className="font-mono text-[17px] leading-tight font-bold tracking-tight">{code}</div>
        <div className="mt-1 line-clamp-2 text-[12px] leading-snug">{name}</div>
        <div className="mt-auto text-[10px] font-semibold tracking-wide text-faint uppercase">Concorde Events</div>
      </div>
    </div>
  );
}
