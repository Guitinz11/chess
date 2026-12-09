/**
 * Livro de Aberturas: tipos, leitura das linhas (SAN) com o motor próprio e validação.
 * Os dados vêm de /data/livro-de-aberturas.json (100% local; a estrutura do arquivo não é alterada aqui).
 */
import raw from "@/data/livro-de-aberturas.json";
import { Game, Move } from "@/lib/chess";

export type Dificuldade = 1 | 2 | 3;

export interface Categoria {
  id: string;
  nome: string;
  descricao: string;
}

export interface Variante {
  nome: string;
  eco: string;
  lances: string;
  nota: string;
}

export interface Abertura {
  id: string;
  nome: string;
  nomeEn: string;
  eco: string;
  categoria: string;
  lances: string;
  dificuldade: Dificuldade;
  estilo: string;
  resumo: string;
  ideias: string[];
  variantes: Variante[];
}

export interface LivroDeAberturas {
  titulo: string;
  versao: string;
  idioma: string;
  observacao: string;
  categorias: Categoria[];
  aberturas: Abertura[];
}

export const LIVRO = raw as LivroDeAberturas;

export const DIFICULDADE_LABEL: Record<Dificuldade, string> = { 1: "Fácil", 2: "Média", 3: "Difícil" };

/** Rótulos dos estilos do JSON (que vem sem acentos). */
export const ESTILO_LABEL: Record<string, string> = {
  posicional: "Posicional",
  tatico: "Tático",
  solido: "Sólido",
  dinamico: "Dinâmico",
  direto: "Direto",
  hipermoderno: "Hipermoderno",
  sistema: "Sistema",
  pratico: "Prático",
  flexivel: "Flexível",
  agressivo: "Agressivo",
  surpresa: "Surpresa",
};
export const estiloLabel = (e: string) => ESTILO_LABEL[e] ?? e.charAt(0).toUpperCase() + e.slice(1);

/** Estilos presentes no livro, na ordem em que aparecem. */
export const ESTILOS = [...new Set(LIVRO.aberturas.map((a) => a.estilo))];

export function getAbertura(id: string): Abertura | undefined {
  return LIVRO.aberturas.find((a) => a.id === id);
}

/** Separa "1.e4 e5 2.Nf3 Nc6" em ["e4", "e5", "Nf3", "Nc6"] (ignora números de lance e reticências). */
export function sanTokens(lances: string): string[] {
  return lances
    .replace(/\d+\.(\.\.)?/g, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export interface ParsedLine {
  /** Lances jogados (com FEN antes e depois de cada um). */
  moves: Move[];
  /** fens[i] = posição depois de i meio-lances. */
  fens: string[];
  /** Primeiro lance ilegal, se houver (a linha para nele). */
  error: { ply: number; san: string } | null;
}

/** Joga a linha no motor, lance a lance, a partir da posição inicial. */
export function parseLine(lances: string): ParsedLine {
  const game = new Game();
  const fens = [game.fen()];
  const moves: Move[] = [];
  const tokens = sanTokens(lances);
  for (let i = 0; i < tokens.length; i++) {
    const m = game.move(tokens[i]);
    if (!m) return { moves, fens, error: { ply: i + 1, san: tokens[i] } };
    moves.push(m);
    fens.push(game.fen());
  }
  return { moves, fens, error: null };
}

/** Linha principal + variantes de uma abertura, já com o nome a mostrar. */
export function linhasDe(a: Abertura): { nome: string; eco: string; lances: string; nota: string | null }[] {
  return [{ nome: "Linha principal", eco: a.eco, lances: a.lances, nota: null }, ...a.variantes.map((v) => ({ ...v, nota: v.nota }))];
}

export interface BookError {
  abertura: string;
  linha: string;
  ply: number;
  san: string;
}

/** Valida todas as linhas do livro. Retorna a lista de lances ilegais (vazia = tudo certo). */
export function validarLivro(livro: LivroDeAberturas = LIVRO): BookError[] {
  const erros: BookError[] = [];
  for (const a of livro.aberturas) {
    for (const l of linhasDe(a)) {
      const r = parseLine(l.lances);
      if (r.error) erros.push({ abertura: a.id, linha: l.nome, ...r.error });
    }
  }
  return erros;
}

/** Texto em minúsculas e sem acentos, para a busca. */
export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

/** Busca por nome (pt ou en), ECO ou nome de variante. */
export function combinaBusca(a: Abertura, termo: string): boolean {
  const t = normalizar(termo.trim());
  if (!t) return true;
  const campos = [a.nome, a.nomeEn, a.eco, ...a.variantes.map((v) => `${v.nome} ${v.eco}`)];
  return campos.some((c) => normalizar(c).includes(t));
}
