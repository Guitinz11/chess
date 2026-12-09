import type { Color, PieceType } from "@/lib/chess";
import type { PieceSet } from "@/store/settings";
import { Piece } from "./Piece";

interface Props {
  /** Peças capturadas (da cor `color`). */
  pieces: PieceType[];
  color: Color;
  advantage: number;
  pieceSet: PieceSet;
}

/** Peças capturadas agrupadas por tipo (sobrepostas) + vantagem de material (+N). */
export function CapturedPieces({ pieces, color, advantage, pieceSet }: Props) {
  const groups: PieceType[][] = [];
  for (const t of ["p", "b", "n", "r", "q"] as PieceType[]) {
    const g = pieces.filter((p) => p === t);
    if (g.length) groups.push(g);
  }
  return (
    <div className="flex h-5 items-center gap-1.5">
      {groups.map((g) => (
        <div key={g[0]} className="flex">
          {g.map((t, i) => (
            <Piece key={i} type={t} color={color} set={pieceSet} className={`h-5 w-5 ${i ? "-ml-2.5" : ""}`} />
          ))}
        </div>
      ))}
      {advantage > 0 && <span className="text-xs font-semibold text-[#9e9d9b]">+{advantage}</span>}
    </div>
  );
}
