/** Regras de relógio compartilhadas entre o modo local e o servidor online. */
import type { Color, Game } from "./chess";

/** Tem material para dar mate? Peão, torre, dama ou duas peças menores. Usado quando o adversário estoura o tempo. */
export function hasMatingMaterial(game: Game, color: Color): boolean {
  let minors = 0;
  for (const row of game.board()) {
    for (const p of row) {
      if (!p || p.color !== color || p.type === "k") continue;
      if (p.type === "p" || p.type === "r" || p.type === "q") return true;
      minors++;
    }
  }
  return minors >= 2;
}
