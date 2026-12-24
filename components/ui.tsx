import { useTranslations } from "next-intl";
import {
  ArrowRightLeft, Bluetooth, Check, ClipboardCheck, ImageIcon, Inbox, ListChecks, Loader2, MapPin, PackageCheck, PackageMinus,
  PackagePlus, Plus, RefreshCw, Ruler, Scissors, TagIcon, Trash2, Truck, Undo2, WifiOff, Wrench,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Grade, Tag, Tone } from "@/lib/data";
import type { Database } from "@/lib/supabase/database.types";
import { AnimatedNumber } from "@/components/motion";
import { ProductVisual } from "@/components/product-visual";

export const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/* ---------- Grade badge: always colour + letter, never colour alone ---------- */

export const GRADE_CLS: Record<Grade, { dot: string; pill: string; solid: string; ring: string }> = {
  A: { dot: "bg-grade-a", pill: "bg-grade-a-bg text-grade-a-fg", solid: "bg-grade-a text-white", ring: "ring-grade-a" },
  B: { dot: "bg-grade-b", pill: "bg-grade-b-bg text-grade-b-fg", solid: "bg-grade-b text-white", ring: "ring-grade-b" },
  C: { dot: "bg-grade-c", pill: "bg-grade-c-bg text-grade-c-fg", solid: "bg-grade-c text-white", ring: "ring-grade-c" },
  D: { dot: "bg-grade-d", pill: "bg-grade-d-bg text-grade-d-fg", solid: "bg-grade-d text-white", ring: "ring-grade-d" },
  E: { dot: "bg-grade-e", pill: "bg-grade-e-bg text-grade-e-fg", solid: "bg-grade-e text-white", ring: "ring-grade-e" },
  F: { dot: "bg-grade-f", pill: "bg-grade-f-bg text-grade-f-fg", solid: "bg-grade-f text-white", ring: "ring-grade-f" },
};

export function GradeBadge({
  grade,
  variant = "pill",
  provisional,
}: {
  grade: Grade;
  variant?: "pill" | "letter" | "dot";
  provisional?: boolean;
}) {
  const t = useTranslations("grade");
  const label = `${grade} · ${t(grade)}${provisional ? ` (${t("provisional")})` : ""}`;
  if (variant === "dot")
    return (
      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted" title={label}>
        <span className={cn("size-2.5 rounded-full", GRADE_CLS[grade].dot)} />
        {grade}
      </span>
    );
  if (variant === "letter")
    return (
      <span
        title={label}
        className={cn(
          "inline-grid size-6 place-items-center rounded-chip text-[12px] font-bold",
          GRADE_CLS[grade].pill,
          provisional && "outline-1 outline-dashed outline-current",
        )}
      >
        {grade}
      </span>
    );
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
        GRADE_CLS[grade].pill,
        provisional && "outline-1 outline-dashed outline-current",
      )}
    >
      <span className={cn("size-2 rounded-full", GRADE_CLS[grade].dot)} />
      {grade} · {t(grade)}
      {provisional && <span className="font-medium opacity-80">· {t("provisional")}</span>}
    </span>
  );
}

/* ---------- Status pill ---------- */

const TONE_CLS: Record<Tone, string> = {
  green: "bg-grade-a-bg text-grade-a-fg",
  amber: "bg-grade-c-bg text-grade-c-fg",
  red: "bg-grade-e-bg text-grade-e-fg",
  blue: "bg-info-bg text-info-fg",
  neutral: "bg-neutral-bg text-muted",
};

