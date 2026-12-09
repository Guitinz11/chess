"use client";

import type { ReactNode } from "react";
import type { Color, PieceType } from "@/lib/chess";
import type { PieceSet } from "@/store/settings";
import { CapturedPieces } from "./CapturedPieces";

interface Props {
  color: Color;
  name: string;
  /** Ausente = nome só leitura (modo online). */
  onNameChange?: (name: string) => void;
  /** Peças que este jogador capturou (da cor adversária). */
  captured: PieceType[];
  advantage: number;
  active: boolean;
  pieceSet: PieceSet;
  /** Status de conexão (modo online). */
  online?: boolean;
  /** Relógio (modo online). */
  clock?: ReactNode;
}

function Avatar({ color }: { color: Color }) {
  const bg = color === "w" ? "#e9e7e4" : "#4b4847";
  const fg = color === "w" ? "#8b8987" : "#a19e9b";
  return (
    <div className="flex h-10 w-10 shrink-0 items-end justify-center overflow-hidden rounded-[3px]" style={{ background: bg }}>
      <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden>
        <circle cx="20" cy="15" r="8" fill={fg} />
        <path d="M5 40 C5 29 12 25 20 25 C28 25 35 29 35 40 Z" fill={fg} />
      </svg>
    </div>
  );
}

export function PlayerBar({ color, name, onNameChange, captured, advantage, active, pieceSet, online, clock }: Props) {
  const opponent: Color = color === "w" ? "b" : "w";
  return (
    <div className="flex h-12 items-center gap-2.5 py-1">
      <Avatar color={color} />
      <div className="flex min-w-0 flex-col justify-center">
        <div className="flex items-center gap-2">
          {onNameChange ? (
          <input
            value={name}
            onChange={(e) => onNameChange(e.target.value.slice(0, 40))}
            aria-label={color === "w" ? "Nome das brancas" : "Nome das pretas"}
            size={Math.max(name.length, 6)}
            className="min-w-0 max-w-[14rem] rounded-sm bg-transparent px-0.5 text-sm font-semibold text-white outline-none hover:bg-white/5 focus:bg-white/10"
            spellCheck={false}
          />
          ) : (
            <span className="max-w-[14rem] truncate px-0.5 text-sm font-semibold text-white" data-testid={`name-${color}`}>{name}</span>
          )}
          {online !== undefined && (
            <span
              className={`shrink-0 rounded px-1.5 text-[10px] font-bold uppercase ${online ? "bg-[#81b64c]/20 text-[#9fd36b]" : "bg-[#fa412d]/20 text-[#ff7a6b]"}`}
              data-testid={`conn-${color}`}
            >
              {online ? "online" : "offline"}
            </span>
          )}
          {active && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#81b64c] shadow-[0_0_6px_#81b64c]"
              title="Vez de jogar"
              aria-label="Vez de jogar"
            />
          )}
        </div>
        <CapturedPieces pieces={captured} color={opponent} advantage={advantage} pieceSet={pieceSet} />
      </div>
      {clock && <div className="ml-auto shrink-0">{clock}</div>}
    </div>
  );
}
