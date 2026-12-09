"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { BoardTheme, DEFAULT_THEME, THEMES } from "@/lib/themes";

import type { PieceSet } from "@/lib/pieceSets";
import type { AnalysisLevel } from "@/lib/analysis/constants";
import type { TimeControl } from "@/shared/protocol";
export type { PieceSet };

export type AnimSpeed = "fast" | "normal" | "slow";
export const ANIM_MS: Record<AnimSpeed, number> = { fast: 120, normal: 200, slow: 320 };

export interface Settings {
  themeId: string;
  custom: BoardTheme;
  pieceSet: PieceSet;
  showCoords: boolean;
  highlights: boolean;
  animations: boolean;
  /** Animar o giro de 180° do tabuleiro. Desligado: vira na hora. */
  rotateAnim: boolean;
  animSpeed: AnimSpeed;
  sounds: boolean;
  autoRotate: boolean;
  manualFlip: boolean;
  /** Profundidade da revisão: Rápida 12, Normal 16, Profunda 20. */
  analysisLevel: AnalysisLevel;
  /** Mostrar lances com letras em português (R, D, T, B, C). O PGN continua em inglês. */
  ptNotation: boolean;
  /** Controle de tempo das partidas locais (null = sem relógio). */
  localTimeControl: TimeControl | null;
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void;
  setCustomColor: (key: "light" | "dark" | "lastMove" | "legal" | "arrow", value: string) => void;
  reset: () => void;
}

const defaults: Settings = {
  themeId: DEFAULT_THEME.id,
  custom: { ...DEFAULT_THEME, id: "custom", name: "Personalizado", lastMove: "#F7EC74", legal: "#000000" },
  pieceSet: "neo",
  showCoords: true,
  highlights: true,
  animations: true,
  rotateAnim: false,
  animSpeed: "normal",
  sounds: true,
  autoRotate: true,
  manualFlip: false,
  analysisLevel: "normal",
  ptNotation: true,
  localTimeControl: null,
};

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaults,
      set: (patch) => set(patch),
      setCustomColor: (key, value) =>
        set((s) => ({ themeId: "custom", custom: { ...s.custom, [key]: value } })),
      reset: () => set(defaults),
    }),
    { name: "xadrez:settings", version: 1 },
  ),
);

/** Converte cor hex (#rrggbb) em rgba com alfa. */
function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/** Tema efetivo (preset ou personalizado), já com transparências aplicadas. */
export function useTheme(): BoardTheme {
  const themeId = useSettings((s) => s.themeId);
  const custom = useSettings((s) => s.custom);
  if (themeId === "custom") {
    return {
      ...custom,
      lastMove: withAlpha(custom.lastMove, 0.5),
      legal: withAlpha(custom.legal, 0.16),
    };
  }
  return THEMES.find((t) => t.id === themeId) ?? DEFAULT_THEME;
}
