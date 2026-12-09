import type { Color } from "../chess";

export type Classification =
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "book"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder";

export const CLASSIFICATIONS: Classification[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

/** Avaliação do engine. Sempre do ponto de vista das BRANCAS. */
export interface Evaluation {
  /** Centipeões (null se for mate). */
  cp: number | null;
  /** Lances até o mate: positivo = brancas dão mate, negativo = pretas. 0 = já é mate (lado a jogar levou mate). */
  mate: number | null;
}

export interface PositionAnalysis extends Evaluation {
  /** Melhor lance em UCI (ex.: "e2e4"), null em posição final. */
  best: string | null;
  bestSan: string | null;
  /** Linha principal (UCI). */
  pv: string[];
  depth: number;
}

export interface MoveReview {
  ply: number;
  color: Color;
  san: string;
  uci: string;
  classification: Classification;
  /** win% do jogador que moveu, antes e depois. */
  winBefore: number;
  winAfter: number;
  /** Perda de win% (>= 0). */
  loss: number;
  bestUci: string | null;
  bestSan: string | null;
}

export interface GameReview {
  /** Identifica a partida analisada (FEN inicial + lances). */
  key: string;
  depth: number;
  /** positions[i] = análise da posição depois de i meio-lances (positions[0] = posição inicial). */
  positions: PositionAnalysis[];
  moves: MoveReview[];
  accuracy: Record<Color, number>;
  counts: Record<Color, Record<Classification, number>>;
  opening: { eco: string; name: string } | null;
  /** Último meio-lance que ainda é teoria (0 = nenhum). */
  bookPlies: number;
}
