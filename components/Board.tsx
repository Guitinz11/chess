"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Color, Game, Move, MoveInput, PieceType, PromotionType } from "@/lib/chess";
import type { Classification } from "@/lib/analysis";
import { ARROW_MODIFIER_COLORS } from "@/lib/themes";
import { useGame } from "@/store/game";
import { ANIM_MS, useSettings, useTheme } from "@/store/settings";
import { Arrow, Arrows } from "./Arrows";
import { ClassificationIcon } from "./ClassificationIcon";
import { Piece } from "./Piece";
import { PromotionDialog } from "./PromotionDialog";

const FILES = "abcdefgh";
const MARK_DEFAULT = "#EB6150";
const PREMOVE_COLOR = "rgba(214, 64, 64, 0.55)";

/**
 * Casas de destino possíveis para um pré-lance: o movimento "geométrico" da peça, ignorando bloqueios
 * (a posição ainda vai mudar com o lance do adversário). O lance só vale se for legal quando chegar a vez.
 */
function premoveTargets(sq: string, type: PieceType, color: Color): string[] {
  const f = fileIdx(sq);
  const r = rankIdx(sq);
  const out: string[] = [];
  const add = (df: number, dr: number) => {
    const nf = f + df;
    const nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) out.push(FILES[nf] + (nr + 1));
  };
  const rays = (dirs: number[][]) => {
    for (const [df, dr] of dirs) for (let k = 1; k < 8; k++) add(df * k, dr * k);
  };
  const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  switch (type) {
    case "n":
      for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) add(df, dr);
      break;
    case "b":
      rays(DIAG);
      break;
    case "r":
      rays(ORTHO);
      break;
    case "q":
      rays([...ORTHO, ...DIAG]);
      break;
    case "k":
      for (const [df, dr] of [...ORTHO, ...DIAG]) add(df, dr);
      if (sq === (color === "w" ? "e1" : "e8")) {
        add(2, 0);
        add(-2, 0);
      }
      break;
    case "p": {
      const dir = color === "w" ? 1 : -1;
      add(0, dir);
      if (r === (color === "w" ? 1 : 6)) add(0, 2 * dir);
      add(1, dir);
      add(-1, dir);
      break;
    }
  }
  return out;
}

interface DragState {
  from: string;
  type: PieceType;
  color: Color;
  x: number;
  y: number;
  size: number;
  over: string | null;
}

interface Pending {
  from: string;
  to: string;
  color: Color;
  viaDrag: boolean;
}

/** Deslize: a peça que está em `to` parte de um deslocamento (dx, dy) em casas, no referencial do tabuleiro. */
interface Slide {
  to: string;
  dx: number;
  dy: number;
}

interface Anim {
  key: number;
  slides: Slide[];
  /** Peça capturada que some aos poucos. */
  fadeOut?: { sq: string; type: PieceType; color: Color };
  /** Casa cuja peça reaparece aos poucos (peça capturada voltando ao desfazer). */
  fadeIn?: string;
}

const fileIdx = (sq: string) => sq.charCodeAt(0) - 97;
const rankIdx = (sq: string) => Number(sq[1]) - 1;

function rookMoveForCastle(m: Move): { from: string; to: string } | null {
  const r = m.color === "w" ? "1" : "8";
  if (m.flags.castleK) return { from: "h" + r, to: "f" + r };
  if (m.flags.castleQ) return { from: "a" + r, to: "d" + r };
  return null;
}

const slide = (from: string, to: string): Slide => ({
  to,
  dx: fileIdx(from) - fileIdx(to),
  dy: rankIdx(to) - rankIdx(from),
});

/** Casa onde estava a peça capturada (no en passant, ao lado da casa de destino). */
const capturedSquare = (m: Move) => (m.flags.enPassant ? m.to[0] + m.from[1] : m.to);

function forwardAnim(m: Move, key: number): Anim {
  const slides = [slide(m.from, m.to)];
  const rook = rookMoveForCastle(m);
  if (rook) slides.push(slide(rook.from, rook.to));
  const anim: Anim = { key, slides };
  if (m.captured) anim.fadeOut = { sq: capturedSquare(m), type: m.captured, color: m.color === "w" ? "b" : "w" };
  return anim;
}

