/**
 * Cut plan geometry (mm). Pure functions, shared by the cut wizard, the unit page and the tests;
 * supabase/migrations/…_cut_plans.sql checks the same rules when a plan is saved.
 *
 * Coordinates: x runs along the piece's length (l), y along its width (w), origin at the top-left
 * corner as drawn. Cuts are guillotine cuts: each one runs edge to edge of the piece it splits.
 * The worker places points (marks): from a point, a vertical and a horizontal line run until they
 * meet the edges of the current piece (or earlier cuts). The blade starts on the line and removes
 * `kerf` mm to its right (vertical) or below it (horizontal).
 */

export type Pt = [number, number];
export type Axis = "x" | "y";
export type Box = { x: number; y: number; l: number; w: number };
/** A piece of the plan. `path` is where it sits in the cut tree: "" is the sheet, "0"/"1" its two parts… */
export type Leaf = Box & { path: string };
export type Cut = { path: string; axis: Axis; at: number };
/** A point placed by the worker in piece `path`, with its vertical (v) and horizontal (h) lines. */
export type Mark = { path: string; x: number; y: number; v: boolean; h: boolean };
export type Damage =
  | { preset: "free" | "crack"; type: "line"; points: Pt[] }
  | { preset: "corner" | "edge"; type: "polygon"; points: Pt[] }
  | { preset: "hole"; type: "circle"; c: Pt; r: number };
export type Use = "child" | "offcut" | "waste";
export type Grade = "A" | "B" | "C" | "D" | "E" | "F";
export type Assign = { use: Use; item_type_id?: string; grade?: Grade };
/** A catalogue item type of the same material, by nominal size. */
export type CatalogSize = { id: string; l: number; w: number };
export type Sheet = { l: number; w: number };
export type PlanRect = Box & { path: string; use: Use; damaged: boolean; item_type_id?: string; grade?: Grade; code?: string };

export const SNAP = 5;
/** Below this on either side a leftover is waste, not a stored offcut. */
export const MIN_OFFCUT = 100;
/** The smallest part a cut may leave, and how close to an edge a point may sit. */
export const MIN_PART = 5;

const tenth = (n: number) => Math.round(n * 10) / 10;
export const snap = (v: number, step = SNAP) => Math.round(v / step) * step;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ------------------------------------------------------------------ cut tree */

/** Splits a piece with a blade at `at` (absolute mm); null when either part would be under MIN_PART. */
export function split(b: Box, axis: Axis, at: number, kerf: number): [Box, Box] | null {
  if (axis === "x") {
    const a = at - b.x;
    const rest = b.x + b.l - at - kerf;
    if (a < MIN_PART || rest < MIN_PART) return null;
    return [{ x: b.x, y: b.y, l: tenth(a), w: b.w }, { x: tenth(at + kerf), y: b.y, l: tenth(rest), w: b.w }];
  }
  const a = at - b.y;
  const rest = b.y + b.w - at - kerf;
  if (a < MIN_PART || rest < MIN_PART) return null;
  return [{ x: b.x, y: b.y, l: b.l, w: tenth(a) }, { x: b.x, y: tenth(at + kerf), l: b.l, w: tenth(rest) }];
}

/** Where a blade may go in a piece so that both parts keep at least MIN_PART. */
export function cutRange(b: Box, axis: Axis, kerf: number): [number, number] {
  return axis === "x" ? [b.x + MIN_PART, b.x + b.l - kerf - MIN_PART] : [b.y + MIN_PART, b.y + b.w - kerf - MIN_PART];
}

/** Each mark becomes 1 cut (one line) or 3 (a cross: across the piece, then both halves at the same height). */
export function marksToCuts(marks: Mark[]): Cut[] {
  return marks.flatMap((m): Cut[] => {
    if (m.v && m.h) return [{ path: m.path, axis: "x", at: m.x }, { path: `${m.path}0`, axis: "y", at: m.y }, { path: `${m.path}1`, axis: "y", at: m.y }];
    if (m.v) return [{ path: m.path, axis: "x", at: m.x }];
    if (m.h) return [{ path: m.path, axis: "y", at: m.y }];
    return [];
  });
}

