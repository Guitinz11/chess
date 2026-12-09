/**
 * Funções puras da revisão: conversão de avaliação, classificação de lances e precisão.
 * Nada aqui depende do engine, para poder ser testado com casos fixos.
 */
import { Color, Game, Move, PieceType } from "../chess";
import { BRILLIANT, GREAT_GAP, LOSS_THRESHOLDS, MATE_CP, MISS, RATING_BY_ACCURACY, RATING_MIN_MOVES, WIN_COEFFICIENT } from "./constants";
import type { Classification, Evaluation } from "./types";

const VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Chance de vitória (0-100) a partir de centipeões, do ponto de vista de quem tem `cp`. */
export function winPercent(cp: number): number {
  const c = Math.max(-MATE_CP, Math.min(MATE_CP, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-WIN_COEFFICIENT * c)) - 1);
}

/**
 * Avaliação em centipeões do ponto de vista das brancas; mate vira ±1000.
 * Posição já em xeque-mate: mate = 0 e o sinal vem de cp (±1000).
 */
export function evalToCp(e: Evaluation): number {
  if (e.mate !== null && e.mate !== 0) return e.mate > 0 ? MATE_CP : -MATE_CP;
  return Math.max(-MATE_CP, Math.min(MATE_CP, e.cp ?? 0));
}

/** win% de uma cor numa avaliação (que está do ponto de vista das brancas). */
export function winForColor(e: Evaluation, color: Color): number {
  const cp = evalToCp(e);
  return winPercent(color === "w" ? cp : -cp);
}

/** Classificação só pela perda de win% (sem as regras especiais). */
export function classifyByLoss(loss: number): Classification {
  if (loss < LOSS_THRESHOLDS.excellent) return "excellent";
  if (loss < LOSS_THRESHOLDS.good) return "good";
  if (loss < LOSS_THRESHOLDS.inaccuracy) return "inaccuracy";
  if (loss < LOSS_THRESHOLDS.mistake) return "mistake";
  return "blunder";
}

export interface ClassifyInput {
  /** Lance jogado e melhor lance do engine, em UCI. */
  played: string;
  best: string | null;
  /** win% do jogador que moveu, antes (melhor jogo) e depois do lance. */
  winBefore: number;
  winAfter: number;
  /** Posição depois do lance está no livro de aberturas (e todos os lances anteriores também). */
  isBook: boolean;
  /** O lance entrega material (ver isSacrifice). */
  sacrifice: boolean;
  /**
   * win% (do jogador que moveu) da melhor alternativa ao lance do engine, ou null se não foi calculado.
   * Usado para "Ótimo".
   */
  winBestAlternative: number | null;
  /** Havia uma oportunidade: o adversário errou no lance anterior ou havia mate forçado. */
  opportunity: boolean;
  /** Número de lances legais na posição (lance forçado não é "Ótimo"). */
  legalCount: number;
  /** Recaptura óbvia na mesma casa do lance anterior (não conta como "Ótimo"). */
  obviousRecapture: boolean;
}

/**
 * Classifica um lance. Ordem de prioridade:
 *
 * 1. Livro: a posição resultante está no livro de aberturas e o jogo ainda não saiu da teoria.
 * 2. Brilhante (!!): sacrifício de material (isSacrifice) com perda pequena (<= BRILLIANT.maxLoss),
 *    quando o jogador NÃO estava perdendo (winBefore >= 30), ainda não estava totalmente ganho
 *    (winBefore <= 97) e continua bem depois (winAfter >= 50).
 * 3. Ótimo (!): é o lance do engine, não é forçado nem recaptura óbvia, e a melhor alternativa
 *    perde pelo menos GREAT_GAP pontos de win%, ou seja, é praticamente o único lance que
 *    mantém a vantagem ou evita uma perda grande.
 * 4. Melhor: é o lance do engine.
 * 5. Perdeu: havia oportunidade (adversário errou ou havia mate) com win% >= 60, o lance perdeu
 *    pelo menos o limite de imprecisão, mas o jogador não passou a estar perdido (winAfter >= 30).
 * 6. Pela perda de win%: Excelente, Bom, Imprecisão, Erro, Erro grave (ver LOSS_THRESHOLDS).
 */
