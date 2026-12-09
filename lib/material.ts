import type { Color, Piece, PieceType } from "./chess";

export const PIECE_VALUES: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const ORDER: PieceType[] = ["p", "n", "b", "r", "q"];

type Counts = Record<Color, Record<PieceType, number>>;

function countPieces(board: (Piece | null)[][]): Counts {
  const count: Counts = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
  };
  for (const row of board) for (const p of row) if (p) count[p.color][p.type]++;
  return count;
}

export interface MaterialInfo {
  /** Peças capturadas POR cada cor (ou seja, peças da cor adversária). */
  captured: Record<Color, PieceType[]>;
  /** Vantagem de material: positivo = brancas à frente. */
  diff: number;
}

/**
 * Peças capturadas e vantagem de material.
 * `startBoard` é a posição em que a partida começou (padrão ou FEN importada).
 */
export function materialInfo(board: (Piece | null)[][], startBoard: (Piece | null)[][]): MaterialInfo {
  const now = countPieces(board);
  const start = countPieces(startBoard);
  let diff = 0;
  for (const t of ORDER) diff += (now.w[t] - now.b[t]) * PIECE_VALUES[t];

  const capturedFrom = (color: Color): PieceType[] => {
    const c = now[color];
    const s = start[color];
    // Peças acima da conta inicial vieram de peões promovidos.
    let promoted = 0;
    for (const t of ["n", "b", "r", "q"] as PieceType[]) promoted += Math.max(0, c[t] - s[t]);
    const out: PieceType[] = [];
    for (const t of ORDER) {
      let missing = s[t] - c[t];
      if (t === "p") missing -= promoted;
      for (let i = 0; i < missing; i++) out.push(t);
    }
    return out;
  };
  return { captured: { w: capturedFrom("b"), b: capturedFrom("w") }, diff };
}
