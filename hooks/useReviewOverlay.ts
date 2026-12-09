"use client";

import { useEffect } from "react";
import type { Arrow } from "@/components/Arrows";
import type { Classification } from "@/lib/analysis";
import { useGame } from "@/store/game";
import { useReview } from "@/store/review";
import { useSettings } from "@/store/settings";

const ARROW_COLOR = "#15781B";

/** Camadas da Revisão da Partida sobre o tabuleiro (selo, seta do melhor lance, barra, "Tentar de novo"). */
export function useReviewOverlay(mounted: boolean) {
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const reviewOpen = useReview((s) => s.open);
  const reviewStatus = useReview((s) => s.status);
  const review = useReview((s) => s.review);
  const showBest = useReview((s) => s.showBest);
  const retry = useReview((s) => s.retry);
  const analysisLevel = useSettings((s) => s.analysisLevel);
  const { openPanel, start, retryMove, syncWithGame } = useReview.getState();

  // A análise salva só vale para a mesma partida.
  useEffect(() => {
    if (mounted) syncWithGame();
  }, [history, mounted, syncWithGame]);

  // Navegar para outro lance encerra o "Tentar de novo".
  useEffect(() => {
    if (retry && viewPly !== retry.ply - 1) useReview.setState({ retry: null });
  }, [viewPly, retry]);

  const openReview = () => {
    useGame.getState().closeGameOver();
    openPanel();
    const s = useReview.getState();
    if (s.status !== "done" && s.status !== "running") void start(analysisLevel);
  };

  const reviewReady = reviewOpen && reviewStatus === "done" && review !== null;
  const currentReview = reviewReady && viewPly > 0 ? review.moves[viewPly - 1] : null;
  let badge: { square: string; cls: Classification } | null = null;
  let extraArrows: Arrow[] = [];
  const uciArrow = (uci: string | null): Arrow[] => (uci ? [{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: ARROW_COLOR }] : []);
  if (reviewReady && retry) {
    const a = retry.attempt;
    if (a?.status === "done" && a.classification) {
      badge = { square: a.move.to, cls: a.classification };
      if (showBest || !["best", "great", "brilliant"].includes(a.classification)) extraArrows = uciArrow(review.moves[retry.ply - 1]?.bestUci ?? null);
    }
  } else if (currentReview) {
    badge = { square: currentReview.uci.slice(2, 4), cls: currentReview.classification };
    const bad = ["inaccuracy", "mistake", "miss", "blunder"].includes(currentReview.classification);
    if ((showBest || bad) && currentReview.bestUci !== currentReview.uci) extraArrows = uciArrow(currentReview.bestUci);
  }
  const evaluation = reviewReady ? review.positions[retry ? retry.ply - 1 : viewPly] ?? null : null;
  const sandbox =
    reviewReady && retry
      ? { game: retry.game, rev: retry.rev, lastMove: retry.attempt?.move ?? null, locked: !!retry.attempt, onMove: retryMove }
      : null;

  return { reviewOpen, reviewReady, openReview, badge, extraArrows, evaluation, sandbox };
}
