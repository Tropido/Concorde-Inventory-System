import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, convex, homography, outputSize, warp, warpReference, type Pt } from "./homography.ts";

const close = (a: Pt, b: Pt) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, `${a} ≠ ${b}`);

test("the 4 corners land exactly on the piece's corners", () => {
  const photo: Pt[] = [[112, 80], [905, 140], [860, 700], [60, 640]]; // TL, TR, BR, BL, seen at an angle
  const piece: Pt[] = [[0, 0], [1200, 0], [1200, 800], [0, 800]];
  const h = homography(piece, photo)!;
  piece.forEach((p, i) => close(apply(h, p), photo[i]));
});

test("a straight photo maps by simple scaling", () => {
  const h = homography([[0, 0], [10, 0], [10, 5], [0, 5]], [[0, 0], [20, 0], [20, 10], [0, 10]])!;
  close(apply(h, [5, 2.5]), [10, 5]);
});

test("crossed or flat corner sets are refused", () => {
  assert.equal(convex([[0, 0], [10, 0], [10, 10], [0, 10]]), true);
  assert.equal(convex([[0, 0], [10, 10], [10, 0], [0, 10]]), false); // crossed
  assert.equal(homography([[0, 0], [1, 1], [2, 2], [3, 3]], [[0, 0], [1, 0], [1, 1], [0, 1]]), null); // all on a line
});

test("the straightened photo keeps the piece's proportions", () => {
  assert.deepEqual(outputSize(2440, 1220), [1280, 640]);
  assert.deepEqual(outputSize(800, 1200, 600), [400, 600]);
});

test("the fast warp writes exactly the same bytes as the original loop", () => {
  // A deterministic 97×61 "photo" (odd sizes catch edge clamping) and a tilted, skewed quad.
  const sw = 97, sh = 61;
  const src = new Uint8ClampedArray(sw * sh * 4).map((_, i) => (i * 7919 + (i >> 5) * 31) % 256);
  for (const quad of [
    [[10, 6], [90, 3], [85, 58], [4, 52]],
    [[0, 0], [96, 0], [96, 60], [0, 60]],
    [[-5, -3], [101, 2], [99, 66], [2, 63]], // corners dragged past the photo edge
  ] as Pt[][]) {
    const [W, H] = outputSize(1200, 800, 64);
    const h = homography([[0, 0], [W, 0], [W, H], [0, H]], quad)!;
    const a = new Uint8ClampedArray(W * H * 4);
    const b = new Uint8ClampedArray(W * H * 4);
    warpReference(src, sw, sh, a, W, H, h);
    warp(src, sw, sh, b, W, H, h);
    assert.deepEqual(b, a);
  }
});
