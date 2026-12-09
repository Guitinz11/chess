"use client";

import { useEffect, useRef, useState } from "react";
import type { Color } from "@/lib/chess";
import { useGame } from "@/store/game";
import { useOnline } from "@/store/online";

const LOW_MS = 10_000;

export function formatClock(ms: number): string {
  const t = Math.max(0, ms);
  const totalSec = Math.floor(t / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  // Abaixo de 20 s mostra décimos.
  if (t < 20_000) return `${m}:${String(s).padStart(2, "0")}.${Math.floor((t % 1000) / 100)}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Mostrador do relógio. `ms` é o tempo restante no instante `at` (Date.now);
 * se `running`, conta para baixo a partir daí. Nada aqui decide o fim da partida.
 */
export function ClockFace({
  color,
  ms,
  at,
  running,
  onLow,
}: {
  color: Color;
  ms: number;
  at: number;
  running: boolean;
  /** Chamado uma vez quando o tempo, correndo, cai abaixo de 10 s. */
  onLow?: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const warned = useRef(false);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);

  const left = ms - (running ? Math.max(0, now - at) : 0);
  const low = left < LOW_MS;

  // Alerta sonoro ao cruzar 10 s; volta a valer se o tempo subir de novo (incremento, +15 s).
  useEffect(() => {
    if (!low) warned.current = false;
    else if (running && left > 0 && !warned.current) {
      warned.current = true;
      onLow?.();
    }
  }, [low, running, left, onLow]);
  const cls = running
    ? low
      ? "bg-[#e02828] text-white animate-pulse"
      : "bg-white text-[#262421]"
    : low
      ? "bg-[#5c2a26] text-[#ffb3a8]"
      : "bg-[#3c3a37] text-[#9e9d9b]";
  return (
    <div
      className={`min-w-[5.5rem] rounded-[4px] px-2.5 py-1.5 text-right font-mono text-lg font-bold tabular-nums sm:min-w-[6.5rem] sm:px-3 sm:text-xl ${cls}`}
      data-testid={`clock-${color}`}
      aria-label={`Relógio das ${color === "w" ? "brancas" : "pretas"}: ${formatClock(left)}`}
    >
      {formatClock(left)}
    </div>
  );
}

/** Relógio do modo online: o servidor manda o tempo, aqui só há a contagem visual. */
export function Clock({ color, onLow }: { color: Color; onLow?: () => void }) {
  const clock = useOnline((s) => s.clock);
  const clockAt = useOnline((s) => s.clockAt);
  const status = useOnline((s) => s.state?.status);
  if (!clock) return null;
  return <ClockFace color={color} ms={clock[color]} at={clockAt} running={clock.running === color && status === "playing"} onLow={onLow} />;
}

/** Relógio do modo local. */
export function LocalClockView({ color, onLow }: { color: Color; onLow?: () => void }) {
  const clock = useGame((s) => s.clock);
  if (!clock) return null;
  return <ClockFace color={color} ms={clock[color]} at={clock.since} running={clock.running === color} onLow={onLow} />;
}
