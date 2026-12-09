import { memo } from "react";
import { parseSquare } from "@/lib/chess";

export interface Arrow {
  from: string;
  to: string;
  color: string;
}

const UNIT = 100; // cada casa = 100 unidades no viewBox 800x800
const SHAFT = 20;
const HEAD_W = 52;
const HEAD_L = 38;

function center(square: string): [number, number] {
  const sq = parseSquare(square);
  const file = sq & 7;
  const rank = sq >> 4;
  return [file * UNIT + UNIT / 2, (7 - rank) * UNIT + UNIT / 2];
}

const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;

/** Polígono de seta reta de (sx,sy) até a ponta (tx,ty). */
function straight(sx: number, sy: number, tx: number, ty: number, startOffset: number): string {
  const len = Math.hypot(tx - sx, ty - sy);
  const ux = (tx - sx) / len;
  const uy = (ty - sy) / len;
  const nx = -uy;
  const ny = ux;
  const x0 = sx + ux * startOffset;
  const y0 = sy + uy * startOffset;
  const bx = tx - ux * HEAD_L;
  const by = ty - uy * HEAD_L;
  const w = SHAFT / 2;
  const h = HEAD_W / 2;
  return [
    pt(x0 + nx * w, y0 + ny * w),
    pt(bx + nx * w, by + ny * w),
    pt(bx + nx * h, by + ny * h),
    pt(tx, ty),
    pt(bx - nx * h, by - ny * h),
    pt(bx - nx * w, by - ny * w),
    pt(x0 - nx * w, y0 - ny * w),
  ].join(" ");
}

function ArrowShape({ arrow }: { arrow: Arrow }) {
  const [sx, sy] = center(arrow.from);
  const [ex, ey] = center(arrow.to);
  const df = Math.abs(ex - sx) / UNIT;
  const dr = Math.abs(ey - sy) / UNIT;
  const isKnight = (df === 1 && dr === 2) || (df === 2 && dr === 1);
  // A ponta para um pouco antes do centro da casa de destino.
  const tipBack = 12;

  if (!isKnight) {
    const len = Math.hypot(ex - sx, ey - sy);
    const tx = ex - ((ex - sx) / len) * tipBack;
    const ty = ey - ((ey - sy) / len) * tipBack;
    return <polygon points={straight(sx, sy, tx, ty, 20)} />;
  }

  // Seta em "L" para lances de cavalo: perna longa primeiro.
  const [cx, cy] = dr === 2 ? [sx, ey] : [ex, sy];
  const lx = cx - sx;
  const ly = cy - sy;
  const llen = Math.hypot(lx, ly);
  const ux = lx / llen;
  const uy = ly / llen;
  const w = SHAFT / 2;
  // Primeira perna: retângulo do início até além do canto (cobre a junção).
  const x0 = sx + ux * 20;
  const y0 = sy + uy * 20;
  const x1 = cx + ux * w;
  const y1 = cy + uy * w;
  const leg = [pt(x0 - uy * w, y0 + ux * w), pt(x1 - uy * w, y1 + ux * w), pt(x1 + uy * w, y1 - ux * w), pt(x0 + uy * w, y0 - ux * w)].join(" ");
  const len2 = Math.hypot(ex - cx, ey - cy);
  const tx = ex - ((ex - cx) / len2) * tipBack;
  const ty = ey - ((ey - cy) / len2) * tipBack;
  return (
    <>
      <polygon points={leg} />
      <polygon points={straight(cx, cy, tx, ty, 0)} />
    </>
  );
}

/** Camada SVG das setas, no referencial do tabuleiro (gira junto com ele). */
function ArrowsLayer({ arrows }: { arrows: Arrow[] }) {
  return (
    <svg viewBox="0 0 800 800" className="pointer-events-none absolute inset-0 z-20 h-full w-full">
      {arrows.map((a, i) => (
        <g key={`${a.from}-${a.to}-${i}`} fill={a.color} opacity={0.8}>
          <ArrowShape arrow={a} />
        </g>
      ))}
    </svg>
  );
}

export const Arrows = memo(ArrowsLayer);
