export type Color = "w" | "b";
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type PromotionType = "q" | "r" | "b" | "n";

export interface Piece {
  type: PieceType;
  color: Color;
}

export interface MoveFlags {
  castleK?: boolean;
  castleQ?: boolean;
  enPassant?: boolean;
  doublePush?: boolean;
}

export interface Move {
  /** Casa de origem, ex.: "e2". */
  from: string;
  /** Casa de destino, ex.: "e4". */
  to: string;
  /** Cor de quem jogou. */
  color: Color;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PromotionType;
  flags: MoveFlags;
  /** Notação algébrica padrão, com sufixo + ou #. */
  san: string;
  /** FEN da posição antes do lance. */
  before: string;
  /** FEN da posição depois do lance. */
  after: string;
}

export interface MoveInput {
  from: string;
  to: string;
  promotion?: string;
}

export type DrawReason = "insufficient" | "fifty" | "repetition" | "stalemate";
export type GameResult = "1-0" | "0-1" | "1/2-1/2" | "*";

export const DEFAULT_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
