"use client";

import { useCallback, useRef } from "react";

export type SoundType = "move" | "capture" | "check" | "end" | "notify" | "lowtime";

/** Sons simples sintetizados com Web Audio (sem arquivos, funciona offline). */
export function useSound(enabled: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);

  return useCallback(
    (type: SoundType) => {
      if (!enabled || typeof window === "undefined") return;
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = (ctxRef.current ??= new Ctor());
      if (ctx.state === "suspended") void ctx.resume();
      const now = ctx.currentTime;

      const tone = (freq: number, start: number, dur: number, gain: number, wave: OscillatorType = "triangle") => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + start);
        g.gain.setValueAtTime(0.0001, now + start);
        g.gain.exponentialRampToValueAtTime(gain, now + start + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
        osc.connect(g).connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur + 0.02);
      };

      // Clique curto de madeira: ruído filtrado.
      const knock = (start: number, freq: number, gain: number) => {
        const len = Math.floor(ctx.sampleRate * 0.06);
        const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = freq;
        filter.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.value = gain;
        src.connect(filter).connect(g).connect(ctx.destination);
        src.start(now + start);
      };

      switch (type) {
        case "move":
          knock(0, 900, 1.6);
          break;
        case "capture":
          knock(0, 700, 1.8);
          knock(0.07, 1100, 1.4);
          break;
        case "check":
          knock(0, 900, 1.4);
          tone(880, 0.02, 0.18, 0.12, "sine");
          break;
        case "end":
          tone(523.25, 0, 0.35, 0.12);
          tone(659.25, 0.12, 0.35, 0.12);
          tone(783.99, 0.24, 0.6, 0.12);
          break;
        case "lowtime":
          tone(1318.5, 0, 0.09, 0.1, "square");
          tone(1318.5, 0.14, 0.09, 0.1, "square");
          break;
        case "notify":
          tone(659.25, 0, 0.15, 0.08, "sine");
          tone(987.77, 0.1, 0.25, 0.08, "sine");
          break;
      }
    },
    [enabled],
  );
}
