import { matchProductVisual, type VisualKind } from "@/lib/product-visual";
import { cn } from "@/components/ui";

/**
 * Standardized studio-neutral product visual (Roadmap V2 §1.3–§1.4).
 * Renders a verified product photo when `src` is provided, otherwise renders a clean vector
 * illustration matched by category prefix, product name and tracking mode.
 */
export function ProductVisual({
  src,
  categoryPrefix,
  name,
  trackingMode,
  alt,
  illustrativeLabel,
  className,
}: {
  src?: string | null;
  categoryPrefix?: string | null;
  name?: string | null;
  trackingMode?: string | null;
  alt?: string;
  /** When set on detail views, labels library illustrations so they are never mistaken for inspection photos. */
  illustrativeLabel?: string;
  className?: string;
}) {
  const meta = matchProductVisual({ categoryPrefix, name, trackingMode });
  if (src) {
    return (
      <div className={cn("relative overflow-hidden bg-[#eef0ec]", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt ?? name ?? ""} loading="lazy" className="size-full object-cover" />
      </div>
    );
  }
  return (
    <div
      className={cn("relative grid place-items-center overflow-hidden bg-gradient-to-b from-[#f7f8f6] to-[#eaede8]", className)}
      role={alt ? "img" : undefined}
      aria-label={alt}
    >
      <StudioGlyph kind={meta.kind} accent={meta.accent} tint={meta.tint} />
      {illustrativeLabel && (
        <span className="pointer-events-none absolute bottom-2 start-2 rounded-full bg-surface/90 px-2 py-0.5 text-[10.5px] font-semibold text-muted shadow-card backdrop-blur-sm">
          {illustrativeLabel}
        </span>
      )}
    </div>
  );
}

function StudioGlyph({ kind, accent, tint }: { kind: VisualKind; accent: string; tint: string }) {
  const ink = "#2a3b34";
  const shadow = "rgba(21, 32, 27, 0.08)";
  return (
    <svg viewBox="0 0 120 90" className="size-full max-h-full max-w-full p-1.5" aria-hidden>
      {/* Subtle studio floor contact shadow */}
      <ellipse cx="60" cy="78" rx="34" ry="5" fill={shadow} />
      {renderShape(kind, accent, tint, ink)}
    </svg>
  );
}

function renderShape(kind: VisualKind, accent: string, tint: string, ink: string) {
  switch (kind) {
    case "chair-napoleon":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M44 16 h32 v30 H44 Z" fill={tint} />
          <path d="M52 16 v30 M60 16 v30 M68 16 v30" strokeWidth="1.7" />
          <path d="M44 26 h32 M44 36 h32" strokeWidth="1.4" opacity="0.6" />
          <rect x="41" y="46" width="38" height="6" rx="2.5" fill={accent} />
          <path d="M45 52 v24 M75 52 v24 M48 52 v18 M72 52 v18" />
          <path d="M45 64 h30" strokeWidth="1.5" opacity="0.7" />
        </g>
      );
    case "chair-chiavari":
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M45 14 v34 M75 14 v34" />
          <path d="M45 18 h30 M45 27 h30 M45 36 h30" stroke={accent} strokeWidth="1.8" />
          <path d="M53 18 v28 M60 18 v28 M67 18 v28" stroke={accent} strokeWidth="1.4" />
          <rect x="42" y="47" width="36" height="5" rx="2" fill={tint} />
          <path d="M46 52 v24 M74 52 v24 M46 65 h28" />
        </g>
      );
    case "chair-folding":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="44" y="18" width="32" height="10" rx="2" fill={tint} />
          <path d="M46 18 L43 76 M74 18 L77 76" />
          <rect x="42" y="46" width="36" height="5" rx="2" fill={accent} />
          <path d="M45 51 L73 75 M75 51 L47 75" strokeWidth="1.8" />
        </g>
      );
    case "bench":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="22" y="44" width="76" height="8" rx="2.5" fill={tint} />
          <path d="M30 52 v24 M90 52 v24 M30 64 h60" />
          <path d="M22 48 h76" strokeWidth="1.2" opacity="0.5" />
        </g>
      );
    case "stool":
      return (
        <g stroke={ink} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <ellipse cx="60" cy="24" rx="18" ry="6" fill={accent} />
          <path d="M48 28 L42 76 M72 28 L78 76 M60 30 v44" />
          <path d="M44 58 h32" stroke={accent} strokeWidth="1.8" />
        </g>
      );
    case "table-round":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <ellipse cx="60" cy="34" rx="38" ry="11" fill={tint} />
          <path d="M22 34 v4 c0 6 17 11 38 11 s38-5 38-11 v-4" />
          <path d="M60 49 v26 M44 75 h32" stroke={ink} strokeWidth="2.4" />
        </g>
      );
    case "table-cocktail":
      return (
        <g stroke={ink} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <ellipse cx="60" cy="22" rx="24" ry="7" fill={tint} stroke={accent} />
          <path d="M60 29 v44" strokeWidth="2.8" />
          <path d="M44 75 L60 69 L76 75" />
          <ellipse cx="60" cy="75" rx="18" ry="3.5" stroke={accent} strokeWidth="1.6" />
        </g>
      );
    case "table-rect":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polygon points="20,38 36,26 100,26 84,38" fill={tint} />
          <rect x="20" y="38" width="64" height="5" fill={accent} />
          <path d="M24 43 v32 M80 43 v32 M94 31 v36" stroke={ink} />
        </g>
      );
    case "sofa":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="22" y="28" width="76" height="24" rx="7" fill={tint} />
          <rect x="16" y="40" width="12" height="26" rx="5" fill={accent} />
          <rect x="92" y="40" width="12" height="26" rx="5" fill={accent} />
          <rect x="28" y="48" width="64" height="16" rx="3" fill={accent} opacity="0.22" />
          <path d="M28 48 h64 v16 H28 Z M60 48 v16" />
          <path d="M24 66 v9 M96 66 v9" stroke={ink} strokeWidth="2.6" />
          <circle cx="42" cy="39" r="1.4" fill={accent} />
          <circle cx="60" cy="39" r="1.4" fill={accent} />
          <circle cx="78" cy="39" r="1.4" fill={accent} />
        </g>
      );
    case "mirror-round":
      return (
        <g stroke={accent} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="60" cy="44" r="27" fill={tint} />
          <circle cx="60" cy="44" r="22" strokeWidth="1.3" opacity="0.7" />
          <path d="M46 36 L60 22 M48 52 L72 28" stroke="#ffffff" strokeWidth="2.5" opacity="0.85" />
        </g>
      );
    case "mirror-rect":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="30" y="14" width="60" height="60" rx="4" fill={tint} />
          <rect x="35" y="19" width="50" height="50" rx="2" strokeWidth="1.2" opacity="0.7" />
          <path d="M42 36 L58 20 M42 54 L76 20 M58 64 L78 44" stroke="#ffffff" strokeWidth="2.4" opacity="0.9" />
        </g>
      );
    case "glass":
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polygon points="24,22 86,16 96,68 34,74" fill={tint} opacity="0.9" />
          <path d="M36 32 L54 22 M40 50 L72 24" stroke="#ffffff" strokeWidth="2.4" opacity="0.9" />
          <path d="M86 16 L90 16 L100 68 L96 68" strokeWidth="1.4" opacity="0.6" />
        </g>
      );
    case "wood":
      return (
        <g stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="20" y="20" width="80" height="52" rx="3" fill={tint} />
          <path d="M20 34 c20-3 40 4 80-1 M20 48 c25 3 45-4 80 1 M20 60 c20-2 45 3 80-2" strokeWidth="1.4" opacity="0.6" />
          <ellipse cx="52" cy="41" rx="7" ry="3" strokeWidth="1.2" opacity="0.5" />
        </g>
      );
    case "textile-drape":
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M28 18 h64 v56 c-10-4-16 4-24 0 c-8-4-14 4-22 0 c-6-3-12 3-18 0 Z" fill={tint} />
          <path d="M44 18 v54 M60 18 v55 M76 18 v54" strokeWidth="1.4" opacity="0.55" />
          <path d="M24 18 h72" stroke={ink} strokeWidth="2.6" />
        </g>
      );
    case "textile-roll":
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M26 28 h64 a8 18 0 0 1 0 36 H26 Z" fill={tint} />
          <ellipse cx="26" cy="46" rx="8" ry="18" fill="#ffffff" />
          <ellipse cx="26" cy="46" rx="3.5" ry="8" fill={accent} opacity="0.35" />
          <path d="M34 64 h54 v8 H34 Z" fill={tint} opacity="0.7" />
        </g>
      );
    case "paper-roll":
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M28 24 h60 a7 15 0 0 1 0 30 H28 Z" fill={tint} />
          <ellipse cx="28" cy="39" rx="7" ry="15" fill="#ffffff" />
          <ellipse cx="28" cy="39" rx="3" ry="6.5" fill={accent} opacity="0.4" />
          <path d="M35 54 h56 L84 72 H28 Z" fill={tint} />
        </g>
      );
    case "chandelier":
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M60 10 v50" stroke={ink} />
          <path d="M60 44 C42 44 34 38 30 30 M60 44 C78 44 86 38 90 30" />
          <path d="M60 52 C46 52 40 46 38 38 M60 52 C74 52 80 46 82 38" />
          {[30, 38, 60, 82, 90].map((x, i) => (
            <g key={x}>
              <rect x={x - 2} y={i === 2 ? 22 : i === 0 || i === 4 ? 22 : 30} width="4" height="8" rx="1" fill={tint} />
              <circle cx={x} cy={i === 2 ? 19 : i === 0 || i === 4 ? 19 : 27} r="2" fill={accent} />
            </g>
          ))}
          <circle cx="60" cy="64" r="3.5" fill={tint} />
        </g>
      );
    case "arch":
      return (
        <g stroke={accent} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M32 74 V42 a28 28 0 0 1 56 0 V74" />
          <path d="M38 74 V42 a22 22 0 0 1 44 0 V74" strokeWidth="1.5" opacity="0.55" />
          <path d="M24 74 h18 M78 74 h18" stroke={ink} strokeWidth="2.4" />
        </g>
      );
    case "centerpiece":
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <ellipse cx="60" cy="62" rx="34" ry="9" fill={tint} />
          <ellipse cx="60" cy="62" rx="22" ry="5" stroke="#ffffff" strokeWidth="1.6" />
          <path d="M60 24 v34 M48 34 c4 6 20 6 24 0" stroke={ink} strokeWidth="1.8" />
          <circle cx="60" cy="24" r="6" fill={tint} />
        </g>
      );
    case "bar":
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="20" y="26" width="80" height="8" rx="2" fill={accent} />
          <rect x="24" y="34" width="72" height="40" rx="2" fill={tint} />
          <path d="M40 34 v40 M60 34 v40 M80 34 v40" stroke={accent} strokeWidth="1.4" opacity="0.55" />
        </g>
      );
    case "crate":
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="24" y="24" width="72" height="48" rx="4" fill={tint} />
          <path d="M24 38 h72 M24 56 h72 M48 24 v48 M72 24 v48" strokeWidth="1.5" opacity="0.7" />
          <rect x="49" y="29" width="22" height="5" rx="2" fill={accent} />
        </g>
      );
    default:
      return (
        <g stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polygon points="60,16 92,30 60,44 28,30" fill={tint} />
          <polygon points="28,30 60,44 60,74 28,60" fill={tint} opacity="0.7" />
          <polygon points="92,30 60,44 60,74 92,60" fill={accent} opacity="0.18" />
          <path d="M60 16 L92 30 V60 L60 74 L28 60 V30 Z M60 44 V74 M28 30 L60 44 L92 30" />
        </g>
      );
  }
}
