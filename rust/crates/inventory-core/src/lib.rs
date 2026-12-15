//! Batch availability overlap calculator matching `lib/availability.ts`.
//! Dates are represented as integer epoch days (days since 1970-01-01) so arithmetic is exact,
//! timezone-independent and zero-allocation inside batch loops.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Booking {
    /// Inclusive start day (epoch days), already widened by buffer_days_before.
    pub from_day: i32,
    /// Inclusive end day (epoch days), already widened by buffer_days_after.
    pub to_day: i32,
    pub quantity: i32,
}

/// Computes available units for one item type over the inclusive window [from_day, to_day].
/// Matches `lib/availability.ts`: rentable minus peak overlapping quantity on any day in the window.
pub fn available_single(rentable: i32, bookings: &[Booking], from_day: i32, to_day: i32) -> i32 {
    if from_day > to_day {
        return rentable;
    }
    let win_from = i64::from(from_day);
    let win_to = i64::from(to_day);
    // Sweep-line events in i64 to avoid i32 overflow on e + 1 or cumulative demand.
    let mut events: Vec<(i64, i64)> = Vec::with_capacity(bookings.len() * 2);
    for b in bookings {
        let bf = i64::from(b.from_day);
        let bt = i64::from(b.to_day);
        if b.quantity <= 0 || bf > bt || bt < win_from || bf > win_to {
            continue;
        }
        let s = bf.max(win_from);
        let e = bt.min(win_to);
        let qty = i64::from(b.quantity);
        events.push((s, qty));
        events.push((e + 1, -qty));
    }
    if events.is_empty() {
        return rentable;
    }
    // Process exits (-qty) before entries (+qty) on the same day.
    events.sort_unstable_by(|a, b| a.0.cmp(&b.0).then_with(|| a.1.cmp(&b.1)));

    let mut cur = 0i64;
    let mut peak = 0i64;
    let mut i = 0;
    while i < events.len() {
        let day = events[i].0;
        while i < events.len() && events[i].0 == day {
            cur += events[i].1;
            i += 1;
        }
        if cur > peak {
            peak = cur;
        }
    }
    (i64::from(rentable) - peak).clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
}

/// Batch computes availability for `n_types` item types given flat parallel arrays.
/// Each booking belongs to `booking_type[k]`, with raw event window [from, to] widened by
/// the item type's buffer_before / buffer_after.
#[allow(clippy::too_many_arguments)]
pub fn available_batch(
    rentable: &[i32],
    buf_before: &[i32],
    buf_after: &[i32],
    booking_type: &[u32],
    booking_from: &[i32],
    booking_to: &[i32],
    booking_qty: &[i32],
    window_from: i32,
    window_to: i32,
    out: &mut [i32],
) {
    let n = rentable.len();
    let nb = booking_type.len();
    assert_eq!(buf_before.len(), n);
    assert_eq!(buf_after.len(), n);
    assert_eq!(out.len(), n);
    assert_eq!(booking_from.len(), nb);
    assert_eq!(booking_to.len(), nb);
    assert_eq!(booking_qty.len(), nb);

    // Group bookings by type index using counting sort offsets (O(N + B), zero hash overhead).
    let mut counts = vec![0usize; n];
    for &t in booking_type {
        let idx = t as usize;
        if idx < n {
            counts[idx] += 1;
        }
    }
    let mut offsets = vec![0usize; n + 1];
    for i in 0..n {
        offsets[i + 1] = offsets[i] + counts[i];
    }
    let mut grouped = vec![
        Booking {
            from_day: 0,
            to_day: 0,
            quantity: 0,
        };
        offsets[n]
    ];
    let mut cursor = offsets[..n].to_vec();
    for k in 0..nb {
        let idx = booking_type[k] as usize;
        if idx < n {
            let pos = cursor[idx];
            grouped[pos] = Booking {
                from_day: booking_from[k].saturating_sub(buf_before[idx]),
                to_day: booking_to[k].saturating_add(buf_after[idx]),
                quantity: booking_qty[k],
            };
            cursor[idx] += 1;
        }
    }

    for i in 0..n {
        let slice = &grouped[offsets[i]..offsets[i + 1]];
        out[i] = available_single(rentable[i], slice, window_from, window_to);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn peaks_on_busiest_overlapping_day_and_ignores_non_overlapping_or_inverted() {
        let bookings = [
            Booking {
                from_day: 10,
                to_day: 12,
                quantity: 40,
            },
            Booking {
                from_day: 12,
                to_day: 15,
                quantity: 35,
            },
            Booking {
                from_day: 14,
                to_day: 11,
                quantity: 99,
            }, // inverted range must be ignored
            Booking {
                from_day: 16,
                to_day: 18,
                quantity: 90,
            }, // non-overlapping for [11, 14]
        ];
        // Day 12 has 40 + 35 = 75 booked -> 100 - 75 = 25 free.
        assert_eq!(available_single(100, &bookings, 11, 14), 25);
        // Day 13 has only 35 booked -> 100 - 35 = 65 free.
        assert_eq!(available_single(100, &bookings, 13, 14), 65);
        // Overbooking preserves exact signed shortage matching lib/availability.ts.
        assert_eq!(available_single(50, &bookings, 11, 14), -25);
    }

    #[test]
    fn batch_applies_per_type_buffer_days() {
        let rentable = [100, 50];
        let buf_before = [1, 0];
        let buf_after = [2, 1];
        let b_type = [0u32, 0, 1];
        let b_from = [10, 13, 10];
        let b_to = [11, 14, 12];
        let b_qty = [30, 25, 20];
        let mut out = [0i32; 2];
        available_batch(
            &rentable,
            &buf_before,
            &buf_after,
            &b_type,
            &b_from,
            &b_to,
            &b_qty,
            12,
            15,
            &mut out,
        );
        assert_eq!(out, [45, 30]);
    }
}
