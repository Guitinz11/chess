import { describe, expect, it } from "vitest";
import { Game, parsePgn } from "../game";
import { DEFAULT_FEN } from "../types";

const sans = (g: Game, sq?: string) => g.legalMoves(sq).map((m) => m.san).sort();
const play = (g: Game, moves: string) => {
  for (const san of moves.split(/\s+/).filter(Boolean)) {
    const m = g.move(san);
    if (!m) throw new Error(`lance ilegal no teste: ${san}`);
  }
  return g;
};

describe("FEN", () => {
  it("importa e exporta a posição inicial", () => {
    expect(new Game().fen()).toBe(DEFAULT_FEN);
  });
  it("rejeita FEN inválida", () => {
    expect(() => new Game("8/8/8/8/8/8/8/8 w - - 0 1")).toThrow();
    expect(() => new Game("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP w KQkq - 0 1")).toThrow();
  });
});

describe("roque", () => {
  const clean = "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1";
  it("curto e longo permitidos na posição limpa", () => {
    const g = new Game(clean);
    expect(sans(g, "e1")).toEqual(expect.arrayContaining(["O-O", "O-O-O"]));
    const m = g.move({ from: "e1", to: "g1" })!;
    expect(m.flags.castleK).toBe(true);
    expect(g.get("f1")).toEqual({ type: "r", color: "w" });
    expect(g.get("h1")).toBeNull();
    const m2 = g.move({ from: "e8", to: "c8" })!;
    expect(m2.san).toBe("O-O-O");
    expect(g.get("d8")).toEqual({ type: "r", color: "b" });
    expect(g.get("a8")).toBeNull();
  });
  it("negado com rei em xeque", () => {
    const g = new Game("r3k2r/8/8/8/4q3/8/8/R3K2R w KQkq - 0 1");
    expect(sans(g, "e1")).not.toContain("O-O");
    expect(sans(g, "e1")).not.toContain("O-O-O");
  });
  it("negado com casa de passagem atacada", () => {
    const g = new Game("4k3/8/8/8/8/5r2/8/R3K2R w KQ - 0 1"); // f1 atacada
    expect(sans(g, "e1")).not.toContain("O-O");
    const g2 = new Game("4k3/8/8/8/8/3r4/8/R3K2R w KQ - 0 1"); // d1 atacada
    expect(sans(g2, "e1")).not.toContain("O-O-O");
  });
  it("negado com casa de destino atacada", () => {
    const g = new Game("4k3/8/8/8/8/6r1/8/R3K2R w KQ - 0 1"); // g1 atacada
    expect(sans(g, "e1")).not.toContain("O-O");
    const g2 = new Game("4k3/8/8/8/8/2r5/8/R3K2R w KQ - 0 1"); // c1 atacada
    expect(sans(g2, "e1")).not.toContain("O-O-O");
  });
  it("negado com peça entre rei e torre", () => {
    const g = new Game("4k3/8/8/8/8/8/8/RN2K1NR w KQ - 0 1");
    expect(sans(g, "e1")).not.toContain("O-O");
    expect(sans(g, "e1")).not.toContain("O-O-O");
  });
  it("negado depois de rei ou torre se moverem", () => {
    const g = new Game(clean);
    play(g, "Kf1 a6 Ke1 a5");
    expect(sans(g, "e1")).not.toContain("O-O");
    expect(g.fen().split(" ")[2]).toBe("kq");
    const g2 = new Game(clean);
    play(g2, "Rg1 a6 Rh1 a5");
    expect(sans(g2, "e1")).not.toContain("O-O");
    expect(sans(g2, "e1")).toContain("O-O-O");
  });
  it("negado depois de a torre ser capturada na casa original", () => {
    const g = new Game("r3k2r/8/8/8/8/8/6b1/R3K2R b KQkq - 0 1");
    play(g, "Bxh1");
    expect(g.fen().split(" ")[2]).toBe("Qkq");
    expect(sans(g, "e1")).not.toContain("O-O");
  });
  it("longo permitido com a casa b atacada", () => {
    const g = new Game("1r2k3/8/8/8/8/8/8/R3K3 w Q - 0 1"); // torre preta ataca b1
    expect(sans(g, "e1")).toContain("O-O-O");
  });
});

