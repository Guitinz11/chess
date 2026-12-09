"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Color, Game, MoveInput, PieceType } from "@/lib/chess";
import { localizeSan } from "@/lib/notation";
import { Abertura, DIFICULDADE_LABEL, estiloLabel, linhasDe, parseLine } from "@/lib/openingBook";
import { useSound } from "@/hooks/useSound";
import { useGame } from "@/store/game";
import { useSettings } from "@/store/settings";
import type { Arrow } from "../Arrows";
import { Board } from "../Board";
import { Button } from "../Modal";

const PIECE_NAME: Record<PieceType, string> = { p: "o peão", n: "o cavalo", b: "o bispo", r: "a torre", q: "a dama", k: "o rei" };
const NAV_BTN =
  "flex h-10 flex-1 cursor-pointer items-center justify-center rounded-md bg-[#3c3a37] text-[#c3c2c1] transition-colors hover:bg-[#4a4845] hover:text-white disabled:cursor-default disabled:opacity-40";
const HINT_COLOR = "#15781B";
const AUTOPLAY_MS = 900;
const REPLY_MS = 500;

interface Practice {
  color: Color;
  ply: number;
  /** Erros no lance atual: 1º mostra a dica da peça, 2º mostra a seta com o lance. */
  wrong: number;
  feedback: { kind: "ok" | "wrong" | "hint" | "done" | "info"; text: string } | null;
}

