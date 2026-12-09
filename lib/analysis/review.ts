/**
 * Revisão da partida: analisa cada posição com o engine e monta o relatório
 * (classificação de cada lance, precisão, contagens e abertura).
 * buildReview é puro (testável sem engine); analyseGame roda o engine.
 */
import { Color, Game, Move } from "../chess";
import { accuracyFromLosses, classifyMove, isSacrifice, winForColor } from "./classify";
import { MATE_CP, MAX_MOVETIME_MS } from "./constants";
import { OpeningBook, positionKey } from "./openings";
import { CLASSIFICATIONS, Classification, Evaluation, GameReview, MoveReview, PositionAnalysis } from "./types";
import type { EngineScore, UciEngine } from "./uci";

export const moveUci = (m: Pick<Move, "from" | "to" | "promotion">) => m.from + m.to + (m.promotion ?? "");

/** Chave que identifica uma partida para salvar/reaproveitar a análise. */
export function gameKey(startFen: string, moves: Pick<Move, "from" | "to" | "promotion">[]): string {
  return `${startFen}|${moves.map(moveUci).join(" ")}`;
}

/** Converte a pontuação do engine (relativa ao lado a jogar) para o ponto de vista das brancas. */
export function scoreToWhite(score: EngineScore | null, turn: Color): Evaluation {
  if (!score) return { cp: 0, mate: null };
  const sign = turn === "w" ? 1 : -1;
  if (score.type === "mate") {
    if (score.value === 0) return { cp: -sign * MATE_CP, mate: 0 };
    return { cp: null, mate: sign * score.value };
  }
  return { cp: sign * score.value, mate: null };
}

/** Avaliação de posições finais sem chamar o engine (mate, afogamento, empates). */
export function terminalAnalysis(fen: string, forcedDraw = false): PositionAnalysis | null {
  const g = new Game(fen);
  const base = { best: null, bestSan: null, pv: [], depth: 0 };
  if (g.isCheckmate()) return { ...base, cp: g.turn() === "w" ? -MATE_CP : MATE_CP, mate: 0 };
  if (forcedDraw || g.isStalemate() || g.isInsufficientMaterial() || g.halfmoveClock() >= 100) {
    return { ...base, cp: 0, mate: null };
  }
  return null;
}

/** Marca, para cada lance, se ainda é teoria (posição no livro e todos os anteriores também). */
export function bookFlags(moves: Move[], book: OpeningBook | null): boolean[] {
  const flags: boolean[] = [];
  let inBook = !!book;
  for (const m of moves) {
    inBook = inBook && book!.book.has(positionKey(m.after));
    flags.push(inBook);
  }
  return flags;
}

/** Nome da abertura: a posição nomeada mais profunda alcançada na partida. */
export function openingName(startFen: string, moves: Move[], book: OpeningBook | null) {
  if (!book) return null;
  let found: { eco: string; name: string } | null = book.named.get(positionKey(startFen)) ?? null;
  for (const m of moves) found = book.named.get(positionKey(m.after)) ?? found;
  return found;
}

export interface BuildInput {
  key: string;
  depth: number;
  startFen: string;
  moves: Move[];
  /** positions[i] = posição depois de i meio-lances; length = moves.length + 1. */
  positions: PositionAnalysis[];
  book: OpeningBook | null;
  /** Por lance: win% (de quem moveu) da melhor alternativa ao lance do engine, ou null. */
  alternatives?: (number | null)[];
}

const emptyCounts = (): Record<Classification, number> =>
  Object.fromEntries(CLASSIFICATIONS.map((c) => [c, 0])) as Record<Classification, number>;

