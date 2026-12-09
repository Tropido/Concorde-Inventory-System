/**
 * Straightening a photo of a piece: the worker drags 4 handles onto the piece's corners in the
 * photo, and each pixel of the straight piece is fetched from the photo through a homography.
 * Pure math; the canvas work is in components/photo-align.tsx.
 */

export type Pt = [number, number];
/** 3×3 matrix, row by row, h[8] = 1. */
export type H = number[];

/** Solves A·x = b (Gaussian elimination with partial pivoting); null when singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** The homography that sends each `from` point to the matching `to` point (4 pairs). */
export function homography(from: Pt[], to: Pt[]): H | null {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i];
    const [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solve(A, b);
  return h ? [...h, 1] : null;
}

export function apply(h: H, [x, y]: Pt): Pt {
  const d = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d];
}

/**
 * Corners must be given clockwise from the top-left (TL, TR, BR, BL) and form a convex shape,
 * otherwise the photo would fold over itself.
 */
export function convex(q: Pt[]) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = [q[i], q[(i + 1) % 4], q[(i + 2) % 4]];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-9) return false;
    if (sign && Math.sign(cross) !== sign) return false;
    sign = Math.sign(cross);
  }
  return true;
}

/** Output size for the straightened photo: the piece's proportions, at most `max` px on the long side. */
export function outputSize(l: number, w: number, max = 1280): [number, number] {
  const k = max / Math.max(l, w);
  return [Math.max(1, Math.round(l * k)), Math.max(1, Math.round(w * k))];
}