/** /aberturas/[id]: estudo de uma abertura, com tabuleiro interativo, variantes e prática. */
export function OpeningView({ abertura }: { abertura: Abertura }) {
  const router = useRouter();
  const pt = useSettings((s) => s.ptNotation);
  const sounds = useSettings((s) => s.sounds);
  const localTimeControl = useSettings((s) => s.localTimeControl);
  const play = useSound(sounds);

  // Todas as linhas lidas e validadas com o motor ao carregar.
  const linhas = useMemo(() => linhasDe(abertura).map((l) => ({ ...l, parsed: parseLine(l.lances) })), [abertura]);
  useEffect(() => {
    for (const l of linhas) {
      if (l.parsed.error) {
        console.error(
          `[Livro de Aberturas] ${abertura.id} / "${l.nome}": lance ilegal "${l.parsed.error.san}" no meio-lance ${l.parsed.error.ply}. A linha foi cortada antes dele.`,
        );
      }
    }
  }, [linhas, abertura.id]);

  const [lineIdx, setLineIdx] = useState(0);
  const linha = linhas[lineIdx];
  const total = linha.parsed.moves.length;
  const [ply, setPly] = useState(total);
  const [flip, setFlip] = useState(false);
  const [auto, setAuto] = useState(false);
  const [practice, setPractice] = useState<Practice | null>(null);

  const go = useCallback((p: number) => setPly(Math.max(0, Math.min(total, p))), [total]);

  const selectLine = (i: number) => {
    setLineIdx(i);
    setPractice(null);
    setAuto(false);
    setPly(linhas[i].parsed.moves.length);
  };

  // Som ao avançar um lance.
  const lastPly = useRef(ply);
  useEffect(() => {
    if (ply === lastPly.current + 1) {
      const m = linha.parsed.moves[ply - 1];
      play(m?.san.includes("+") ? "check" : m?.captured ? "capture" : "move");
    }
    lastPly.current = ply;
  }, [ply, linha, play]);

  // Autoplay: começa do início se estiver no fim; para no último lance.
  useEffect(() => {
    if (!auto) return;
    if (ply >= total) {
      setAuto(false);
      return;
    }
    const t = setTimeout(() => setPly((p) => p + 1), AUTOPLAY_MS);
    return () => clearTimeout(t);
  }, [auto, ply, total]);

  // Setas do teclado (fora da prática e fora de campos de texto).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (practice) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      const map: Record<string, () => void> = {
        ArrowLeft: () => go(ply - 1),
        ArrowRight: () => go(ply + 1),
        ArrowUp: () => go(0),
        ArrowDown: () => go(total),
        Home: () => go(0),
        End: () => go(total),
      };
      const fn = map[e.key];
      if (fn) {
        e.preventDefault();
        setAuto(false);
        fn();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, ply, total, practice]);

  // ---------------------------------------------------------------- prática
  const startPractice = (color: Color) => {
    setAuto(false);
    setPly(0);
    setPractice({ color, ply: 0, wrong: 0, feedback: { kind: "info", text: `Você joga de ${color === "w" ? "brancas" : "pretas"}. Faça os lances da linha.` } });
  };

  // Lance do "adversário" (a linha) quando não é a vez do usuário.
  useEffect(() => {
    if (!practice || practice.ply >= total) return;
    const turn: Color = practice.ply % 2 === 0 ? "w" : "b";
    if (turn === practice.color) return;
    const t = setTimeout(() => {
      setPractice((p) => (p ? { ...p, ply: p.ply + 1, wrong: 0 } : p));
      setPly((x) => x + 1);
    }, REPLY_MS);
    return () => clearTimeout(t);
  }, [practice, total]);

  // Fim da linha na prática.
  useEffect(() => {
    if (practice && practice.ply >= total && practice.feedback?.kind !== "done") {
      setPractice({ ...practice, feedback: { kind: "done", text: "Linha concluída! Você acertou todos os lances." } });
    }
  }, [practice, total]);

  const onPracticeMove = (input: MoveInput) => {
    if (!practice || practice.ply >= total) return;
    const expected = linha.parsed.moves[practice.ply];
    const test = new Game(linha.parsed.fens[practice.ply]);
    const m = test.move(input);
    if (!m) return;
    if (m.san === expected.san) {
      setPractice({ ...practice, ply: practice.ply + 1, wrong: 0, feedback: { kind: "ok", text: `Correto: ${localizeSan(m.san, pt)}` } });
      setPly(practice.ply + 1);
      return;
    }
    const wrong = practice.wrong + 1;
    const pieceType = new Game(linha.parsed.fens[practice.ply]).get(expected.from)?.type ?? "p";
    setPractice({
      ...practice,
      wrong,
      feedback:
        wrong === 1
          ? { kind: "wrong", text: `${localizeSan(m.san, pt)} não é o lance da linha. Dica: mova ${PIECE_NAME[pieceType]} de ${expected.from}.` }
          : { kind: "hint", text: `O lance da linha é ${localizeSan(expected.san, pt)} (veja a seta).` },
    });
  };

  // ---------------------------------------------------------------- tabuleiro
  const shownPly = practice ? practice.ply : ply;
  const boardGame = useMemo(() => new Game(linha.parsed.fens[shownPly]), [linha, shownPly]);
  const myTurn = !!practice && practice.ply < total && (practice.ply % 2 === 0 ? "w" : "b") === practice.color;
  const sandbox = {
    game: boardGame,
    // Muda a cada erro também: o Board limpa a seleção quando rev muda.
    rev: lineIdx * 100000 + (practice ? 50000 + practice.wrong * 100 : 0) + shownPly,
    lastMove: shownPly > 0 ? linha.parsed.moves[shownPly - 1] : null,
    locked: !myTurn,
    onMove: onPracticeMove,
  };
  const base: Color = practice ? practice.color : "w";
  const orientation: Color = flip ? (base === "w" ? "b" : "w") : base;
  const hintArrows: Arrow[] =
    practice && practice.wrong >= 2 && practice.ply < total
      ? [{ from: linha.parsed.moves[practice.ply].from, to: linha.parsed.moves[practice.ply].to, color: HINT_COLOR }]
      : [];

  const playThis = () => {
    const store = useGame.getState();
    store.hydrate();
    store.newGame(linha.parsed.fens[ply], localTimeControl);
    router.push("/local");
  };

  // Lista de lances numerada.
  const rows: { n: number; w?: number; b?: number }[] = [];
  for (let i = 0; i < total; i += 2) rows.push({ n: i / 2 + 1, w: i + 1, b: i + 1 < total ? i + 2 : undefined });
  const moveBtn = (p: number | undefined) => {
    if (!p) return <span />;
    const active = p === shownPly;
    const san = linha.parsed.moves[p - 1].san;
    return (
      <button
        type="button"
        disabled={!!practice}
        onClick={() => {
          setAuto(false);
          go(p);
        }}
        className={`rounded px-2 py-0.5 text-left font-semibold ${active ? "bg-[#484644] text-white" : "text-[#c3c2c1] hover:bg-white/5"} disabled:cursor-default`}
      >
        {practice && p > practice.ply ? "…" : localizeSan(san, pt)}
      </button>
    );
  };

  const fbColor = {
    ok: "bg-[#81b64c]/15 text-[#9fd36b]",
    done: "bg-[#81b64c]/25 text-[#b6e388]",
    wrong: "bg-[#e0675a]/15 text-[#ff9a8f]",
    hint: "bg-[#f0c868]/15 text-[#f0c868]",
    info: "bg-white/5 text-[#c3c2c1]",
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-[1280px] flex-col gap-4 p-2 sm:p-4 lg:flex-row lg:items-start lg:justify-center">
      <section className="board-col mx-auto flex w-full flex-col gap-2 lg:mx-0">
        <div className="flex items-center justify-between px-1">
          <Link href="/aberturas" className="text-sm text-[#9e9d9b] hover:text-white">
            ← Livro de Aberturas
          </Link>
          <span className="font-mono text-xs text-[#9e9d9b]">{linha.eco}</span>
        </div>
        <Board orientation={orientation} sandbox={sandbox} extraArrows={hintArrows} />
        {!practice && (
          <div className="flex gap-1">
            <button type="button" className={NAV_BTN} onClick={() => (setAuto(false), go(0))} disabled={ply === 0} aria-label="Início" title="Início (↑)">
              ⏮
            </button>
            <button type="button" className={NAV_BTN} onClick={() => (setAuto(false), go(ply - 1))} disabled={ply === 0} aria-label="Lance anterior" title="Anterior (←)">
              ◀
            </button>
            <button
              type="button"
              className={NAV_BTN}
              onClick={() => {
                if (!auto && ply >= total) setPly(0);
                setAuto(!auto);
              }}
              aria-label={auto ? "Pausar" : "Reproduzir"}
              title="Reproduzir a linha"
              data-testid="autoplay"
            >
              {auto ? "⏸" : "⏵"}
            </button>
            <button type="button" className={NAV_BTN} onClick={() => (setAuto(false), go(ply + 1))} disabled={ply >= total} aria-label="Próximo lance" title="Próximo (→)">
              ▶
            </button>
            <button type="button" className={NAV_BTN} onClick={() => (setAuto(false), go(total))} disabled={ply >= total} aria-label="Último lance" title="Fim (↓)">
              ⏭
            </button>
          </div>
        )}
      </section>

      <aside className="panel-col flex w-full flex-col gap-2 rounded-lg bg-[#262421] p-2 lg:w-[400px] lg:shrink-0">
        <div className="rounded-md bg-[#21201d] p-4">
          <div className="flex items-start justify-between gap-2">
            <h1 className="text-xl font-extrabold text-white" data-testid="opening-name">
              {abertura.nome}
            </h1>
            <span className="shrink-0 rounded bg-[#3c3a37] px-2 py-0.5 font-mono text-xs font-bold text-[#c3c2c1]">{abertura.eco}</span>
          </div>
          <div className="mt-0.5 text-xs text-[#7c7b79]">
            {abertura.nomeEn} · {DIFICULDADE_LABEL[abertura.dificuldade]} · {estiloLabel(abertura.estilo)}
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#c3c2c1]">{abertura.resumo}</p>
          <div className="mt-3 text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">Ideias principais</div>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[#c3c2c1]">
            {abertura.ideias.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </div>

        {/* Linha atual */}
        <div className="flex flex-col overflow-hidden rounded-md bg-[#21201d]">
          <div className="flex items-center justify-between border-b border-white/5 px-4 py-2">
            <span className="text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">{linha.nome}</span>
            <button type="button" className="text-xs text-[#9e9d9b] hover:text-white" onClick={() => setFlip(!flip)} title="Inverter tabuleiro">
              ⇅ Inverter
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto py-1 text-sm" data-testid="line-moves">
            {rows.map((r, i) => (
              <div key={r.n} className={`grid grid-cols-[2.5rem_1fr_1fr] items-center px-2 py-0.5 ${i % 2 ? "bg-[#2a2926]" : ""}`}>
                <span className="pl-2 text-[#7c7b79]">{r.n}.</span>
                {moveBtn(r.w)}
                {moveBtn(r.b)}
              </div>
            ))}
          </div>
          {linha.nota && <div className="border-t border-white/5 px-4 py-2 text-sm italic text-[#c3c2c1]" data-testid="line-note">{linha.nota}</div>}
          {linha.parsed.error && (
            <div className="border-t border-white/5 px-4 py-2 text-xs text-[#ff9a8f]">
              Lance inválido no livro: “{linha.parsed.error.san}”. A linha foi mostrada até o lance anterior.
            </div>
          )}
        </div>

        {/* Prática */}
        {practice ? (
          <div className="flex flex-col gap-2 rounded-md bg-[#21201d] p-3">
            {practice.feedback && (
              <div className={`rounded px-3 py-2 text-sm font-semibold ${fbColor[practice.feedback.kind]}`} data-testid="practice-feedback">
                {practice.feedback.text}
              </div>
            )}
            <div className="text-xs text-[#9e9d9b]">
              Lance {Math.min(practice.ply + 1, total)} de {total}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => startPractice(practice.color)}>↻ Recomeçar</Button>
              <Button onClick={() => (setPractice(null), setPly(total))}>Sair da prática</Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 rounded-md bg-[#21201d] p-2">
            <Button variant="primary" onClick={playThis} title="Começa uma partida local a partir da posição mostrada">
              ♟ Jogar esta abertura
            </Button>
            <div className="grid grid-cols-2 gap-1">
              <Button onClick={() => startPractice("w")} title="Praticar com as brancas" className="px-1">
                Praticar ♔
              </Button>
              <Button onClick={() => startPractice("b")} title="Praticar com as pretas" className="px-1">
                Praticar ♚
              </Button>
            </div>
          </div>
        )}

        {/* Variantes */}
        <div className="flex flex-col overflow-hidden rounded-md bg-[#21201d]">
          <div className="border-b border-white/5 px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">
            Linha principal e variantes
          </div>
          <ul data-testid="variants">
            {linhas.map((l, i) => (
              <li key={l.nome}>
                <button
                  type="button"
                  onClick={() => selectLine(i)}
                  className={`flex w-full flex-col gap-0.5 border-b border-white/5 px-4 py-2 text-left transition-colors last:border-0 ${
                    i === lineIdx ? "bg-[#3c3a37]" : "hover:bg-white/5"
                  }`}
                  aria-current={i === lineIdx}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-semibold ${i === lineIdx ? "text-white" : "text-[#c3c2c1]"}`}>{l.nome}</span>
                    <span className="font-mono text-[11px] text-[#7c7b79]">{l.eco}</span>
                  </span>
                  <span className="truncate font-mono text-[11px] text-[#7c7b79]">{l.lances}</span>
                  {l.nota && <span className="text-xs text-[#9e9d9b]">{l.nota}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </main>
  );
}
