/**
 * Limites da classificação de lances, em pontos de win% perdidos pelo jogador que moveu.
 * Ajuste aqui para deixar a revisão mais rígida ou mais tolerante.
 */
export const LOSS_THRESHOLDS = {
  /** perda < 2: Excelente */
  excellent: 2,
  /** perda < 5: Bom */
  good: 5,
  /** perda < 10: Imprecisão */
  inaccuracy: 10,
  /** perda < 20: Erro; perda >= 20: Erro grave */
  mistake: 20,
} as const;

/** Mate é tratado como ±1000 centipeões na conversão para win%. */
export const MATE_CP = 1000;

/** Coeficiente da curva logística cp -> win%. */
export const WIN_COEFFICIENT = 0.00368208;

/** Brilhante: perda máxima aceita, faixa de win% antes e mínimo depois. */
export const BRILLIANT = {
  maxLoss: 2,
  /** Não estava perdendo antes. */
  minWinBefore: 30,
  /** Se já estava totalmente ganho, o sacrifício não é especial. */
  maxWinBefore: 97,
  /** A posição continua boa depois do sacrifício. */
  minWinAfter: 50,
  /** Material entregue (valor da peça - valor capturado) para contar como sacrifício. */
  minMaterialGiven: 2,
} as const;

/** Ótimo: o melhor lance é bom e a melhor alternativa perde pelo menos isto de win%. */
export const GREAT_GAP = 15;

/** Perdeu: tinha pelo menos isto de win% (oportunidade) e não aproveitou. */
export const MISS = {
  minWinBefore: 60,
  /** Ainda não está perdendo depois (senão é Erro grave). */
  minWinAfter: 30,
} as const;

/** Profundidade de análise por nível. */
export const ANALYSIS_DEPTH = { fast: 12, normal: 16, deep: 20 } as const;
export type AnalysisLevel = keyof typeof ANALYSIS_DEPTH;

/** Limite de tempo por posição (ms), para não travar em posições complexas. */
export const MAX_MOVETIME_MS = 15000;

/**
 * Rating estimado da partida a partir da precisão (interpolação linear entre os pontos).
 * Calibração aproximada pela relação observada entre precisão e rating em partidas rápidas;
 * é uma estimativa de "como jogou nesta partida", não um rating oficial.
 */
export const RATING_BY_ACCURACY: [accuracy: number, rating: number][] = [
  [0, 100],
  [40, 250],
  [50, 400],
  [60, 700],
  [70, 1000],
  [75, 1250],
  [80, 1500],
  [85, 1800],
  [90, 2150],
  [93, 2450],
  [96, 2750],
  [98, 3000],
  [100, 3200],
];
/** Mínimo de lances fora da teoria para estimar o rating de um jogador. */
export const RATING_MIN_MOVES = 5;
