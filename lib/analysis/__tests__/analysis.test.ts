import { describe, expect, it } from "vitest";
import { Game } from "../../chess";
import {
  accuracyFromLosses,
  classifyByLoss,
  classifyMove,
  ClassifyInput,
  evalToCp,
  formatEval,
  isSacrifice,
  winForColor,
  winPercent,
} from "../classify";
import { buildReview, gameKey, scoreToWhite, terminalAnalysis } from "../review";
import { parseOpenings, positionKey } from "../openings";
import { parseBestMove, parseInfo } from "../uci";
import type { PositionAnalysis } from "../types";

describe("cp -> win%", () => {
  it("valores fixos", () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(100)).toBeCloseTo(59.1, 1);
    expect(winPercent(-100)).toBeCloseTo(40.9, 1);
    expect(winPercent(300)).toBeCloseTo(75.1, 1);
    expect(winPercent(1000)).toBeCloseTo(97.5, 1);
  });
  it("é simétrico e limitado a ±1000 cp", () => {
    expect(winPercent(250) + winPercent(-250)).toBeCloseTo(100, 10);
    expect(winPercent(5000)).toBe(winPercent(1000));
  });
  it("mate vira ±1000 cp", () => {
    expect(evalToCp({ cp: null, mate: 3 })).toBe(1000);
    expect(evalToCp({ cp: null, mate: -2 })).toBe(-1000);
    expect(evalToCp({ cp: -1000, mate: 0 })).toBe(-1000);
    expect(winForColor({ cp: 120, mate: null }, "b")).toBeCloseTo(100 - winPercent(120), 10);
  });
  it("formata avaliação", () => {
    expect(formatEval({ cp: 130, mate: null })).toBe("+1.3");
    expect(formatEval({ cp: -45, mate: null })).toBe("-0.5");
    expect(formatEval({ cp: 0, mate: null })).toBe("0.0");
    expect(formatEval({ cp: null, mate: 3 })).toBe("M3");
    expect(formatEval({ cp: null, mate: -2 })).toBe("-M2");
    expect(formatEval({ cp: 1000, mate: 0 })).toBe("1-0");
  });
});

describe("precisão", () => {
  it("valores fixos", () => {
    expect(accuracyFromLosses([0, 0, 0])).toBeCloseTo(99.9999, 3);
    expect(accuracyFromLosses([10])).toBeCloseTo(103.1668 * Math.exp(-0.4354) - 3.1669, 6);
    expect(accuracyFromLosses([5, 15])).toBeCloseTo(accuracyFromLosses([10]), 10);
    expect(accuracyFromLosses([100, 100])).toBe(0);
    expect(accuracyFromLosses([])).toBe(100);
  });
  it("fica entre 0 e 100", () => {
    for (const l of [0, 1, 7, 33, 80, 200]) {
      const a = accuracyFromLosses([l]);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(100);
    }
  });
});

describe("classificação", () => {
  const base: ClassifyInput = {
    played: "e2e4",
    best: "d2d4",
    winBefore: 55,
    winAfter: 55,
    isBook: false,
    sacrifice: false,
    winBestAlternative: null,
    opportunity: false,
    legalCount: 20,
    obviousRecapture: false,
  };
  it("pela perda de win%", () => {
    expect(classifyByLoss(0)).toBe("excellent");
    expect(classifyByLoss(1.99)).toBe("excellent");
    expect(classifyByLoss(2)).toBe("good");
    expect(classifyByLoss(5)).toBe("inaccuracy");
    expect(classifyByLoss(10)).toBe("mistake");
    expect(classifyByLoss(19.9)).toBe("mistake");
    expect(classifyByLoss(20)).toBe("blunder");
    expect(classifyMove({ ...base, winAfter: 52 })).toBe("good");
    expect(classifyMove({ ...base, winAfter: 20 })).toBe("blunder");
  });
  it("melhor = lance do engine", () => {
    expect(classifyMove({ ...base, played: "d2d4", winAfter: 54 })).toBe("best");
  });
  it("livro tem prioridade", () => {
    expect(classifyMove({ ...base, isBook: true, winAfter: 40 })).toBe("book");
  });
  it("brilhante: sacrifício que mantém a posição e não estava perdendo", () => {
    const sac = { ...base, played: "d2d4", sacrifice: true, winBefore: 60, winAfter: 61 };
    expect(classifyMove(sac)).toBe("brilliant");
    expect(classifyMove({ ...sac, winBefore: 20, winAfter: 21 })).toBe("best"); // estava perdendo
    expect(classifyMove({ ...sac, winBefore: 99, winAfter: 99 })).toBe("best"); // já ganho
    expect(classifyMove({ ...sac, winAfter: 54 })).toBe("best"); // perdeu demais para ser brilhante
  });
  it("ótimo: único lance bom", () => {
    const g = { ...base, played: "d2d4", winBefore: 60, winAfter: 60, winBestAlternative: 30 };
    expect(classifyMove(g)).toBe("great");
    expect(classifyMove({ ...g, winBestAlternative: 50 })).toBe("best");
    expect(classifyMove({ ...g, legalCount: 1 })).toBe("best");
    expect(classifyMove({ ...g, obviousRecapture: true })).toBe("best");
  });
  it("perdeu: não aproveitou o erro do adversário", () => {
    const m = { ...base, opportunity: true, winBefore: 80, winAfter: 65 };
    expect(classifyMove(m)).toBe("miss");
    expect(classifyMove({ ...m, winAfter: 20 })).toBe("blunder"); // passou a perder
    expect(classifyMove({ ...m, opportunity: false })).toBe("mistake");
  });
});

