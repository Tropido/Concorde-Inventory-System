/**
 * Pure motion logic shared by components/motion.tsx (no DOM here, so it is unit-tested).
 * Animation is presentation only: nothing here reads or changes business data.
 */

/** Decelerating curve for counters and fills: fast start, no overshoot (never shows a value past the target). */
export const easeOutCubic = (p: number) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;

/**
 * The value a counter shows `elapsed` ms into a change from `from` to `to`. It lands exactly on
 * `to` at the end, and a new target restarts from what is on screen (retargeting, M03/M12).
 */
export function counterAt(from: number, to: number, elapsed: number, duration: number) {
  if (duration <= 0 || elapsed >= duration) return to;
  return from + (to - from) * easeOutCubic(elapsed / duration);
}

/** Counter duration: longer for bigger jumps, within 200–650 ms. */
export const counterDuration = (from: number, to: number) => Math.round(Math.min(650, 200 + Math.log10(1 + Math.abs(to - from)) * 150));

/**
 * A small completion burst (M24): `n` particles evenly spread around a circle, each travelling
 * `travel` px, with a slight alternating length so it does not look stamped. Capped at 12.
 */
export function burst(n = 10, travel = 28): { dx: number; dy: number }[] {
  const count = Math.max(0, Math.min(12, Math.round(n)));
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    const r = travel * (i % 2 ? 0.7 : 1);
    return { dx: Math.round(Math.cos(a) * r * 10) / 10, dy: Math.round(Math.sin(a) * r * 10) / 10 };
  });
}

/** Wizard direction for the step transition (M09): forward, back, or none when the step is unchanged. */
export const stepDirection = (from: number, to: number): 1 | -1 | 0 => (to > from ? 1 : to < from ? -1 : 0);

/**
 * Fires once per operation id (M24): `seen` keeps the ids already celebrated, so a refresh or a
 * second render of the same confirmed result never replays the effect.
 */
export function firstTime(seen: Set<string>, id: string | null | undefined) {
  if (!id || seen.has(id)) return false;
  seen.add(id);
  return true;
}
