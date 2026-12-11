import { test } from "node:test";
import assert from "node:assert/strict";
import { burst, counterAt, counterDuration, easeOutCubic, firstTime, stepDirection } from "./motion.ts";

test("a counter lands exactly on its target and never overshoots", () => {
  for (const [from, to] of [[0, 5417], [5417, 0], [-12, 30], [14, 14], [0.5, 1440.25]]) {
    assert.equal(counterAt(from, to, 650, 650), to);
    assert.equal(counterAt(from, to, 9999, 650), to);
    assert.equal(counterAt(from, to, 0, 650), from);
    for (let t = 0; t <= 650; t += 13) {
      const v = counterAt(from, to, t, 650);
      assert.ok(v >= Math.min(from, to) - 1e-9 && v <= Math.max(from, to) + 1e-9, `${v} outside ${from}..${to}`);
    }
  }
  assert.equal(counterAt(3, 9, 10, 0), 9); // reduced motion: no duration, final value at once
});

test("the easing is monotonic from 0 to 1", () => {
  let last = -1;
  for (let p = 0; p <= 1; p += 0.01) {
    const v = easeOutCubic(p);
    assert.ok(v >= last);
    last = v;
  }
  assert.equal(easeOutCubic(1), 1);
  assert.equal(easeOutCubic(2), 1);
});

test("counter durations stay within 200–650 ms", () => {
  assert.equal(counterDuration(5, 5), 200);
  assert.ok(counterDuration(0, 1) > 200);
  assert.equal(counterDuration(0, 1e12), 650);
});

test("a burst is capped and symmetric", () => {
  assert.equal(burst(50).length, 12);
  assert.equal(burst(-3).length, 0);
  const b = burst(10, 28);
  assert.equal(b.length, 10);
  assert.ok(b.every(({ dx, dy }) => Math.hypot(dx, dy) <= 28.1 && Math.hypot(dx, dy) >= 19));
  assert.equal(new Set(b.map(({ dx, dy }) => `${dx},${dy}`)).size, 10); // no two particles on the same path
});

test("one celebration per confirmed operation", () => {
  const seen = new Set<string>();
  assert.equal(firstTime(seen, "op-1"), true);
  assert.equal(firstTime(seen, "op-1"), false);
  assert.equal(firstTime(seen, null), false);
  assert.equal(firstTime(seen, "op-2"), true);
});

test("wizard direction follows the step change", () => {
  assert.equal(stepDirection(0, 1), 1);
  assert.equal(stepDirection(3, 1), -1);
  assert.equal(stepDirection(2, 2), 0);
});