export type Line = { path: string; axis: Axis; at: number; from: number; to: number };

/**
 * Applies the cuts in order. A cut whose piece no longer exists is skipped; one that would leave a
 * part under MIN_PART (after a parent cut moved) is pulled back inside its piece.
 * Leaves come out in reading order: top to bottom, then left to right.
 */
export function buildPlan(sheet: Sheet, cuts: Cut[], kerf: number) {
  const pieces = new Map<string, Box>([["", { x: 0, y: 0, l: sheet.l, w: sheet.w }]]);
  const lines: Line[] = [];
  let skipped = 0;
  for (const c of cuts) {
    const b = pieces.get(c.path);
    const [lo, hi] = b ? cutRange(b, c.axis, kerf) : [0, -1];
    const parts = b && lo <= hi ? split(b, c.axis, clamp(c.at, lo, hi), kerf) : null;
    if (!b || !parts) {
      skipped++;
      continue;
    }
    const at = clamp(c.at, lo, hi);
    pieces.delete(c.path);
    pieces.set(`${c.path}0`, parts[0]);
    pieces.set(`${c.path}1`, parts[1]);
    lines.push(c.axis === "x" ? { path: c.path, axis: "x", at, from: b.y, to: b.y + b.w } : { path: c.path, axis: "y", at, from: b.x, to: b.x + b.l });
  }
  const leaves: Leaf[] = [...pieces].map(([path, b]) => ({ path, ...b })).sort((a, b) => a.y - b.y || a.x - b.x);
  return { leaves, lines, skipped };
}

export const leafAt = (leaves: Leaf[], x: number, y: number) => leaves.find((b) => x >= b.x && x <= b.x + b.l && y >= b.y && y <= b.y + b.w);

/** The piece mark `i` sits in, given the marks before it. */
export function markPiece(sheet: Sheet, marks: Mark[], i: number, kerf: number): Leaf | undefined {
  return buildPlan(sheet, marksToCuts(marks.slice(0, i)), kerf).leaves.find((b) => b.path === marks[i]?.path);
}

/** Snaps a point to the 5 mm grid and keeps it where both lines can still cut its piece. */
export function placePoint(b: Box, x: number, y: number, kerf: number, step = SNAP): Pt {
  const [xl, xh] = cutRange(b, "x", kerf);
  const [yl, yh] = cutRange(b, "y", kerf);
  return [tenth(clamp(snap(x, step), xl, xh)), tenth(clamp(snap(y, step), yl, yh))];
}

/** A tap inside a piece: a new point with both lines. Null on a blade gap or a piece too small to cut. */
export function addMark(sheet: Sheet, marks: Mark[], x: number, y: number, kerf: number): Mark[] | null {
  const leaf = leafAt(buildPlan(sheet, marksToCuts(marks), kerf).leaves, x, y);
  if (!leaf || leaf.l < 2 * MIN_PART + kerf || leaf.w < 2 * MIN_PART + kerf) return null;
  const [px, py] = placePoint(leaf, x, y, kerf);
  return [...marks, { path: leaf.path, x: px, y: py, v: true, h: true }];
}

/** Marks placed later inside the pieces mark `i` creates: they lose their meaning when it changes shape. */
export function descendants(marks: Mark[], i: number) {
  const p = marks[i].path;
  return marks.map((m, j) => j > i && m.path.length > p.length && m.path.startsWith(p)).map((d, j) => (d ? j : -1)).filter((j) => j >= 0);
}

