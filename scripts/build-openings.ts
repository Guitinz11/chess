/**
 * Gera public/openings.json a partir do dataset lichess-org/chess-openings (CC0), em data/openings/*.tsv.
 *
 * Formato de saída:
 *   book:  chaves de TODAS as posições que aparecem em alguma linha de abertura (para marcar lances de livro)
 *   named: chave -> [ECO, nome] para a posição final de cada abertura nomeada
 * Chave da posição: os 3 primeiros campos da FEN (peças, lado a jogar, roque).
 *
 * Uso: npm run build:openings
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Game, parsePgn } from "../lib/chess";
import { positionKey } from "../lib/analysis/openings";

const dir = join(process.cwd(), "data", "openings");
const book = new Set<string>();
const named: Record<string, [string, string]> = {};
let lines = 0;

for (const file of readdirSync(dir).filter((f) => f.endsWith(".tsv")).sort()) {
  const rows = readFileSync(join(dir, file), "utf8").split(/\r?\n/).slice(1).filter(Boolean);
  for (const row of rows) {
    const [eco, name, pgn] = row.split("\t");
    const { game } = parsePgn(pgn);
    const replay = new Game();
    for (const m of game.history()) {
      replay.move({ from: m.from, to: m.to, promotion: m.promotion });
      book.add(positionKey(replay.fen()));
    }
    const key = positionKey(replay.fen());
    // Mantém o primeiro nome encontrado (o dataset já vem ordenado por ECO).
    if (!named[key]) named[key] = [eco, name];
    lines++;
  }
}

const out = { source: "lichess-org/chess-openings (CC0)", book: [...book].sort(), named };
writeFileSync(join(process.cwd(), "public", "openings.json"), JSON.stringify(out));
console.log(`${lines} aberturas, ${book.size} posições de livro, ${Object.keys(named).length} nomes`);