function backwardAnim(m: Move, key: number): Anim {
  const slides = [slide(m.to, m.from)];
  const rook = rookMoveForCastle(m);
  if (rook) slides.push(slide(rook.to, rook.from));
  return { key, slides, fadeIn: m.captured ? capturedSquare(m) : undefined };
}

function modifierColor(e: { shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean }, fallback: string) {
  if (e.shiftKey) return ARROW_MODIFIER_COLORS.shift;
  if (e.ctrlKey || e.metaKey) return ARROW_MODIFIER_COLORS.ctrl;
  if (e.altKey) return ARROW_MODIFIER_COLORS.alt;
  return fallback;
}

/** Tabuleiro "à parte" (Tentar de novo da revisão): joga numa cópia sem mexer na partida. */
export interface BoardSandbox {
  game: Game;
  rev: number;
  lastMove: Move | null;
  locked: boolean;
  onMove: (input: MoveInput) => void;
}

export interface BoardProps {
  orientation: Color;
  sandbox?: BoardSandbox | null;
  /** Setas extras (ex.: melhor lance do engine), que o usuário não apaga com clique. */
  extraArrows?: Arrow[];
  /** Ícone de classificação sobre a casa de destino do lance. */
  badge?: { square: string; cls: Classification } | null;
}

