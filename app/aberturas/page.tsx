import type { Metadata } from "next";
import { OpeningsList } from "@/components/openings/OpeningsList";

export const metadata: Metadata = { title: "Xadrez — Livro de Aberturas" };

export default function Page() {
  return <OpeningsList />;
}
