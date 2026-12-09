import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addMark, autoPlan, buildPlan, checkPlan, childDims, cornerDamage, crackDamage, damaged, defaultAssign, edgeDamage, freeDamage,
  holeDamage, marksToCuts, moveMark, planRects, rectOf, removeMark, segBoxDist, split, summary, toggleLine, touches, withCodes,
  type Box, type CatalogSize, type Damage, type Mark, type PlanRect,
} from "./cut.ts";

const MIRROR = { l: 1200, w: 800 };
const SIZES: CatalogSize[] = [
  { id: "m60x40", l: 600, w: 400 },
  { id: "m30x30", l: 300, w: 300 },
];
const area = (b: Box) => b.l * b.w;
const overlaps = (a: Box, b: Box) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.w && b.y < a.y + a.w;
const plan = (marks: Mark[], kerf = 0, sheet = MIRROR) => buildPlan(sheet, marksToCuts(marks), kerf);

/* ---------------------------------------------------------------- cuts */

test("a blade splits a piece in two, and the kerf is lost between them", () => {
  const [a, b] = split({ x: 0, y: 0, l: 2440, w: 1220 }, "x", 600, 3)!;
  assert.deepEqual(a, { x: 0, y: 0, l: 600, w: 1220 });
  assert.deepEqual(b, { x: 603, y: 0, l: 1837, w: 1220 });
  assert.equal(area(a) + area(b) + 3 * 1220, 2440 * 1220);
  assert.equal(split({ x: 0, y: 0, l: 100, w: 100 }, "y", 2, 0), null); // a sliver under 5 mm is refused
});

test("a tap places a point whose two lines cross the piece: four rectangles", () => {
  const marks = addMark(MIRROR, [], 602, 398, 0)!;
  assert.deepEqual(marks, [{ path: "", x: 600, y: 400, v: true, h: true }]); // snapped to 5 mm
  const { leaves, lines } = plan(marks);
  assert.equal(leaves.length, 4);
  assert.equal(lines.length, 3);
  assert.ok(leaves.every((b) => b.l === 600 && b.w === 400));
});

test("lines stop where they meet an earlier cut", () => {
  // First a full-height line at x = 800, then a point in the right part: its horizontal line spans 800..1200 only.
  const first = toggleLine(addMark(MIRROR, [], 800, 400, 0)!, 0, "h");
  const marks = addMark(MIRROR, first, 1000, 300, 0)!;
  const { lines } = plan(marks);
  // The new point's horizontal line runs from the earlier cut (800) to the edge (1200), in two halves
  // either side of its own vertical line.
  const h = lines.filter((l) => l.axis === "y");
  assert.ok(h.length === 2 && h.every((l) => l.from >= 800 && l.to <= 1200));
  assert.deepEqual([Math.min(...h.map((l) => l.from)), Math.max(...h.map((l) => l.to))], [800, 1200]);
  assert.equal(plan(marks).leaves.length, 5);
});

test("turning a line off or deleting a point removes the points placed inside its parts", () => {
  let marks = addMark(MIRROR, [], 600, 400, 0)!;
  marks = addMark(MIRROR, marks, 300, 200, 0)!; // inside the top-left quarter
  assert.equal(marks[1].path, "00");
  assert.equal(toggleLine(marks, 0, "h").length, 1);
  assert.deepEqual(removeMark(marks, 0), []);
  assert.equal(removeMark(marks, 1).length, 1);
  assert.deepEqual(toggleLine(toggleLine(marks.slice(0, 1), 0, "h"), 0, "v"), []); // both lines off: the point goes
});

test("dragging a point snaps to 5 mm and stays inside its piece", () => {
  const marks = addMark(MIRROR, [], 600, 400, 0)!;
  assert.deepEqual(moveMark(MIRROR, marks, 0, 452.4, 87, 0)[0], { path: "", x: 450, y: 85, v: true, h: true });
  const out = moveMark(MIRROR, marks, 0, 5000, -40, 3)[0];
  assert.ok(out.x <= 1200 - 3 - 5 && out.y >= 5);
});

test("moving an earlier cut keeps later cuts inside their own piece", () => {
  const marks = toggleLine(addMark(MIRROR, [], 600, 400, 0)!, 0, "h");
  const withSecond = addMark(MIRROR, marks, 900, 400, 0)!;
  const moved = moveMark(MIRROR, withSecond, 0, 1000, 400, 0); // the second point (x 900) is now left of the first line
  const { leaves, skipped } = plan(moved);
  assert.equal(skipped, 0);
  for (const a of leaves) for (const b of leaves) if (a !== b) assert.ok(!overlaps(a, b));
  assert.ok(leaves.every((b) => b.x >= 0 && b.x + b.l <= 1200));
});

/* ---------------------------------------------------------------- damage */

