import type { Color } from "@/lib/chess";
import { Evaluation, formatEval, winForColor } from "@/lib/analysis";

/** Barra de avaliação vertical (branca/preta) com o valor numérico. */
export function EvalBar({ evaluation, orientation }: { evaluation: Evaluation | null; orientation: Color }) {
  const white = evaluation ? winForColor(evaluation, "w") : 50;
  const text = evaluation ? formatEval(evaluation) : "";
  const whiteAhead = white >= 50;
  // Branco embaixo quando as brancas estão embaixo no tabuleiro.
  const whiteAtBottom = orientation === "w";
  const labelAtBottom = whiteAhead === whiteAtBottom;
  return (
    <div
      className="relative w-6 shrink-0 overflow-hidden rounded-[3px] bg-[#403d39] sm:w-7"
      data-testid="eval-bar"
      aria-label={`Avaliação ${text}`}
      title={`Avaliação: ${text}`}
    >
      <div
        className="absolute inset-x-0 bg-[#f1f1f1] transition-[height] duration-500 ease-out"
        style={{ height: `${white}%`, [whiteAtBottom ? "bottom" : "top"]: 0 }}
      />
      <div className="absolute inset-x-0 top-1/2 h-px bg-[#e6912c]/60" />
      <span
        className={`absolute inset-x-0 text-center text-[10px] font-bold leading-none ${labelAtBottom ? "bottom-1" : "top-1"} ${
          whiteAhead ? "text-[#403d39]" : "text-[#f1f1f1]"
        }`}
        data-testid="eval-value"
      >
        {text.replace(/^\+/, "")}
      </span>
    </div>
  );
}