/** Turns a line on or off. Points placed inside the old parts are removed (undo brings them back). */
export function toggleLine(marks: Mark[], i: number, line: "v" | "h"): Mark[] {
  const m = marks[i];
  const next = { ...m, [line]: !m[line] };
  if (!next.v && !next.h) return removeMark(marks, i);
  const drop = new Set(descendants(marks, i));
  return marks.map((x, j) => (j === i ? next : x)).filter((_, j) => !drop.has(j));
}

export function removeMark(marks: Mark[], i: number): Mark[] {
  const drop = new Set([i, ...descendants(marks, i)]);
  return marks.filter((_, j) => !drop.has(j));
}

/** Moves point `i` (drag or typed value), snapped and kept inside its piece. */
export function moveMark(sheet: Sheet, marks: Mark[], i: number, x: number, y: number, kerf: number, step = SNAP): Mark[] {
  const piece = markPiece(sheet, marks, i, kerf);
  if (!piece) return marks;
  const [px, py] = placePoint(piece, x, y, kerf, step);
  return marks.map((m, j) => (j === i ? { ...m, x: px, y: py } : m));
}

/* ------------------------------------------------------------------ damage */

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function pointBoxDist([px, py]: Pt, b: Box) {
  const dx = Math.max(b.x - px, 0, px - (b.x + b.l));
  const dy = Math.max(b.y - py, 0, py - (b.y + b.w));
  return Math.hypot(dx, dy);
}

