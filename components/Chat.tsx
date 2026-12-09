"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_CHAT_LENGTH } from "@/shared/protocol";
import { useOnline } from "@/store/online";

/** Chat da sala. Mensagens são texto puro: o React escapa tudo, nunca renderizamos HTML. */
export function Chat() {
  const chat = useOnline((s) => s.chat);
  const send = useOnline((s) => s.sendChat);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length]);

  const color = (from: string) =>
    from === "w" ? "text-[#e9e7e4]" : from === "b" ? "text-[#a19e9b]" : from === "system" ? "text-[#81b64c]" : "text-[#7fa6d9]";

  return (
    <div className="flex h-56 flex-col overflow-hidden rounded-md bg-[#21201d]">
      <div className="border-b border-white/5 px-4 py-2 text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">Chat</div>
      <div ref={listRef} className="flex-1 space-y-1 overflow-y-auto px-3 py-2 text-sm" data-testid="chat-list" aria-live="polite">
        {chat.length === 0 && <div className="text-[#7c7b79]">Nenhuma mensagem.</div>}
        {chat.map((m) =>
          m.from === "system" ? (
            <div key={m.id} className="text-xs italic text-[#81b64c]">
              {m.text}
            </div>
          ) : (
            <div key={m.id} className="break-words">
              <span className={`font-semibold ${color(m.from)}`}>
                {m.name}
                {m.from === "spectator" ? " (espectador)" : ""}:
              </span>{" "}
              <span className="text-[#c3c2c1]">{m.text}</span>
            </div>
          ),
        )}
      </div>
      <form
        className="flex gap-1 border-t border-white/5 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
          setText("");
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, MAX_CHAT_LENGTH))}
          maxLength={MAX_CHAT_LENGTH}
          placeholder="Escreva uma mensagem…"
          aria-label="Mensagem do chat"
          className="min-w-0 flex-1 rounded bg-[#3c3a37] px-2 py-1.5 text-sm text-white outline-none placeholder:text-[#7c7b79] focus:ring-1 focus:ring-[#81b64c]"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="cursor-pointer rounded bg-[#81b64c] px-3 text-sm font-bold text-white hover:bg-[#a3d160] disabled:cursor-default disabled:opacity-40"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
