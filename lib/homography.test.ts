import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, convex, homography, outputSize, type Pt } from "./homography.ts";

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