test("a crack touches the rectangles it crosses or passes within the margin of", () => {
  const crack = crackDamage(MIRROR, [0, 300], [1200, 300]);
  assert.deepEqual(crack.type === "line" && crack.points, [[0, 300], [1200, 300]]);
  assert.equal(touches({ x: 0, y: 0, l: 600, w: 290 }, crack, 0), false);
  assert.equal(touches({ x: 0, y: 0, l: 600, w: 290 }, crack, 30), true); // within the 30 mm margin
  assert.equal(touches({ x: 0, y: 340, l: 600, w: 400 }, crack, 30), false);
  assert.equal(segBoxDist([0, 0], [100, 100], { x: 40, y: 40, l: 10, w: 10 }), 0); // a diagonal through the box
  assert.equal(Math.round(segBoxDist([0, 0], [100, 100], { x: 40, y: 0, l: 10, w: 10 })), 21); // passes beside it
});

test("presets: broken corner, chipped edge and hole", () => {
  const corner = cornerDamage(MIRROR, "tr", 150);
  assert.equal(touches({ x: 1000, y: 0, l: 200, w: 200 }, corner, 0), true);
  assert.equal(touches({ x: 0, y: 0, l: 600, w: 400 }, corner, 30), false);
  const chip = edgeDamage(MIRROR, [600, 790]); // nearest edge: the bottom one
  assert.ok(chip.type === "polygon" && chip.points.some(([, y]) => y === 800));
  assert.equal(touches({ x: 500, y: 700, l: 200, w: 100 }, chip, 0), true);
  const hole = holeDamage([300, 600], 25);
  assert.equal(touches({ x: 340, y: 500, l: 100, w: 100 }, hole, 10), false);
  assert.equal(touches({ x: 330, y: 500, l: 100, w: 100 }, hole, 10), true);
  assert.equal(freeDamage([[0, 0], [1, 1], [2, 2], [10, 10]]).type, "line");
});

test("a rectangle inside a big chip counts as damaged even if it touches none of its edges", () => {
  const big: Damage = { preset: "edge", type: "polygon", points: [[0, 0], [400, 0], [400, 400], [0, 400]] };
  assert.equal(touches({ x: 100, y: 100, l: 50, w: 50 }, big, 0), true);
});

/* ---------------------------------------------------------------- assignment */

test("a damaged piece is waste, whatever the worker picked", () => {
  const corner = cornerDamage(MIRROR, "tl", 150);
  const { leaves } = plan(addMark(MIRROR, [], 600, 400, 0)!);
  const rects = planRects(leaves, [corner], 30, SIZES, { "00": { use: "child", item_type_id: "m60x40", grade: "A" } });
  const tl = rects.find((r) => r.path === "00")!;
  assert.equal(tl.damaged, true);
  assert.equal(tl.use, "waste");
  // The three clean quarters are 600 × 400: children of that catalogue size.
  assert.deepEqual(rects.filter((r) => !r.damaged).map((r) => [r.use, r.item_type_id]), [["child", "m60x40"], ["child", "m60x40"], ["child", "m60x40"]]);
});

test("defaults: catalogue size → child, big leftover → offcut, small leftover → waste", () => {
  assert.equal(defaultAssign({ x: 0, y: 0, l: 400, w: 600 }, false, SIZES).use, "child");
  assert.equal(defaultAssign({ x: 0, y: 0, l: 500, w: 150 }, false, SIZES).use, "offcut");
  assert.equal(defaultAssign({ x: 0, y: 0, l: 500, w: 60 }, false, SIZES).use, "waste");
});

test("summary: pieces kept, usable and waste area, kerf included in the waste", () => {
  const { leaves } = plan(toggleLine(addMark(MIRROR, [], 600, 400, 3)!, 0, "h"), 3);
  const rects = planRects(leaves, [], 0, SIZES);
  const s = summary(MIRROR, rects);
  assert.equal(s.pieces, 2);
  assert.equal(s.usable_mm2 + s.waste_mm2, 1200 * 800);
  assert.equal(s.waste_mm2, 3 * 800);
});

/* ---------------------------------------------------------------- auto-plan */

test("auto-plan cuts the broken corner away and keeps the rest as catalogue pieces", () => {
  const corner = cornerDamage(MIRROR, "tr", 150);
  const marks = autoPlan(MIRROR, [corner], 30, 0, SIZES);
  const { leaves } = plan(marks);
  const rects = planRects(leaves, [corner], 30, SIZES);
  assert.equal(checkPlan(MIRROR, rects), null);
  assert.ok(rects.filter((r) => r.use !== "waste").every((r) => !damaged(r, [corner], 30)));
  const kids = rects.filter((r) => r.use === "child");
  // Three 600 × 400 mirrors survive a corner break on a 1200 × 800 sheet.
  assert.ok(kids.filter((r) => r.item_type_id === "m60x40").length >= 3);
});

