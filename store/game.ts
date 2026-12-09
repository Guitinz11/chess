"use client";

import { create } from "zustand";
import { Color, DEFAULT_FEN, Game, GameResult, Move, MoveInput, parsePgn } from "@/lib/chess";
import { RoomState, TimeControl, timeControlTag } from "@/shared/protocol";
import { hasMatingMaterial } from "@/shared/clock";

export type EndReason =
  | "checkmate"
  | "stalemate"
  | "insufficient"
  | "fifty"
  | "repetition"
  | "resign"
  | "agreement"
  | "timeout"
  | "timeout-insufficient"
  | "abandon"
  | "abandon-draw"
  | "aborted";

/** Relógio do modo local. Tempos em ms no instante `since` (Date.now). */
export interface LocalClock {
  tc: TimeControl;
  w: number;
  b: number;
  running: Color | null;
  since: number;
}

const other = (c: Color): Color => (c === "w" ? "b" : "w");

/** Tempo restante (ms) de uma cor no relógio local. */
export function clockLeft(c: LocalClock, color: Color, now = Date.now()): number {
  return c[color] - (c.running === color ? now - c.since : 0);
}

function newClock(tc: TimeControl | null): LocalClock | null {
  return tc ? { tc, w: tc.initial * 1000, b: tc.initial * 1000, running: null, since: Date.now() } : null;
}

/** Depois de um lance: desconta o tempo de quem jogou, soma o incremento e liga o relógio do outro. */
function clockAfterMove(c: LocalClock, mover: Color): LocalClock {
  const now = Date.now();
  const next = { ...c, since: now, running: other(mover) };
  if (c.running === mover) next[mover] = clockLeft(c, mover, now) + c.tc.increment * 1000;
  return next;
}

/** Para o relógio, guardando o tempo restante. */
function stopClock(c: LocalClock | null): LocalClock | null {
  if (!c || !c.running) return c;
  const now = Date.now();
  return { ...c, [c.running]: Math.max(0, clockLeft(c, c.running, now)), running: null, since: now };
}

export interface Outcome {
  result: GameResult;
  reason: EndReason;
  winner: Color | null;
}

export interface GameMeta {
  event: string;
  site: string;
  date: string;
  round: string;
  /** Tag PGN TimeControl (ex.: "300+0"), só no modo online com relógio. */
  timeControl?: string;
}

/** Última ação, usada para animação e som. */
export type LastAction =
  | { type: "move"; viaDrag: boolean; id: number }
  | { type: "end"; id: number }
  | { type: "other"; id: number };

interface GameStore {
  game: Game;
  rev: number;
  history: Move[];
  /** Quantos meio-lances estão sendo mostrados. history.length = posição atual (ao vivo). */
  viewPly: number;
  names: Record<Color, string>;
  meta: GameMeta;
  /** Resultado por desistência ou acordo (o motor não sabe disso). */
  manualOutcome: Outcome | null;
  outcome: Outcome | null;
  showGameOver: boolean;
  drawOffer: Color | null;
  lastAction: LastAction;

  /** "local" = hotseat; "online" = espelho do estado do servidor. */
  mode: "local" | "online";
  /** Minha cor na sala online (null = espectador). */
  onlineColor: Color | null;
  /** A partida online está em andamento e eu sou jogador. */
  onlineCanMove: boolean;
  /** Envia o lance ao servidor (modo online). */
  onlineSend: ((m: MoveInput) => void) | null;
  /** Lances otimistas ainda não confirmados pelo servidor. */
  pendingOnline: number;
  /** Relógio do modo local (null = sem relógio). */
  clock: LocalClock | null;
  /** Fila de pré-lances do modo online, feitos antes da sua vez (executados em ordem). */
  premoves: MoveInput[];
  addPremove: (p: MoveInput) => void;
  clearPremoves: () => void;
  /** Encerra a partida local se o relógio de quem está na vez zerou. */
  checkLocalFlag: () => void;

  /** Aplica o estado do servidor. force = descarta lances otimistas (lance recusado). */
  syncOnline: (state: RoomState, opts?: { force?: boolean }) => void;
  setOnlineSender: (fn: ((m: MoveInput) => void) | null) => void;

  makeMove: (input: MoveInput, viaDrag?: boolean) => Move | null;
  undo: () => void;
  newGame: (fen?: string, tc?: TimeControl | null) => void;
  loadPgn: (text: string) => void;
  loadFen: (fen: string) => void;
  resign: (color: Color) => void;
  offerDraw: (by: Color) => void;
  respondDraw: (accept: boolean) => void;
  setName: (color: Color, name: string) => void;
  goTo: (ply: number) => void;
  closeGameOver: () => void;
  exportPgn: () => string;
  hydrate: () => void;
}

