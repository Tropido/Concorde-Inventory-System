export type Material = "glass" | "mirror" | "oak" | "mdf";
export type Finish = "clear" | "frosted" | "white" | "natural";

/** A stored piece; dimensions in mm. */
export type Piece = { code: string; material: Material; thickness: number; l: number; w: number; finish: Finish; madeFor?: string };
export type Request = { material: Material; thickness: number; l: number; w: number; finish?: Finish; qty: number };

/** Stored pieces that fit the request (either orientation), smallest area first to keep waste low. */
export function matchOffcuts(pieces: Piece[], req: Request) {
  const fits = (p: Piece) =>
    p.material === req.material &&
    p.thickness === req.thickness &&
    (!req.finish || p.finish === req.finish) &&
    ((p.l >= req.l && p.w >= req.w) || (p.l >= req.w && p.w >= req.l));
  const found = pieces.filter(fits).sort((a, b) => a.l * a.w - b.l * b.w);
  // ponytail: one stored piece covers one requested piece; nesting several cuts per offcut comes with the cut planner.
  const covered = Math.min(found.length, req.qty);
  return { found, covered, cutsLeft: req.qty - covered };
}

export const PIECES: Piece[] = [
  { code: "CE-GLS-000140", material: "glass", thickness: 5, l: 1000, w: 800, finish: "clear" },
  { code: "CE-GLS-000311", material: "glass", thickness: 5, l: 520, w: 420, finish: "clear" },
  { code: "CE-GLS-000098", material: "glass", thickness: 5, l: 800, w: 600, finish: "clear" },
  { code: "CE-GLS-000287", material: "glass", thickness: 5, l: 550, w: 450, finish: "clear" },
  { code: "CE-GLS-000276", material: "glass", thickness: 5, l: 700, w: 550, finish: "clear", madeFor: "Mariage Gharbi · 2025" },
  { code: "CE-GLS-000302", material: "glass", thickness: 5, l: 600, w: 480, finish: "clear" },
  { code: "CE-GLS-000129", material: "glass", thickness: 5, l: 500, w: 500, finish: "clear" },
  { code: "CE-GLS-000334", material: "glass", thickness: 5, l: 900, w: 600, finish: "clear" },
  { code: "CE-GLS-000350", material: "glass", thickness: 5, l: 400, w: 300, finish: "clear" },
  { code: "CE-GLS-000207", material: "glass", thickness: 5, l: 900, w: 380, finish: "clear" },
  { code: "CE-GLS-000415", material: "glass", thickness: 5, l: 600, w: 500, finish: "frosted", madeFor: "Gala Fondation Carthage · 2026" },
  { code: "CE-GLS-000188", material: "glass", thickness: 4, l: 700, w: 500, finish: "clear" },
  { code: "CE-MIR-000203", material: "mirror", thickness: 5, l: 600, w: 400, finish: "clear" },
  { code: "CE-MIR-000211", material: "mirror", thickness: 5, l: 400, w: 400, finish: "clear" },
  { code: "CE-WOD-001203", material: "oak", thickness: 18, l: 600, w: 400, finish: "white", madeFor: "Mariage Ben Salah · 2026" },
  { code: "CE-WOD-001188", material: "oak", thickness: 18, l: 800, w: 450, finish: "natural" },
  { code: "CE-WOD-001240", material: "oak", thickness: 18, l: 650, w: 420, finish: "white" },
  { code: "CE-WOD-000977", material: "mdf", thickness: 10, l: 1220, w: 600, finish: "white" },
];
