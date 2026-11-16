export type Piece = { l: number; w: number; qty: number };
export type Rect = { x: number; y: number; l: number; w: number; piece: number };

/**
 * Places the pieces on a parent sheet of L × W (mm), row by row, tallest pieces first.
 * Returns where each one goes, or null when they do not fit this way.
 * shortcut: simple row packing, so a few tight plans that a person could nest are refused; swap in a guillotine packer if cutters hit that.
 */
export function layout(L: number, W: number, pieces: Piece[]): Rect[] | null {
  const all = pieces
    .flatMap((p, piece) => Array.from({ length: p.qty }, () => ({ l: Math.max(p.l, p.w), w: Math.min(p.l, p.w), piece })))
    .sort((a, b) => b.w - a.w || b.l - a.l);
  const out: Rect[] = [];
  let x = 0, y = 0, row = 0;
  for (const p of all) {
    if (p.l <= 0 || p.w <= 0) return null;
    if (x + p.l > L) {
      x = 0;
      y += row;
      row = 0;
    }
    if (p.l > L || y + p.w > W) return null;
    out.push({ x, y, ...p });
    x += p.l;
    row = Math.max(row, p.w);
  }
  return out;
}