describe("sacrifício", () => {
  it("bispo entregue em casa atacada por peão", () => {
    // Bxh7+ clássico: bispo em d3, peão g8? rei em g8 com peão h7; bispo captura h7 e é capturado pelo rei
    const fen = "rnbq1rk1/ppp2ppp/4pn2/3p4/1b1P4/2NBPN2/PPP2PPP/R1BQK2R w KQ - 0 6";
    expect(isSacrifice(fen, { from: "d3", to: "h7" })).toBe(true);
  });
  it("captura de peça de valor igual não é sacrifício", () => {
    const fen = "rnbqkbnr/ppp2ppp/8/3pp3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3";
    expect(isSacrifice(fen, { from: "f3", to: "e5" })).toBe(false); // peão protegido? Nxe5 ganha peão e não fica pendurado
  });
  it("lance de peão nunca é sacrifício", () => {
    expect(isSacrifice(new Game().fen(), { from: "e2", to: "e4" })).toBe(false);
  });
});

describe("UCI", () => {
  it("parse de info", () => {
    const i = parseInfo("info depth 16 seldepth 22 multipv 1 score cp 34 nodes 1000 nps 1 pv e2e4 e7e5 g1f3")!;
    expect(i.depth).toBe(16);
    expect(i.multipv).toBe(1);
    expect(i.score).toEqual({ type: "cp", value: 34 });
    expect(i.pv).toEqual(["e2e4", "e7e5", "g1f3"]);
    expect(parseInfo("info depth 5 score mate -3 pv a1a2")!.score).toEqual({ type: "mate", value: -3 });
    expect(parseInfo("info depth 5 score cp 10 lowerbound")!.bound).toBe("lower");
    expect(parseInfo("info string NNUE loaded")!.score).toBeUndefined();
    expect(parseInfo("bestmove e2e4")).toBeNull();
  });
  it("parse de bestmove", () => {
    expect(parseBestMove("bestmove e2e4 ponder e7e5")).toEqual({ best: "e2e4", ponder: "e7e5" });
    expect(parseBestMove("bestmove (none)")).toEqual({ best: null, ponder: null });
    expect(parseBestMove("info depth 1")).toBeNull();
  });
  it("pontuação convertida para o ponto de vista das brancas", () => {
    expect(scoreToWhite({ type: "cp", value: 50 }, "w")).toEqual({ cp: 50, mate: null });
    expect(scoreToWhite({ type: "cp", value: 50 }, "b")).toEqual({ cp: -50, mate: null });
    expect(scoreToWhite({ type: "mate", value: 2 }, "b")).toEqual({ cp: null, mate: -2 });
  });
});

describe("buildReview (sem engine)", () => {
  const evalAt = (cp: number, best: string | null): PositionAnalysis => ({ cp, mate: null, best, bestSan: null, pv: [], depth: 12 });
  it("monta classificação, precisão, contagens e abertura", () => {
    const g = new Game();
    for (const san of ["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"]) g.move(san);
    const moves = g.history();
    const positions = [
      evalAt(30, "e2e4"),
      evalAt(30, "e7e5"),
      evalAt(30, "g1f3"),
      evalAt(-20, "b8c6"),
      evalAt(-10, "f1c4"),
      evalAt(20, "g7g6"),
      evalAt(null as unknown as number, "d1f7"),
      terminalAnalysis(g.fen())!,
    ];
    positions[6] = { cp: null, mate: 1, best: "h5f7", bestSan: "Qxf7#", pv: [], depth: 12 };
    const book = parseOpenings({
      book: [positionKey(moves[0].after), positionKey(moves[1].after)],
      named: { [positionKey(moves[1].after)]: ["C20", "King's Pawn Game"] },
    });
    const r = buildReview({ key: gameKey(g.startFen(), moves), depth: 12, startFen: g.startFen(), moves, positions, book });
    const cls = r.moves.map((m) => m.classification);
    expect(cls[0]).toBe("book");
    expect(cls[1]).toBe("book");
    expect(r.bookPlies).toBe(2);
    expect(cls[5]).toBe("blunder"); // Nf6?? permite mate
    expect(cls[6]).toBe("best"); // Qxf7#
    expect(r.opening).toEqual({ eco: "C20", name: "King's Pawn Game" });
    expect(r.counts.b.blunder).toBe(1);
    expect(r.accuracy.w).toBeGreaterThan(r.accuracy.b);
    expect(r.positions).toHaveLength(8);
  });
});

describe("rating estimado", () => {
  it("cresce com a precisão e usa a tabela", async () => {
    const { estimateRating } = await import("../classify");
    expect(estimateRating(80, 20)).toBe(1500);
    expect(estimateRating(90, 20)).toBe(2150);
    expect(estimateRating(100, 20)).toBe(3200);
    expect(estimateRating(0, 20)).toBe(100);
    expect(estimateRating(77.5, 20)).toBe(1400); // entre 75 (1250) e 80 (1500), arredondado de 50 em 50
    const values = [30, 50, 65, 72, 84, 91, 97].map((a) => estimateRating(a, 20)!);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
  });
  it("sem estimativa com poucos lances fora da teoria", async () => {
    const { estimateRating } = await import("../classify");
    expect(estimateRating(95, 4)).toBeNull();
  });
});
