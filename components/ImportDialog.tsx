"use client";

import { useState } from "react";
import { useGame } from "@/store/game";
import { Button, Modal } from "./Modal";

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const loadPgn = useGame((s) => s.loadPgn);
  const loadFen = useGame((s) => s.loadFen);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const run = (fn: (t: string) => void) => {
    try {
      fn(text.trim());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Modal title="Importar PGN ou FEN" onClose={onClose} width="max-w-lg">
      <p className="mb-2 text-sm text-[#9e9d9b]">
        Cole um PGN para carregar e revisar uma partida, ou uma FEN para começar daquela posição. A partida atual será substituída.
      </p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        rows={9}
        spellCheck={false}
        placeholder={'[Event "Casual Game"]\n...\n\n1. e4 e5 2. Nf3 Nc6 *\n\nou\n\nrnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'}
        className="w-full resize-y rounded-md border border-white/10 bg-[#1b1a18] p-3 font-mono text-xs text-[#e8e6e3] outline-none focus:border-[#81b64c]"
      />
      {error && (
        <div className="mt-2 rounded bg-[#4a2020] px-3 py-2 text-sm text-[#ffb4a8]" role="alert">
          {error}
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button onClick={onClose}>Cancelar</Button>
        <Button onClick={() => run(loadFen)} disabled={!text.trim()}>
          Carregar FEN
        </Button>
        <Button variant="primary" onClick={() => run(loadPgn)} disabled={!text.trim()}>
          Carregar PGN
        </Button>
      </div>
    </Modal>
  );
}