describe("en passant", () => {
  it("válido: remove o peão da casa certa", () => {
    const g = new Game("4k3/3p4/8/4P3/8/8/8/4K3 b - - 0 1");
    play(g, "d5");
    expect(g.fen().split(" ")[3]).toBe("d6");
    const m = g.move({ from: "e5", to: "d6" })!;
    expect(m.flags.enPassant).toBe(true);
    expect(m.san).toBe("exd6");
    expect(m.captured).toBe("p");
    expect(g.get("d5")).toBeNull();
    expect(g.get("d6")).toEqual({ type: "p", color: "w" });
  });
  it("expira se não for usado no lance seguinte", () => {
    const g = new Game("4k3/3p3p/8/4P3/8/8/8/4K3 b - - 0 1");
    play(g, "d5 Kd1 h6");
    expect(g.move({ from: "e5", to: "d6" })).toBeNull();
  });
  it("só registra casa após avanço de 2 casas", () => {
    const g = new Game();
    play(g, "e3");
    expect(g.fen().split(" ")[3]).toBe("-");
    play(g, "e5");
    expect(g.fen().split(" ")[3]).toBe("e6");
  });
  it("ilegal quando expõe o rei na linha (dois peões)", () => {
    // Rei branco a5, peão b5, preto joga c7-c5, torre preta h5.
    const g = new Game("4k3/2p5/8/KP5r/8/8/8/8 b - - 0 1");
    play(g, "c5");
    expect(g.move({ from: "b5", to: "c6" })).toBeNull();
  });
});

