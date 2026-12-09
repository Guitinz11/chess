/**
 * Camada Socket.IO do modo online. Recebe eventos, valida a entrada, chama a Room e
 * transmite o estado para os jogadores e espectadores.
 */
import { createServer as createHttpServer, IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";
import { randomInt } from "node:crypto";
import { Server, Socket } from "socket.io";
import { Color } from "../../shared/chess";
import {
  ClientToServerEvents,
  JoinResult,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  ServerToClientEvents,
} from "../../shared/protocol";
import { TokenBucket } from "./rateLimit";
import { Room } from "./room";
import {
  parseColorChoice,
  parseMove,
  parseRoomCode,
  parseTimeControl,
  parseToken,
  sanitizeChat,
  sanitizeName,
} from "./validation";

export interface ChessServerOptions {
  /** Origens permitidas (CORS). "*" ou lista separada por vírgula. */
  corsOrigin?: string;
  /** Desconexão a partir da qual o adversário pode reivindicar (padrão 60 s). */
  abandonMs?: number;
  /** Salas inativas há mais que isto são removidas (padrão 30 min). */
  roomTtlMs?: number;
  cleanupIntervalMs?: number;
  /** Máximo de salas ativas criadas pelo mesmo IP. */
  maxRoomsPerIp?: number;
  /** Eventos por socket: rajada e recarga por segundo. */
  eventBurst?: number;
  eventsPerSecond?: number;
  /** Chat: rajada e mensagens por segundo. */
  chatBurst?: number;
  chatPerSecond?: number;
  /**
   * Atrás de proxy/túnel: quantos proxies confiáveis acrescentam IPs no fim do X-Forwarded-For.
   * O IP do cliente é o N-ésimo a partir da direita (os da esquerda podem ser forjados). 0 = ignora o cabeçalho.
   */
  trustProxy?: boolean | number;
  /**
   * Cabeçalho com o IP do cliente que o proxy sobrescreve (não dá para forjar), ex.: "cf-connecting-ip" no Render.
   * Tem prioridade sobre o X-Forwarded-For.
   */
  clientIpHeader?: string;
  /** Intervalo da medição de latência (ms). */
  pingIntervalMs?: number;
  /** Prazo para o 1º lance antes de abortar (só com relógio). */
  abortMs?: number;
  /** Atende as demais requisições HTTP (ex.: o Next.js, quando site e servidor rodam juntos). */
  requestHandler?: (req: IncomingMessage, res: ServerResponse) => void;
}

type IoSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

interface SocketData {
  code?: string;
  color?: Color | null;
  /** Latência estimada (ida, ms), medida pelo servidor com sys:ping. */
  lag: number;
  events: TokenBucket;
  chat: TokenBucket;
  ip: string;
}

export interface ChessServer {
  io: Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
  http: HttpServer;
  rooms: Map<string, Room>;
  listen(port: number, host?: string): Promise<number>;
  close(): Promise<void>;
  cleanup(): void;
}

export function createChessServer(options: ChessServerOptions = {}): ChessServer {
  const opts = {
    corsOrigin: "*",
    abandonMs: 60_000,
    roomTtlMs: 30 * 60_000,
    cleanupIntervalMs: 60_000,
    maxRoomsPerIp: 5,
    eventBurst: 20,
    eventsPerSecond: 10,
    chatBurst: 5,
    chatPerSecond: 0.5,
    trustProxy: false as boolean | number,
    clientIpHeader: "",
    pingIntervalMs: 5_000,
    abortMs: undefined as number | undefined,
    // Opções undefined (ex.: variável de ambiente ausente) não apagam os padrões.
    ...(Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined)) as ChessServerOptions),
  };

  const http = createHttpServer((req, res) => {
    // Rota simples de saúde para hospedagens (Render, Railway, Fly.io).
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
      return;
    }
    if (opts.requestHandler) return opts.requestHandler(req, res);
    res.writeHead(404);
    res.end();
  });
  const origin = opts.corsOrigin === "*" ? "*" : opts.corsOrigin.split(",").map((s) => s.trim());
  const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(http, {
    cors: { origin },
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });

  const rooms = new Map<string, Room>();
  const abandonTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const newCode = (): string => {
    for (;;) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
  };

  const broadcast = (room: Room) => {
    for (const id of room.socketIds()) {
      const s = io.sockets.sockets.get(id) as IoSocket | undefined;
      if (s) s.emit("room:state", room.stateFor({ color: room.colorOfSocket(id) }));
    }
  };

  const onFlag = (room: Room) => {
    if (room.result) io.to(room.code).emit("game:over", room.result);
    broadcast(room);
  };

  /** Tira o socket da sala anterior (se houver). */
  const leaveCurrent = (socket: IoSocket) => {
    const code = socket.data.code;
    if (!code) return;
    const room = rooms.get(code);
    socket.leave(code);
    socket.data.code = undefined;
    socket.data.color = undefined;
    if (!room) return;
    const color = room.disconnect(socket.id);
    if (color) io.to(code).emit("player:connection", { color, connected: false });
    broadcast(room);
  };

  const attach = (socket: IoSocket, room: Room, color: Color | null) => {
    socket.join(room.code);
    socket.data.code = room.code;
    socket.data.color = color;
  };

  const clientIp = (socket: IoSocket): string => {
    const headers = socket.handshake.headers;
    if (opts.clientIpHeader) {
      const v = headers[opts.clientIpHeader.toLowerCase()];
      const ip = (Array.isArray(v) ? v[0] : v)?.trim();
      if (ip) return ip;
    }
    const hops = opts.trustProxy === true ? 1 : Number(opts.trustProxy) || 0;
    if (hops > 0) {
      const fwd = headers["x-forwarded-for"];
      const list = (Array.isArray(fwd) ? fwd.join(",") : fwd ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      // Cada proxy confiável acrescenta o IP de quem falou com ele: o cliente real é o N-ésimo da direita.
      const ip = list[list.length - hops];
      if (ip) return ip;
    }
    return socket.handshake.address || "desconhecido";
  };

  io.on("connection", (raw) => {
    const socket = raw as IoSocket;
    socket.data.events = new TokenBucket(opts.eventBurst, opts.eventsPerSecond);
    socket.data.chat = new TokenBucket(opts.chatBurst, opts.chatPerSecond);
    socket.data.ip = clientIp(socket);
    socket.data.lag = 0;

    // Mede a latência periodicamente (média móvel da metade do tempo de ida e volta).
    const measure = () => {
      const t0 = Date.now();
      socket.timeout(4000).emit("sys:ping", (err: unknown) => {
        if (err) return;
        const oneWay = (Date.now() - t0) / 2;
        socket.data.lag = socket.data.lag ? socket.data.lag * 0.7 + oneWay * 0.3 : oneWay;
      });
    };
    measure();
    const pingTimer = setInterval(measure, opts.pingIntervalMs);
    socket.on("disconnect", () => clearInterval(pingTimer));

    /** Limite de taxa geral para todos os eventos. */
    const limited = (): boolean => {
      if (socket.data.events.take()) return false;
      socket.emit("error", { message: "Muitas ações em pouco tempo. Aguarde um instante." });
      return true;
    };
    const ackFn = (ack: unknown) => (typeof ack === "function" ? (ack as (r: unknown) => void) : () => undefined);
    const currentRoom = () => (socket.data.code ? rooms.get(socket.data.code) : undefined);
    /** Jogador sentado na sala atual (cor), ou null. */
    const myColor = (room: Room) => room.colorOfSocket(socket.id);

    socket.on("room:create", (payload, ack) => {
      const reply = ackFn(ack);
      if (limited()) return reply({ ok: false, error: "Muitas ações em pouco tempo." });
      const p = (payload ?? {}) as unknown as Record<string, unknown>;
      const tc = parseTimeControl(p.timeControl);
      if (tc === undefined) return reply({ ok: false, error: "Controle de tempo inválido." });
      const active = [...rooms.values()].filter((r) => r.creatorIp === socket.data.ip).length;
      if (active >= opts.maxRoomsPerIp) return reply({ ok: false, error: "Limite de salas abertas atingido. Tente mais tarde." });

      leaveCurrent(socket);
      const choice = parseColorChoice(p.color);
      const color: Color = choice === "random" ? (randomInt(2) ? "w" : "b") : choice;
      const room = new Room(newCode(), socket.data.ip, tc, { abandonMs: opts.abandonMs, abortMs: opts.abortMs, onFlag });
      rooms.set(room.code, room);
      const seat = room.sit(color, sanitizeName(p.name), socket.id);
      attach(socket, room, color);
      const res: JoinResult = { code: room.code, token: seat.token, role: "player", color };
      reply({ ok: true, ...res });
      broadcast(room);
    });

    socket.on("room:join", (payload, ack) => {
      const reply = ackFn(ack);
      if (limited()) return reply({ ok: false, error: "Muitas ações em pouco tempo." });
      const p = (payload ?? {}) as unknown as Record<string, unknown>;
      const code = parseRoomCode(p.code);
      if (!code) return reply({ ok: false, error: "Código de sala inválido." });
      const room = rooms.get(code);
      if (!room) return reply({ ok: false, error: "Sala não encontrada. Ela pode ter expirado." });
      if (socket.data.code && socket.data.code !== code) leaveCurrent(socket);

      // Reconexão: o token devolve a mesma cor.
      const token = parseToken(p.token);
      const tokenColor = token ? room.seatOf(token) : null;
      if (tokenColor) {
        const old = room.seats[tokenColor]!.socketId;
        if (old && old !== socket.id) io.sockets.sockets.get(old)?.disconnect(true);
        room.reconnect(tokenColor, socket.id);
        attach(socket, room, tokenColor);
        clearTimeout(abandonTimers.get(`${code}:${tokenColor}`));
        reply({ ok: true, code, token, role: "player", color: tokenColor });
        io.to(code).emit("player:connection", { color: tokenColor, connected: true });
        broadcast(room);
        return;
      }

      const free = room.freeSeat();
      if (free) {
        const seat = room.sit(free, sanitizeName(p.name), socket.id);
        attach(socket, room, free);
        reply({ ok: true, code, token: seat.token, role: "player", color: free });
        room.addChat("system", "Sistema", `${seat.name} entrou na sala.`);
        broadcast(room);
        return;
      }

      // Sala cheia: entra como espectador.
      room.spectators.set(socket.id, sanitizeName(p.name));
      attach(socket, room, null);
      room.touch();
      reply({ ok: true, code, token: null, role: "spectator", color: null });
      broadcast(room);
    });

    socket.on("game:move", (payload) => {
      if (limited()) return;
      const room = currentRoom();
      if (!room) return;
      const color = myColor(room);
      const move = parseMove(payload);
      if (!color || !move) {
        socket.emit("game:illegal", { reason: color ? "Lance mal formado." : "Espectadores não podem jogar.", fen: room.game.fen() });
        return;
      }
      const r = room.move(color, move, socket.data.lag);
      if (!r.ok) {
        socket.emit("game:illegal", { reason: r.error, fen: room.game.fen() });
        if (room.result) {
          io.to(room.code).emit("game:over", room.result);
          broadcast(room);
        }
        return;
      }
      io.to(room.code).emit("game:moved", {
        move: r.move,
        ply: room.game.history().length,
        fen: room.game.fen(),
        clock: room.clockState(),
      });
      const clock = room.clockState();
      if (clock) io.to(room.code).emit("clock:update", clock);
      if (room.result) io.to(room.code).emit("game:over", room.result);
      broadcast(room);
    });

    const simple = (fn: (room: Room, color: Color) => { ok: boolean; error?: string }, after?: (room: Room, color: Color) => void) => () => {
      if (limited()) return;
      const room = currentRoom();
      if (!room) return;
      const color = myColor(room);
      if (!color) return void socket.emit("error", { message: "Somente jogadores podem fazer isso." });
      const r = fn(room, color);
      if (!r.ok) return void socket.emit("error", { message: r.error ?? "Ação inválida." });
      after?.(room, color);
      if (room.result && room.status === "over") io.to(room.code).emit("game:over", room.result);
      broadcast(room);
    };

    socket.on("game:resign", simple((room, color) => room.resign(color)));
    socket.on("game:abort", simple((room, color) => room.abort(color)));
    socket.on("game:add-time", simple((room, color) => room.addTime(color)));
    socket.on(
      "game:draw-offer",
      simple(
        (room, color) => room.offerDraw(color),
        (room, color) => io.to(room.code).emit("game:draw-offer", { from: color }),
      ),
    );
    socket.on("game:draw-response", (p) => simple((room, color) => room.respondDraw(color, !!p?.accept))());
    socket.on(
      "game:rematch-offer",
      simple(
        (room, color) => room.offerRematch(color),
        (room, color) => {
          if (room.rematchOffer === color) io.to(room.code).emit("game:rematch-offer", { from: color });
        },
      ),
    );
    socket.on(
      "game:takeback-offer",
      simple(
        (room, color) => room.offerTakeback(color),
        (room, color) => io.to(room.code).emit("game:takeback-offer", { from: color }),
      ),
    );
    socket.on("game:takeback-response", (p) => simple((room, color) => room.respondTakeback(color, !!p?.accept))());
    socket.on("game:rematch-response", (p) => simple((room, color) => room.respondRematch(color, !!p?.accept))());
    socket.on("game:claim", (p) =>
      simple((room, color) => room.claim(color, p?.kind === "draw" ? "draw" : "win"))(),
    );

    socket.on("chat:send", (p) => {
      if (limited()) return;
      const room = currentRoom();
      if (!room) return;
      if (!socket.data.chat.take()) return void socket.emit("error", { message: "Calma! Espere um pouco para enviar outra mensagem." });
      const text = sanitizeChat(p?.text);
      if (!text) return;
      const color = myColor(room);
      const name = color ? room.seats[color]!.name : room.spectators.get(socket.id) ?? "Espectador";
      const msg = room.addChat(color ?? "spectator", name, text);
      io.to(room.code).emit("chat:message", msg);
    });

    socket.on("disconnect", () => {
      const room = currentRoom();
      if (!room) return;
      const color = room.disconnect(socket.id);
      if (color) {
        io.to(room.code).emit("player:connection", { color, connected: false });
        // Depois do prazo, o adversário ganha a opção de reivindicar (sem decisão automática).
        const key = `${room.code}:${color}`;
        clearTimeout(abandonTimers.get(key));
        abandonTimers.set(
          key,
          setTimeout(() => {
            abandonTimers.delete(key);
            if (rooms.get(room.code) === room) broadcast(room);
          }, opts.abandonMs + 50),
        );
      }
      broadcast(room);
    });
  });

  /** Remove salas inativas (sem eventos) há mais que roomTtlMs. */
  const cleanup = () => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (now - room.lastActivity > opts.roomTtlMs) {
        room.dispose();
        rooms.delete(code);
        for (const id of room.socketIds()) io.sockets.sockets.get(id)?.leave(code);
      }
    }
  };
  const cleanupTimer = setInterval(cleanup, opts.cleanupIntervalMs);
  cleanupTimer.unref();

  return {
    io,
    http,
    rooms,
    cleanup,
    listen: (port, host) =>
      new Promise((resolve) => {
        http.listen(port, host, () => {
          const addr = http.address();
          resolve(typeof addr === "object" && addr ? addr.port : port);
        });
      }),
    close: () =>
      new Promise((resolve) => {
        clearInterval(cleanupTimer);
        for (const t of abandonTimers.values()) clearTimeout(t);
        for (const r of rooms.values()) r.dispose();
        io.close(() => resolve());
      }),
  };
}