export function buildReview(input: BuildInput): GameReview {
  const { moves, positions } = input;
  const inBook = bookFlags(moves, input.book);
  const out: MoveReview[] = [];
  const losses: Record<Color, number[]> = { w: [], b: [] };
  const counts: Record<Color, Record<Classification, number>> = { w: emptyCounts(), b: emptyCounts() };

  moves.forEach((m, i) => {
    const before = positions[i];
    const after = positions[i + 1];
    const winBefore = winForColor(before, m.color);
    const winAfter = winForColor(after, m.color);
    const loss = Math.max(0, winBefore - winAfter);
    const played = moveUci(m);
    const prev = out[i - 1];
    const prevMove = moves[i - 1];
    const mateForMover = before.mate !== null && before.mate !== 0 && (before.mate > 0) === (m.color === "w");

    const classification = classifyMove({
      played,
      best: before.best,
      winBefore,
      winAfter,
      isBook: inBook[i],
      sacrifice: !inBook[i] && loss <= 2 && isSacrifice(m.before, m),
      winBestAlternative: input.alternatives?.[i] ?? null,
      opportunity: mateForMover || (!!prev && ["mistake", "blunder", "miss"].includes(prev.classification)),
      legalCount: played === before.best ? new Game(m.before).legalMoves().length : 2,
      obviousRecapture: !!(prevMove?.captured && m.captured && prevMove.to === m.to),
    });

    out.push({
      ply: i + 1,
      color: m.color,
      san: m.san,
      uci: played,
      classification,
      winBefore,
      winAfter,
      loss,
      bestUci: before.best,
      bestSan: before.bestSan,
    });
    losses[m.color].push(loss);
    counts[m.color][classification]++;
  });

  return {
    key: input.key,
    depth: input.depth,
    positions,
    moves: out,
    accuracy: { w: accuracyFromLosses(losses.w), b: accuracyFromLosses(losses.b) },
    counts,
    opening: openingName(input.startFen, moves, input.book),
    bookPlies: inBook.lastIndexOf(true) + 1,
  };
}

export interface AnalyseGameOptions {
  engine: UciEngine;
  startFen: string;
  moves: Move[];
  depth: number;
  book: OpeningBook | null;
  /** A partida terminou empatada por regra que o FEN não mostra (ex.: tripla repetição). */
  finalDraw?: boolean;
  signal?: AbortSignal;
  /** Progresso de 0 a 1. */
  onProgress?: (fraction: number) => void;
}

/** Analisa uma posição com o engine e devolve a avaliação do ponto de vista das brancas. */
export async function analysePosition(
  engine: UciEngine,
  fen: string,
  depth: number,
  signal?: AbortSignal,
): Promise<PositionAnalysis> {
  const g = new Game(fen);
  const r = await engine.analyse(fen, { depth, movetime: MAX_MOVETIME_MS, signal });
  const ev = scoreToWhite(r.score, g.turn());
  const bestSan = r.best ? new Game(fen).move(r.best)?.san ?? null : null;
  return { ...ev, best: r.best, bestSan, pv: r.pv, depth: r.depth };
}

export async function analyseGame(opts: AnalyseGameOptions): Promise<GameReview> {
  const { engine, moves, depth, signal } = opts;
  const fens = [opts.startFen, ...moves.map((m) => m.after)];
  await engine.init();
  engine.newGame();
  await engine.isReady();

  // 1) Avaliação de cada posição (85% do progresso).
  const positions: PositionAnalysis[] = [];
  for (let i = 0; i < fens.length; i++) {
    const isLast = i === fens.length - 1;
    positions.push(
      terminalAnalysis(fens[i], isLast && !!opts.finalDraw) ?? (await analysePosition(engine, fens[i], depth, signal)),
    );
    opts.onProgress?.(((i + 1) / fens.length) * 0.85);
  }

  // 2) Candidatos a "Ótimo": jogou o lance do engine, fora do livro e com outras opções.
  //    Busca a melhor alternativa excluindo o lance do engine (searchmoves).
  const inBook = bookFlags(moves, opts.book);
  const candidates: number[] = [];
  moves.forEach((m, i) => {
    if (!inBook[i] && positions[i].best === moveUci(m)) candidates.push(i);
  });
  const alternatives: (number | null)[] = moves.map(() => null);
  for (let k = 0; k < candidates.length; k++) {
    const i = candidates[k];
    const m = moves[i];
    const g = new Game(m.before);
    const others = g.legalMoves().map(moveUci).filter((u) => u !== positions[i].best);
    if (others.length) {
      const r = await engine.analyse(m.before, {
        depth: Math.max(8, depth - 4),
        movetime: MAX_MOVETIME_MS,
        searchMoves: others,
        signal,
      });
      alternatives[i] = winForColor(scoreToWhite(r.score, g.turn()), m.color);
    }
    opts.onProgress?.(0.85 + ((k + 1) / candidates.length) * 0.15);
  }
  opts.onProgress?.(1);

  return buildReview({
    key: gameKey(opts.startFen, moves),
    depth,
    startFen: opts.startFen,
    moves,
    positions,
    book: opts.book,
    alternatives,
  });
}
