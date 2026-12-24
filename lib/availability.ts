/** A reservation of one item type; dates are ISO (yyyy-mm-dd) and already widened by the buffer days. */
export type Booking = { from: string; to: string; quantity: number };

export const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * Units of one item type free for the whole window [from, to]: rentable stock minus the busiest
 * day of overlapping bookings. Demand only rises where a booking starts, so those days are enough to check.
 */
export function available(rentable: number, bookings: Booking[], from: string, to: string) {
  const overlapping = bookings.filter((b) => b.from <= to && b.to >= from);
  const days = [from, ...overlapping.map((b) => b.from).filter((d) => d > from)];
  const peak = Math.max(0, ...days.map((d) => overlapping.filter((b) => b.from <= d && b.to >= d).reduce((s, b) => s + b.quantity, 0)));
  return rentable - peak;
}

/**
 * The same, for a client who only takes the best grades. `stock` counts units up to A, up to B and up
 * to C; `upTo` is an index into it. Bookings of looser ranks can be served with lower grades, so each
 * level only counts bookings confined to it, and the tightest level decides.
 */
export function availableUpTo(stock: number[], bookings: (Booking & { upTo: number })[], upTo: number, from: string, to: string) {
  return Math.min(...stock.map((n, level) => (level < upTo ? Infinity : available(n, bookings.filter((b) => b.upTo <= level), from, to))));
}