export function StatusPill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
        TONE_CLS[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ---------- Damage tag chip ---------- */

export function DamageChip({
  tag,
  on,
  onClick,
  large,
}: {
  tag: Tag;
  on?: boolean;
  onClick?: () => void;
  large?: boolean;
}) {
  const t = useTranslations("tag");
  const cls = cn(
    "inline-flex items-center gap-1.5 whitespace-nowrap border font-medium transition-colors",
    large ? "min-h-12 rounded-control px-4 text-[15px]" : "rounded-chip px-2 py-0.5 text-[12px]",
    on ? "border-grade-e-fg/30 bg-grade-e-bg text-grade-e-fg" : "border-border bg-surface text-muted",
  );
  if (!onClick) return <span className={cls}>{t(tag)}</span>;
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cls}>
      {t(tag)}
    </button>
  );
}

/* ---------- Buttons ---------- */

type Variant = "primary" | "secondary" | "danger" | "ghost" | "dangerGhost";
type Size = "sm" | "md" | "tap" | "lg" | "xl" | "icon";
/**
 * `extra` is for layout (width, margin) only: it cannot override colour, height or padding set here.
 * The fill is drawn on a plate behind the label (`press`, app/globals.css) that shrinks a little
 * while pressed (M01); the button's own box, its hit area, does not move.
 */
export function btn(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return cn(
    "press inline-flex items-center justify-center gap-2 font-semibold transition-colors select-none disabled:pointer-events-none disabled:opacity-45",
    {
      primary: "text-white [--press-bg:var(--color-primary)] hover:[--press-bg:var(--color-primary-hover)]",
      secondary: "text-text [--press-bg:var(--color-surface)] [--press-ring:inset_0_0_0_1px_var(--color-border)] hover:[--press-bg:var(--color-bg)]",
      danger: "text-white [--press-bg:var(--color-grade-e)] hover:[--press-bg:var(--color-grade-e-fg)]",
      ghost: "text-muted hover:text-text hover:[--press-bg:var(--color-bg)] active:[--press-bg:var(--color-bg)]",
      dangerGhost: "text-grade-e-fg hover:[--press-bg:var(--color-grade-e-bg)] active:[--press-bg:var(--color-grade-e-bg)]",
    }[variant],
    {
      icon: "size-10 shrink-0 rounded-control",
      sm: "h-8 rounded-control px-3 text-[13px]",
      md: "h-10 rounded-control px-4",
      tap: "h-12 rounded-control px-4", // phone secondary actions: 48 px touch target

      lg: "h-16 rounded-mcard px-5 text-mbutton",
      xl: "h-[76px] rounded-mcard px-6 text-[20px] font-bold",
    }[size],
    extra,
  );
}

/**
 * Text inputs and selects. The outline uses `border-control` (3:1 against white and bg) so the
 * field is visible as a field; `extra` is for width and layout only, like `btn`.
 */
export function field(size: "md" | "lg" | "search" = "md", extra?: string) {
  return cn(
    "rounded-control border border-control bg-surface text-text placeholder:text-faint transition-[border-color,box-shadow] focus:border-primary focus:outline-2 focus:outline-offset-0 focus:outline-primary disabled:bg-bg disabled:text-muted aria-[invalid=true]:border-grade-e",
    // lg is for phones and the sign-in page: 16 px text, so iOS Safari does not zoom the page on focus.
    size === "md" ? "h-10 px-3" : size === "search" ? "h-10 ps-9 pe-3" : "h-12 px-3.5 text-[16px]",
    extra,
  );
}

/** M15 busy icon for a pending button: appears only past 150 ms, so quick answers never flash. */
export function Busy({ on, className }: { on: boolean; className?: string }) {
  return on ? <Loader2 className={cn("spin-in size-4 shrink-0", className)} aria-hidden /> : null;
}

/* ---------- Connected steps (M17) ---------- */

/**
 * Steps joined by connectors. A connector fills only when the step before it is done, and fills
 * with a short animation when that happens while the page is open. The current step carries
 * aria-current="step"; done steps say so in words, not only with a check mark.
 */
