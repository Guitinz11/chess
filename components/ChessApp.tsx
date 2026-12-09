"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Color, Game } from "@/lib/chess";
import { materialInfo } from "@/lib/material";
import { useKeyboardNav } from "@/hooks/useKeyboardNav";
import { useGameSounds } from "@/hooks/useGameSounds";
import { useReviewOverlay } from "@/hooks/useReviewOverlay";
import { useGame } from "@/store/game";
import { useSettings } from "@/store/settings";
import { EvalBar } from "./EvalBar";
import { ReviewPanel } from "./ReviewPanel";
import { Board } from "./Board";
import { LocalClockView } from "./Clock";
import { TimeControlPicker } from "./TimeControlPicker";
import { GameOverModal } from "./GameOverModal";
import { ImportDialog } from "./ImportDialog";
import { Button, Modal } from "./Modal";
import { MovePanel } from "./MovePanel";
import { PlayerBar } from "./PlayerBar";
import { SettingsModal } from "./SettingsModal";

type Dialog = null | "settings" | "import" | "resign" | "newgame";

function downloadPgn(text: string, date: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `partida-${date.replace(/\./g, "-")}.pgn`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ChessApp() {
  const [mounted, setMounted] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);

  const game = useGame((s) => s.game);
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const names = useGame((s) => s.names);
  const outcome = useGame((s) => s.outcome);
  const showGameOver = useGame((s) => s.showGameOver);
  const drawOffer = useGame((s) => s.drawOffer);
  const meta = useGame((s) => s.meta);
  const clock = useGame((s) => s.clock);
  const localTimeControl = useSettings((s) => s.localTimeControl);
  const { setName, newGame, resign, offerDraw, respondDraw, exportPgn, hydrate } = useGame.getState();

  const autoRotate = useSettings((s) => s.autoRotate);
  const manualFlip = useSettings((s) => s.manualFlip);
  const pieceSet = useSettings((s) => s.pieceSet);
  const setSettings = useSettings((s) => s.set);

  useKeyboardNav();

  const { reviewOpen, reviewReady, openReview, badge, extraArrows, evaluation, sandbox } = useReviewOverlay(mounted);
  const playSound = useGameSounds();
  const lowTime = useCallback(() => playSound("lowtime"), [playSound]);

  // Carrega a partida salva só no cliente (evita divergência de hidratação).
  useEffect(() => {
    hydrate();
    setMounted(true);
  }, [hydrate]);

  // /local?revisar=1 (vindo do histórico online): abre a revisão direto.
  useEffect(() => {
    if (!mounted || !new URLSearchParams(location.search).has("revisar")) return;
    history.length && openReview();
    window.history.replaceState(null, "", "/local");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);


  const turn = game.turn();
  const base: Color = autoRotate ? turn : "w";
  const orientation: Color = manualFlip ? (base === "w" ? "b" : "w") : base;
  const top: Color = orientation === "w" ? "b" : "w";
  const bottom: Color = orientation;

  const viewFen = viewPly === 0 ? game.startFen() : history[viewPly - 1].after;
  const material = useMemo(() => materialInfo(new Game(viewFen).board(), new Game(game.startFen()).board()), [viewFen, game]);
  const adv = (c: Color) => (c === "w" ? material.diff : -material.diff);

  const startNew = () => {
    newGame(undefined, localTimeControl);
    setDialog(null);
  };

  // Relógio local: confere a queda de bandeira enquanto um relógio corre.
  useEffect(() => {
    if (!clock?.running) return;
    const id = setInterval(() => useGame.getState().checkLocalFlag(), 100);
    return () => clearInterval(id);
  }, [clock]);


  if (!mounted) {
    return <div className="flex min-h-screen items-center justify-center text-[#9e9d9b]">Carregando…</div>;
  }

  const bar = (c: Color) => (
    <PlayerBar
      color={c}
      name={names[c]}
      onNameChange={(n) => setName(c, n)}
      captured={material.captured[c]}
      advantage={adv(c)}
      active={!outcome && turn === c}
      pieceSet={pieceSet}
      clock={clock ? <LocalClockView color={c} onLow={lowTime} /> : undefined}
    />
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-[1280px] flex-col gap-4 p-2 sm:p-4 lg:flex-row lg:items-start lg:justify-center">
      <section className="board-col mx-auto flex w-full flex-col lg:mx-0">
        {bar(top)}
        <div className="flex gap-1.5">
          {reviewReady && <EvalBar evaluation={evaluation} orientation={orientation} />}
          <div className="min-w-0 flex-1">
            <Board orientation={orientation} sandbox={sandbox} extraArrows={extraArrows} badge={badge} />
          </div>
        </div>
        {bar(bottom)}
      </section>

      <aside className="panel-col flex w-full flex-col rounded-lg bg-[#262421] p-2 lg:w-[380px] lg:shrink-0">
        <Link href="/" className="mb-2 self-start rounded px-2 py-1 text-xs font-semibold text-[#9e9d9b] hover:bg-white/5 hover:text-white">
          ← Início
        </Link>
        {reviewOpen ? (
          <ReviewPanel />
        ) : (
        <MovePanel
          onOpenReview={openReview}
          onOpenSettings={() => setDialog("settings")}
          onOpenImport={() => setDialog("import")}
          onResign={() => setDialog("resign")}
          onNewGame={() => setDialog("newgame")}
          onOfferDraw={() => offerDraw(turn)}
          onFlip={() => setSettings({ manualFlip: !manualFlip })}
        />
        )}
      </aside>

      {dialog === "settings" && <SettingsModal onClose={() => setDialog(null)} />}
      {dialog === "import" && <ImportDialog onClose={() => setDialog(null)} />}

      {dialog === "resign" && (
        <Modal title="Desistir" onClose={() => setDialog(null)} width="max-w-sm">
          <p className="mb-4 text-sm text-[#c3c2c1]">Qual jogador desiste? O adversário vence a partida.</p>
          <div className="grid grid-cols-2 gap-2">
            {(["w", "b"] as Color[]).map((c) => (
              <Button
                key={c}
                onClick={() => {
                  resign(c);
                  setDialog(null);
                }}
              >
                {names[c] || (c === "w" ? "Brancas" : "Pretas")} ({c === "w" ? "brancas" : "pretas"})
              </Button>
            ))}
          </div>
        </Modal>
      )}

      {dialog === "newgame" && (
        <Modal title="Nova partida" onClose={() => setDialog(null)} width="max-w-sm">
          <div className="mb-4 flex flex-col gap-2">
            <span className="text-sm text-[#c3c2c1]">Controle de tempo</span>
            <TimeControlPicker value={localTimeControl} onChange={(tc) => setSettings({ localTimeControl: tc })} />
          </div>
          {history.length > 0 && !outcome && (
            <p className="mb-4 text-sm text-[#f0c868]">A partida em andamento será descartada.</p>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <Button variant="primary" onClick={startNew}>
              Nova partida
            </Button>
          </div>
        </Modal>
      )}

      {drawOffer && (
        <Modal title="Oferta de empate" onClose={() => respondDraw(false)} width="max-w-sm">
          <p className="mb-4 text-sm text-[#c3c2c1]">
            <b className="text-white">{names[drawOffer]}</b> oferece empate.{" "}
            <b className="text-white">{names[drawOffer === "w" ? "b" : "w"]}</b>, você aceita?
          </p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => respondDraw(false)}>Recusar</Button>
            <Button variant="primary" onClick={() => respondDraw(true)}>
              Aceitar empate
            </Button>
          </div>
        </Modal>
      )}

      {showGameOver && outcome && (
        <GameOverModal
          onNewGame={() => {
            useGame.getState().closeGameOver();
            setDialog("newgame");
          }} onExport={() => downloadPgn(exportPgn(), meta.date)} onReview={openReview} />
      )}
    </main>
  );
}