export function classifyMove(input: ClassifyInput): Classification {
  const loss = Math.max(0, input.winBefore - input.winAfter);
  if (input.isBook) return "book";

  if (
    input.sacrifice &&
    loss <= BRILLIANT.maxLoss &&
    input.winBefore >= BRILLIANT.minWinBefore &&
    input.winBefore <= BRILLIANT.maxWinBefore &&
    input.winAfter >= BRILLIANT.minWinAfter
  ) {
    return "brilliant";
  }

  const isBest = input.best !== null && input.played === input.best;
  if (
    isBest &&
    input.winBestAlternative !== null &&
    input.legalCount > 1 &&
    !input.obviousRecapture &&
    input.winAfter - input.winBestAlternative >= GREAT_GAP
  ) {
    return "great";
  }
  if (isBest) return "best";

  if (
    input.opportunity &&
    input.winBefore >= MISS.minWinBefore &&
    loss >= LOSS_THRESHOLDS.good &&
    input.winAfter >= MISS.minWinAfter
  ) {
    return "miss";
  }
  return classifyByLoss(loss);
}

/**
 * Sacrifício: depois do lance, a peça movida (cavalo ou maior) pode ser capturada com ganho
 * de material para o adversário. A casa de destino está atacada e (a) não está defendida, ou
 * (b) é atacada por uma peça de valor menor. O material entregue (valor da peça - valor
 * capturado) precisa ser >= BRILLIANT.minMaterialGiven.
 * Limitação conhecida: não detecta sacrifícios indiretos (deixar outra peça pendurada).
 */
export function isSacrifice(fenBefore: string, move: Pick<Move, "from" | "to" | "promotion">): boolean {
  const g = new Game(fenBefore);
  const mover = g.turn();
  const played = g.move({ from: move.from, to: move.to, promotion: move.promotion });
  if (!played) return false;
  const type = played.promotion ?? played.piece;
  const value = VALUE[type];
  if (value < 3) return false;
  const given = value - (played.captured ? VALUE[played.captured] : 0);
  if (given < BRILLIANT.minMaterialGiven) return false;
  const opponent: Color = mover === "w" ? "b" : "w";
  const attackers = g.attackersOf(played.to, opponent);
  if (!attackers.length) return false;
  const defenders = g.attackersOf(played.to, mover);
  const cheapest = Math.min(...attackers.map((t) => (t === "k" ? 100 : VALUE[t])));
  // Só o rei ataca e a casa está defendida: não pode capturar.
  if (cheapest === 100 && defenders.length) return false;
  return defenders.length === 0 || cheapest < value;
}

/** Precisão (0-100) a partir da perda média de win% por lance. */
export function accuracyFromLosses(losses: number[]): number {
  if (!losses.length) return 100;
  const avg = losses.reduce((a, b) => a + b, 0) / losses.length;
  const acc = 103.1668 * Math.exp(-0.04354 * avg) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

/** Texto da avaliação: "+1.3", "-0.4", "M3", "-M2". */
export function formatEval(e: Evaluation): string {
  if (e.mate !== null) {
    if (e.mate === 0) return (e.cp ?? 0) > 0 ? "1-0" : "0-1";
    return `${e.mate > 0 ? "" : "-"}M${Math.abs(e.mate)}`;
  }
  const v = (e.cp ?? 0) / 100;
  return `${v > 0 ? "+" : v < 0 ? "" : ""}${v.toFixed(1)}`.replace("-0.0", "0.0");
}

/**
 * Rating estimado de um jogador nesta partida, a partir da precisão (RATING_BY_ACCURACY).
 * null quando há poucos lances fora da teoria para uma estimativa razoável.
 */
export function estimateRating(accuracy: number, movesOutOfBook: number): number | null {
  if (movesOutOfBook < RATING_MIN_MOVES) return null;
  const t = RATING_BY_ACCURACY;
  const a = Math.max(0, Math.min(100, accuracy));
  for (let i = 1; i < t.length; i++) {
    const [a0, r0] = t[i - 1];
    const [a1, r1] = t[i];
    if (a <= a1) return Math.round((r0 + ((a - a0) / (a1 - a0)) * (r1 - r0)) / 50) * 50;
  }
  return t[t.length - 1][1];
}
