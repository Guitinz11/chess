"use client";

import { REASON_TEXT, useGame } from "@/store/game";
import { Button, Modal } from "./Modal";

export function GameOverModal({
  onNewGame,
  onExport,
  onReview,
  newGameLabel = "Nova partida",
}: {
  onNewGame?: () => void;
  onExport: () => void;
  onReview: () => void;
  newGameLabel?: string;
}) {
  const outcome = useGame((s) => s.outcome);
  const names = useGame((s) => s.names);
  const close = useGame((s) => s.closeGameOver);
  if (!outcome) return null;

  const title =
    outcome.reason === "aborted"
      ? "Partida abortada"
      : outcome.winner === null
        ? "Empate"
        : `${outcome.winner === "w" ? "Brancas" : "Pretas"} venceram`;
  const winnerName = outcome.winner ? names[outcome.winner] : null;

  return (
    <Modal title="Fim de jogo" onClose={close} width="max-w-sm">
      <div className="flex flex-col items-center gap-1 text-center" data-testid="game-over">
        <div className="text-2xl font-extrabold text-white">{title}</div>
        <div className="text-sm text-[#c3c2c1]">
          {winnerName ? `${winnerName} venceu ` : ""}
          {REASON_TEXT[outcome.reason]}
        </div>
        <div className="my-3 flex items-center gap-4 text-lg font-bold">
          <span className="max-w-[8rem] truncate">{names.w}</span>
          <span className="rounded bg-[#3c3a37] px-3 py-1 font-mono">{outcome.result}</span>
          <span className="max-w-[8rem] truncate">{names.b}</span>
        </div>
        <div className="flex w-full flex-col gap-2">
          <Button variant="primary" onClick={onReview} className="w-full py-3 text-base">
            ★ Revisão da Partida
          </Button>
          {onNewGame && (
            <Button onClick={onNewGame} className="w-full">
              {newGameLabel}
            </Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={close}>Revisar partida</Button>
            <Button onClick={onExport}>Exportar PGN</Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
