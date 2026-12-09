"use client";

import { useEffect, useState } from "react";
import type { Color } from "@/lib/chess";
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

/** Relógio de um jogador. O servidor manda o tempo; aqui só há a contagem regressiva visual. */
export function Clock({ color }: { color: Color }) {
  const clock = useOnline((s) => s.clock);
  const clockAt = useOnline((s) => s.clockAt);
  const status = useOnline((s) => s.state?.status);
  const [now, setNow] = useState(() => performance.now());
  const running = clock?.running === color && status === "playing";

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [running]);

  if (!clock) return null;
  const ms = clock[color] - (running ? Math.max(0, now - clockAt) : 0);
  const low = ms < LOW_MS;
  const cls = running
    ? low
      ? "bg-[#e02828] text-white animate-pulse"
      : "bg-white text-[#262421]"
    : low
      ? "bg-[#5c2a26] text-[#ffb3a8]"
      : "bg-[#3c3a37] text-[#9e9d9b]";
  return (
    <div
      className={`min-w-[6.5rem] rounded-[4px] px-3 py-1.5 text-right font-mono text-xl font-bold tabular-nums ${cls}`}
      data-testid={`clock-${color}`}
      aria-label={`Relógio das ${color === "w" ? "brancas" : "pretas"}: ${formatClock(ms)}`}
    >
      {formatClock(ms)}
    </div>
  );
}
