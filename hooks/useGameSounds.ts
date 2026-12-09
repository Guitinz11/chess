"use client";

import { useEffect, useRef } from "react";
import { useGame } from "@/store/game";
import { useSettings } from "@/store/settings";
import { useSound } from "./useSound";

/** Toca o som da última ação da partida (lance, captura, xeque, fim), respeitando os ajustes. */
export function useGameSounds() {
  const sounds = useSettings((s) => s.sounds);
  const play = useSound(sounds);
  const lastAction = useGame((s) => s.lastAction);
  const history = useGame((s) => s.history);
  const outcome = useGame((s) => s.outcome);
  const lastSoundId = useRef(lastAction.id);

  useEffect(() => {
    if (lastAction.id === lastSoundId.current) return;
    lastSoundId.current = lastAction.id;
    if (lastAction.type === "end") return play("end");
    if (lastAction.type !== "move") return;
    const m = history[history.length - 1];
    if (!m) return;
    if (outcome) play("end");
    else if (m.san.includes("+")) play("check");
    else if (m.captured) play("capture");
    else play("move");
  }, [lastAction, history, outcome, play]);

  return play;
}
