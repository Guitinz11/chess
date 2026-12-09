import type { Metadata } from "next";
import { HistoryPage } from "@/components/HistoryPage";

export const metadata: Metadata = { title: "Xadrez — Minhas partidas" };

export default function Page() {
  return <HistoryPage />;
}
