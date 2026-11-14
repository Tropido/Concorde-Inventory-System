// Run: node --test lib/
import { test } from "node:test";
import assert from "node:assert/strict";
import { PIECES, matchOffcuts } from "./offcuts.ts";

test("12 pieces of 5 mm clear glass, at least 400 × 500: smallest first, both orientations", () => {
  const r = matchOffcuts(PIECES, { material: "glass", thickness: 5, l: 400, w: 500, finish: "clear", qty: 12 });
  assert.deepEqual(r.found.map((p) => p.code), [
    "CE-GLS-000311", "CE-GLS-000287", "CE-GLS-000129", "CE-GLS-000302",
    "CE-GLS-000276", "CE-GLS-000098", "CE-GLS-000334", "CE-GLS-000140",
  ]);
  assert.equal(r.covered, 8);
  assert.equal(r.cutsLeft, 4);
});

test("too narrow, wrong thickness or wrong finish never match; extra pieces are not counted twice", () => {
  const r = matchOffcuts(PIECES, { material: "glass", thickness: 5, l: 500, w: 500, finish: "frosted", qty: 1 });
  assert.deepEqual(r.found.map((p) => p.code), ["CE-GLS-000415"]);
  assert.equal(r.cutsLeft, 0);
  assert.equal(matchOffcuts(PIECES, { material: "glass", thickness: 5, l: 300, w: 300, qty: 2 }).covered, 2);
});
