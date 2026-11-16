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
