import type { Metadata } from "next";
import { OnlineApp } from "@/components/OnlineApp";

export const metadata: Metadata = { title: "Xadrez — Sala online" };

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <OnlineApp code={code} />;
}
