import { test } from "node:test";
import assert from "node:assert/strict";
import { addDays, available } from "./availability.ts";

test("only bookings that overlap the window count, at their busiest day", () => {
  const bookings = [
    { from: "2026-12-01", to: "2026-12-05", quantity: 10 }, // before the window
    { from: "2026-12-10", to: "2026-12-12", quantity: 30 },
    { from: "2026-12-12", to: "2026-12-14", quantity: 20 }, // overlaps the previous one on the 12th
    { from: "2026-12-14", to: "2026-12-20", quantity: 5 },
    { from: "2026-12-21", to: "2026-12-22", quantity: 99 }, // after the window
  ];
  assert.equal(available(100, bookings, "2026-12-11", "2026-12-15"), 50); // 12th: 30 + 20
  assert.equal(available(100, bookings, "2026-12-13", "2026-12-13"), 80);
  assert.equal(available(100, bookings, "2026-12-06", "2026-12-09"), 100);
  assert.equal(available(40, bookings, "2026-12-12", "2026-12-12"), -10); // overbooked shows as negative
});

test("buffer days widen a booking across month ends", () => {
  assert.equal(addDays("2026-12-31", 2), "2027-01-02");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
});
