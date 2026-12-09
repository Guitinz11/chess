"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ColorChoice,
  MAX_NAME_LENGTH,
  ROOM_CODE_LENGTH,
  ROOM_CODE_RE,
  TIME_PRESETS,
  TimeControl,
} from "@/shared/protocol";
import { savedName, useOnline } from "@/store/online";
import { Button } from "./Modal";

type View = "menu" | "create" | "join";

const CARD =
  "flex w-full cursor-pointer items-center gap-4 rounded-lg bg-[#3c3a37] px-5 py-4 text-left transition-colors hover:bg-[#4a4845]";
const INPUT = "rounded bg-[#3c3a37] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-[#81b64c]";

function Choice<T extends string>({ value, options, onChange, name }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; name: string }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={`cursor-pointer rounded px-3 py-1.5 text-sm font-semibold transition-colors ${
            value === o.v ? "bg-[#81b64c] text-white" : "bg-[#3c3a37] text-[#c3c2c1] hover:bg-[#4a4845]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Home() {
  const router = useRouter();
  const [view, setView] = useState<View>("menu");
  const [name, setName] = useState("");
  const [color, setColor] = useState<ColorChoice>("w");
  const [preset, setPreset] = useState("Sem relógio");
  const [customMin, setCustomMin] = useState(5);
  const [customInc, setCustomInc] = useState(3);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setName(savedName()), []);

  const create = async () => {
    setError(null);
    let tc: TimeControl | null;
    if (preset === "custom") {
      const initial = Math.round(customMin * 60);
      if (!(initial >= 1 && initial <= 10800) || !(customInc >= 0 && customInc <= 180)) {
        setError("Tempo personalizado: de 1 s a 180 min, incremento de 0 a 180 s.");
        return;
      }
      tc = { initial, increment: Math.round(customInc) };
    } else {
      tc = TIME_PRESETS.find((p) => p.label === preset)?.tc ?? null;
    }
    setBusy(true);
    try {
      const r = await useOnline.getState().createRoom({ name: name.trim() || "Jogador", color, timeControl: tc });
      router.push(`/sala/${r.code}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const normalized = code.trim().toUpperCase();
  const join = () => {
    // Aceita o código ou o link de convite colado.
    const fromLink = normalized.match(/SALA\/([A-Z0-9]{6})/)?.[1];
    const c = fromLink ?? normalized;
    if (!ROOM_CODE_RE.test(c)) {
      setError("Código inválido: 6 letras e números, sem O, 0, I e 1.");
      return;
    }
    router.push(`/sala/${c}`);
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" className="h-12 w-12" />
          <h1 className="text-3xl font-extrabold tracking-tight">Xadrez</h1>
        </div>

        <div className="rounded-lg bg-[#262421] p-5 shadow-xl">
          {view === "menu" && (
            <div className="flex flex-col gap-3">
              <Link href="/local" className={CARD}>
                <span className="text-3xl" aria-hidden>♟</span>
                <span>
                  <span className="block text-lg font-bold text-white">Jogar local</span>
                  <span className="text-sm text-[#9e9d9b]">Dois jogadores no mesmo computador</span>
                </span>
              </Link>
              <button type="button" className={CARD} onClick={() => setView("create")}>
                <span className="text-3xl" aria-hidden>＋</span>
                <span>
                  <span className="block text-lg font-bold text-white">Criar sala online</span>
                  <span className="text-sm text-[#9e9d9b]">Convide um amigo por link ou código</span>
                </span>
              </button>
              <button type="button" className={CARD} onClick={() => setView("join")} data-testid="join-card">
                <span className="text-3xl" aria-hidden>⇥</span>
                <span>
                  <span className="block text-lg font-bold text-white">Entrar em uma sala</span>
                  <span className="text-sm text-[#9e9d9b]">Digite o código que você recebeu</span>
                </span>
              </button>
              <Link href="/aberturas" className={CARD}>
                <span className="text-3xl" aria-hidden>📖</span>
                <span>
                  <span className="block text-lg font-bold text-white">Livro de Aberturas</span>
                  <span className="text-sm text-[#9e9d9b]">Estude e pratique as principais aberturas</span>
                </span>
              </Link>
              <Link href="/partidas" className="mt-1 text-center text-sm text-[#9e9d9b] hover:text-white hover:underline">
                Minhas partidas online →
              </Link>
            </div>
          )}

          {view === "create" && (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                void create();
              }}
            >
              <h2 className="text-xl font-bold">Criar sala online</h2>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-[#c3c2c1]">Seu nome</span>
                <input autoFocus value={name} maxLength={MAX_NAME_LENGTH} onChange={(e) => setName(e.target.value)} className={INPUT} />
              </label>
              <div className="flex flex-col gap-1.5 text-sm">
                <span className="text-[#c3c2c1]">Sua cor</span>
                <Choice
                  name="Sua cor"
                  value={color}
                  onChange={setColor}
                  options={[
                    { v: "w", label: "Brancas" },
                    { v: "b", label: "Pretas" },
                    { v: "random", label: "Aleatória" },
                  ]}
                />
              </div>
              <div className="flex flex-col gap-1.5 text-sm">
                <span className="text-[#c3c2c1]">Controle de tempo</span>
                <Choice
                  name="Controle de tempo"
                  value={preset}
                  onChange={setPreset}
                  options={[...TIME_PRESETS.map((p) => ({ v: p.label, label: p.label })), { v: "custom", label: "Personalizado" }]}
                />
                {preset === "custom" && (
                  <div className="mt-1 flex items-center gap-2">
                    <input
                      type="number"
                      min={0.1}
                      max={180}
                      step="any"
                      value={customMin}
                      onChange={(e) => setCustomMin(Number(e.target.value))}
                      aria-label="Minutos"
                      className={`${INPUT} w-20`}
                    />
                    <span className="text-[#9e9d9b]">min +</span>
                    <input
                      type="number"
                      min={0}
                      max={180}
                      value={customInc}
                      onChange={(e) => setCustomInc(Number(e.target.value))}
                      aria-label="Incremento em segundos"
                      className={`${INPUT} w-20`}
                    />
                    <span className="text-[#9e9d9b]">s por lance</span>
                  </div>
                )}
              </div>
              {error && (
                <div className="rounded bg-[#5c2a26] px-3 py-2 text-sm text-[#ffb3a8]" role="alert">
                  {error}
                </div>
              )}
              <Button type="submit" variant="primary" className="py-3 text-base" disabled={busy}>
                {busy ? "Criando…" : "Criar sala"}
              </Button>
              <button type="button" onClick={() => (setView("menu"), setError(null))} className="cursor-pointer text-sm text-[#9e9d9b] hover:underline">
                ← Voltar
              </button>
            </form>
          )}

          {view === "join" && (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                join();
              }}
            >
              <h2 className="text-xl font-bold">Entrar em uma sala</h2>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-[#c3c2c1]">Código da sala (ou link)</span>
                <input
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="ABC234"
                  className={`${INPUT} font-mono text-lg uppercase tracking-[0.2em]`}
                  aria-describedby="code-hint"
                />
                <span id="code-hint" className="text-xs text-[#7c7b79]">
                  {ROOM_CODE_LENGTH} caracteres, sem O, 0, I e 1.
                </span>
              </label>
              {error && (
                <div className="rounded bg-[#5c2a26] px-3 py-2 text-sm text-[#ffb3a8]" role="alert">
                  {error}
                </div>
              )}
              <Button type="submit" variant="primary" className="py-3 text-base">
                Continuar
              </Button>
              <button type="button" onClick={() => (setView("menu"), setError(null))} className="cursor-pointer text-sm text-[#9e9d9b] hover:underline">
                ← Voltar
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
