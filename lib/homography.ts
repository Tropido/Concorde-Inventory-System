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
 * Fills `out` (RGBA, W×H) from `src` (RGBA, sw×sh): each output pixel centre goes through `h` into
 * the photo and takes the bilinear mix of its 4 neighbours. Alpha is always 255.
 *
 * Same arithmetic, in the same order, as `warpReference` (so the bytes are identical, see the
 * test), without allocating a point per pixel: about 1.1 million pixels per photo on the phone.
 */
export function warp(src: ArrayLike<number>, sw: number, sh: number, out: Uint8ClampedArray, W: number, H: number, h: H) {
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = h;
  const row = sw * 4;
  for (let y = 0; y < H; y++) {
    const py = y + 0.5;
    for (let x = 0; x < W; x++) {
      const px = x + 0.5;
      const d = h6 * px + h7 * py + h8;
      const sx = (h0 * px + h1 * py + h2) / d;
      const sy = (h3 * px + h4 * py + h5) / d;
      const x0 = Math.min(sw - 2, Math.max(0, Math.floor(sx - 0.5)));
      const y0 = Math.min(sh - 2, Math.max(0, Math.floor(sy - 0.5)));
      const fx = Math.min(1, Math.max(0, sx - 0.5 - x0));
      const fy = Math.min(1, Math.max(0, sy - 0.5 - y0));
      const gx = 1 - fx;
      const gy = 1 - fy;
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + row;
      const i11 = i01 + 4;
      const o = (y * W + x) * 4;
      out[o] = (src[i00] * gx + src[i10] * fx) * gy + (src[i01] * gx + src[i11] * fx) * fy;
      out[o + 1] = (src[i00 + 1] * gx + src[i10 + 1] * fx) * gy + (src[i01 + 1] * gx + src[i11 + 1] * fx) * fy;
      out[o + 2] = (src[i00 + 2] * gx + src[i10 + 2] * fx) * gy + (src[i01 + 2] * gx + src[i11 + 2] * fx) * fy;
      out[o + 3] = 255;
    }
  }
}

/** The original per-pixel loop (one `apply` per pixel), kept as the parity reference for `warp`. */
export function warpReference(src: ArrayLike<number>, sw: number, sh: number, out: Uint8ClampedArray, W: number, H: number, h: H) {
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [sx, sy] = apply(h, [x + 0.5, y + 0.5]);
      const x0 = Math.min(sw - 2, Math.max(0, Math.floor(sx - 0.5)));
      const y0 = Math.min(sh - 2, Math.max(0, Math.floor(sy - 0.5)));
      const fx = Math.min(1, Math.max(0, sx - 0.5 - x0));
      const fy = Math.min(1, Math.max(0, sy - 0.5 - y0));
      const i00 = (y0 * sw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + sw * 4;
      const i11 = i01 + 4;
      const o = (y * W + x) * 4;
      for (let c = 0; c < 3; c++)
        out[o + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy) + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
      out[o + 3] = 255;
    }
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
