"use client";

import { useEffect } from "react";
import { useGame } from "@/store/game";

/** Setas do teclado navegam no histórico: ← ◀, → ▶, ↑ início, ↓ fim. */
export function useKeyboardNav() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      if (document.querySelector("[role=dialog]")) return;
      const { viewPly, history, goTo } = useGame.getState();
      switch (e.key) {
        case "ArrowLeft":
          goTo(viewPly - 1);
          break;
        case "ArrowRight":
          goTo(viewPly + 1);
          break;
        case "ArrowUp":
          goTo(0);
          break;
        case "ArrowDown":
          goTo(history.length);
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
