/**
 * Uma sala online. Guarda a partida (motor compartilhado), os jogadores, o relógio e o chat.
 * Toda regra é decidida aqui; a camada Socket.IO (server.ts) só repassa eventos e transmite o estado.
 */
import { randomBytes } from "node:crypto";
import { Color, Game } from "../../shared/chess";
import {
  ChatMessage,
  ClockState,
  DRAW_OFFER_COOLDOWN_PLIES,
  MovePayload,
  OnlineResult,
  PlayedMove,
  RoomState,
  TimeControl,
} from "../../shared/protocol";

export interface Seat {
  token: string;
  name: string;
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number | null;
  lastDrawOfferPly: number;
}

export interface RoomOptions {
  /** Tempo de desconexão a partir do qual o adversário pode reivindicar (ms). */
  abandonMs: number;
  now?: () => number;
  /** Chamado quando o relógio acaba sem lance (para o servidor transmitir). */
  onFlag?: (room: Room) => void;
}

export type ActionResult = { ok: true } | { ok: false; error: string };

const opposite = (c: Color): Color => (c === "w" ? "b" : "w");
const MAX_CHAT_HISTORY = 100;

export function newToken(): string {
  return randomBytes(18).toString("base64url");
}

function pgnDate(d: Date): string {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

/** Tem material para dar mate? Peão, torre, dama ou duas peças menores. (Usado na queda de bandeira.) */
export function hasMatingMaterial(game: Game, color: Color): boolean {
  let minors = 0;
  for (const row of game.board()) {
    for (const p of row) {
      if (!p || p.color !== color || p.type === "k") continue;
      if (p.type === "p" || p.type === "r" || p.type === "q") return true;
      minors++;
    }
  }
  return minors >= 2;
}

export class Room {
  seats: Record<Color, Seat | null> = { w: null, b: null };
  spectators = new Map<string, string>(); // socketId -> nome
  game = new Game();
  status: "waiting" | "playing" | "over" = "waiting";
  gameNumber = 1;
  result: OnlineResult | null = null;
  drawOffer: Color | null = null;
  rematchOffer: Color | null = null;
  chat: ChatMessage[] = [];
  lastActivity: number;
  date: string;

  // Relógio: tempo restante (ms) no instante `since` para a cor que está correndo.
  remaining: Record<Color, number> = { w: 0, b: 0 };
  running: Color | null = null;
  since = 0;
  private flagTimer: ReturnType<typeof setTimeout> | null = null;
  private chatId = 0;
  private readonly now: () => number;

  constructor(
    public readonly code: string,
    public readonly creatorIp: string,
    public readonly timeControl: TimeControl | null,
    private readonly opts: RoomOptions,
  ) {
    this.now = opts.now ?? Date.now;
    this.lastActivity = this.now();
    this.date = pgnDate(new Date(this.now()));
    this.resetClock();
  }

  touch() {
    this.lastActivity = this.now();
  }

  // ---------------------------------------------------------------- jogadores

  seatOf(token: string): Color | null {
    if (this.seats.w?.token === token) return "w";
    if (this.seats.b?.token === token) return "b";
    return null;
  }

  colorOfSocket(socketId: string): Color | null {
    if (this.seats.w?.socketId === socketId) return "w";
    if (this.seats.b?.socketId === socketId) return "b";
    return null;
  }

  freeSeat(): Color | null {
    if (!this.seats.w) return "w";
    if (!this.seats.b) return "b";
    return null;
  }

  sit(color: Color, name: string, socketId: string): Seat {
    const seat: Seat = { token: newToken(), name, socketId, connected: true, disconnectedAt: null, lastDrawOfferPly: -Infinity };
    this.seats[color] = seat;
    this.touch();
    if (this.seats.w && this.seats.b && this.status === "waiting") this.status = "playing";
    return seat;
  }

  reconnect(color: Color, socketId: string) {
    const seat = this.seats[color]!;
    seat.socketId = socketId;
    seat.connected = true;
    seat.disconnectedAt = null;
    this.touch();
  }

  disconnect(socketId: string): Color | null {
    this.spectators.delete(socketId);
    const color = this.colorOfSocket(socketId);
    if (!color) return null;
    const seat = this.seats[color]!;
    seat.connected = false;
    seat.socketId = null;
    seat.disconnectedAt = this.now();
    this.touch();
    return color;
  }

  /** Sockets conectados (jogadores e espectadores). */
  socketIds(): string[] {
    const ids = [...this.spectators.keys()];
    for (const c of ["w", "b"] as Color[]) {
      const s = this.seats[c];
      if (s?.socketId) ids.push(s.socketId);
    }
    return ids;
  }

  // ---------------------------------------------------------------- relógio

  private resetClock() {
    this.stopFlagTimer();
    const ms = (this.timeControl?.initial ?? 0) * 1000;
    this.remaining = { w: ms, b: ms };
    this.running = null;
    this.since = this.now();
  }

  /** Tempo restante agora (ms) de uma cor. */
  timeLeft(color: Color): number {
    const r = this.remaining[color];
    return this.running === color ? r - (this.now() - this.since) : r;
  }

  clockState(): ClockState | null {
    if (!this.timeControl) return null;
    return {
      w: Math.max(0, this.timeLeft("w")),
      b: Math.max(0, this.timeLeft("b")),
      running: this.running,
      serverNow: this.now(),
    };
  }

  private stopFlagTimer() {
    if (this.flagTimer) clearTimeout(this.flagTimer);
    this.flagTimer = null;
  }

  private startClock(color: Color) {
    this.running = color;
    this.since = this.now();
    this.stopFlagTimer();
    const left = this.remaining[color];
    this.flagTimer = setTimeout(() => {
      if (this.checkFlag()) this.opts.onFlag?.(this);
    }, Math.max(0, left) + 5);
  }

  private stopClock() {
    if (this.running) {
      this.remaining[this.running] = this.timeLeft(this.running);
      this.running = null;
    }
    this.stopFlagTimer();
  }

  /** Verifica se o relógio de quem está na vez acabou. Encerra a partida se sim. */
  checkFlag(): boolean {
    if (this.status !== "playing" || !this.timeControl || !this.running) return false;
    const color = this.running;
    if (this.timeLeft(color) > 0) return false;
    this.remaining[color] = 0;
    const winner = opposite(color);
    // Quem tem tempo mas não tem material para dar mate não vence: empate.
    this.finish(
      hasMatingMaterial(this.game, winner)
        ? { result: winner === "w" ? "1-0" : "0-1", reason: "timeout", winner }
        : { result: "1/2-1/2", reason: "timeout-insufficient", winner: null },
    );
    return true;
  }

  // ---------------------------------------------------------------- partida

  private finish(result: OnlineResult) {
    this.stopClock();
    this.status = "over";
    this.result = result;
    this.drawOffer = null;
    this.rematchOffer = null;
    this.touch();
  }

  private engineResult(): OnlineResult | null {
    const g = this.game;
    if (g.isCheckmate()) {
      const winner = opposite(g.turn());
      return { result: winner === "w" ? "1-0" : "0-1", reason: "checkmate", winner };
    }
    const draw = g.drawReason();
    return draw ? { result: "1/2-1/2", reason: draw, winner: null } : null;
  }

  /** Valida e aplica um lance. Só o jogador da vez move, e só se o motor aceitar. */
  move(color: Color, payload: MovePayload): { ok: true; move: PlayedMove } | { ok: false; error: string } {
    if (this.status !== "playing") return { ok: false, error: "A partida não está em andamento." };
    if (this.game.turn() !== color) return { ok: false, error: "Não é a sua vez." };
    // O relógio pode ter acabado entre o último tique e este lance.
    if (this.checkFlag()) return { ok: false, error: "Seu tempo acabou." };
    const piece = this.game.get(payload.from);
    if (!piece || piece.color !== color) return { ok: false, error: "Você só pode mover as suas peças." };
    const m = this.game.move(payload);
    if (!m) return { ok: false, error: "Lance ilegal." };

    this.drawOffer = null;
    if (this.timeControl) {
      if (this.running === color) {
        this.remaining[color] = this.timeLeft(color) + this.timeControl.increment * 1000;
      }
      // O relógio só começa depois do 1º lance das brancas (que não gasta tempo).
      this.running = null;
    }
    const over = this.engineResult();
    if (over) this.finish(over);
    else if (this.timeControl) this.startClock(opposite(color));
    this.touch();
    return { ok: true, move: { from: m.from, to: m.to, promotion: m.promotion, san: m.san } };
  }

  resign(color: Color): ActionResult {
    if (this.status !== "playing") return { ok: false, error: "A partida não está em andamento." };
    const winner = opposite(color);
    this.finish({ result: winner === "w" ? "1-0" : "0-1", reason: "resign", winner });
    return { ok: true };
  }

  canOfferDraw(color: Color): boolean {
    const seat = this.seats[color];
    return (
      this.status === "playing" &&
      !!seat &&
      this.drawOffer === null &&
      this.game.history().length - seat.lastDrawOfferPly >= DRAW_OFFER_COOLDOWN_PLIES
    );
  }

  offerDraw(color: Color): ActionResult {
    if (!this.canOfferDraw(color)) return { ok: false, error: "Você só pode oferecer empate uma vez a cada 5 lances." };
    this.drawOffer = color;
    this.seats[color]!.lastDrawOfferPly = this.game.history().length;
    this.touch();
    return { ok: true };
  }

  respondDraw(color: Color, accept: boolean): ActionResult {
    if (this.status !== "playing" || this.drawOffer !== opposite(color)) return { ok: false, error: "Não há oferta de empate." };
    if (accept) this.finish({ result: "1/2-1/2", reason: "agreement", winner: null });
    else this.drawOffer = null;
    this.touch();
    return { ok: true };
  }

  /** Adversário desconectado há mais que abandonMs? */
  canClaim(color: Color): boolean {
    const opp = this.seats[opposite(color)];
    return (
      this.status === "playing" &&
      !!opp &&
      !opp.connected &&
      opp.disconnectedAt !== null &&
      this.now() - opp.disconnectedAt >= this.opts.abandonMs
    );
  }

  claim(color: Color, kind: "win" | "draw"): ActionResult {
    if (!this.canClaim(color)) return { ok: false, error: "O adversário não está ausente há tempo suficiente." };
    this.finish(
      kind === "win"
        ? { result: color === "w" ? "1-0" : "0-1", reason: "abandon", winner: color }
        : { result: "1/2-1/2", reason: "abandon-draw", winner: null },
    );
    return { ok: true };
  }

  offerRematch(color: Color): ActionResult {
    if (this.status !== "over") return { ok: false, error: "A revanche só pode ser pedida ao fim da partida." };
    if (this.rematchOffer === opposite(color)) return this.respondRematch(color, true);
    this.rematchOffer = color;
    this.touch();
    return { ok: true };
  }

  /** Revanche aceita: nova partida na mesma sala com as cores trocadas. */
  respondRematch(color: Color, accept: boolean): ActionResult {
    if (this.status !== "over" || this.rematchOffer !== opposite(color)) return { ok: false, error: "Não há pedido de revanche." };
    if (!accept) {
      this.rematchOffer = null;
      return { ok: true };
    }
    const { w, b } = this.seats;
    this.seats = { w: b, b: w };
    for (const s of [this.seats.w, this.seats.b]) if (s) s.lastDrawOfferPly = -Infinity;
    this.game = new Game();
    this.gameNumber++;
    this.result = null;
    this.drawOffer = null;
    this.rematchOffer = null;
    this.status = "playing";
    this.date = pgnDate(new Date(this.now()));
    this.resetClock();
    this.addChat("system", "Sistema", "Revanche! As cores foram trocadas.");
    return { ok: true };
  }

  addChat(from: ChatMessage["from"], name: string, text: string): ChatMessage {
    const msg: ChatMessage = { id: ++this.chatId, from, name, text, at: this.now() };
    this.chat.push(msg);
    if (this.chat.length > MAX_CHAT_HISTORY) this.chat.shift();
    this.touch();
    return msg;
  }

  /** Estado completo, do ponto de vista de quem vai receber. */
  stateFor(viewer: { color: Color | null }): RoomState {
    const info = (c: Color) => {
      const s = this.seats[c];
      return s ? { name: s.name, connected: s.connected, disconnectedAt: s.disconnectedAt } : null;
    };
    return {
      code: this.code,
      status: this.status,
      gameNumber: this.gameNumber,
      players: { w: info("w"), b: info("b") },
      spectators: this.spectators.size,
      you: { role: viewer.color ? "player" : "spectator", color: viewer.color },
      startFen: this.game.startFen(),
      moves: this.game.history().map((m) => ({ from: m.from, to: m.to, promotion: m.promotion, san: m.san })),
      fen: this.game.fen(),
      timeControl: this.timeControl,
      clock: this.clockState(),
      result: this.result,
      drawOffer: this.drawOffer,
      rematchOffer: this.rematchOffer,
      canOfferDraw: viewer.color ? this.canOfferDraw(viewer.color) : false,
      canClaim: viewer.color ? this.canClaim(viewer.color) : false,
      chat: this.chat,
      date: this.date,
    };
  }

  dispose() {
    this.stopFlagTimer();
  }
}
