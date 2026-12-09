"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clearHistory, loadHistory, removeOnlineGame, SavedOnlineGame } from "@/lib/onlineHistory";
import { useGame } from "@/store/game";
import { Button } from "./Modal";

function download(g: SavedOnlineGame) {
  const url = URL.createObjectURL(new Blob([g.pgn], { type: "application/x-chess-pgn" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${g.white}-vs-${g.black}-${g.date.replace(/\./g, "-")}.pgn`.replace(/[^\w.-]+/g, "_");
  a.click();
  URL.revokeObjectURL(url);
}

/** Lista das partidas online salvas neste navegador. */
export function HistoryPage() {
  const router = useRouter();
  const [list, setList] = useState<SavedOnlineGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setList(loadHistory()), []);

  const review = (g: SavedOnlineGame) => {
    try {
      // Abre no modo local (substitui a partida local salva) e já inicia a revisão.
      const store = useGame.getState();
      store.hydrate();
      store.loadPgn(g.pgn);
      router.push("/local?revisar=1");
    } catch (e) {
      setError(`Não foi possível abrir: ${(e as Error).message}`);
    }
  };

  const outcomeFor = (g: SavedOnlineGame) => {
    if (g.result === "1/2-1/2") return { text: "Empate", cls: "text-[#c3c2c1]" };
    if (g.result === "*") return { text: "Abortada", cls: "text-[#9e9d9b]" };
    const won = (g.result === "1-0") === (g.myColor === "w");
    return won ? { text: "Vitória", cls: "text-[#81b64c]" } : { text: "Derrota", cls: "text-[#e0675a]" };
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold">Minhas partidas online</h1>
        <Link href="/" className="text-sm text-[#9e9d9b] hover:text-white">
          ← Início
        </Link>
      </div>
      <p className="text-sm text-[#9e9d9b]">Ficam salvas só neste navegador (até 50). Nada é guardado no servidor.</p>
      {error && <div className="rounded bg-[#5c2a26] px-3 py-2 text-sm text-[#ffb3a8]">{error}</div>}
      {list && list.length === 0 && (
        <div className="rounded-lg bg-[#262421] p-6 text-center text-[#9e9d9b]" data-testid="history-empty">
          Nenhuma partida online terminada ainda.
        </div>
      )}
      <ul className="flex flex-col gap-2" data-testid="history-list">
        {list?.map((g) => {
          const o = outcomeFor(g);
          return (
            <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-[#262421] px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-white">
                  {g.white} <span className="text-[#7c7b79]">vs</span> {g.black}
                </div>
                <div className="text-xs text-[#9e9d9b]">
                  {g.date} · {g.timeControl ?? "sem relógio"} · {Math.ceil(g.moves / 2)} lances · você de {g.myColor === "w" ? "brancas" : "pretas"}
                </div>
              </div>
              <div className="text-right">
                <div className={`font-bold ${o.cls}`}>{o.text}</div>
                <div className="text-xs text-[#9e9d9b]">
                  {g.result} {g.reason}
                </div>
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                <Button variant="primary" onClick={() => review(g)} disabled={g.moves === 0}>
                  ★ Revisar
                </Button>
                <Button onClick={() => download(g)}>⤓ PGN</Button>
                <Button
                  onClick={() => {
                    removeOnlineGame(g.id);
                    setList(loadHistory());
                  }}
                  title="Apagar do histórico"
                >
                  ✕
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {list && list.length > 0 && (
        <button
          type="button"
          className="self-start text-xs text-[#9e9d9b] hover:text-white hover:underline"
          onClick={() => {
            if (confirm("Apagar todo o histórico de partidas online deste navegador?")) {
              clearHistory();
              setList([]);
            }
          }}
        >
          Apagar histórico
        </button>
      )}
    </main>
  );
}
