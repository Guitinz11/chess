"use client";

import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Game } from "@/lib/chess";
import { materialInfo } from "@/lib/material";
import { REASON_TEXT, useGame } from "@/store/game";
import { useSettings } from "@/store/settings";
import { localizeSan } from "@/lib/notation";
import { openingName } from "@/lib/analysis/review";
import { loadOpenings, OpeningBook } from "@/lib/analysis/openings";
import { CapturedPieces } from "./CapturedPieces";
import { Button } from "./Modal";

interface Props {
  onOpenReview: () => void;
  onOpenSettings: () => void;
  /** Ausente = sem botão Importar (modo online). */
  onOpenImport?: () => void;
  onResign?: () => void;
  onNewGame?: () => void;
  onOfferDraw?: () => void;
  onFlip: () => void;
  /** Substitui a grade de ações do modo local (modo online). */
  actions?: ReactNode;
  /** Revisão bloqueada (partida online em andamento). */
  reviewLocked?: boolean;
}

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/x-chess-pgn" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback para navegadores sem Clipboard API (ex.: http fora de localhost).
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

const NAV_BTN =
  "flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md bg-[#3c3a37] text-[#c3c2c1] transition-colors hover:bg-[#4a4845] hover:text-white disabled:cursor-default disabled:opacity-40";

