import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "./cut.ts";

test("two 600 × 400 pieces and a 600 × 400 offcut fit a 1200 × 800 mirror without overlapping", () => {
  const rects = layout(1200, 800, [{ l: 600, w: 400, qty: 2 }, { l: 400, w: 600, qty: 1 }]);
  assert.ok(rects);
  assert.equal(rects.length, 3);
  for (const r of rects) assert.ok(r.x + r.l <= 1200 && r.y + r.w <= 800);
  for (const a of rects) for (const b of rects) if (a !== b) assert.ok(a.x + a.l <= b.x || b.x + b.l <= a.x || a.y + a.w <= b.y || b.y + b.w <= a.y);
});

test("pieces that are too many, too long or empty are refused", () => {
  assert.equal(layout(1200, 800, [{ l: 700, w: 500, qty: 3 }]), null);
  assert.equal(layout(1200, 800, [{ l: 1300, w: 100, qty: 1 }]), null);
  assert.equal(layout(1200, 800, [{ l: 0, w: 100, qty: 1 }]), null);
});