export function Board({ orientation, sandbox, extraArrows, badge }: BoardProps) {
  const game = useGame((s) => s.game);
  const rev = useGame((s) => s.rev);
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const outcome = useGame((s) => s.outcome);
  const lastAction = useGame((s) => s.lastAction);
  const makeMove = useGame((s) => s.makeMove);
  const mode = useGame((s) => s.mode);
  const onlineColor = useGame((s) => s.onlineColor);
  const onlineCanMove = useGame((s) => s.onlineCanMove);
  const premoves = useGame((s) => s.premoves);
  const addPremove = useGame((s) => s.addPremove);
  const clearPremoves = useGame((s) => s.clearPremoves);

  const pieceSet = useSettings((s) => s.pieceSet);
  const showCoords = useSettings((s) => s.showCoords);
  const highlights = useSettings((s) => s.highlights);
  const animations = useSettings((s) => s.animations);
  const rotateAnim = useSettings((s) => s.rotateAnim);
  const animSpeed = useSettings((s) => s.animSpeed);
  const theme = useTheme();

  const playGame = sandbox ? sandbox.game : game;
  const live = sandbox ? true : viewPly === history.length;
  // Online: só na sua vez (e portanto só as suas peças), com a partida em andamento.
  const canPlay = sandbox
    ? !sandbox.locked
    : live && !outcome && (mode === "local" || (onlineCanMove && onlineColor === game.turn()));
  // Pré-lance: online, na vez do adversário, você prepara o próximo lance.
  const premoveMode =
    !sandbox && mode === "online" && live && !outcome && onlineCanMove && !!onlineColor && onlineColor !== game.turn();
  const interactive = canPlay || premoveMode;
  const moverColor: Color = premoveMode ? onlineColor! : playGame.turn();
  const viewFen = sandbox ? sandbox.game.fen() : viewPly === 0 ? game.startFen() : history[viewPly - 1].after;
  const view = useMemo(() => new Game(viewFen), [viewFen]);
  const realBoard = useMemo(() => view.board(), [view]);
  // Com pré-lances na fila, mostra as peças já nas casas de destino (simulação visual, sem checar legalidade).
  const board = useMemo(() => {
    if (sandbox || mode !== "online" || !premoves.length) return realBoard;
    const b = realBoard.map((row) => row.slice());
    const at = (sq: string) => [7 - rankIdx(sq), fileIdx(sq)] as const;
    for (const pm of premoves) {
      const [fr, ff] = at(pm.from);
      const [tr, tf] = at(pm.to);
      const piece = b[fr][ff];
      if (!piece) continue;
      b[fr][ff] = null;
      b[tr][tf] = pm.promotion ? { ...piece, type: pm.promotion as PieceType } : piece;
      // Roque: leva a torre junto.
      if (piece.type === "k" && Math.abs(tf - ff) === 2) {
        const rookFrom = tf > ff ? 7 : 0;
        const rookTo = tf > ff ? 5 : 3;
        b[tr][rookTo] = b[tr][rookFrom];
        b[tr][rookFrom] = null;
      }
    }
    return b;
  }, [realBoard, premoves, sandbox, mode]);
  const checkSquare = useMemo(() => (view.inCheck() ? view.kingSquare(view.turn()) : null), [view]);
  const lastMove = sandbox ? sandbox.lastMove : viewPly > 0 ? history[viewPly - 1] : null;

  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [marks, setMarks] = useState<Record<string, string>>({});
  const [anim, setAnim] = useState<Anim | null>(null);

  const boardRef = useRef<HTMLDivElement>(null);
  const pressRef = useRef<{ from: string; x: number; y: number; wasSelected: boolean; moved: boolean } | null>(null);
  const rightRef = useRef<{ from: string; color: string; markColor: string } | null>(null);

  // Lances legais da peça selecionada (só na posição atual).
  const targets = useMemo(
    () => (selected && canPlay ? playGame.legalMoves(selected) : []),
    // rev muda a cada lance: recalcula
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, canPlay, playGame, rev, sandbox?.rev],
  );
  const preTargets = useMemo(() => {
    if (!premoveMode || !selected) return [];
    const p = board[7 - rankIdx(selected)][fileIdx(selected)];
    return p && p.color === moverColor ? premoveTargets(selected, p.type, p.color) : [];
  }, [premoveMode, selected, board, moverColor]);
  const targetSet = useMemo(() => new Set(premoveMode ? preTargets : targets.map((m) => m.to)), [targets, preTargets, premoveMode]);

  // Qualquer mudança de posição limpa seleção e promoção pendente.
  useEffect(() => {
    setSelected(null);
    setPending(null);
  }, [rev, viewPly, sandbox?.rev, !!sandbox]);

  // Entrar/sair do modo "Tentar de novo" ou jogar nele: sem animação pendente.
  useEffect(() => {
    if (sandbox) setAnim(null);
  }, [sandbox?.rev, !!sandbox]);

  // Animações de deslize:
  //  - lance novo (clique) ou avançar 1 lance na navegação: a peça desliza e a capturada some;
  //  - desfazer ou voltar 1 lance: a peça volta deslizando e a capturada reaparece.
  // Lance feito arrastando não desliza (a peça já está no destino).
  const prevPly = useRef(viewPly);
  const prevHistory = useRef(history);
  const prevGame = useRef(game);
  const prevActionId = useRef(lastAction.id);
  const animCounter = useRef(0);
  useLayoutEffect(() => {
    const prev = prevPly.current;
    const oldHistory = prevHistory.current;
    const sameGame = prevGame.current === game;
    const newAction = lastAction.id !== prevActionId.current;
    prevPly.current = viewPly;
    prevHistory.current = history;
    prevGame.current = game;
    prevActionId.current = lastAction.id;
    if (!animations) return setAnim(null);
    const key = ++animCounter.current;
    const navigating = history === oldHistory;

    if (viewPly === prev + 1) {
      const isNewMove = newAction && lastAction.type === "move";
      if (isNewMove && lastAction.viaDrag) return setAnim(null);
      if (isNewMove || navigating) return setAnim(forwardAnim(history[viewPly - 1], key));
    }
    if (viewPly === prev - 1) {
      const undone = sameGame && history.length === oldHistory.length - 1;
      if ((undone || navigating) && oldHistory[prev - 1]) return setAnim(backwardAnim(oldHistory[prev - 1], key));
    }
    setAnim(null);
  }, [viewPly, rev, animations, history, lastAction, game]);

  const squareFromPoint = useCallback(
    (x: number, y: number): string | null => {
      const el = boardRef.current;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const col = Math.floor(((x - r.left) / r.width) * 8);
      const row = Math.floor(((y - r.top) / r.height) * 8);
      if (col < 0 || col > 7 || row < 0 || row > 7) return null;
      const file = orientation === "w" ? col : 7 - col;
      const rank = orientation === "w" ? 7 - row : row;
      return FILES[file] + (rank + 1);
    },
    [orientation],
  );

  const pieceOn = (sq: string) => board[7 - rankIdx(sq)][fileIdx(sq)];

  const tryMove = (from: string, to: string, viaDrag: boolean): boolean => {
    if (premoveMode) {
      if (!preTargets.includes(to)) return false;
      const p = pieceOn(from);
      const lastRank = moverColor === "w" ? "8" : "1";
      // Pré-lance de promoção vira dama automaticamente.
      addPremove({ from, to, promotion: p?.type === "p" && to[1] === lastRank ? "q" : undefined });
      setSelected(null);
      return true;
    }
    const candidates = targets.filter((m) => m.from === from && m.to === to);
    if (!candidates.length) return false;
    if (candidates.some((m) => m.promotion)) {
      setPending({ from, to, color: candidates[0].color, viaDrag });
      setSelected(null);
      return true;
    }
    if (sandbox) sandbox.onMove({ from, to });
    else makeMove({ from, to }, viaDrag);
    return true;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;

    if (e.button === 2) {
      if (premoves.length) clearPremoves();
      rightRef.current = {
        from: sq,
        color: modifierColor(e, theme.arrow),
        markColor: modifierColor(e, MARK_DEFAULT),
      };
      return;
    }
    if (e.button !== 0) return;

    // Clique esquerdo limpa setas e marcações.
    if (arrows.length) setArrows([]);
    if (Object.keys(marks).length) setMarks({});
    if (!interactive) return;
    // Pré-lances: clicar numa casa que não continua a fila (nem é peça sua) cancela todos.
    if (premoveMode && premoves.length && !(selected && targetSet.has(sq)) && pieceOn(sq)?.color !== moverColor) {
      clearPremoves();
      setSelected(null);
      return;
    }

    if (selected && selected !== sq && targetSet.has(sq)) {
      tryMove(selected, sq, false);
      return;
    }
    const piece = pieceOn(sq);
    if (piece && piece.color === moverColor) {
      e.currentTarget.setPointerCapture(e.pointerId);
      pressRef.current = { from: sq, x: e.clientX, y: e.clientY, wasSelected: selected === sq, moved: false };
      setSelected(sq);
      const size = (boardRef.current?.getBoundingClientRect().width ?? 640) / 8;
      setDrag({ from: sq, type: piece.type, color: piece.color, x: e.clientX, y: e.clientY, size, over: sq });
    } else {
      setSelected(null);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const press = pressRef.current;
    if (!press || !drag) return;
    if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) press.moved = true;
    const over = squareFromPoint(e.clientX, e.clientY);
    setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, over } : d));
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      const start = rightRef.current;
      rightRef.current = null;
      const sq = squareFromPoint(e.clientX, e.clientY);
      if (!start || !sq) return;
      if (sq === start.from) {
        // Marca/desmarca a casa.
        setMarks((m) => {
          const next = { ...m };
          if (next[sq] === start.markColor) delete next[sq];
          else next[sq] = start.markColor;
          return next;
        });
      } else {
        setArrows((list) => {
          const i = list.findIndex((a) => a.from === start.from && a.to === sq);
          if (i >= 0 && list[i].color === start.color) return list.filter((_, j) => j !== i);
          const rest = list.filter((_, j) => j !== i);
          return [...rest, { from: start.from, to: sq, color: start.color }];
        });
      }
      return;
    }
    if (e.button !== 0) return;
    const press = pressRef.current;
    pressRef.current = null;
    setDrag(null);
    if (!press) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    const sq = squareFromPoint(e.clientX, e.clientY);
    if (press.moved) {
      if (sq && sq !== press.from && tryMove(press.from, sq, true)) return;
      // Soltou fora ou em casa ilegal: a peça volta deslizando e continua selecionada.
      const r = boardRef.current?.getBoundingClientRect();
      if (animations && r) {
        const size = r.width / 8;
        const col = orientation === "w" ? fileIdx(press.from) : 7 - fileIdx(press.from);
        const row = orientation === "w" ? 7 - rankIdx(press.from) : rankIdx(press.from);
        const sign = orientation === "w" ? 1 : -1;
        const dx = ((e.clientX - (r.left + (col + 0.5) * size)) / size) * sign;
        const dy = ((e.clientY - (r.top + (row + 0.5) * size)) / size) * sign;
        if (Math.hypot(dx, dy) > 0.15) setAnim({ key: ++animCounter.current, slides: [{ to: press.from, dx, dy }] });
      }
      return;
    }
    // Clique simples na peça já selecionada: desseleciona.
    if (press.wasSelected && sq === press.from) setSelected(null);
  };

  const onPointerCancel = () => {
    pressRef.current = null;
    setDrag(null);
  };

  const rotation = orientation === "b" ? 180 : 0;
  const rotateTransition = animations && rotateAnim ? "transform 550ms cubic-bezier(0.4, 0, 0.2, 1)" : "none";
  const leftFile = orientation === "w" ? 0 : 7;
  const bottomRank = orientation === "w" ? 0 : 7;
  const dragging = !!(drag && pressRef.current?.moved);

  const animFor = (sq: string) => anim?.slides.find((m) => m.to === sq);

  const squares = [];
  for (let row = 0; row < 8; row++) {
    const rank = 7 - row;
    for (let file = 0; file < 8; file++) {
      const sq = FILES[file] + (rank + 1);
      const light = (file + rank) % 2 === 1;
      const piece = board[row][file];
      const isLast = highlights && lastMove && (lastMove.from === sq || lastMove.to === sq);
      const isSelected = selected === sq && interactive;
      const isPremove = !sandbox && premoves.some((pm) => pm.from === sq || pm.to === sq);
      const isTarget = targetSet.has(sq);
      const isCapture = isTarget && !premoveMode && (!!piece || targets.some((m) => m.to === sq && m.flags.enPassant));
      const isHover = dragging && drag?.over === sq && drag.from !== sq;
      const mark = marks[sq];
      const slideAnim = piece ? animFor(sq) : undefined;
      const fadeIn = anim?.fadeIn === sq;
      const fadeOut = anim?.fadeOut?.sq === sq ? anim.fadeOut : undefined;
      const canGrab = interactive && piece && piece.color === moverColor;

      squares.push(
        <div
          key={sq}
          data-square={sq}
          className="relative"
          style={{ backgroundColor: light ? theme.light : theme.dark }}
        >
          {(isLast || isSelected) && <div className="absolute inset-0" style={{ backgroundColor: theme.lastMove }} />}
          {isPremove && <div className="absolute inset-0" style={{ backgroundColor: PREMOVE_COLOR }} data-testid="premove" />}
          {mark && <div className="absolute inset-0" style={{ backgroundColor: mark, opacity: 0.8 }} />}
          {checkSquare === sq && highlights && (
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse at center, rgba(255,0,0,1) 0%, rgba(231,0,0,1) 25%, rgba(169,0,0,0) 89%, rgba(158,0,0,0) 100%)",
              }}
            />
          )}
          {isHover && <div className="absolute inset-0 border-[0.35em] border-white/65" />}

          {/* Conteúdo contra-rotacionado: peças e coordenadas ficam sempre "de pé". */}
          <div className="absolute inset-0" style={{ transform: `rotate(${-rotation}deg)`, transition: rotateTransition }}>
            {showCoords && file === leftFile && (
              <span
                className="pointer-events-none absolute left-[4%] top-[2%] select-none text-[clamp(9px,1.6vw,15px)] font-bold leading-none"
                style={{ color: light ? theme.dark : theme.light }}
              >
                {rank + 1}
              </span>
            )}
            {showCoords && rank === bottomRank && (
              <span
                className="pointer-events-none absolute bottom-[3%] right-[5%] select-none text-[clamp(9px,1.6vw,15px)] font-bold leading-none"
                style={{ color: light ? theme.dark : theme.light }}
              >
                {FILES[file]}
              </span>
            )}
          </div>

          {fadeOut && (
            <div key={`fade-${anim?.key}`} className="piece-fade-out pointer-events-none absolute inset-0">
              <div className="h-full w-full" style={{ transform: `rotate(${-rotation}deg)` }}>
                <Piece type={fadeOut.type} color={fadeOut.color} set={pieceSet} className="h-full w-full" />
              </div>
            </div>
          )}

          {piece && (
            <div
              key={slideAnim || fadeIn ? `${sq}-${anim?.key}` : sq}
              className={`absolute inset-0 ${slideAnim ? "piece-slide z-10" : ""} ${fadeIn ? "piece-fade-in" : ""}`}
              style={
                slideAnim
                  ? ({
                      "--dx": `${slideAnim.dx * 100}%`,
                      "--dy": `${slideAnim.dy * 100}%`,
                    } as React.CSSProperties)
                  : undefined
              }
            >
              <div
                className={`h-full w-full ${canGrab ? (dragging ? "cursor-grabbing" : "cursor-grab") : ""}`}
                style={{
                  transform: `rotate(${-rotation}deg)`,
                  transition: rotateTransition,
                  opacity: dragging && drag?.from === sq ? 0.3 : 1,
                }}
              >
                <Piece type={piece.type} color={piece.color} set={pieceSet} className="pointer-events-none h-full w-full select-none" />
              </div>
            </div>
          )}

          {badge?.square === sq && (() => {
            const vCol = orientation === "w" ? file : 7 - file;
            const vRow = orientation === "w" ? 7 - rank : rank;
            const top = vRow === 0 ? "0%" : "-14%";
            const right = vCol === 7 ? "0%" : "-14%";
            const pos = rotation === 0 ? { top, right } : { bottom: top, left: right };
            return (
              <div
                className="pointer-events-none absolute z-30 h-[42%] w-[42%] drop-shadow-md"
                style={{ ...pos, transform: `rotate(${-rotation}deg)` }}
                data-testid="move-badge"
              >
                <ClassificationIcon cls={badge.cls} className="h-full w-full" />
              </div>
            );
          })()}

          {isTarget && !isCapture && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-[33%] w-[33%] rounded-full" style={{ backgroundColor: theme.legal }} />
            </div>
          )}
          {isCapture && (
            <div
              className="pointer-events-none absolute inset-0 rounded-full"
              style={{ boxShadow: `inset 0 0 0 0.45em ${theme.legal}` }}
            />
          )}
        </div>,
      );
    }
  }

  const promoCol = pending ? (orientation === "w" ? fileIdx(pending.to) : 7 - fileIdx(pending.to)) : 0;
  const promoRow = pending ? (orientation === "w" ? 7 - rankIdx(pending.to) : rankIdx(pending.to)) : 0;

  return (
    <div
      className="relative aspect-square w-full select-none"
      style={{ touchAction: "none", "--anim-ms": `${ANIM_MS[animSpeed]}ms` } as React.CSSProperties}
    >
      <div
        ref={boardRef}
        className={`absolute inset-0 overflow-hidden rounded-[3px] ${dragging ? "cursor-grabbing" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onContextMenu={(e) => e.preventDefault()}
        data-testid="board"
      >
        <div
          className="absolute inset-0 grid grid-cols-8 grid-rows-8"
          style={{ transform: `rotate(${rotation}deg)`, transition: rotateTransition }}
        >
          {squares}
          <Arrows arrows={extraArrows?.length ? [...arrows, ...extraArrows] : arrows} />
        </div>
      </div>

      {dragging && drag && (
        <div
          className="pointer-events-none fixed z-50"
          style={{ left: drag.x - drag.size / 2, top: drag.y - drag.size / 2, width: drag.size, height: drag.size }}
        >
          <Piece type={drag.type} color={drag.color} set={pieceSet} className="piece-lift h-full w-full" />
        </div>
      )}

      {pending && (
        <PromotionDialog
          color={pending.color}
          col={promoCol}
          row={promoRow}
          pieceSet={pieceSet}
          onCancel={() => setPending(null)}
          onSelect={(p: PromotionType) => {
            const { from, to, viaDrag } = pending;
            setPending(null);
            if (sandbox) sandbox.onMove({ from, to, promotion: p });
            else makeMove({ from, to, promotion: p }, viaDrag);
          }}
        />
      )}
    </div>
  );
}
