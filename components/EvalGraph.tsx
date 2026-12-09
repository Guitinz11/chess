import { useRef } from "react";
import { CLASS_INFO } from "./ClassificationIcon";
import { GameReview, winForColor } from "@/lib/analysis";

const W = 600;
const H = 90;

/** Gráfico de avaliação (win% das brancas) ao longo da partida. Clique para pular para o lance. */
export function EvalGraph({ review, viewPly, onSelect }: { review: GameReview; viewPly: number; onSelect: (ply: number) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const n = review.positions.length - 1;
  const x = (ply: number) => (n === 0 ? 0 : (ply / n) * W);
  const y = (ply: number) => H - (winForColor(review.positions[ply], "w") / 100) * H;
  const points = review.positions.map((_, i) => `${x(i).toFixed(1)},${y(i).toFixed(1)}`).join(" ");
  const area = `0,${H} ${points} ${W},${H}`;
  const marked = review.moves.filter((m) => ["blunder", "mistake", "miss", "brilliant"].includes(m.classification));

  const pick = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const ply = Math.round(((clientX - r.left) / r.width) * n);
    onSelect(Math.max(0, Math.min(n, ply)));
  };

  return (
    <div className="relative">
    <svg
      ref={ref}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="h-24 w-full cursor-pointer rounded-md bg-[#403d39]"
      onClick={(e) => pick(e.clientX)}
      role="img"
      aria-label="Gráfico de avaliação da partida"
      data-testid="eval-graph"
    >
      <polygon points={area} fill="#f1f1f1" />
      <line x1="0" y1={H / 2} x2={W} y2={H / 2} stroke="#8b8987" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      <line x1={x(viewPly)} y1="0" x2={x(viewPly)} y2={H} stroke="#81b64c" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
      {marked.map((m) => (
        <button
          key={m.ply}
          type="button"
          title={`${m.san} (${CLASS_INFO[m.classification].label})`}
          aria-label={`Ir para ${m.san}, ${CLASS_INFO[m.classification].label}`}
          onClick={() => onSelect(m.ply)}
          className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full border border-white"
          style={{ left: `${(x(m.ply) / W) * 100}%`, top: `${(y(m.ply) / H) * 100}%`, background: CLASS_INFO[m.classification].color }}
        />
      ))}
    </div>
  );
}
