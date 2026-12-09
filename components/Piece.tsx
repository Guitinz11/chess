import { memo } from "react";
import type { Color, PieceType } from "@/lib/chess";
import { getPieceSet, type PieceSet } from "@/lib/pieceSets";

/*
 * Peças desenhadas em SVG (viewBox 0 0 100 100), originais deste projeto.
 * Cada peça é formada por: silhueta (fill + contorno) e detalhes (linhas internas).
 * As cores de cada conjunto ficam em lib/pieceSets.ts. "neo" usa estilo flat com contorno grosso;
 * o "classic" usa traço fino, brancas vazadas e pretas sólidas com detalhes claros.
 */

interface Shape {
  body: string[]; // caminhos preenchidos
  circles?: [number, number, number][]; // círculos preenchidos (cx, cy, r)
  details?: string[]; // linhas internas
  dots?: [number, number, number][]; // pontos de detalhe (olho, narina)
}

const SHAPES: Record<PieceType, Shape> = {
  p: {
    body: [
      "M40 50 C40 62 33 70 29 77 L71 77 C67 70 60 62 60 50 Z",
      "M33 43 h34 a3.5 3.5 0 0 1 0 7 h-34 a3.5 3.5 0 0 1 0 -7 Z",
      "M25 77 h50 a4 4 0 0 1 4 4 v4 a3 3 0 0 1 -3 3 h-52 a3 3 0 0 1 -3 -3 v-4 a4 4 0 0 1 4 -4 Z",
    ],
    circles: [[50, 30, 13]],
  },
  r: {
    body: [
      "M34 40 h32 l3 33 H31 Z",
      "M27 17 h10 v7 h6.5 v-7 h13 v7 h6.5 v-7 h10 v17 a3 3 0 0 1 -3 3 H30 a3 3 0 0 1 -3 -3 Z",
      "M31 34 h38 v7 H31 Z",
      "M26 72 h48 a2 2 0 0 1 2 2 v5 H24 v-5 a2 2 0 0 1 2 -2 Z",
      "M21 79 h58 a3 3 0 0 1 3 3 v4 a2 2 0 0 1 -2 2 H20 a2 2 0 0 1 -2 -2 v-4 a3 3 0 0 1 3 -3 Z",
    ],
    details: ["M31 41 h38", "M32 72 h36"],
  },
  n: {
    body: [
      "M33 77 C30 64 36 57 45 50 C39 53 32 57 27 61 C22 65 15 61 16 54 C18 46 28 36 34 27 L33 15 L41 21 L46 12 L52 21 C70 25 82 44 78 77 Z",
      "M22 77 h56 a4 4 0 0 1 4 4 v4 a3 3 0 0 1 -3 3 h-58 a3 3 0 0 1 -3 -3 v-4 a4 4 0 0 1 4 -4 Z",
    ],
    details: ["M55 26 C66 34 71 52 69 73"],
    dots: [
      [37, 35, 3],
      [22, 55, 1.8],
    ],
  },
  b: {
    body: [
      "M50 21 C38 31 32 41 34 51 C36 58 43 61 50 61 C57 61 64 58 66 51 C68 41 62 31 50 21 Z",
      "M37 61 h26 a3.5 3.5 0 0 1 0 7 h-26 a3.5 3.5 0 0 1 0 -7 Z",
      "M41 68 C41 73 37 76 34 79 H66 C63 76 59 73 59 68 Z",
      "M25 78 h50 a4 4 0 0 1 4 4 v3 a3 3 0 0 1 -3 3 h-52 a3 3 0 0 1 -3 -3 v-3 a4 4 0 0 1 4 -4 Z",
    ],
    circles: [[50, 15, 6]],
    details: ["M54 33 L46 45", "M50 39 v0"],
  },
  q: {
    body: [
      "M19 34 L28 67 H72 L81 34 L66 51 L66 25 L57 48 L50 19 L43 48 L34 25 L34 51 Z",
      "M28 66 h44 a3.5 3.5 0 0 1 0 7 h-44 a3.5 3.5 0 0 1 0 -7 Z",
      "M25 75 h50 a4 4 0 0 1 4 4 v5 a3 3 0 0 1 -3 3 h-52 a3 3 0 0 1 -3 -3 v-5 a4 4 0 0 1 4 -4 Z",
    ],
    circles: [
      [18, 31, 5.5],
      [34, 22, 5.5],
      [50, 15, 5.5],
      [66, 22, 5.5],
      [82, 31, 5.5],
    ],
    details: ["M30 61 h40"],
  },
  k: {
    body: [
      "M46.5 5 h7 v6 h6 v7 h-6 v9 h-7 v-9 h-6 v-7 h6 Z",
      "M50 33 C42 22 18 24 18 42 C18 52 26 58 30 67 H70 C74 58 82 52 82 42 C82 24 58 22 50 33 Z",
      "M50 27 C45 31 44 39 50 52 C56 39 55 31 50 27 Z",
      "M29 66 h42 a3.5 3.5 0 0 1 0 7 h-42 a3.5 3.5 0 0 1 0 -7 Z",
      "M25 75 h50 a4 4 0 0 1 4 4 v5 a3 3 0 0 1 -3 3 h-52 a3 3 0 0 1 -3 -3 v-5 a4 4 0 0 1 4 -4 Z",
    ],
    details: ["M31 61 h38"],
  },
};

const LETTERS: Record<PieceType, string> = { k: "K", q: "Q", r: "R", b: "B", n: "N", p: "P" };

interface PieceProps {
  type: PieceType;
  color: Color;
  set?: PieceSet | string;
  className?: string;
}

function PieceSvg({ type, color, set = "neo", className }: PieceProps) {
  const def = getPieceSet(set);
  const p = def[color];
  const label = `${color === "w" ? "branca" : "preta"} ${type}`;

  if (def.kind === "letters") {
    const r = type === "p" ? 30 : 38;
    return (
      <svg viewBox="0 0 100 100" className={className} aria-label={label} role="img">
        <circle cx="50" cy="50" r={r} fill={p.fill} stroke={p.stroke} strokeWidth={p.strokeWidth} />
        <text
          x="50"
          y="51"
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="Georgia, 'Times New Roman', serif"
          fontWeight="700"
          fontSize={type === "p" ? 34 : 46}
          fill={p.detail}
        >
          {LETTERS[type]}
        </text>
      </svg>
    );
  }

  const shape = SHAPES[type];
  return (
    <svg viewBox="0 0 100 100" className={className} aria-label={label} role="img">
      <g stroke={p.stroke} strokeWidth={p.strokeWidth} strokeLinejoin="round" strokeLinecap="round" fill={p.fill}>
        {shape.body.map((d, i) => (
          <path key={i} d={d} />
        ))}
        {shape.circles?.map(([cx, cy, r], i) => (
          <circle key={i} cx={cx} cy={cy} r={r} />
        ))}
      </g>
      {shape.details && (
        <g stroke={p.detail} strokeWidth={p.strokeWidth * 0.7} strokeLinecap="round" fill="none">
          {shape.details.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
      )}
      {shape.dots?.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill={p.detail} />
      ))}
    </svg>
  );
}

export const Piece = memo(PieceSvg);
