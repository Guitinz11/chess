import type { Color } from "./chess";

export interface PiecePalette {
  fill: string;
  stroke: string;
  strokeWidth: number;
  detail: string;
}

export interface PieceSetDef {
  id: string;
  name: string;
  /** "shape" desenha as silhuetas; "letters" desenha discos com a letra da peça. */
  kind: "shape" | "letters";
  w: PiecePalette;
  b: PiecePalette;
}

export const PIECE_SETS = [
  {
    id: "neo",
    name: "Neo (padrão)",
    kind: "shape",
    w: { fill: "#f9f9f9", stroke: "#2b2a28", strokeWidth: 4, detail: "#2b2a28" },
    b: { fill: "#565352", stroke: "#1b1a19", strokeWidth: 4, detail: "#a9a6a3" },
  },
  {
    id: "classic",
    name: "Clássico",
    kind: "shape",
    w: { fill: "#ffffff", stroke: "#000000", strokeWidth: 2.6, detail: "#000000" },
    b: { fill: "#1a1a1a", stroke: "#000000", strokeWidth: 2.6, detail: "#e8e8e8" },
  },
  {
    id: "wood",
    name: "Mogno",
    kind: "shape",
    w: { fill: "#f2d6a2", stroke: "#5a3a1a", strokeWidth: 3.5, detail: "#5a3a1a" },
    b: { fill: "#7a4a24", stroke: "#2e1a0c", strokeWidth: 3.5, detail: "#d9b07a" },
  },
  {
    id: "metal",
    name: "Prata e Ouro",
    kind: "shape",
    w: { fill: "#e4e6eb", stroke: "#4b4e57", strokeWidth: 3.5, detail: "#4b4e57" },
    b: { fill: "#c9a24a", stroke: "#4a3510", strokeWidth: 3.5, detail: "#fff1c2" },
  },
  {
    id: "pastel",
    name: "Pastel",
    kind: "shape",
    w: { fill: "#fff4e0", stroke: "#8a7f72", strokeWidth: 3.5, detail: "#8a7f72" },
    b: { fill: "#8fa3c7", stroke: "#3d4a66", strokeWidth: 3.5, detail: "#eef2fa" },
  },
  {
    id: "neon",
    name: "Neon",
    kind: "shape",
    w: { fill: "#10313b", stroke: "#3be8ff", strokeWidth: 3.5, detail: "#3be8ff" },
    b: { fill: "#33102f", stroke: "#ff4fd8", strokeWidth: 3.5, detail: "#ff4fd8" },
  },
  {
    id: "letters",
    name: "Letras",
    kind: "letters",
    w: { fill: "#f9f9f9", stroke: "#2b2a28", strokeWidth: 3.5, detail: "#2b2a28" },
    b: { fill: "#3a3836", stroke: "#111111", strokeWidth: 3.5, detail: "#f2f2f2" },
  },
] as const satisfies readonly PieceSetDef[];

export type PieceSet = (typeof PIECE_SETS)[number]["id"];

export function getPieceSet(id: string): PieceSetDef {
  return PIECE_SETS.find((s) => s.id === id) ?? PIECE_SETS[0];
}

export function paletteFor(id: string, color: Color): PiecePalette {
  return getPieceSet(id)[color];
}
