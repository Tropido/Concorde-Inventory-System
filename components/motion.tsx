"use client";

/**
 * Client motion pieces built on the tokens in app/globals.css and the pure logic in lib/motion.ts.
 * Animation is presentation only: values, saves and permissions never wait for it, and every
 * piece renders its final state at once under prefers-reduced-motion.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { useLinkStatus } from "next/link";
import { Loader2 } from "lucide-react";
import { burst, counterAt, counterDuration, firstTime } from "@/lib/motion";
import { num } from "@/lib/data";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
/** Follows the system setting live, not only at load. */
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}
const reduced = () => typeof window !== "undefined" && window.matchMedia(QUERY).matches;

/**
 * M03 number that counts to a new value when the data behind it changes (after a save and
 * refresh), from whatever is on screen. First render and server render show the exact value; the
 * in-between frames are display only (aria-hidden copy), so screen readers get the final number.
 */
export function AnimatedNumber({ value, digits = 0, className }: { value: number; digits?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const frame = useRef(0);
  const [exact, setExact] = useState(value);

  useLayoutEffect(() => {
    const el = ref.current;
    const from = shown.current;
    cancelAnimationFrame(frame.current);
    if (!el || from === value || reduced() || document.hidden) {
      shown.current = value;
      if (el) el.textContent = num(value, digits);
      setExact(value);
      return;
    }
    const duration = counterDuration(from, value);
    const t0 = performance.now();
    const tick = (now: number) => {
      const v = counterAt(from, value, now - t0, duration);
      shown.current = v;
      el.textContent = num(v, digits);
      if (v !== value) frame.current = requestAnimationFrame(tick);
      else setExact(value);
    };
    el.textContent = num(from, digits);
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [value, digits]);

  return (
    <span className={className}>
      {/* The visible digits are written by the effect above; React only owns the accessible copy. */}
      <span ref={ref} aria-hidden className="tabular-nums" suppressHydrationWarning>
        {num(value, digits)}
      </span>
      <span className="sr-only">{num(exact, digits)}</span>
    </span>
  );
}

/**
 * M15 for navigation: inside a <Link>, a small busy icon while the next page is on its way. It is the
 * real navigation state (Next's useLinkStatus), and the .spin-in delay keeps it off for fast pages.
 * (Route-level skeletons were measured and dropped: React holds a shown fallback for a moment, which
 * made fast pages show their content later. See docs/rhe/vercel/benchmark-report.md.)
 */
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return pending ? <Loader2 className={className ?? "spin-in size-4 shrink-0 text-faint"} aria-hidden /> : null;
}

/**
 * M24 small burst around its parent (which must be `relative`), once per confirmed operation id.
 * Never for pending or failed work, never twice for the same id, nothing under reduced motion or
 * in a background tab. The particles remove themselves when their animation ends.
 */
export function Burst({ id, className, colors = ["var(--color-primary)", "var(--color-grade-a)", "var(--color-grade-c)"] }: { id: string | null; className?: string; colors?: string[] }) {
  const seen = useRef(new Set<string>());
  const [live, setLive] = useState<string | null>(null);
  useEffect(() => {
    if (!firstTime(seen.current, id) || reduced() || document.hidden) return;
    setLive(id);
    const t = setTimeout(() => setLive(null), 700); // cleanup even if animationend never fires
    return () => clearTimeout(t);
  }, [id]);
  if (!live) return null;
  return (
    <span aria-hidden className={className ?? "pointer-events-none absolute inset-0"}>
      {burst(10, 30).map(({ dx, dy }, i) => (
        <span
          key={`${live}-${i}`}
          className="particle"
          style={{ "--dx": `${dx}px`, "--dy": `${dy}px`, background: colors[i % colors.length], animationDelay: `${(i % 3) * 20}ms` } as CSSProperties}
          onAnimationEnd={i === 9 ? () => setLive(null) : undefined}
        />
      ))}
    </span>
  );
}
