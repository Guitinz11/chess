"use client";

import { ReactNode } from "react";
import { THEMES } from "@/lib/themes";
import { PIECE_SETS } from "@/lib/pieceSets";
import { ANALYSIS_DEPTH, AnalysisLevel } from "@/lib/analysis/constants";
import { AnimSpeed, useSettings, useTheme } from "@/store/settings";
import { Button, Modal } from "./Modal";
import { Piece } from "./Piece";

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-1.5 text-sm">
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${checked ? "bg-[#81b64c]" : "bg-[#4a4845]"}`}
      >
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">{title}</h3>
      {children}
    </section>
  );
}

function MiniBoard({ light, dark }: { light: string; dark: string }) {
  return (
    <div className="grid h-12 w-12 grid-cols-2 grid-rows-2 overflow-hidden rounded-sm">
      <div style={{ background: light }} />
      <div style={{ background: dark }} />
      <div style={{ background: dark }} />
      <div style={{ background: light }} />
    </div>
  );
}

const CUSTOM_FIELDS: { key: "light" | "dark" | "lastMove" | "legal" | "arrow"; label: string }[] = [
  { key: "light", label: "Casa clara" },
  { key: "dark", label: "Casa escura" },
  { key: "lastMove", label: "Último lance" },
  { key: "legal", label: "Lances possíveis" },
  { key: "arrow", label: "Setas" },
];

const LEVELS: { id: AnalysisLevel; name: string }[] = [
  { id: "fast", name: `Rápida (${ANALYSIS_DEPTH.fast})` },
  { id: "normal", name: `Normal (${ANALYSIS_DEPTH.normal})` },
  { id: "deep", name: `Profunda (${ANALYSIS_DEPTH.deep})` },
];

const SPEEDS: { id: AnimSpeed; name: string }[] = [
  { id: "fast", name: "Rápida" },
  { id: "normal", name: "Normal" },
  { id: "slow", name: "Lenta" },
];

export function SettingsModal({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const theme = useTheme();

  return (
    <Modal title="Configurações" onClose={onClose} width="max-w-xl">
      <Section title="Tema do tabuleiro">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => s.set({ themeId: t.id })}
              className={`flex cursor-pointer flex-col items-center gap-1 rounded-md p-2 text-xs transition-colors ${
                s.themeId === t.id ? "bg-[#3c3a37] ring-2 ring-[#81b64c]" : "hover:bg-[#33312e]"
              }`}
            >
              <MiniBoard light={t.light} dark={t.dark} />
              {t.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => s.set({ themeId: "custom" })}
            className={`flex cursor-pointer flex-col items-center gap-1 rounded-md p-2 text-xs transition-colors ${
              s.themeId === "custom" ? "bg-[#3c3a37] ring-2 ring-[#81b64c]" : "hover:bg-[#33312e]"
            }`}
          >
            <MiniBoard light={s.custom.light} dark={s.custom.dark} />
            Personalizado
          </button>
        </div>
      </Section>

      <Section title="Tema personalizado">
        <p className="mb-2 text-xs text-[#9e9d9b]">Alterar uma cor ativa o tema personalizado.</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
          {CUSTOM_FIELDS.map((f) => (
            <label key={f.key} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="color"
                value={s.custom[f.key]}
                onChange={(e) => s.setCustomColor(f.key, e.target.value)}
                className="h-8 w-10 cursor-pointer rounded border border-white/10 bg-transparent"
              />
              {f.label}
            </label>
          ))}
        </div>
      </Section>

      <Section title="Peças">
        <div className="grid grid-cols-2 gap-2">
          {PIECE_SETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => s.set({ pieceSet: p.id })}
              className={`flex cursor-pointer flex-col items-center gap-2 rounded-md p-2 text-xs transition-colors ${
                s.pieceSet === p.id ? "bg-[#3c3a37] ring-2 ring-[#81b64c]" : "hover:bg-[#33312e]"
              }`}
            >
              <div className="flex rounded-sm" style={{ background: theme.light }}>
                {(["k", "q", "n"] as const).map((t) => (
                  <Piece key={t} type={t} color="w" set={p.id} className="h-10 w-10" />
                ))}
                {(["b", "r", "p"] as const).map((t) => (
                  <div key={t} style={{ background: theme.dark }}>
                    <Piece type={t} color="b" set={p.id} className="h-10 w-10" />
                  </div>
                ))}
              </div>
              {p.name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Exibição e jogo">
        <Toggle label="Girar tabuleiro automaticamente" checked={s.autoRotate} onChange={(v) => s.set({ autoRotate: v })} />
        <Toggle label="Mostrar coordenadas" checked={s.showCoords} onChange={(v) => s.set({ showCoords: v })} />
        <Toggle label="Destacar último lance e xeque" checked={s.highlights} onChange={(v) => s.set({ highlights: v })} />
        <Toggle label="Animações das peças" checked={s.animations} onChange={(v) => s.set({ animations: v })} />
        <Toggle
          label="Animar rotação do tabuleiro (desligado: vira na hora)"
          checked={s.rotateAnim}
          onChange={(v) => s.set({ rotateAnim: v })}
        />
        <div className="flex items-center justify-between gap-4 py-1.5 text-sm">
          <span>Velocidade da animação</span>
          <div className="flex overflow-hidden rounded-md bg-[#3c3a37]" role="radiogroup" aria-label="Velocidade da animação">
            {SPEEDS.map((sp) => (
              <button
                key={sp.id}
                type="button"
                role="radio"
                aria-checked={s.animSpeed === sp.id}
                disabled={!s.animations}
                onClick={() => s.set({ animSpeed: sp.id })}
                className={`cursor-pointer px-3 py-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  s.animSpeed === sp.id ? "bg-[#81b64c] text-white" : "text-[#c3c2c1] hover:bg-[#4a4845]"
                }`}
              >
                {sp.name}
              </button>
            ))}
          </div>
        </div>
        <Toggle label="Sons" checked={s.sounds} onChange={(v) => s.set({ sounds: v })} />
      </Section>

      <Section title="Revisão da partida">
        <div className="flex items-center justify-between gap-4 py-1.5 text-sm">
          <span>Profundidade da análise</span>
          <div className="flex overflow-hidden rounded-md bg-[#3c3a37]" role="radiogroup" aria-label="Profundidade da análise">
            {LEVELS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={s.analysisLevel === l.id}
                onClick={() => s.set({ analysisLevel: l.id })}
                className={`cursor-pointer px-3 py-1 text-xs font-semibold transition-colors ${
                  s.analysisLevel === l.id ? "bg-[#81b64c] text-white" : "text-[#c3c2c1] hover:bg-[#4a4845]"
                }`}
              >
                {l.name}
              </button>
            ))}
          </div>
        </div>
        <Toggle label="Notação em português (R, D, T, B, C)" checked={s.ptNotation} onChange={(v) => s.set({ ptNotation: v })} />
      </Section>

      <div className="flex justify-between gap-2">
        <Button onClick={s.reset}>Restaurar padrões</Button>
        <Button variant="primary" onClick={onClose}>
          Pronto
        </Button>
      </div>
    </Modal>
  );
}
