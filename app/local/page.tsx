import type { Metadata } from "next";
import { ChessApp } from "@/components/ChessApp";

export const metadata: Metadata = { title: "Xadrez — Jogo local" };

export default function LocalPage() {
  return <ChessApp />;
}