export function MovePanel({ onOpenReview, onOpenSettings, onOpenImport, onResign, onNewGame, onOfferDraw, onFlip, actions, reviewLocked }: Props) {
  const game = useGame((s) => s.game);
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const outcome = useGame((s) => s.outcome);
  const names = useGame((s) => s.names);
  const meta = useGame((s) => s.meta);
  const goTo = useGame((s) => s.goTo);
  const undo = useGame((s) => s.undo);
  const exportPgn = useGame((s) => s.exportPgn);
  const pieceSet = useSettings((s) => s.pieceSet);
  const pt = useSettings((s) => s.ptNotation);

  const [toast, setToast] = useState<string | null>(null);
  const [openingBook, setOpeningBook] = useState<OpeningBook | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    loadOpenings().then((book) => { if (active) setOpeningBook(book); }).catch(() => {});
    return () => { active = false; };
  }, []);

  // Numeração parte do FEN inicial (partidas importadas podem começar com as pretas).
  const startFields = game.startFen().split(" ");
  const startNumber = Number(startFields[5]) || 1;
  const blackFirst = startFields[1] === "b";

  const rows = useMemo(() => {
    const out: { number: number; white?: { san: string; ply: number }; black?: { san: string; ply: number } }[] = [];
    let i = 0;
    let number = startNumber;
    if (blackFirst && history.length) {
      out.push({ number, black: { san: history[0].san, ply: 1 } });
      i = 1;
      number++;
    }
    for (; i < history.length; i += 2) {
      out.push({
        number,
        white: { san: history[i].san, ply: i + 1 },
        black: history[i + 1] ? { san: history[i + 1].san, ply: i + 2 } : undefined,
      });
      number++;
    }
    return out;
  }, [history, startNumber, blackFirst]);

  // Rolagem automática até o lance atual.
  useEffect(() => {
    const list = listRef.current;
    const el = activeRef.current;
    if (!list) return;
    if (el) {
      const top = el.offsetTop - list.offsetTop;
      if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = top - list.clientHeight / 2;
      }
    } else if (viewPly === history.length) {
      list.scrollTop = list.scrollHeight;
    }
  }, [viewPly, history.length]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1800);
    return () => clearTimeout(t);
  }, [toast]);

  const viewFen = viewPly === 0 ? game.startFen() : history[viewPly - 1].after;
  const material = useMemo(() => materialInfo(new Game(viewFen).board(), new Game(game.startFen()).board()), [viewFen, game]);

  const live = viewPly === history.length;
  const opening = useMemo(
    () => openingName(game.startFen(), history.slice(0, viewPly), openingBook),
    [game, history, viewPly, openingBook],
  );
  const turn = game.turn();
  const status = outcome?.reason === "aborted"
    ? "Partida abortada"
    : outcome
    ? `${outcome.result === "1/2-1/2" ? "Empate" : `${names[outcome.winner!] || (outcome.winner === "w" ? "Brancas" : "Pretas")} venceu`} ${REASON_TEXT[outcome.reason]}`
    : `Vez das ${turn === "w" ? "brancas" : "pretas"}${game.inCheck() ? " — xeque!" : ""}`;

  const moveCell = (m: { san: string; ply: number } | undefined) => {
    if (!m) return <span />;
    const active = m.ply === viewPly;
    return (
      <button
        ref={active ? activeRef : undefined}
        type="button"
        onClick={() => goTo(m.ply)}
        className={`cursor-pointer rounded px-2 py-0.5 text-left font-semibold transition-colors ${
          active ? "bg-[#484644] text-white" : "text-[#c3c2c1] hover:bg-white/5"
        }`}
      >
        {localizeSan(m.san, pt)}
      </button>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* Status */}
      <div className="rounded-md bg-[#21201d] px-4 py-3">
        <div className="text-sm font-semibold text-white" data-testid="status">
          {status}
        </div>
        {!live && <div className="mt-1 text-xs text-[#f0c868]">Modo revisão — volte ao último lance para jogar</div>}
      </div>

      {opening && (
        <div className="rounded-md bg-[#21201d] px-4 py-2" data-testid="opening">
          <div className="text-[10px] font-bold uppercase tracking-wide text-[#9e9d9b]">Abertura / defesa</div>
          <div className="mt-0.5 text-sm font-semibold text-white">{opening.name}</div>
          <div className="font-mono text-xs text-[#9e9d9b]">{opening.eco}</div>
        </div>
      )}

      {/* Tabela de lances */}
      <div className="flex min-h-[220px] flex-1 flex-col overflow-hidden rounded-md bg-[#21201d]">
        <div className="border-b border-white/5 px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">Lances</div>
        <div ref={listRef} className="relative flex-1 overflow-y-auto text-sm" data-testid="move-list">
          {rows.length === 0 && <div className="px-4 py-3 text-[#7c7b79]">Nenhum lance ainda.</div>}
          {rows.map((r, i) => (
            <div key={r.number} className={`grid grid-cols-[3rem_1fr_1fr] items-center px-2 py-0.5 ${i % 2 ? "bg-[#2a2926]" : ""}`}>
              <span className="pl-2 text-[#7c7b79]">{r.number}.</span>
              {r.white ? moveCell(r.white) : <span className="px-2 text-[#7c7b79]">…</span>}
              {moveCell(r.black)}
            </div>
          ))}
          {outcome && (
            <div className="px-4 py-2 text-center font-bold text-[#c3c2c1]">{outcome.result}</div>
          )}
        </div>

        {/* Navegação */}
        <div className="flex gap-1 border-t border-white/5 p-2">
          <button type="button" className={NAV_BTN} onClick={() => goTo(0)} disabled={viewPly === 0} aria-label="Primeiro lance" title="Início (↑)">
            ⏮
          </button>
          <button type="button" className={NAV_BTN} onClick={() => goTo(viewPly - 1)} disabled={viewPly === 0} aria-label="Lance anterior" title="Anterior (←)">
            ◀
          </button>
          <button
            type="button"
            className={NAV_BTN}
            onClick={() => goTo(viewPly + 1)}
            disabled={live}
            aria-label="Próximo lance"
            title="Próximo (→)"
          >
            ▶
          </button>
          <button type="button" className={NAV_BTN} onClick={() => goTo(history.length)} disabled={live} aria-label="Último lance" title="Fim (↓)">
            ⏭
          </button>
        </div>
      </div>

      {/* Material */}
      <div className="flex flex-col gap-1 rounded-md bg-[#21201d] px-4 py-2 text-xs text-[#9e9d9b]">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate">{names.w || "Brancas"}</span>
          <CapturedPieces pieces={material.captured.w} color="b" advantage={material.diff} pieceSet={pieceSet} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate">{names.b || "Pretas"}</span>
          <CapturedPieces pieces={material.captured.b} color="w" advantage={-material.diff} pieceSet={pieceSet} />
        </div>
      </div>

      <Button variant="primary" onClick={onOpenReview} disabled={!history.length || reviewLocked} title={reviewLocked ? "Disponível ao fim da partida" : undefined} className="py-2.5">
        ★ Revisão da Partida
      </Button>

      {/* Ações */}
      {actions ?? (
      <div className="grid grid-cols-2 gap-2 rounded-md bg-[#21201d] p-2 sm:grid-cols-3">
        <Button onClick={undo} disabled={!history.length} title="Desfazer o último lance">
          ↶ Desfazer
        </Button>
        <Button onClick={onOfferDraw} disabled={!!outcome}>
          ½ Empate
        </Button>
        <Button onClick={onResign} disabled={!!outcome}>
          ⚑ Desistir
        </Button>
        <Button onClick={onFlip} title="Inverter tabuleiro">
          ⇅ Inverter
        </Button>
        <Button onClick={onOpenSettings}>⚙ Ajustes</Button>
        <Button onClick={onNewGame} variant="primary">
          + Nova
        </Button>
      </div>
      )}

      {/* Exportação */}
      <div className="grid grid-cols-2 gap-2 rounded-md bg-[#21201d] p-2">
        <Button
          onClick={() => {
            downloadText(`partida-${meta.date.replace(/\./g, "-")}.pgn`, exportPgn());
            setToast("PGN exportado");
          }}
        >
          ⤓ Exportar PGN
        </Button>
        <Button onClick={async () => setToast((await copyText(exportPgn())) ? "PGN copiado" : "Falha ao copiar")}>
          ⧉ Copiar PGN
        </Button>
        <Button onClick={async () => setToast((await copyText(viewFen)) ? "FEN copiada" : "Falha ao copiar")} title="FEN da posição mostrada">
          ⧉ Copiar FEN
        </Button>
        {onOpenImport && <Button onClick={onOpenImport}>⤒ Importar</Button>}
      </div>

      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-[200] -translate-x-1/2 rounded-md bg-[#81b64c] px-4 py-2 text-sm font-semibold text-white shadow-lg" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
