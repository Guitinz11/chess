/** Histórico das partidas online deste navegador (localStorage). Nada é enviado ao servidor. */
import type { Color, GameResult } from "@/lib/chess";

export interface SavedOnlineGame {
  /** Código da sala + número da partida (revanches são partidas novas). */
  id: string;
  date: string;
  white: string;
  black: string;
  result: GameResult;
  /** Texto do motivo, ex.: "por xeque-mate". */
  reason: string;
  myColor: Color;
  timeControl: string | null;
  moves: number;
  pgn: string;
  savedAt: number;
}

const KEY = "xadrez:online:history";
const MAX = 50;

export function loadHistory(): SavedOnlineGame[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(list: SavedOnlineGame[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    // armazenamento cheio ou bloqueado
  }
}

/** Salva (ou atualiza) uma partida; a mais recente fica no topo. */
export function saveOnlineGame(g: SavedOnlineGame) {
  write([g, ...loadHistory().filter((x) => x.id !== g.id)]);
}

export function removeOnlineGame(id: string) {
  write(loadHistory().filter((x) => x.id !== id));
}

export function clearHistory() {
  write([]);
}