describe("promoção", () => {
  it("gera 4 opções sem captura", () => {
    const g = new Game("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    expect(sans(g, "a7")).toEqual(["a8=B", "a8=N", "a8=Q+", "a8=R+"]);
  });
  it("gera 4 opções com captura", () => {
    const g = new Game("1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    expect(sans(g, "a7").filter((s) => s.includes("x"))).toEqual(["axb8=B", "axb8=N", "axb8=Q+", "axb8=R+"]);
  });
  it("exige a peça de promoção e permite subpromoção", () => {
    const g = new Game("4k3/P7/8/8/8/8/8/4K3 w - - 0 1");
    expect(g.move({ from: "a7", to: "a8" })).toBeNull();
    const m = g.move({ from: "a7", to: "a8", promotion: "n" })!;
    expect(m.san).toBe("a8=N");
    expect(g.get("a8")).toEqual({ type: "n", color: "w" });
  });
});

describe("mates e afogamento", () => {
  it("mate do pastor", () => {
    const g = play(new Game(), "e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#");
    expect(g.isCheckmate()).toBe(true);
    expect(g.result()).toBe("1-0");
    expect(g.history().at(-1)!.san).toBe("Qxf7#");
  });
  it("mate do louco", () => {
    const g = play(new Game(), "f3 e5 g4 Qh4#");
    expect(g.isCheckmate()).toBe(true);
    expect(g.result()).toBe("0-1");
    expect(g.isGameOver()).toBe(true);
  });
  it("mate de corredor", () => {
    const g = new Game("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1");
    expect(g.move("Ra8")!.san).toBe("Ra8#");
    expect(g.isCheckmate()).toBe(true);
  });
  it("afogamento clássico", () => {
    const g = new Game("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
    expect(g.isStalemate()).toBe(true);
    expect(g.isCheckmate()).toBe(false);
    expect(g.drawReason()).toBe("stalemate");
    expect(g.result()).toBe("1/2-1/2");
  });
  it("xeque duplo: só o rei se move", () => {
    // Rei preto e8 em xeque da torre e5 e do bispo b5.
    const g = new Game("4k3/3p4/8/1B2R3/8/8/8/4K3 b - - 0 1");
    // d7 não pode interpor/capturar, porque são dois atacantes
    expect(g.inCheck()).toBe(true);
    expect(g.legalMoves().every((m) => m.piece === "k")).toBe(true);
  });
  it("peça cravada não pode sair da linha", () => {
    const g = new Game("4k3/4r3/8/8/8/8/4N3/4K3 w - - 0 1");
    expect(g.legalMoves("e2")).toHaveLength(0);
  });
  it("reis não ficam adjacentes e rei não captura peça protegida", () => {
    const g = new Game("8/8/8/3k4/8/3K4/8/8 w - - 0 1");
    expect(sans(g, "d3")).not.toContain("Kd4");
    const g2 = new Game("4k3/8/8/8/8/5p2/3pp3/4K3 w - - 0 1");
    expect(sans(g2, "e1")).not.toContain("Kxe2");
    expect(sans(g2, "e1")).toContain("Kxd2");
  });
});

describe("material insuficiente", () => {
  const cases: [string, boolean][] = [
    ["4k3/8/8/8/8/8/8/4K3 w - - 0 1", true], // R x R
    ["4k3/8/8/8/8/8/8/2B1K3 w - - 0 1", true], // R+B x R
    ["4k3/8/8/8/8/8/8/1N2K3 w - - 0 1", true], // R+C x R
    ["2b1k3/8/8/8/8/8/8/3BK3 w - - 0 1", true], // bispos mesma cor (c8 e d1 são claras)
    ["3bk3/8/8/8/8/8/8/3BK3 w - - 0 1", false], // bispos de cores diferentes
    ["4k3/8/8/8/8/8/8/1NN1K3 w - - 0 1", false], // dois cavalos
    ["4k3/8/8/8/8/8/4P3/4K3 w - - 0 1", false], // peão
  ];
  for (const [fen, expected] of cases) {
    it(`${fen} => ${expected}`, () => {
      const g = new Game(fen);
      expect(g.isInsufficientMaterial()).toBe(expected);
      if (expected) expect(g.drawReason()).toBe("insufficient");
    });
  }
});

describe("tripla repetição", () => {
  it("cavalos indo e voltando", () => {
    const g = new Game();
    play(g, "Nf3 Nf6 Ng1 Ng8");
    expect(g.isThreefoldRepetition()).toBe(false);
    play(g, "Nf3 Nf6 Ng1");
    expect(g.isThreefoldRepetition()).toBe(false);
    play(g, "Ng8");
    expect(g.isThreefoldRepetition()).toBe(true);
    expect(g.drawReason()).toBe("repetition");
    g.undo();
    expect(g.isThreefoldRepetition()).toBe(false);
  });
  it("direitos de roque diferenciam posições", () => {
    // Torres saem e voltam: peças iguais, mas sem roque.
    const g = new Game("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    play(g, "Rb1 Rb8 Ra1 Ra8 Rb1 Rb8 Ra1 Ra8");
    // A posição inicial (com roque) ocorreu 1 vez; a atual (sem roque) 2 vezes.
    expect(g.repetitionCount()).toBe(2);
    expect(g.isThreefoldRepetition()).toBe(false);
  });
});

describe("regra dos 50 lances", () => {
  it("contador zera em captura e em lance de peão", () => {
    const g = new Game("4k3/8/8/8/8/8/p3P3/R3K3 w - - 40 60");
    play(g, "Kd1");
    expect(g.halfmoveClock()).toBe(41);
    play(g, "Kd8 e4");
    expect(g.halfmoveClock()).toBe(0);
    play(g, "Ke8 Kc2");
    expect(g.halfmoveClock()).toBe(2);
    play(g, "Kd8 Rxa2");
    expect(g.halfmoveClock()).toBe(0);
  });
  it("empata ao atingir 100 meio-lances", () => {
    const g = new Game("4k3/8/8/8/8/8/8/R3K3 w - - 99 80");
    expect(g.isDraw()).toBe(false);
    play(g, "Ra2");
    expect(g.drawReason()).toBe("fifty");
  });
  it("xeque-mate prevalece sobre os 50 lances", () => {
    const g = new Game("6k1/5ppp/8/8/8/8/8/R5K1 w - - 99 80");
    play(g, "Ra8#");
    expect(g.isCheckmate()).toBe(true);
    expect(g.drawReason()).toBeNull();
    expect(g.result()).toBe("1-0");
  });
});

describe("desfazer", () => {
  const cases: [string, string, { from: string; to: string; promotion?: string }][] = [
    ["normal", DEFAULT_FEN, { from: "g1", to: "f3" }],
    ["avanço duplo", DEFAULT_FEN, { from: "e2", to: "e4" }],
    ["roque curto", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 3 10", { from: "e1", to: "g1" }],
    ["roque longo", "r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 3 10", { from: "e8", to: "c8" }],
    ["en passant", "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 5", { from: "e5", to: "d6" }],
    ["promoção", "4k3/P7/8/8/8/8/8/4K3 w - - 0 1", { from: "a7", to: "a8", promotion: "q" }],
    ["promoção com captura", "1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1", { from: "a7", to: "b8", promotion: "n" }],
    ["captura de torre (roque)", "r3k2r/8/8/8/8/8/6b1/R3K2R b KQkq - 0 1", { from: "g2", to: "h1" }],
  ];
  for (const [name, fen, mv] of cases) {
    it(`restaura a posição: ${name}`, () => {
      const g = new Game(fen);
      const before = g.fen();
      expect(g.move(mv)).not.toBeNull();
      expect(g.fen()).not.toBe(before);
      g.undo();
      expect(g.fen()).toBe(before);
      expect(g.history()).toHaveLength(0);
    });
  }
  it("undo sem lances retorna null", () => {
    expect(new Game().undo()).toBeNull();
  });
});

describe("SAN", () => {
  it("desambiguação por coluna", () => {
    const g = new Game("4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1");
    expect(sans(g)).toContain("Nbd2");
    expect(sans(g)).toContain("Nfd2");
  });
  it("desambiguação por linha", () => {
    const g = new Game("4k3/8/8/R7/8/8/8/R3K3 w - - 0 1");
    expect(sans(g)).toContain("R1a3");
    expect(sans(g)).toContain("R5a3");
  });
  it("desambiguação por coluna e linha", () => {
    const g = new Game("2k5/8/8/8/4Q2Q/8/8/K6Q w - - 0 1");
    expect(sans(g)).toContain("Qh4e1");
  });
  it("peça cravada não gera ambiguidade", () => {
    // Cavalo c3 cravado pela torre preta c8 contra o rei c1; Ne2 sem desambiguação.
    const g = new Game("2r1k3/8/8/8/8/2N5/8/2K2N2 w - - 0 1");
    expect(sans(g)).toContain("Ne3");
    expect(sans(g)).not.toContain("Nce3");
    expect(sans(g)).not.toContain("Nfe3");
  });
  it("roque com letra O e en passant sem sufixo", () => {
    const g = new Game("4k3/8/8/3pP3/8/8/8/4K2R w K d6 0 5");
    expect(sans(g)).toContain("O-O");
    expect(sans(g)).toContain("exd6");
  });
  it("nunca usa + e # juntos", () => {
    const g = play(new Game(), "f3 e5 g4 Qh4#");
    for (const m of g.history()) expect(/\+#|#\+/.test(m.san)).toBe(false);
  });
});

describe("PGN", () => {
  it("formato exato com tags na ordem", () => {
    const g = play(new Game(), "e4 e5 Nf3 Nc6 Bb5 a6");
    const pgn = g.pgn({ Date: "2026.12.09", Result: "1-0" });
    expect(pgn).toBe(
      '[Event "Casual Game"]\n[Site "Local"]\n[Date "2026.12.09"]\n[Round "-"]\n' +
        '[White "Player1"]\n[Black "Player2"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0\n',
    );
  });
  it("resultado * em andamento e quebra em 80 colunas", () => {
    const g = new Game();
    play(g, "Nf3 Nf6 Ng1 Ng8 ".repeat(2) + "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7");
    const pgn = g.pgn();
    expect(pgn).toContain('[Result "*"]');
    const moves = pgn.split("\n\n")[1].trim().split("\n");
    expect(moves.length).toBeGreaterThan(1);
    for (const line of moves) expect(line.length).toBeLessThanOrEqual(80);
    expect(moves.at(-1)!.endsWith("*")).toBe(true);
    // nenhum número de lance separado do lance
    for (const line of moves) expect(/\d+\.$/.test(line)).toBe(false);
  });
  it("inclui SetUp e FEN quando a partida não começa da posição inicial", () => {
    const fen = "4k3/8/8/8/8/8/4P3/4K3 b - - 0 30";
    const g = new Game(fen);
    play(g, "Kd7 e4");
    const pgn = g.pgn();
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${fen}"]`);
    expect(pgn).toContain("30... Kd7 31. e4 *");
  });
  it("round-trip: pgn() e importação geram a mesma posição final", () => {
    const g = play(new Game(), "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 c6 Nf3 Nf6 Bc4 Bf5 O-O e6 Re1 Nbd7 a3 O-O-O");
    const parsed = parsePgn(g.pgn({ White: "Ana", Black: "Bia" }));
    expect(parsed.game.fen()).toBe(g.fen());
    expect(parsed.headers.White).toBe("Ana");
    const g2 = new Game("4k3/8/8/8/8/8/4P3/4K3 b - - 0 30");
    play(g2, "Kd7 e4 Ke6");
    expect(parsePgn(g2.pgn()).game.fen()).toBe(g2.fen());
  });
  it("importa PGN com comentários, variações e NAGs", () => {
    const text = `[Event "x"]\n\n1. e4 {abertura} e5 (1... c5 2. Nf3) 2. Nf3 $1 Nc6!? 3. Bb5 a6 *`;
    const { game } = parsePgn(text);
    expect(game.history().map((m) => m.san)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"]);
  });
  it("PGN com lance ilegal lança erro", () => {
    expect(() => parsePgn("1. e4 e5 2. Ke3")).toThrow(/Ke3/);
  });
});
