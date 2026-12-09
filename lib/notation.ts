/** Letras das peças em português: Rei, Dama, Torre, Bispo, Cavalo. */
const PT: Record<string, string> = { K: "R", Q: "D", R: "T", B: "B", N: "C" };

/**
 * Converte um lance SAN (inglês) para exibição em português: "Qxd5" -> "Dxd5", "e8=Q" -> "e8=D".
 * Roques e lances de peão não mudam. O PGN exportado continua em inglês (padrão).
 */
export function localizeSan(san: string | null | undefined, pt: boolean): string {
  if (!san) return "";
  if (!pt) return san;
  return san.replace(/^[KQRBN]/, (c) => PT[c]).replace(/=([QRBN])/, (_, c: string) => "=" + PT[c]);
}
