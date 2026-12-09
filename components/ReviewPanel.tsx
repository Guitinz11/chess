"use client";

import { useEffect, useMemo, useRef } from "react";
import { ANALYSIS_DEPTH, CLASSIFICATIONS, Classification, estimateRating, formatEval, RATING_MIN_MOVES } from "@/lib/analysis";
import { localizeSan } from "@/lib/notation";
import { useGame } from "@/store/game";
import { useReview } from "@/store/review";
import { useSettings } from "@/store/settings";
import { CLASS_INFO, ClassificationIcon } from "./ClassificationIcon";
import { EvalGraph } from "./EvalGraph";
import { Button } from "./Modal";

const LEVEL_NAMES = { fast: "Rápida", normal: "Normal", deep: "Profunda" } as const;

const NAV_BTN =
  "flex h-9 flex-1 cursor-pointer items-center justify-center rounded-md bg-[#3c3a37] text-[#c3c2c1] transition-colors hover:bg-[#4a4845] hover:text-white disabled:cursor-default disabled:opacity-40";

/** Frase explicativa do lance: "Dxd5 foi um erro. Melhor era Cf3." */
export function explainMove(san: string, cls: Classification, bestSan: string | null, played: string, best: string | null) {
  let text = `${san} ${CLASS_INFO[cls].phrase}.`;
  const showBest = bestSan && best && played !== best && !["book", "brilliant", "great", "best"].includes(cls);
  if (showBest) text += ` Melhor era ${bestSan}.`;
  return text;
}