export function Steps({
  labels,
  current,
  doneLabel,
  label,
  size = "md",
  className,
}: {
  labels: ReactNode[];
  current: number;
  doneLabel: string;
  label?: string;
  size?: "sm" | "md";
  className?: string;
}) {
  return (
    <ol className={cn("flex", className)} aria-label={label}>
      {labels.map((text, i) => (
        <li key={i} aria-current={i === current ? "step" : undefined} className={cn("relative flex flex-1 flex-col items-center gap-1.5 text-center", size === "md" ? "min-w-[118px]" : "min-w-0")}>
          <div className="flex w-full items-center">
            <span className={cn("connector flex-1", i === 0 && "invisible")} data-done={i <= current ? "" : undefined} aria-hidden />
            <span
              className={cn(
                "grid shrink-0 place-items-center rounded-full font-bold transition-[background-color,color,box-shadow] duration-[var(--t-ui)]",
                size === "md" ? "size-8 text-[12.5px]" : "size-7 text-[12px]",
                i < current && "bg-primary text-white",
                i === current && "bg-surface text-primary ring-2 ring-primary",
                i > current && "bg-neutral-bg text-faint",
              )}
            >
              {i < current ? <Check className="size-4" aria-hidden /> : i + 1}
            </span>
            <span className={cn("connector flex-1", i === labels.length - 1 && "invisible")} data-done={i < current ? "" : undefined} aria-hidden />
          </div>
          <span className={cn("text-[12.5px] leading-tight", i === current ? "font-semibold text-text" : "text-muted")}>
            {text}
            {i < current && <span className="sr-only"> · {doneLabel}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ---------- Layout pieces ---------- */

export function Card({
  title,
  action,
  children,
  className,
  pad = true,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  pad?: boolean;
}) {
  return (
    // min-w-0: inside a grid or flex column a wide table scrolls within its card instead of
    // stretching the page past the screen (it did on the event page at 390 px).
    <section className={cn("min-w-0 rounded-card border border-border bg-surface shadow-card", className)}>
      {title && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-5 pt-4 pb-3">
          <h2 className="text-card">{title}</h2>
          {action}
        </header>
      )}
      <div className={cn(pad && "px-5 pb-5", pad && !title && "pt-5")}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-title">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/* ---------- KPI tile ---------- */

export function KpiTile({
  label,
  value,
  unit,
  badge,
  bars,
}: {
  label: string;
  /** A number counts to its new value when the page refreshes after a save (M03); a string is shown as is. */
  value: string | number;
  unit?: string;
  badge?: { tone: Tone; text: string };
  bars?: number[];
}) {
  const max = bars ? Math.max(...bars) : 1;
  return (
    <div className="@container min-w-0 rounded-card border border-border bg-surface p-5 shadow-card">
      {/* Wraps to two lines on a narrow tile rather than hiding the end of the label. */}
      <div className="label line-clamp-2" title={label}>{label}</div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div className="text-[24px] leading-[1.2] font-semibold tracking-[-0.02em] tabular-nums @[11rem]:text-kpi">
          {typeof value === "number" ? <AnimatedNumber value={value} /> : value}
          {unit && <span className="ms-1 text-[15px] font-medium tracking-normal text-muted">{unit}</span>}
        </div>
        {bars && (
          <div className="flex h-8 items-end gap-[3px]" aria-hidden>
            {bars.map((b, i) => (
              <span
                key={i}
                className={cn("w-1.5 rounded-t-[3px]", i === bars.length - 1 ? "bg-primary" : "bg-occ-2")}
                style={{ height: `${(b / max) * 100}%` }}
              />
            ))}
          </div>
        )}
      </div>
      {badge && <StatusPill tone={badge.tone} className="mt-3">{badge.text}</StatusPill>}
    </div>
  );
}

/* ---------- Progress ---------- */

export function Progress({
  value,
  max,
  className,
  tone = "primary",
  thick,
}: {
  value: number;
  max: number;
  className?: string;
  tone?: "primary" | "amber" | "red";
  thick?: boolean;
}) {
  const pct = max ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn("overflow-hidden rounded-full bg-neutral-bg", thick ? "h-2.5" : "h-1.5", className)}
    >
      <div
        // A refreshed value slides to its new width (no movement on first paint or under reduced motion).
        className={cn("h-full rounded-full transition-[width] duration-[var(--t-layout)] ease-[var(--ease-out)] motion-reduce:transition-none", { primary: "bg-primary", amber: "bg-grade-c", red: "bg-grade-e" }[tone])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/* ---------- Photo placeholder (item photos are grey placeholders in the design) ---------- */

export function Photo({ className, label }: { className?: string; label?: string }) {
  return (
    <div className={cn("grid place-items-center bg-[#e9ece7] text-faint", className)} aria-label={label} role={label ? "img" : undefined}>
      <ImageIcon className="size-5" aria-hidden />
    </div>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const initials = name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <span className={cn("inline-grid size-8 shrink-0 place-items-center rounded-full bg-primary-soft text-[12px] font-semibold text-primary", className)}>
      {initials}
    </span>
  );
}

/* ---------- Worker banners and chips ---------- */

export function OfflineBanner({ count, online = false }: { count: number; online?: boolean }) {
  const t = useTranslations("common");
  return (
    <div className="flex items-start gap-3 rounded-mcard border border-grade-c/40 bg-grade-c-bg px-4 py-3 text-grade-c-fg">
      <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden />
      <div>
        <div className="font-semibold">{t(online ? "syncing" : "offline", { count })}</div>
        <div className="flex items-start gap-1.5 text-[12.5px] leading-[18px] opacity-85">
          <RefreshCw className="mt-0.5 size-3.5 shrink-0" aria-hidden /> {t("autoSync")}
        </div>
      </div>
    </div>
  );
}

export function GunChip({ dark, battery = 82 }: { dark?: boolean; battery?: number }) {
  const t = useTranslations("common");
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-semibold",
        dark ? "bg-white/12 text-white" : "bg-primary-soft text-primary",
      )}
    >
      <Bluetooth className="size-4" aria-hidden />
      {t("gunConnected")}
      <span className="font-medium opacity-75">· {battery} %</span>
    </span>
  );
}

/* ---------- Slot card, unit card, family tree node ---------- */

export function SlotCard({
  code,
  name,
  qty,
  cap,
  grade,
  selected,
  assignLabel,
  className,
  ...rest
}: {
  code: string;
  name?: string;
  qty?: number;
  cap?: number;
  grade?: Grade;
  selected?: boolean;
  assignLabel: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      {...rest}
      className={cn(
        "w-[150px] rounded-control p-2.5 text-start transition-all",
        name ? "border border-border bg-surface shadow-float" : "border-2 border-dashed border-white/90 bg-white/45 backdrop-blur-sm",
        selected && "ring-2 ring-primary",
        className,
      )}
    >
      <div className="code text-[11px] text-faint">{code}</div>
      {name ? (
        <>
          <div className="line-clamp-2 text-[13px] leading-[17px] font-semibold" dir="auto">{name}</div>
          <div className="mt-1 flex items-center justify-between">
            <span className="tabular-nums text-muted">{qty}/{cap}</span>
            {grade && <GradeBadge grade={grade} variant="dot" />}
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2 py-1.5 font-semibold text-primary">
          <span className="grid size-7 place-items-center rounded-full bg-primary text-white">
            <Plus className="size-4" aria-hidden />
          </span>
          {assignLabel}
        </div>
      )}
    </button>
  );
}

export function UnitCard({
  name,
  code,
  grade,
  location,
  provisional,
  className,
}: {
  name: string;
  code: string;
  grade: Grade;
  location: string;
  provisional?: boolean;
  className?: string;
}) {
  const prefix = code.match(/^CE-([A-Z]{3})-/)?.[1];
  return (
    <div className={cn("flex gap-3 rounded-mcard border border-border bg-surface p-3 text-text shadow-card", className)}>
      <ProductVisual categoryPrefix={prefix} name={name} className="size-[72px] shrink-0 rounded-control border border-border" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold" dir="auto">{name}</div>
        <div className="code text-muted">{code}</div>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <GradeBadge grade={grade} provisional={provisional} />
          <span className="inline-flex items-center gap-1 text-[12.5px] text-muted">
            <MapPin className="size-3.5" aria-hidden />
            <span className="code">{location}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function FamilyNode({
  code,
  name,
  size,
  grade,
  status,
  current,
}: {
  code: string;
  name: string;
  size: string;
  grade: Grade;
  status: string;
  current?: boolean;
}) {
  return (
    <div className={cn("rounded-control border bg-surface p-2.5", current ? "border-primary ring-2 ring-primary/25" : "border-border")}>
      <div className="flex items-center justify-between gap-2">
        <span className="code text-[11.5px]">{code}</span>
        <GradeBadge grade={grade} variant="letter" />
      </div>
      <div className="mt-0.5 truncate text-[12.5px] font-semibold" dir="auto">{name}</div>
      <div className="text-[12px] text-faint">{size} · {status}</div>
    </div>
  );
}

/* ---------- Timeline item: icon by movement kind ---------- */

export type MoveKind = Database["public"]["Enums"]["movement_kind"] | "inspect";
const MOVE_ICON: Record<MoveKind, typeof Inbox> = {
  receive: PackagePlus,
  put_away: PackageCheck,
  move: ArrowRightLeft,
  pick: PackageMinus,
  dispatch: Truck,
  return: Undo2,
  consume: Ruler,
  cut: Scissors,
  service_out: Wrench,
  service_in: Wrench,
  write_off: Trash2,
  relabel: TagIcon,
  count_adjust: ListChecks,
  inspect: ClipboardCheck,
};

export function TimelineItem({
  kind,
  title,
  meta,
  children,
  highlight,
}: {
  kind: MoveKind;
  title: ReactNode;
  meta: ReactNode;
  children?: ReactNode;
  highlight?: boolean;
}) {
  const Icon = MOVE_ICON[kind];
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0 [&:last-child>.rail]:hidden">
      <span className="rail absolute start-[15px] top-9 bottom-1 w-px bg-border" aria-hidden />
      <span
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-full border",
          highlight ? "border-grade-e/30 bg-grade-e-bg text-grade-e-fg" : "border-border bg-bg text-muted",
        )}
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 pt-1">
        <div className="font-semibold">{title}</div>
        <div className="text-[12.5px] text-faint">{meta}</div>
        {children && <div className="mt-2 flex flex-wrap items-center gap-1.5">{children}</div>}
      </div>
    </li>
  );
}

/* ---------- Empty and loading states ---------- */

/**
 * A confirmed empty collection: icon, one line, one hint, optionally one next action. `reveal`
 * fades it in when it replaces the last item that just left (M26), not on a plain first load.
 * `children` sits next to the icon (e.g. a completion burst).
 */
export function EmptyState({ title, hint, action, reveal, children }: { title: string; hint: string; action?: ReactNode; reveal?: boolean; children?: ReactNode }) {
  return (
    <div className={cn("grid place-items-center gap-2 px-6 py-10 text-center", reveal && "reveal")}>
      <span className="relative grid size-11 place-items-center rounded-full bg-primary-soft text-primary">
        <Inbox className="size-5" aria-hidden />
        {children}
      </span>
      <div className="font-semibold">{title}</div>
      <div className="text-muted">{hint}</div>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** One decorative placeholder block (M18): hidden from assistive tech; the list around it says it is busy. */
export function Bone({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Bone className="size-9 rounded-chip" />
          <Bone className="h-3 flex-1" />
        </div>
      ))}
    </div>
  );
}
