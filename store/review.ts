"use client";

import { create } from "zustand";
import { Game, Move, MoveInput } from "@/lib/chess";
import {
  ANALYSIS_DEPTH,
  AnalysisLevel,
  Classification,
  GameReview,
  UciEngine,
  analyseGame,
  analysePosition,
  classifyMove,
  gameKey,
  isSacrifice,
  loadOpenings,
  moveUci,
  winForColor,
} from "@/lib/analysis";
import { useGame } from "./game";

const STORAGE_KEY = "xadrez:review";

export interface RetryState {
  /** Meio-lance que está sendo refeito (1 = primeiro lance). */
  ply: number;
  game: Game;
  rev: number;
  attempt: null | {
    move: Move;
    status: "evaluating" | "done" | "error";
    classification?: Classification;
  };
}

interface ReviewStore {
  open: boolean;
  status: "idle" | "running" | "done" | "error";
  progress: number;
  error: string | null;
  review: GameReview | null;
  showBest: boolean;
  retry: RetryState | null;

  openPanel: () => void;
  closePanel: () => void;
  start: (level: AnalysisLevel) => Promise<void>;
  cancel: () => void;
  /** Restaura a análise salva se ela for da partida atual; descarta se a partida mudou. */
  syncWithGame: () => void;
  toggleBest: () => void;
  startRetry: (ply: number) => void;
  retryMove: (input: MoveInput) => void;
  resetRetry: () => void;
  exitRetry: () => void;
}

let engine: UciEngine | null = null;
let controller: AbortController | null = null;

function getEngine(): UciEngine {
  engine ??= new UciEngine();
  return engine;
}

function currentKey(): string {
  const { game, history } = useGame.getState();
  return gameKey(game.startFen(), history);
}

function saveReview(review: GameReview) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(review));
  } catch {
    // sem espaço: a análise só não fica salva
  }
}

function loadReview(): GameReview | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as GameReview) : null;
  } catch {
    return null;
  }
}

export const useReview = create<ReviewStore>()((set, get) => ({
  open: false,
  status: "idle",
  progress: 0,
  error: null,
  review: null,
  showBest: false,
  retry: null,

  openPanel: () => {
    get().syncWithGame();
    set({ open: true });
  },

  closePanel: () => set({ open: false, retry: null, showBest: false }),

  start: async (level) => {
    if (get().status === "running") return;
    const { game, history, outcome } = useGame.getState();
    if (!history.length) {
      set({ status: "error", error: "A partida não tem lances para revisar." });
      return;
    }
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    set({ status: "running", progress: 0, error: null, review: null, retry: null, open: true });
    try {
      const book = await loadOpenings().catch(() => null);
      const finalDraw = outcome?.reason === "repetition" || outcome?.reason === "fifty";
      const review = await analyseGame({
        engine: getEngine(),
        startFen: game.startFen(),
        moves: history,
        depth: ANALYSIS_DEPTH[level],
        book,
        finalDraw,
        signal,
        onProgress: (p) => set({ progress: p }),
      });
      if (signal.aborted) return;
      saveReview(review);
      set({ status: "done", review, progress: 1 });
    } catch (e) {
      if (signal.aborted || (e instanceof Error && e.name === "AbortError")) {
        set({ status: "idle", progress: 0 });
        return;
      }
      set({ status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  },

  cancel: () => {
    controller?.abort();
    controller = null;
    set({ status: "idle", progress: 0 });
  },

  syncWithGame: () => {
    const key = currentKey();
    const { review, status } = get();
    if (status === "running") return;
    if (review && review.key === key) return;
    const saved = loadReview();
    if (saved && saved.key === key) set({ review: saved, status: "done", error: null });
    else set({ review: null, status: "idle", retry: null });
  },

  toggleBest: () => set((s) => ({ showBest: !s.showBest })),

  startRetry: (ply) => {
    const { history, game } = useGame.getState();
    const fen = ply <= 1 ? game.startFen() : history[ply - 2].after;
    // Mostra a posição anterior ao lance na navegação.
    useGame.getState().goTo(ply - 1);
    set({ retry: { ply, game: new Game(fen), rev: 0, attempt: null }, showBest: false });
  },

  retryMove: (input) => {
    const { retry, review } = get();
    if (!retry || retry.attempt || !review) return;
    const before = retry.game.fen();
    const move = retry.game.move(input);
    if (!move) return;
    set({ retry: { ...retry, rev: retry.rev + 1, attempt: { move, status: "evaluating" } } });

    const pos = review.positions[retry.ply - 1];
    const winBefore = winForColor(pos, move.color);
    analysePosition(getEngine(), move.after, Math.min(review.depth, 14))
      .then((after) => {
        const current = get().retry;
        if (!current || current.attempt?.move !== move) return;
        const winAfter = winForColor(after, move.color);
        const loss = Math.max(0, winBefore - winAfter);
        const classification = classifyMove({
          played: moveUci(move),
          best: pos.best,
          winBefore,
          winAfter,
          isBook: false,
          sacrifice: loss <= 2 && isSacrifice(before, move),
          winBestAlternative: null,
          opportunity: false,
          legalCount: 2,
          obviousRecapture: false,
        });
        set({ retry: { ...current, attempt: { move, status: "done", classification } } });
      })
      .catch(() => {
        const current = get().retry;
        if (current?.attempt?.move === move) set({ retry: { ...current, attempt: { move, status: "error" } } });
      });
  },

  resetRetry: () => {
    const { retry } = get();
    if (!retry) return;
    const { history, game } = useGame.getState();
    const fen = retry.ply <= 1 ? game.startFen() : history[retry.ply - 2].after;
    set({ retry: { ply: retry.ply, game: new Game(fen), rev: retry.rev + 1, attempt: null } });
  },

  exitRetry: () => {
    const { retry } = get();
    set({ retry: null });
    if (retry) useGame.getState().goTo(retry.ply);
  },
}));
