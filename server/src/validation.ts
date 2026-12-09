/** Validação e sanitização de tudo que vem do cliente. Nunca confiar no cliente. */
import {
  ColorChoice,
  MAX_CHAT_LENGTH,
  MAX_NAME_LENGTH,
  MovePayload,
  ROOM_CODE_RE,
  TimeControl,
} from "../../shared/protocol";

// Caracteres de controle, marcas de direção bidi e "<>" (nunca renderizamos HTML, mas não há motivo para aceitá-los).
const UNSAFE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩<>]/g;

export function sanitizeName(input: unknown): string {
  if (typeof input !== "string") return "Jogador";
  const clean = input.replace(UNSAFE, "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH).trim();
  return clean || "Jogador";
}

export function sanitizeChat(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const clean = input
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, "")
    .trim()
    .slice(0, MAX_CHAT_LENGTH);
  return clean ? clean : null;
}

export function parseRoomCode(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const code = input.trim().toUpperCase();
  return ROOM_CODE_RE.test(code) ? code : null;
}

const SQUARE = /^[a-h][1-8]$/;

export function parseMove(input: unknown): MovePayload | null {
  if (!input || typeof input !== "object") return null;
  const { from, to, promotion } = input as Record<string, unknown>;
  if (typeof from !== "string" || typeof to !== "string" || !SQUARE.test(from) || !SQUARE.test(to)) return null;
  if (promotion === undefined || promotion === null) return { from, to };
  if (promotion !== "q" && promotion !== "r" && promotion !== "b" && promotion !== "n") return null;
  return { from, to, promotion };
}

export function parseColorChoice(input: unknown): ColorChoice {
  return input === "b" || input === "random" ? input : "w";
}

/** Tempo inicial entre 1 s e 3 h; incremento entre 0 e 180 s. null = sem relógio. */
export function parseTimeControl(input: unknown): TimeControl | null | undefined {
  if (input === null || input === undefined) return null;
  if (typeof input !== "object") return undefined;
  const { initial, increment } = input as Record<string, unknown>;
  if (typeof initial !== "number" || typeof increment !== "number") return undefined;
  if (!Number.isInteger(initial) || !Number.isInteger(increment)) return undefined;
  if (initial < 1 || initial > 10800 || increment < 0 || increment > 180) return undefined;
  return { initial, increment };
}

export function parseToken(input: unknown): string | null {
  return typeof input === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(input) ? input : null;
}
