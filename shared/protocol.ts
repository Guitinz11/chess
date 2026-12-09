/**
 * Protocolo do modo online (Socket.IO), compartilhado entre cliente e servidor.
 * O servidor é a autoridade: guarda a partida, valida os lances com o motor e decide o fim de jogo.
 */
import type { Color, GameResult } from "./chess/types";

/** Alfabeto dos códigos de sala: sem O/0 e I/1 (e sem L, que lembra 1). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export const MAX_NAME_LENGTH = 20;
export const MAX_CHAT_LENGTH = 300;
/** Um jogador pode oferecer empate de novo só depois de 5 lances seus (10 meio-lances). */
export const DRAW_OFFER_COOLDOWN_PLIES = 10;
/** Com relógio: a partida é abortada se alguém não fizer o 1º lance neste prazo. */
export const ABORT_MS = 30_000;
/** "Dar tempo": segundos somados ao relógio do adversário a cada clique. */
export const ADD_TIME_MS = 15_000;
/** Compensação máxima de atraso de rede por lance (ms). */
export const LAG_COMP_MAX_MS = 500;

export interface TimeControl {
  /** Tempo inicial em segundos. */
  initial: number;
  /** Incremento por lance em segundos. */
  increment: number;
}

export const TIME_PRESETS: { label: string; tc: TimeControl | null }[] = [
  { label: "Sem relógio", tc: null },
  { label: "3+0", tc: { initial: 180, increment: 0 } },
  { label: "5+0", tc: { initial: 300, increment: 0 } },
  { label: "10+0", tc: { initial: 600, increment: 0 } },
  { label: "15+10", tc: { initial: 900, increment: 10 } },
];

/** Formato da tag PGN TimeControl: "300+0". */
export const timeControlTag = (tc: TimeControl) => `${tc.initial}+${tc.increment}`;

export type ColorChoice = "w" | "b" | "random";

export type OnlineEndReason =
  | "checkmate"
  | "stalemate"
  | "insufficient"
  | "fifty"
  | "repetition"
  | "resign"
  | "agreement"
  | "timeout"
  | "timeout-insufficient"
  | "abandon"
  | "abandon-draw"
  | "aborted";

export interface OnlineResult {
  result: GameResult;
  reason: OnlineEndReason;
  winner: Color | null;
}

export interface MovePayload {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n";
}

export interface PlayedMove extends MovePayload {
  san: string;
}

export interface PlayerInfo {
  name: string;
  connected: boolean;
  /** Desde quando está desconectado (ms, relógio do servidor), ou null. */
  disconnectedAt: number | null;
}

export interface ClockState {
  /** Tempo restante (ms) no instante `serverNow`. */
  w: number;
  b: number;
  /** Cor cujo relógio está correndo, ou null (parado). */
  running: Color | null;
  serverNow: number;
}

export interface ChatMessage {
  id: number;
  /** "w"/"b" para jogadores, "spectator" para espectadores, "system" para avisos. */
  from: Color | "spectator" | "system";
  name: string;
  /** Texto puro (o cliente renderiza como texto, nunca como HTML). */
  text: string;
  at: number;
}

export type RoomStatus = "waiting" | "playing" | "over";

/** Estado completo da sala, enviado a quem entra, reconecta e após cada mudança. */
export interface RoomState {
  code: string;
  status: RoomStatus;
  /** Número da partida na sala (aumenta a cada revanche). */
  gameNumber: number;
  players: Record<Color, PlayerInfo | null>;
  spectators: number;
  you: { role: "player" | "spectator"; color: Color | null };
  startFen: string;
  moves: PlayedMove[];
  fen: string;
  timeControl: TimeControl | null;
  clock: ClockState | null;
  result: OnlineResult | null;
  drawOffer: Color | null;
  rematchOffer: Color | null;
  /** Quem pediu para voltar o último lance (aguardando resposta). */
  takebackOffer: Color | null;
  /** Você pode pedir para voltar lance agora (já jogou e não pediu de novo nesta posição). */
  canTakeback: boolean;
  /** Se você pode oferecer empate agora (limite de 1 oferta a cada 5 lances). */
  canOfferDraw: boolean;
  /** O adversário está desconectado há mais de 60 s: você pode reivindicar vitória ou empate. */
  canClaim: boolean;
  /** Você pode abortar a partida (antes de cada lado fazer o 1º lance). */
  canAbort: boolean;
  /** Com relógio: ms até a partida ser abortada por falta do 1º lance (null = não se aplica). */
  abortIn: number | null;
  chat: ChatMessage[];
  /** Data da partida (AAAA.MM.DD) para o PGN. */
  date: string;
}

export type Ack<T> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

export interface CreateRoomPayload {
  name: string;
  color: ColorChoice;
  timeControl: TimeControl | null;
}

export interface JoinRoomPayload {
  code: string;
  name?: string;
  /** Token anônimo salvo no localStorage, para voltar à mesma cor ao reconectar. */
  token?: string;
}

export interface JoinResult {
  code: string;
  token: string | null;
  role: "player" | "spectator";
  color: Color | null;
}

export interface ClientToServerEvents {
  "room:create": (p: CreateRoomPayload, ack: Ack<JoinResult>) => void;
  "room:join": (p: JoinRoomPayload, ack: Ack<JoinResult>) => void;
  "game:move": (p: MovePayload) => void;
  "game:resign": () => void;
  "game:draw-offer": () => void;
  "game:draw-response": (p: { accept: boolean }) => void;
  "game:rematch-offer": () => void;
  "game:rematch-response": (p: { accept: boolean }) => void;
  /** Pedir para voltar o seu último lance (o adversário aceita ou recusa). */
  "game:takeback-offer": () => void;
  "game:takeback-response": (p: { accept: boolean }) => void;
  /** Adversário desconectado há mais de 60 s: reivindicar vitória ou declarar empate. */
  "game:claim": (p: { kind: "win" | "draw" }) => void;
  /** Abortar a partida antes dos primeiros lances (sem resultado). */
  "game:abort": () => void;
  /** Dar +15 s ao relógio do adversário. */
  "game:add-time": () => void;
  "chat:send": (p: { text: string }) => void;
}

export interface ServerToClientEvents {
  "room:state": (s: RoomState) => void;
  "game:moved": (p: { move: PlayedMove; ply: number; fen: string; clock: ClockState | null }) => void;
  "game:illegal": (p: { reason: string; fen: string }) => void;
  "game:draw-offer": (p: { from: Color }) => void;
  "game:rematch-offer": (p: { from: Color }) => void;
  "game:takeback-offer": (p: { from: Color }) => void;
  "player:connection": (p: { color: Color; connected: boolean }) => void;
  "clock:update": (c: ClockState) => void;
  "game:over": (r: OnlineResult) => void;
  "chat:message": (m: ChatMessage) => void;
  error: (p: { message: string }) => void;
  /** Medição de latência: o cliente só confirma (usada na compensação de atraso). */
  "sys:ping": (ack: () => void) => void;
}
