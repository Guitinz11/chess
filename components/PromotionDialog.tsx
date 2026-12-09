import type { Color, PromotionType } from "@/lib/chess";
import type { PieceSet } from "@/store/settings";
import { Piece } from "./Piece";

interface Props {
  color: Color;
  /** Coluna (0-7) e linha (0-7) da casa de promoção no referencial do jogador que vê a tela. */
  col: number;
  row: number;
  pieceSet: PieceSet;
  onSelect: (p: PromotionType) => void;
  onCancel: () => void;
}

const OPTIONS: PromotionType[] = ["q", "n", "r", "b"];
const NAMES: Record<PromotionType, string> = { q: "Dama", n: "Cavalo", r: "Torre", b: "Bispo" };

/** Popup de promoção sobre a coluna de destino, como uma coluna de 4 peças + cancelar. */
export function PromotionDialog({ color, col, row, pieceSet, onSelect, onCancel }: Props) {
  const fromTop = row === 0;
  return (
    <div
      className="absolute inset-0 z-40 bg-black/40"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onCancel();
      }}
      role="dialog"
      aria-label="Escolha a peça de promoção"
    >
      <div
        className="absolute flex w-[12.5%] overflow-hidden rounded-sm bg-white shadow-2xl"
        style={{
          left: `${col * 12.5}%`,
          flexDirection: fromTop ? "column" : "column-reverse",
          ...(fromTop ? { top: 0 } : { bottom: 0 }),
        }}
      >
        {OPTIONS.map((p) => (
          <button
            key={p}
            type="button"
            title={NAMES[p]}
            aria-label={NAMES[p]}
            className="aspect-square w-full cursor-pointer bg-white transition-colors hover:bg-[#f0c868]"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onSelect(p)}
          >
            <Piece type={p} color={color} set={pieceSet} className="h-full w-full p-[6%]" />
          </button>
        ))}
        <button
          type="button"
          aria-label="Cancelar promoção"
          className="h-8 w-full cursor-pointer bg-[#f1f1f1] text-lg leading-none text-[#666] hover:bg-[#e0e0e0]"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onCancel}
        >
          ×
        </button>
      </div>
    </div>
  );
}
