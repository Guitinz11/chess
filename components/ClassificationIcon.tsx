import type { Classification } from "@/lib/analysis";

export const CLASS_INFO: Record<Classification, { label: string; color: string; glyph: string; phrase: string }> = {
  brilliant: { label: "Brilhante", color: "#26c2a3", glyph: "!!", phrase: "foi um lance brilhante" },
  great: { label: "Ótimo", color: "#5c8bb0", glyph: "!", phrase: "foi um ótimo lance" },
  best: { label: "Melhor", color: "#81b64c", glyph: "★", phrase: "foi o melhor lance" },
  excellent: { label: "Excelente", color: "#98bc4b", glyph: "✓", phrase: "foi excelente" },
  good: { label: "Bom", color: "#95b776", glyph: "✓", phrase: "foi um bom lance" },
  book: { label: "Livro", color: "#a88865", glyph: "book", phrase: "é um lance de teoria" },
  inaccuracy: { label: "Imprecisão", color: "#f7c045", glyph: "?!", phrase: "foi uma imprecisão" },
  mistake: { label: "Erro", color: "#ffa459", glyph: "?", phrase: "foi um erro" },
  miss: { label: "Perdeu", color: "#ff7769", glyph: "✕", phrase: "perdeu uma oportunidade" },
  blunder: { label: "Erro grave", color: "#fa412d", glyph: "??", phrase: "foi um erro grave" },
};

/** Ícone redondo da classificação (SVG, escala com o tamanho do contêiner). */
export function ClassificationIcon({ cls, className = "h-5 w-5" }: { cls: Classification; className?: string }) {
  const info = CLASS_INFO[cls];
  const long = info.glyph.length > 1 && info.glyph !== "book";
  return (
    <svg viewBox="0 0 40 40" className={className} role="img" aria-label={info.label}>
      <circle cx="20" cy="20" r="19" fill={info.color} stroke="rgba(0,0,0,0.25)" strokeWidth="1.5" />
      {info.glyph === "book" ? (
        <path
          d="M9 13 C13 11 17 11 20 13 C23 11 27 11 31 13 V28 C27 26 23 26 20 28 C17 26 13 26 9 28 Z M20 13 V28"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
      ) : (
        <text
          x="20"
          y="21"
          textAnchor="middle"
          dominantBaseline="central"
          fill="#fff"
          fontWeight="800"
          fontFamily="'Segoe UI', system-ui, Arial, sans-serif"
          fontSize={long ? 17 : 22}
        >
          {info.glyph}
        </text>
      )}
    </svg>
  );
}
