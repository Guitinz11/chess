"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Abertura,
  combinaBusca,
  Dificuldade,
  DIFICULDADE_LABEL,
  ESTILOS,
  estiloLabel,
  LIVRO,
} from "@/lib/openingBook";

function Dots({ n }: { n: Dificuldade }) {
  return (
    <span className="inline-flex items-center gap-0.5" title={`Dificuldade: ${DIFICULDADE_LABEL[n]}`} aria-label={`Dificuldade ${DIFICULDADE_LABEL[n]}`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={`h-1.5 w-3 rounded-full ${i <= n ? (n === 1 ? "bg-[#81b64c]" : n === 2 ? "bg-[#f0c868]" : "bg-[#e0675a]") : "bg-white/10"}`} />
      ))}
    </span>
  );
}

function Card({ a }: { a: Abertura }) {
  return (
    <Link
      href={`/aberturas/${a.id}`}
      className="group flex flex-col gap-2 rounded-lg bg-[#21201d] p-4 transition-colors hover:bg-[#2b2926]"
      data-testid="opening-card"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-white group-hover:text-[#81b64c]">{a.nome}</div>
          <div className="text-xs text-[#7c7b79]">{a.nomeEn}</div>
        </div>
        <span className="shrink-0 rounded bg-[#3c3a37] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#c3c2c1]">{a.eco}</span>
      </div>
      <div className="font-mono text-xs text-[#9e9d9b]">{a.lances}</div>
      <p className="line-clamp-2 text-sm text-[#c3c2c1]">{a.resumo}</p>
      <div className="mt-auto flex items-center gap-2 text-xs text-[#9e9d9b]">
        <Dots n={a.dificuldade} />
        <span className="rounded bg-white/5 px-1.5 py-0.5">{estiloLabel(a.estilo)}</span>
        {a.variantes.length > 0 && <span className="ml-auto">{a.variantes.length} variante{a.variantes.length > 1 ? "s" : ""}</span>}
      </div>
    </Link>
  );
}

const chip = (active: boolean) =>
  `cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
    active ? "bg-[#81b64c] text-white" : "bg-[#3c3a37] text-[#c3c2c1] hover:bg-[#4a4845]"
  }`;

/** /aberturas: livro agrupado por categoria, com busca e filtros. */
export function OpeningsList() {
  const [busca, setBusca] = useState("");
  const [dif, setDif] = useState<Dificuldade | null>(null);
  const [estilo, setEstilo] = useState<string | null>(null);

  const filtradas = useMemo(
    () => LIVRO.aberturas.filter((a) => combinaBusca(a, busca) && (dif === null || a.dificuldade === dif) && (estilo === null || a.estilo === estilo)),
    [busca, dif, estilo],
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-[1100px] flex-col gap-5 p-3 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-[#9e9d9b] hover:text-white">
            ← Início
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-3xl font-extrabold tracking-tight">
            <span aria-hidden>📖</span> Livro de Aberturas
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#9e9d9b]">
            {LIVRO.aberturas.length} aberturas e defesas, com ideias, variantes e um tabuleiro para estudar e praticar.
          </p>
        </div>
      </header>

      <section className="flex flex-col gap-3 rounded-lg bg-[#262421] p-4">
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          placeholder="Buscar por nome, variante ou ECO (ex.: Najdorf, B90, Italian)…"
          aria-label="Buscar abertura"
          className="w-full rounded bg-[#3c3a37] px-3 py-2.5 text-white outline-none placeholder:text-[#7c7b79] focus:ring-2 focus:ring-[#81b64c]"
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">Dificuldade</span>
          <button type="button" className={chip(dif === null)} onClick={() => setDif(null)}>
            Todas
          </button>
          {([1, 2, 3] as Dificuldade[]).map((d) => (
            <button key={d} type="button" className={chip(dif === d)} onClick={() => setDif(dif === d ? null : d)} aria-pressed={dif === d}>
              {DIFICULDADE_LABEL[d]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">Estilo</span>
          <button type="button" className={chip(estilo === null)} onClick={() => setEstilo(null)}>
            Todos
          </button>
          {ESTILOS.map((e) => (
            <button key={e} type="button" className={chip(estilo === e)} onClick={() => setEstilo(estilo === e ? null : e)} aria-pressed={estilo === e}>
              {estiloLabel(e)}
            </button>
          ))}
        </div>
        <div className="text-xs text-[#7c7b79]" data-testid="result-count">
          {filtradas.length} de {LIVRO.aberturas.length} aberturas
        </div>
      </section>

      {filtradas.length === 0 && (
        <div className="rounded-lg bg-[#262421] p-8 text-center text-[#9e9d9b]">Nenhuma abertura encontrada com esses filtros.</div>
      )}

      {LIVRO.categorias.map((cat) => {
        const itens = filtradas.filter((a) => a.categoria === cat.id);
        if (!itens.length) return null;
        return (
          <section key={cat.id} className="flex flex-col gap-3" data-testid={`category-${cat.id}`}>
            <div className="border-b border-white/10 pb-2">
              <h2 className="text-xl font-bold text-white">{cat.nome}</h2>
              <p className="text-sm text-[#9e9d9b]">{cat.descricao}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {itens.map((a) => (
                <Card key={a.id} a={a} />
              ))}
            </div>
          </section>
        );
      })}

      <footer className="pb-6 pt-2 text-xs text-[#7c7b79]">{LIVRO.observacao}</footer>
    </main>
  );
}