test("auto-plan on a clean sheet prefers the largest catalogue size", () => {
  const sizes = [{ id: "big", l: 1200, w: 400 }, ...SIZES];
  const rects = planRects(plan(autoPlan(MIRROR, [], 30, 0, sizes)).leaves, [], 30, sizes);
  assert.deepEqual(rects.map((r) => r.item_type_id), ["big", "big"]);
});

test("auto-plan works around a crack across the sheet and accounts for the kerf", () => {
  const crack = crackDamage(MIRROR, [0, 380], [1200, 420]);
  const kerf = 3;
  const marks = autoPlan(MIRROR, [crack], 30, kerf, SIZES);
  const { leaves } = plan(marks, kerf);
  const rects = planRects(leaves, [crack], 30, SIZES);
  assert.equal(checkPlan(MIRROR, rects), null);
  for (const a of rects) for (const b of rects) if (a !== b) assert.ok(!overlaps(a, b));
  assert.ok(rects.some((r) => r.use !== "waste"));
  assert.ok(rects.filter((r) => r.use !== "waste").every((r) => !r.damaged));
});

test("auto-plan finishes quickly on a full plywood sheet", () => {
  const t0 = performance.now();
  const sheet = { l: 2440, w: 1220 };
  const sizes = [{ id: "a", l: 600, w: 400 }, { id: "b", l: 1200, w: 600 }, { id: "c", l: 400, w: 300 }];
  const marks = autoPlan(sheet, [holeDamage([1800, 300], 40), cornerDamage(sheet, "bl", 200)], 10, 3, sizes);
  assert.ok(marks.length > 0);
  assert.ok(performance.now() - t0 < 2000);
});

/* ---------------------------------------------------------------- checks shared with cut_unit */

test("the plan check refuses what the database refuses", () => {
  const ok: PlanRect[] = [
    { path: "0", x: 0, y: 0, l: 600, w: 800, use: "child", item_type_id: "m", damaged: false },
    { path: "1", x: 600, y: 0, l: 600, w: 800, use: "waste", damaged: true },
  ];
  assert.equal(checkPlan(MIRROR, ok), null);
  assert.equal(checkPlan(MIRROR, [{ ...ok[0] }, { ...ok[1], x: 500 }]), "badPlan"); // overlap
  assert.equal(checkPlan(MIRROR, [ok[0], { ...ok[1], use: "offcut" }]), "badPlan"); // damaged but kept
  assert.equal(checkPlan(MIRROR, [{ ...ok[0], l: 1300 }]), "badPlan"); // outside the sheet
  assert.equal(checkPlan(MIRROR, [{ ...ok[0], use: "waste" }, ok[1]]), "badPlan"); // nothing kept
  assert.equal(checkPlan(MIRROR, [{ ...ok[0], item_type_id: undefined }, ok[1]]), "badPlan"); // child without a type
});

/* ---------------------------------------------------------------- transformation lineage */

test("lineage: every kept piece gets its own code, in plan order, with the right size", () => {
  const corner = cornerDamage(MIRROR, "tl", 150);
  const { leaves } = plan(addMark(MIRROR, [], 600, 400, 0)!);
  const rects = planRects(leaves, [corner], 30, SIZES);
  const coded = withCodes(rects, ["CE-MIR-000301", "CE-MIR-000302", "CE-MIR-000303"]);
  assert.deepEqual(coded.map((r) => r.code ?? null), [null, "CE-MIR-000301", "CE-MIR-000302", "CE-MIR-000303"]);
  // Reading order: top-left (damaged, waste), top-right, bottom-left, bottom-right.
  const own = rectOf(coded, "CE-MIR-000302")!;
  assert.equal(own.path, "01");
  assert.deepEqual([own.x, own.y], [0, 400]);
  assert.deepEqual(childDims(own), { length_mm: 600, width_mm: 400 });
  // Nothing is lost: the children's area plus the waste is the parent's area.
  const s = summary(MIRROR, coded);
  assert.equal(coded.filter((r) => r.code).reduce((a, r) => a + area(r), 0) + s.waste_mm2, area({ x: 0, y: 0, ...MIRROR }));
});

test("lineage: a child cut again keeps its own family (grandchildren point to it, not to the sheet)", () => {
  const child = { l: 600, w: 400 };
  const rects = planRects(plan(addMark(child, [], 300, 200, 0)!, 0, child).leaves, [], 0, SIZES);
  assert.equal(checkPlan(child, rects), null);
  const grand = withCodes(rects, ["CE-MIR-000401", "CE-MIR-000402", "CE-MIR-000403", "CE-MIR-000404"]);
  assert.equal(grand.filter((r) => r.code).length, 4);
  assert.ok(grand.every((r) => r.x + r.l <= child.l && r.y + r.w <= child.w));
});