export function ReviewPanel() {
  const names = useGame((s) => s.names);
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const goTo = useGame((s) => s.goTo);
  const game = useGame((s) => s.game);
  const pt = useSettings((s) => s.ptNotation);
  const level = useSettings((s) => s.analysisLevel);

  const { status, progress, error, review, showBest, retry } = useReview();
  const { start, cancel, closePanel, toggleBest, startRetry, resetRetry, exitRetry, syncWithGame } = useReview.getState();

  useEffect(() => {
    syncWithGame();
  }, [history, syncWithGame]);

  const listRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const el = activeRef.current;
    if (!list || !el) return;
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - list.clientHeight / 2;
  }, [viewPly, review]);

  const startFields = game.startFen().split(" ");
  const startNumber = Number(startFields[5]) || 1;
  const blackFirst = startFields[1] === "b";

  const rows = useMemo(() => {
    if (!review) return [];
    const out: { number: number; w?: number; b?: number }[] = [];
    let i = 0;
    let number = startNumber;
    if (blackFirst && review.moves.length) {
      out.push({ number, b: 0 });
      i = 1;
      number++;
    }
    for (; i < review.moves.length; i += 2) {
      out.push({ number, w: i, b: i + 1 < review.moves.length ? i + 1 : undefined });
      number++;
    }
    return out;
  }, [review, startNumber, blackFirst]);

  const current = review && viewPly > 0 ? review.moves[viewPly - 1] : null;
  const evalNow = review?.positions[viewPly];

  // ---------------------------------------------------------------- estados sem revisão pronta
  const header = (
    <div className="flex items-center justify-between rounded-md bg-[#21201d] px-4 py-3">
      <div className="flex items-center gap-2 text-sm font-bold text-white">
        <span className="text-lg">★</span> Revisão da Partida
      </div>
      <button
        type="button"
        onClick={closePanel}
        className="cursor-pointer rounded px-2 text-xl leading-none text-[#9e9d9b] hover:text-white"
        aria-label="Fechar revisão"
      >
        ×
      </button>
    </div>
  );

  if (status !== "done" || !review) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-2">
        {header}
        <div className="flex flex-col gap-3 rounded-md bg-[#21201d] p-4 text-sm text-[#c3c2c1]">
          {status === "running" ? (
            <>
              <div className="font-semibold text-white">Analisando com Stockfish…</div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-[#3c3a37]" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-full rounded-full bg-[#81b64c] transition-[width] duration-300" style={{ width: `${progress * 100}%` }} />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span data-testid="review-progress">{Math.round(progress * 100)}%</span>
                <span>
                  Profundidade {ANALYSIS_DEPTH[level]} ({LEVEL_NAMES[level]})
                </span>
              </div>
              <Button onClick={cancel}>Cancelar</Button>
            </>
          ) : (
            <>
              <p>
                O Stockfish analisa cada lance no seu computador, sem internet, e classifica os lances, calcula a precisão de cada
                jogador e mostra os melhores lances.
              </p>
              <p className="text-xs text-[#9e9d9b]">
                Profundidade: {ANALYSIS_DEPTH[level]} ({LEVEL_NAMES[level]}). Altere em Ajustes.
              </p>
              {error && (
                <div className="rounded bg-[#4a2020] px-3 py-2 text-[#ffb4a8]" role="alert">
                  {error}
                </div>
              )}
              <Button variant="primary" onClick={() => start(level)} disabled={!history.length} className="py-3 text-base">
                Iniciar revisão
              </Button>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- revisão pronta
  const moveButton = (idx: number | undefined) => {
    if (idx === undefined) return <span />;
    const m = review.moves[idx];
    const active = m.ply === viewPly;
    const info = CLASS_INFO[m.classification];
    const colored = ["brilliant", "great", "inaccuracy", "mistake", "miss", "blunder"].includes(m.classification);
    return (
      <button
        ref={active ? activeRef : undefined}
        type="button"
        onClick={() => goTo(m.ply)}
        className={`flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-left font-semibold ${
          active ? "bg-[#484644]" : "hover:bg-white/5"
        }`}
        style={{ color: colored ? info.color : "#c3c2c1" }}
      >
        <ClassificationIcon cls={m.classification} className="h-4 w-4 shrink-0" />
        {localizeSan(m.san, pt)}
      </button>
    );
  };

  const retryInfo = retry?.attempt;
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto" data-testid="review-panel">
      {header}

      {/* Resumo */}
      <div className="rounded-md bg-[#21201d] p-3">
        <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 text-sm">
          <span />
          <span className="max-w-[6rem] truncate text-center text-xs text-[#9e9d9b]">{names.w}</span>
          <span className="max-w-[6rem] truncate text-center text-xs text-[#9e9d9b]">{names.b}</span>
          <span className="font-semibold text-white">Precisão</span>
          <span className="rounded bg-[#f1f1f1] px-3 py-1 text-center text-lg font-extrabold text-[#262421]" data-testid="accuracy-w">
            {review.accuracy.w.toFixed(1)}
          </span>
          <span className="rounded bg-[#403d39] px-3 py-1 text-center text-lg font-extrabold text-white" data-testid="accuracy-b">
            {review.accuracy.b.toFixed(1)}
          </span>
          <span className="font-semibold text-white" title="Estimativa do nível de jogo nesta partida, calculada a partir da precisão. Não é um rating oficial.">
            Rating da partida
          </span>
          {(["w", "b"] as const).map((c) => {
            const outOfBook = review.moves.filter((m) => m.color === c && m.classification !== "book").length;
            const r = estimateRating(review.accuracy[c], outOfBook);
            return (
              <span
                key={c}
                className="text-center text-base font-extrabold text-[#f0c868]"
                data-testid={`rating-${c}`}
                title={r === null ? `Poucos lances fora da teoria (mínimo ${RATING_MIN_MOVES}) para estimar` : "Estimativa a partir da precisão"}
              >
                {r ?? "—"}
              </span>
            );
          })}
          {CLASSIFICATIONS.map((c) => (
            <div key={c} className="contents">
              <span className="flex items-center gap-2 text-[#c3c2c1]">
                <ClassificationIcon cls={c} className="h-4 w-4" />
                {CLASS_INFO[c].label}
              </span>
              <span className="text-center font-bold" style={{ color: CLASS_INFO[c].color }}>
                {review.counts.w[c]}
              </span>
              <span className="text-center font-bold" style={{ color: CLASS_INFO[c].color }}>
                {review.counts.b[c]}
              </span>
            </div>
          ))}
        </div>
        {review.opening && (
          <div className="mt-2 border-t border-white/5 pt-2 text-xs text-[#9e9d9b]" data-testid="opening">
            <span className="font-semibold text-[#c3c2c1]">{review.opening.eco}</span> {review.opening.name}
          </div>
        )}
      </div>

      <EvalGraph review={review} viewPly={viewPly} onSelect={goTo} />

      {/* Explicação do lance atual / Tentar de novo */}
      <div className="rounded-md bg-[#21201d] p-3 text-sm" data-testid="move-explanation">
        {retry ? (
          <div className="flex flex-col gap-2">
            <div className="font-semibold text-white">Tentar de novo</div>
            {!retryInfo && <p className="text-[#c3c2c1]">Jogue outro lance no tabuleiro.</p>}
            {retryInfo?.status === "evaluating" && <p className="text-[#c3c2c1]">Avaliando {localizeSan(retryInfo.move.san, pt)}…</p>}
            {retryInfo?.status === "error" && <p className="text-[#ffb4a8]">Não foi possível avaliar o lance.</p>}
            {retryInfo?.status === "done" && retryInfo.classification && (
              <div className="flex items-start gap-2">
                <ClassificationIcon cls={retryInfo.classification} className="h-6 w-6 shrink-0" />
                <p className="text-white">
                  {explainMove(
                    localizeSan(retryInfo.move.san, pt),
                    retryInfo.classification,
                    localizeSan(review.moves[retry.ply - 1]?.bestSan, pt),
                    retryInfo.move.from + retryInfo.move.to + (retryInfo.move.promotion ?? ""),
                    review.moves[retry.ply - 1]?.bestUci ?? null,
                  )}
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={resetRetry} disabled={!retryInfo}>
                ↺ De novo
              </Button>
              <Button onClick={exitRetry}>Voltar</Button>
            </div>
          </div>
        ) : current ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-start gap-2">
              <ClassificationIcon cls={current.classification} className="h-6 w-6 shrink-0" />
              <div>
                <p className="font-semibold" style={{ color: CLASS_INFO[current.classification].color }}>
                  {explainMove(
                    localizeSan(current.san, pt),
                    current.classification,
                    localizeSan(current.bestSan, pt),
                    current.uci,
                    current.bestUci,
                  )}
                </p>
                {evalNow && <p className="text-xs text-[#9e9d9b]">Avaliação: {formatEval(evalNow)}</p>}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={toggleBest} disabled={!current.bestUci}>
                {showBest ? "Ocultar melhor lance" : "Mostrar melhor lance"}
              </Button>
              <Button onClick={() => startRetry(current.ply)}>↺ Tentar de novo</Button>
            </div>
          </div>
        ) : (
          <p className="text-[#c3c2c1]">
            Posição inicial. {evalNow ? `Avaliação: ${formatEval(evalNow)}.` : ""} Use as setas ou clique num lance.
          </p>
        )}
      </div>

      {/* Lista de lances colorida */}
      <div ref={listRef} className="max-h-64 min-h-[120px] flex-1 overflow-y-auto rounded-md bg-[#21201d] py-1 text-sm">
        {rows.map((r, i) => (
          <div key={r.number} className={`grid grid-cols-[2.5rem_1fr_1fr] items-center px-2 ${i % 2 ? "bg-[#2a2926]" : ""}`}>
            <span className="pl-1 text-[#7c7b79]">{r.number}.</span>
            {r.w === undefined ? <span className="px-2 text-[#7c7b79]">…</span> : moveButton(r.w)}
            {moveButton(r.b)}
          </div>
        ))}
      </div>

      <div className="flex gap-1">
        <button type="button" className={NAV_BTN} onClick={() => goTo(0)} disabled={viewPly === 0} aria-label="Primeiro lance">
          ⏮
        </button>
        <button type="button" className={NAV_BTN} onClick={() => goTo(viewPly - 1)} disabled={viewPly === 0} aria-label="Lance anterior">
          ◀
        </button>
        <button type="button" className={NAV_BTN} onClick={() => goTo(viewPly + 1)} disabled={viewPly === history.length} aria-label="Próximo lance">
          ▶
        </button>
        <button type="button" className={NAV_BTN} onClick={() => goTo(history.length)} disabled={viewPly === history.length} aria-label="Último lance">
          ⏭
        </button>
      </div>
      <Button onClick={() => start(level)}>Analisar de novo ({LEVEL_NAMES[level]})</Button>
    </div>
  );
}
