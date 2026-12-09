import { describe, expect, it } from "vitest";
import {
  combinaBusca,
  getAbertura,
  linhasDe,
  LIVRO,
  parseLine,
  sanTokens,
  validarLivro,
} from "../openingBook";

describe("Livro de Aberturas", () => {
  it("todas as linhas (principal e variantes) são legais no motor", () => {
    expect(validarLivro()).toEqual([]);
  });

  // Um teste por abertura, para o erro apontar exatamente onde está.
  for (const a of LIVRO.aberturas) {
    it(`${a.id}: linhas válidas e variantes começam pela linha principal`, () => {
      const main = parseLine(a.lances);
      expect(main.error).toBeNull();
      for (const l of linhasDe(a)) {
        const r = parseLine(l.lances);
        expect(r.error, `${a.id} / ${l.nome}`).toBeNull();
        expect(r.moves.length).toBe(sanTokens(l.lances).length);
      }
    });
  }

  it("ids únicos e categorias existentes", () => {
    const ids = LIVRO.aberturas.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    const cats = new Set(LIVRO.categorias.map((c) => c.id));
    for (const a of LIVRO.aberturas) expect(cats.has(a.categoria), a.id).toBe(true);
    for (const a of LIVRO.aberturas) expect([1, 2, 3]).toContain(a.dificuldade);
  });

  it("lê números de lance e acusa lance ilegal", () => {
    expect(sanTokens("1.e4 e5 2.Nf3 Nc6 3.Bb5")).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5"]);
    expect(sanTokens("1...e5 2.Nf3")).toEqual(["e5", "Nf3"]);
    const r = parseLine("1.e4 e5 2.Ke3");
    expect(r.error).toEqual({ ply: 3, san: "Ke3" });
    expect(r.fens).toHaveLength(3);
  });

  it("busca por nome, nome em inglês, ECO e variante (sem acentos)", () => {
    const sic = getAbertura("siciliana")!;
    expect(combinaBusca(sic, "najdorf")).toBe(true);
    expect(combinaBusca(sic, "B90")).toBe(true);
    expect(combinaBusca(sic, "sicilian")).toBe(true);
    expect(combinaBusca(getAbertura("india-do-rei")!, "indiana do rei")).toBe(true);
    expect(combinaBusca(getAbertura("italiana")!, "caro")).toBe(false);
  });
});