function pointSegDist(p: Pt, a: Pt, b: Pt) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2, 0, 1) : 0;
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** Liang–Barsky: does segment a→b cross the box (border included)? */
function segHitsBox(a: Pt, b: Pt, box: Box) {
  let t0 = 0;
  let t1 = 1;
  const d: Pt = [b[0] - a[0], b[1] - a[1]];
  const edges: [number, number][] = [
    [-d[0], a[0] - box.x],
    [d[0], box.x + box.l - a[0]],
    [-d[1], a[1] - box.y],
    [d[1], box.y + box.w - a[1]],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}

/** Shortest distance between a segment and a box (0 when they cross). */
export function segBoxDist(a: Pt, b: Pt, box: Box) {
  if (segHitsBox(a, b, box)) return 0;
  const corners: Pt[] = [[box.x, box.y], [box.x + box.l, box.y], [box.x, box.y + box.w], [box.x + box.l, box.y + box.w]];
  return Math.min(pointBoxDist(a, box), pointBoxDist(b, box), ...corners.map((c) => pointSegDist(c, a, b)));
}

function insidePolygon([x, y]: Pt, poly: Pt[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Does the box touch the damage once the safety margin is added around it? */
export function touches(box: Box, d: Damage, margin: number): boolean {
  if (d.type === "circle") return pointBoxDist(d.c, box) <= d.r + margin;
  const pts = d.points;
  if (pts.length === 1) return pointBoxDist(pts[0], box) <= margin;
  const segs = pts.slice(1).map((p, i) => [pts[i], p] as [Pt, Pt]);
  if (d.type === "polygon") segs.push([pts[pts.length - 1], pts[0]]);
  if (segs.some(([a, b]) => segBoxDist(a, b, box) <= margin)) return true;
  return d.type === "polygon" && insidePolygon([box.x + box.l / 2, box.y + box.w / 2], pts);
}

export const damaged = (box: Box, damage: Damage[], margin: number) => damage.some((d) => touches(box, d, margin));

/** Broken corner: a triangle with sides `size` along both edges. */
export function cornerDamage(sheet: Sheet, corner: "tl" | "tr" | "bl" | "br", size = Math.max(50, Math.round(Math.min(sheet.l, sheet.w) * 0.15))): Damage {
  const s = Math.min(size, sheet.l, sheet.w);
  const X = corner.endsWith("l") ? 0 : sheet.l;
  const Y = corner.startsWith("t") ? 0 : sheet.w;
  const sx = X === 0 ? s : -s;
  const sy = Y === 0 ? s : -s;
  return { preset: "corner", type: "polygon", points: [[X, Y], [X + sx, Y], [X, Y + sy]] };
}

/** The sheet corner nearest a tap. */
export function nearestCorner(sheet: Sheet, [x, y]: Pt): "tl" | "tr" | "bl" | "br" {
  return `${y < sheet.w / 2 ? "t" : "b"}${x < sheet.l / 2 ? "l" : "r"}` as "tl" | "tr" | "bl" | "br";
}

/** Projects a tap onto the nearest edge of the sheet. */
export function toEdge(sheet: Sheet, [x, y]: Pt): Pt {
  const d = [y, sheet.l - x, sheet.w - y, x];
  const i = d.indexOf(Math.min(...d));
  return [[x, 0], [sheet.l, y], [x, sheet.w], [0, y]][i].map(tenth) as Pt;
}

/** Chipped edge: a chip `len` long and `depth` deep on the edge nearest the tap. */
export function edgeDamage(sheet: Sheet, tap: Pt, len = 120, depth = 40): Damage {
  const [ex, ey] = toEdge(sheet, tap);
  const h = len / 2;
  const pts: Pt[] =
    ey === 0 ? [[ex - h, 0], [ex + h, 0], [ex + h / 2, depth], [ex - h / 2, depth]]
    : ey === sheet.w ? [[ex - h, sheet.w], [ex + h, sheet.w], [ex + h / 2, sheet.w - depth], [ex - h / 2, sheet.w - depth]]
    : ex === 0 ? [[0, ey - h], [0, ey + h], [depth, ey + h / 2], [depth, ey - h / 2]]
    : [[sheet.l, ey - h], [sheet.l, ey + h], [sheet.l - depth, ey + h / 2], [sheet.l - depth, ey - h / 2]];
  return { preset: "edge", type: "polygon", points: pts.map(([px, py]) => [tenth(clamp(px, 0, sheet.l)), tenth(clamp(py, 0, sheet.w))]) };
}

/** Crack across: from the edge nearest the first tap to the edge nearest the second. */
export const crackDamage = (sheet: Sheet, a: Pt, b: Pt): Damage => ({ preset: "crack", type: "line", points: [toEdge(sheet, a), toEdge(sheet, b)] });

export const holeDamage = (c: Pt, r = 30): Damage => ({ preset: "hole", type: "circle", c, r });

/** Freehand or tapped line: points closer than `minStep` mm are dropped (a finger sends many). */
export function freeDamage(points: Pt[], minStep = 5): Damage {
  const out: Pt[] = [];
  for (const p of points) if (!out.length || dist(out[out.length - 1], p) >= minStep) out.push([tenth(p[0]), tenth(p[1])]);
  return { preset: "free", type: "line", points: out };
}

/* ------------------------------------------------------------------ assignment and summary */

const fitsSize = (b: Box, s: CatalogSize) => (Math.abs(b.l - s.l) < 1 && Math.abs(b.w - s.w) < 1) || (Math.abs(b.l - s.w) < 1 && Math.abs(b.w - s.l) < 1);

/** The catalogue type that has exactly this size (largest types first), if any. */
export const sizeMatch = (b: Box, sizes: CatalogSize[]) => sizes.find((s) => fitsSize(b, s));

/** Damaged pieces are waste. A catalogue size becomes that child; otherwise an offcut if big enough. */
export function defaultAssign(b: Box, isDamaged: boolean, sizes: CatalogSize[], minOffcut = MIN_OFFCUT): Assign {
  if (isDamaged) return { use: "waste" };
  const s = sizeMatch(b, sizes);
  if (s) return { use: "child", item_type_id: s.id, grade: "A" };
  return Math.min(b.l, b.w) >= minOffcut ? { use: "offcut", grade: "B" } : { use: "waste" };
}

/**
 * The rectangles to store: each leaf with its use. A choice made by the worker wins, except that a
 * damaged piece is always waste and a child needs an item type.
 */
export function planRects(leaves: Leaf[], damage: Damage[], margin: number, sizes: CatalogSize[], chosen: Record<string, Assign> = {}): PlanRect[] {
  return leaves.map((b) => {
    const isDamaged = damaged(b, damage, margin);
    const pick = chosen[b.path];
    const a = isDamaged ? { use: "waste" as const } : pick && (pick.use !== "child" || pick.item_type_id) ? pick : defaultAssign(b, false, sizes);
    return { path: b.path, x: b.x, y: b.y, l: b.l, w: b.w, damaged: isDamaged, ...a };
  });
}

export function summary(sheet: Sheet, rects: PlanRect[]) {
  const kept = rects.filter((r) => r.use !== "waste");
  const usable = kept.reduce((s, r) => s + r.l * r.w, 0);
  return { pieces: kept.length, usable_mm2: Math.round(usable), waste_mm2: Math.round(sheet.l * sheet.w - usable) };
}

/** Same rules as cut_unit: returns the refusal key, or null when the plan can be saved. */
export function checkPlan(sheet: Sheet, rects: PlanRect[]): "badPlan" | null {
  if (!rects.length || rects.length > 200) return "badPlan";
  for (const r of rects) {
    if (r.x < 0 || r.y < 0 || r.l < 1 || r.w < 1 || r.x + r.l > sheet.l + 1e-6 || r.y + r.w > sheet.w + 1e-6) return "badPlan";
    if (r.damaged && r.use !== "waste") return "badPlan";
    if (r.use === "child" && !r.item_type_id) return "badPlan";
  }
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const [a, b] = [rects[i], rects[j]];
      if (a.x < b.x + b.l - 1e-6 && b.x < a.x + a.l - 1e-6 && a.y < b.y + b.w - 1e-6 && b.y < a.y + a.w - 1e-6) return "badPlan";
    }
  const kept = rects.filter((r) => r.use !== "waste").length;
  return kept >= 1 && kept <= 50 ? null : "badPlan";
}

/* ------------------------------------------------------------------ auto-plan */

type Node = { score: number; cut?: { axis: Axis; off: number; a: Node; b: Node } };

/**
 * Proposes guillotine cuts that keep the most usable material: the damage (with its margin) is cut
 * away first, then every clean part is filled with catalogue sizes of the same material, largest
 * first; leftovers of at least MIN_OFFCUT on both sides are offcuts. Returns single-line marks the
 * worker can then move, delete or add to.
 */
export function autoPlan(sheet: Sheet, damage: Damage[], margin: number, kerf: number, sizes: CatalogSize[], minOffcut = MIN_OFFCUT): Mark[] {
  let budget = 150_000;
  const kinds = sizes.flatMap((s) => [[s.l, s.w], [s.w, s.l]] as const).filter(([l, w]) => l > 0 && w > 0);
  const smallest = Math.min(minOffcut, ...kinds.map(([l, w]) => Math.min(l, w)));
  // Each piece costs 1 mm², so one big piece beats several small ones of the same total area.
  const leafScore = (l: number, w: number) => (kinds.some(([a, b]) => Math.abs(a - l) < 1 && Math.abs(b - w) < 1) ? l * w - 1 : Math.min(l, w) >= minOffcut ? 0.3 * l * w : 0);

  const memo = new Map<string, Node>();
  const fill = (l: number, w: number): Node => {
    const key = `${tenth(l)}|${tenth(w)}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let best: Node = { score: leafScore(l, w) };
    if (budget-- > 0)
      for (const [pl, pw] of kinds) {
        for (const [axis, off, len] of [["x", pl, l], ["y", pw, w]] as const) {
          if (pl > l + 1e-6 || pw > w + 1e-6 || off >= len - kerf - 1e-6) continue;
          const a = axis === "x" ? fill(off, w) : fill(l, off);
          const b = axis === "x" ? fill(l - off - kerf, w) : fill(l, w - off - kerf);
          if (a.score + b.score > best.score + 1e-6) best = { score: a.score + b.score, cut: { axis, off, a, b } };
        }
      }
    memo.set(key, best);
    return best;
  };

  const part = (b: Box, axis: Axis, off: number, first: boolean): Box =>
    axis === "x"
      ? first ? { x: b.x, y: b.y, l: off, w: b.w } : { x: b.x + off + kerf, y: b.y, l: b.l - off - kerf, w: b.w }
      : first ? { x: b.x, y: b.y, l: b.l, w: off } : { x: b.x, y: b.y + off + kerf, l: b.l, w: b.w - off - kerf };
  const clean = (b: Box) => b.l > 0 && b.w > 0 && !damaged(b, damage, margin);

  /** Largest clean first part (grid steps), or the smallest blade offset that leaves a clean last part. */
  const cleanEdge = (b: Box, axis: Axis, first: boolean) => {
    const len = axis === "x" ? b.l : b.w;
    const n = Math.floor((len - kerf) / SNAP);
    if (first) {
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (clean(part(b, axis, mid * SNAP, true))) lo = mid;
        else hi = mid - 1;
      }
      return lo * SNAP;
    }
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (clean(part(b, axis, mid * SNAP, false))) hi = mid;
      else lo = mid + 1;
    }
    return lo * SNAP;
  };

  const solve = (b: Box, depth: number): Node => {
    if (clean(b)) return fill(b.l, b.w);
    let best: Node = { score: 0 };
    if (depth > 6 || budget <= 0 || Math.max(b.l, b.w) < smallest) return best;
    for (const axis of ["x", "y"] as const) {
      const len = axis === "x" ? b.l : b.w;
      for (const first of [true, false]) {
        const off = cleanEdge(b, axis, first);
        const keep = first ? off : len - off - kerf;
        if (off < MIN_PART || len - off - kerf < MIN_PART || keep < smallest) continue;
        const a = first ? fill(...dims(part(b, axis, off, true))) : solve(part(b, axis, off, true), depth + 1);
        const c = first ? solve(part(b, axis, off, false), depth + 1) : fill(...dims(part(b, axis, off, false)));
        if (a.score + c.score > best.score + 1e-6) best = { score: a.score + c.score, cut: { axis, off, a, b: c } };
      }
    }
    return best;
  };
  const dims = (b: Box): [number, number] => [b.l, b.w];

  const marks: Mark[] = [];
  const emit = (n: Node, b: Box, path: string) => {
    if (!n.cut) return;
    const { axis, off, a, b: second } = n.cut;
    const at = tenth((axis === "x" ? b.x : b.y) + off);
    marks.push(axis === "x" ? { path, x: at, y: tenth(b.y + b.w / 2), v: true, h: false } : { path, x: tenth(b.x + b.l / 2), y: at, v: false, h: true });
    emit(a, part(b, axis, off, true), `${path}0`);
    emit(second, part(b, axis, off, false), `${path}1`);
  };
  const root = { x: 0, y: 0, l: sheet.l, w: sheet.w };
  emit(solve(root, 0), root, "");
  return marks;
}

/* ------------------------------------------------------------------ lineage */

/**
 * The database gives codes to the kept rectangles in plan order (cut_unit). Pure mirror of that,
 * so the wizard and the tests know which code is which piece.
 */
export function withCodes(rects: PlanRect[], codes: string[]): PlanRect[] {
  let i = 0;
  return rects.map((r) => (r.use === "waste" ? r : { ...r, code: codes[i++] }));
}

/** A child's own rectangle in its parent's plan. */
export const rectOf = (rects: PlanRect[], code: string) => rects.find((r) => r.code === code);

/** What a kept rectangle becomes in the database: length is the long side. */
export const childDims = (r: Box) => ({ length_mm: Math.round(Math.max(r.l, r.w)), width_mm: Math.round(Math.min(r.l, r.w)) });
