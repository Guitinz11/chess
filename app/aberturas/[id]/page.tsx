import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OpeningView } from "@/components/openings/OpeningView";
import { getAbertura, LIVRO } from "@/lib/openingBook";

/** Todas as aberturas são geradas no build (sem rede, sem servidor). */
export function generateStaticParams() {
  return LIVRO.aberturas.map((a) => ({ id: a.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const a = getAbertura(id);
  return { title: a ? `Xadrez — ${a.nome}` : "Xadrez — Livro de Aberturas" };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const abertura = getAbertura(id);
  if (!abertura) notFound();
  return <OpeningView abertura={abertura} />;
}
