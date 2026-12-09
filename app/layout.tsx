import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Xadrez",
  description: "Xadrez para dois jogadores: no mesmo computador ou online por link.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