const STORAGE_KEY = "xadrez:game";

export function todayPgnDate(): string {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

const freshMeta = (): GameMeta => ({ event: "Casual Game", site: "Local", date: todayPgnDate(), round: "-" });

function engineOutcome(g: Game): Outcome | null {
  if (g.isCheckmate()) {
    const winner: Color = g.turn() === "w" ? "b" : "w";
    return { result: winner === "w" ? "1-0" : "0-1", reason: "checkmate", winner };
  }
  const draw = g.drawReason();
  if (draw) return { result: "1/2-1/2", reason: draw, winner: null };
  return null;
}

const MAX_PREMOVES = 10;

let actionId = 0;
const nextId = () => ++actionId;

interface Saved {
  startFen: string;
  moves: MoveInput[];
  names: Record<Color, string>;
  meta: GameMeta;
  manualOutcome: Outcome | null;
  clock?: LocalClock | null;
}

function save(s: GameStore) {
  if (typeof window === "undefined" || s.mode === "online") return;
  const data: Saved = {
    startFen: s.game.startFen(),
    moves: s.history.map((m) => ({ from: m.from, to: m.to, promotion: m.promotion })),
    names: s.names,
    meta: s.meta,
    manualOutcome: s.manualOutcome,
    clock: s.clock,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // armazenamento cheio ou bloqueado: ignora
  }
}

export const useGame = create<GameStore>()((set, get) => {
  /** Recalcula o estado derivado depois de alterar o objeto Game. */
  const sync = (game: Game, extra: Partial<GameStore> = {}) => {
    const history = game.history();
    const manualOutcome = extra.manualOutcome !== undefined ? extra.manualOutcome : get().manualOutcome;
    const outcome = manualOutcome ?? engineOutcome(game);
    const clock = extra.clock !== undefined ? extra.clock : get().clock;
    set({
      game,
      rev: get().rev + 1,
      history,
      viewPly: history.length,
      outcome,
      drawOffer: null,
      ...extra,
      // Fim de partida para o relógio.
      clock: outcome ? stopClock(clock) : clock,
    });
    save(get());
  };

  const initial = new Game();
  return {
    game: initial,
    rev: 0,
    history: [],
    viewPly: 0,
    names: { w: "Player1", b: "Player2" },
    meta: freshMeta(),
    manualOutcome: null,
    outcome: null,
    showGameOver: false,
    drawOffer: null,
    lastAction: { type: "other", id: 0 },
    mode: "local",
    onlineColor: null,
    onlineCanMove: false,
    onlineSend: null,
    pendingOnline: 0,
    clock: null,
    premoves: [],

    addPremove: (p) => set((s) => (s.premoves.length >= MAX_PREMOVES ? s : { premoves: [...s.premoves, p] })),
    clearPremoves: () => set({ premoves: [] }),

    checkLocalFlag: () => {
      const s = get();
      const c = s.clock;
      if (s.mode !== "local" || s.outcome || !c?.running || clockLeft(c, c.running) > 0) return;
      const winner = other(c.running);
      // Quem tem tempo mas não tem material para dar mate não vence: empate.
      const manualOutcome: Outcome = hasMatingMaterial(s.game, winner)
        ? { result: winner === "w" ? "1-0" : "0-1", reason: "timeout", winner }
        : { result: "1/2-1/2", reason: "timeout-insufficient", winner: null };
      sync(s.game, {
        manualOutcome,
        clock: { ...c, [c.running]: 0, running: null, since: Date.now() },
        showGameOver: true,
        lastAction: { type: "end", id: nextId() },
      });
    },

    setOnlineSender: (fn) => set({ onlineSend: fn }),

    syncOnline: (st, opts = {}) => {
      const s = get();
      const server = st.moves;
      const local = s.mode === "online" && s.game.startFen() === st.startFen ? s.history : null;
      const same = (a: { from: string; to: string; promotion?: string }, b: { from: string; to: string; promotion?: string }) =>
        a.from === b.from && a.to === b.to && (a.promotion ?? null) === (b.promotion ?? null);
      let game = s.game;
      let appended = 0;
      let rebuilt = !local || !!opts.force;
      if (local && !rebuilt) {
        const n = Math.min(local.length, server.length);
        for (let i = 0; i < n; i++) if (!same(local[i], server[i])) rebuilt = true;
        // Lances otimistas ainda não confirmados: mantém enquanto o servidor não responder.
        if (local.length > server.length && s.pendingOnline === 0) rebuilt = true;
      }
      if (!rebuilt) {
        for (const m of server.slice(local!.length)) {
          if (!game.move(m)) {
            rebuilt = true;
            break;
          }
          appended++;
        }
      }
      if (rebuilt) {
        game = new Game(st.startFen);
        for (const m of server) game.move(m);
        appended = 0;
      }
      const history = game.history();
      const manualOutcome: Outcome | null = st.result
        ? { result: st.result.result, reason: st.result.reason, winner: st.result.winner }
        : null;
      const outcome = manualOutcome ?? (st.status === "playing" ? null : engineOutcome(game));
      const becameOver = !!outcome && !s.outcome;
      const wasLive = s.viewPly === s.history.length;
      set({
        mode: "online",
        game,
        rev: s.rev + 1,
        history,
        viewPly: wasLive || rebuilt ? history.length : Math.min(s.viewPly, history.length),
        names: { w: st.players.w?.name ?? "Aguardando…", b: st.players.b?.name ?? "Aguardando…" },
        meta: {
          event: "Casual Game",
          site: "Online",
          date: st.date,
          round: String(st.gameNumber),
          timeControl: st.timeControl ? timeControlTag(st.timeControl) : undefined,
        },
        manualOutcome,
        outcome,
        onlineColor: st.you.color,
        onlineCanMove: st.status === "playing" && st.you.role === "player",
        pendingOnline: history.length <= server.length ? 0 : s.pendingOnline,
        clock: null,
        premoves: outcome || rebuilt ? [] : s.premoves,
        drawOffer: null,
        showGameOver: becameOver ? true : s.showGameOver && !!outcome,
        lastAction: appended > 0
          ? { type: "move", viaDrag: false, id: nextId() }
          : becameOver
            ? { type: "end", id: nextId() }
            : rebuilt
              ? { type: "other", id: nextId() }
              : s.lastAction,
      });
      // Pré-lance: chegou a sua vez, tenta jogar (se ficou ilegal, é descartado).
      const [pm, ...rest] = get().premoves;
      if (pm && !outcome && st.status === "playing" && st.you.color === game.turn() && get().viewPly === history.length) {
        set({ premoves: rest });
        // Ficou ilegal: descarta a fila inteira (os seguintes dependiam deste).
        if (!get().makeMove(pm)) set({ premoves: [] });
      }
    },

    makeMove: (input, viaDrag = false) => {
      const s = get();
      if (s.outcome || s.viewPly !== s.history.length) return null;
      if (s.mode === "online") {
        // Só o jogador da vez, com a partida em andamento. O servidor confirma ou recusa.
        if (!s.onlineCanMove || s.onlineColor !== s.game.turn() || !s.onlineSend) return null;
        const move = s.game.move(input);
        if (!move) return null;
        set({
          rev: s.rev + 1,
          history: s.game.history(),
          viewPly: s.game.history().length,
          pendingOnline: s.pendingOnline + 1,
          lastAction: { type: "move", viaDrag, id: nextId() },
        });
        s.onlineSend({ from: move.from, to: move.to, promotion: move.promotion });
        return move;
      }
      const move = s.game.move(input);
      if (!move) return null;
      const outcome = engineOutcome(s.game);
      sync(s.game, {
        showGameOver: !!outcome,
        clock: s.clock ? clockAfterMove(s.clock, move.color) : null,
        lastAction: { type: "move", viaDrag, id: nextId() },
      });
      return move;
    },

    undo: () => {
      if (get().mode === "online") return;
      const s = get();
      if (!s.history.length) return;
      // Desfazer também reabre partidas encerradas pelo motor; desistência/acordo é desfeita junto.
      s.game.undo();
      // Relógio: o tempo gasto não volta; passa a correr para quem está na vez (parado se voltou ao início).
      const c = stopClock(s.clock);
      const clock = c ? { ...c, running: s.game.history().length ? s.game.turn() : null, since: Date.now() } : null;
      sync(s.game, { manualOutcome: null, showGameOver: false, clock, lastAction: { type: "other", id: nextId() } });
    },

    newGame: (fen = DEFAULT_FEN, tc = null) => {
      const game = new Game(fen);
      set({ mode: "local", onlineColor: null, onlineCanMove: false, pendingOnline: 0, premoves: [] });
      sync(game, {
        clock: newClock(tc),
        manualOutcome: null,
        showGameOver: false,
        meta: freshMeta(),
        lastAction: { type: "other", id: nextId() },
      });
    },

    loadPgn: (text) => {
      if (get().mode === "online") return;
      const { headers, game } = parsePgn(text); // lança erro se inválido
      const names = { w: headers.White || "Player1", b: headers.Black || "Player2" };
      const meta: GameMeta = {
        event: headers.Event || "Casual Game",
        site: headers.Site || "Local",
        date: headers.Date || todayPgnDate(),
        round: headers.Round || "-",
      };
      // Resultado declarado no PGN (ex.: desistência) quando o motor não encerra a partida.
      let manualOutcome: Outcome | null = null;
      const r = headers.Result as GameResult | undefined;
      if (!engineOutcome(game) && r && r !== "*") {
        manualOutcome =
          r === "1/2-1/2"
            ? { result: r, reason: "agreement", winner: null }
            : { result: r, reason: "resign", winner: r === "1-0" ? "w" : "b" };
      }
      sync(game, { names, meta, manualOutcome, clock: null, showGameOver: false, lastAction: { type: "other", id: nextId() } });
    },

    loadFen: (fen) => {
      if (get().mode === "online") return;
      const game = new Game(fen); // lança erro se inválida
      sync(game, { manualOutcome: null, clock: null, showGameOver: false, meta: freshMeta(), lastAction: { type: "other", id: nextId() } });
    },

    resign: (color) => {
      if (get().mode === "online") return;
      const s = get();
      if (s.outcome) return;
      const winner: Color = color === "w" ? "b" : "w";
      sync(s.game, {
        manualOutcome: { result: winner === "w" ? "1-0" : "0-1", reason: "resign", winner },
        showGameOver: true,
        lastAction: { type: "end", id: nextId() },
      });
    },

    offerDraw: (by) => {
      if (get().mode === "online") return;
      if (get().outcome) return;
      set({ drawOffer: by });
    },

    respondDraw: (accept) => {
      const s = get();
      if (!accept || s.outcome) {
        set({ drawOffer: null });
        return;
      }
      sync(s.game, {
        manualOutcome: { result: "1/2-1/2", reason: "agreement", winner: null },
        showGameOver: true,
        lastAction: { type: "end", id: nextId() },
      });
    },

    setName: (color, name) => {
      set((s) => ({ names: { ...s.names, [color]: name } }));
      save(get());
    },

    goTo: (ply) => {
      const s = get();
      const clamped = Math.max(0, Math.min(s.history.length, ply));
      if (clamped !== s.viewPly) set({ viewPly: clamped });
    },

    closeGameOver: () => set({ showGameOver: false }),

    exportPgn: () => {
      const s = get();
      return s.game.pgn({
        Event: s.meta.event,
        Site: s.meta.site,
        Date: s.meta.date,
        Round: s.meta.round,
        White: s.names.w.trim() || "Player1",
        Black: s.names.b.trim() || "Player2",
        Result: s.outcome?.result ?? "*",
        ...(s.meta.timeControl ? { TimeControl: s.meta.timeControl } : {}),
      });
    },

    hydrate: () => {
      // Voltando do modo online: começa de uma partida local limpa.
      if (get().mode === "online") {
        // Sem sync(): não pode salvar por cima da partida local guardada.
        set({
          mode: "local", onlineColor: null, onlineCanMove: false, onlineSend: null, pendingOnline: 0,
          game: new Game(), rev: get().rev + 1, history: [], viewPly: 0, outcome: null, drawOffer: null,
          names: { w: "Player1", b: "Player2" }, manualOutcome: null, meta: freshMeta(), showGameOver: false, clock: null, premoves: [],
          lastAction: { type: "other", id: nextId() },
        });
      }
      let data: Saved | null = null;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) data = JSON.parse(raw) as Saved;
      } catch {
        data = null;
      }
      if (!data) return;
      try {
        const game = new Game(data.startFen);
        for (const m of data.moves) {
          if (!game.move(m)) throw new Error("lance salvo inválido");
        }
        sync(game, {
          names: data.names ?? { w: "Player1", b: "Player2" },
          meta: data.meta ?? freshMeta(),
          manualOutcome: data.manualOutcome ?? null,
          // O relógio fica pausado enquanto a página está fechada.
          clock: data.clock ? { ...data.clock, since: Date.now() } : null,
          showGameOver: false,
          lastAction: { type: "other", id: nextId() },
        });
      } catch {
        localStorage.removeItem(STORAGE_KEY);
      }
    },
  };
});

export const REASON_TEXT: Record<EndReason, string> = {
  checkmate: "por xeque-mate",
  stalemate: "por afogamento",
  insufficient: "por material insuficiente",
  fifty: "pela regra dos 50 lances",
  repetition: "por tripla repetição",
  resign: "por desistência",
  agreement: "por acordo",
  timeout: "por tempo",
  "timeout-insufficient": "por tempo (adversário sem material para mate)",
  abandon: "por abandono",
  "abandon-draw": "(adversário ausente)",
  aborted: "(partida abortada)",
};
