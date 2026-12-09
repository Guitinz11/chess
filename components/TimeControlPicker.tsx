"use client";

import { useState } from "react";
import { TIME_PRESETS, TimeControl } from "@/shared/protocol";

const same = (a: TimeControl | null, b: TimeControl | null) =>
  a === b || (!!a && !!b && a.initial === b.initial && a.increment === b.increment);

const INPUT = "w-20 rounded bg-[#3c3a37] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-[#81b64c]";

/** Escolha do controle de tempo: sem relógio, presets ou personalizado (minutos + incremento). */
export function TimeControlPicker({ value, onChange }: { value: TimeControl | null; onChange: (tc: TimeControl | null) => void }) {
  const presetMatch = TIME_PRESETS.find((p) => same(p.tc, value));
  const [custom, setCustom] = useState(!presetMatch);
  const [min, setMin] = useState(value ? value.initial / 60 : 5);
  const [inc, setInc] = useState(value?.increment ?? 3);

  const applyCustom = (m: number, i: number) => {
    setMin(m);
    setInc(i);
    const initial = Math.round(m * 60);
    if (initial >= 1 && initial <= 10800 && i >= 0 && i <= 180) onChange({ initial, increment: Math.round(i) });
  };

  const btn = (active: boolean) =>
    `cursor-pointer rounded px-3 py-1.5 text-sm font-semibold transition-colors ${
      active ? "bg-[#81b64c] text-white" : "bg-[#3c3a37] text-[#c3c2c1] hover:bg-[#4a4845]"
    }`;

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="Controle de tempo" className="flex flex-wrap gap-1.5">
        {TIME_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            role="radio"
            aria-checked={!custom && same(p.tc, value)}
            className={btn(!custom && same(p.tc, value))}
            onClick={() => {
              setCustom(false);
              onChange(p.tc);
            }}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          className={btn(custom)}
          onClick={() => {
            setCustom(true);
            applyCustom(min, inc);
          }}
        >
          Personalizado
        </button>
      </div>
      {custom && (
        <div className="flex items-center gap-2 text-sm">
          <input type="number" min={0.1} max={180} step="any" value={min} onChange={(e) => applyCustom(Number(e.target.value), inc)} aria-label="Minutos" className={INPUT} />
          <span className="text-[#9e9d9b]">min +</span>
          <input type="number" min={0} max={180} value={inc} onChange={(e) => applyCustom(min, Number(e.target.value))} aria-label="Incremento em segundos" className={INPUT} />
          <span className="text-[#9e9d9b]">s por lance</span>
        </div>
      )}
    </div>
  );
}
