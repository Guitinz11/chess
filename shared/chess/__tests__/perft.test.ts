import { describe, expect, it } from "vitest";
import { Game } from "../game";

const cases: { name: string; fen: string; nodes: number[] }[] = [
  {
    name: "posição inicial",
    fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    nodes: [20, 400, 8902, 197281],
  },
  {
    name: "Kiwipete",
    fen: "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    nodes: [48, 2039, 97862, 4085603],
  },
  {
    name: "posição 3",
    fen: "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
    nodes: [14, 191, 2812, 43238],
  },
  {
    name: "posição 4",
    fen: "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
    nodes: [6, 264, 9467, 422333],
  },
];

describe("perft", () => {
  for (const c of cases) {
    c.nodes.forEach((expected, i) => {
      const depth = i + 1;
      it(`${c.name} profundidade ${depth} = ${expected}`, () => {
        const g = new Game(c.fen);
        expect(g.perft(depth)).toBe(expected);
        // perft não pode alterar a posição
        expect(g.fen()).toBe(c.fen);
      });
    });
  }
});
