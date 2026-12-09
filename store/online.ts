"use client";

/**
 * Conexão com o servidor do modo online. O servidor é a autoridade: este store só envia intenções
 * e espelha o estado recebido (a partida em si é espelhada no useGame via syncOnline).
 */
import { create } from "zustand";
import { io, Socket } from "socket.io-client";
import type {
  ChatMessage,
  ClientToServerEvents,
  ClockState,
  CreateRoomPayload,
  JoinResult,
  MovePayload,
  RoomState,
  ServerToClientEvents,
} from "@/shared/protocol";
import { useGame } from "./game";

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export type ConnStatus = "idle" | "connecting" | "connected" | "reconnecting" | "failed";

const TOKENS_KEY = "xadrez:online:tokens";
const NAME_KEY = "xadrez:online:name";
const MAX_SAVED_TOKENS = 20;

/**
 * URL do servidor: NEXT_PUBLIC_SERVER_URL; "same-origin" quando site e servidor rodam no mesmo processo
 * (deploy no Render); por padrão, o mesmo host da página na porta 4000 (desenvolvimento e rede local).
 */
export function serverUrl(): string {
  const env = process.env.NEXT_PUBLIC_SERVER_URL;
  if (env === "same-origin") return location.origin;
  if (env) return env.replace(/\/$/, "");
  return `${location.protocol}//${location.hostname}:4000`;
}

// ---- Token anônimo por sala (localStorage). Só serve para voltar à mesma cor.
function readTokens(): Record<string, string> {
  try {
    const t = JSON.parse(localStorage.getItem(TOKENS_KEY) || "{}");
    return t && typeof t === "object" ? t : {};
  } catch {
    return {};
  }
}
export function tokenFor(code: string): string | undefined {
  return readTokens()[code];
}
function saveToken(code: string, token: string) {
  const t = readTokens();
  delete t[code];
  t[code] = token;
  const keys = Object.keys(t);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_SAVED_TOKENS))) delete t[k];
  try {
    localStorage.setItem(TOKENS_KEY, JSON.stringify(t));
  } catch {
    // sem armazenamento: só não reconecta após recarregar
  }
}

export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || "";
  } catch {
    return "";
  }
}
function saveName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // ignora
  }
}

interface OnlineStore {
  conn: ConnStatus;
  /** Sala atual (código), quando já entrou. */
  code: string | null;
  joinedAs: JoinResult | null;
  state: RoomState | null;
  clock: ClockState | null;
  /** Date.now() no recebimento do relógio (a contagem local parte daqui). */
  clockAt: number;
  chat: ChatMessage[];
  /** Mensagem curta para o usuário (erro do servidor, lance recusado). */
  notice: { text: string; id: number } | null;
  /** Aumenta a cada evento que merece som de aviso (oferta, mensagem, adversário entrou). */
  notifyId: number;
  /** A sala deixou de existir no servidor (ex.: servidor reiniciado). */
  lost: string | null;

  createRoom: (p: CreateRoomPayload) => Promise<JoinResult>;
  joinRoom: (code: string, name?: string) => Promise<JoinResult>;
  leave: () => void;
  move: (m: { from: string; to: string; promotion?: "q" | "r" | "b" | "n" }) => void;
  resign: () => void;
  offerDraw: () => void;
  respondDraw: (accept: boolean) => void;
  offerRematch: () => void;
  respondRematch: (accept: boolean) => void;
  claim: (kind: "win" | "draw") => void;
  abort: () => void;
  offerTakeback: () => void;
  respondTakeback: (accept: boolean) => void;
  addTime: () => void;
  sendChat: (text: string) => void;
  clearNotice: () => void;
}

let socket: ClientSocket | null = null;
let noticeId = 0;
/** Nome usado para reentrar como espectador após reconectar (jogadores usam o token). */
let rejoinName: string | undefined;

export const useOnline = create<OnlineStore>()((set, get) => {
  const notice = (text: string) => set({ notice: { text, id: ++noticeId } });

  const applyState = (s: RoomState) => {
    const prev = get().state;
    let notify = 0;
    if (prev) {
      const me = s.you.color;
      const opp = me === "w" ? "b" : me === "b" ? "w" : null;
      if (opp && s.drawOffer === opp && prev.drawOffer !== opp) notify++;
      if (opp && s.rematchOffer === opp && prev.rematchOffer !== opp) notify++;
      if (opp && s.takebackOffer === opp && prev.takebackOffer !== opp) notify++;
      if (prev.status === "waiting" && s.status === "playing") notify++;
    }
    set({
      state: s,
      clock: s.clock,
      clockAt: Date.now(),
      chat: s.chat,
      notifyId: get().notifyId + notify,
    });
    useGame.getState().syncOnline(s);
  };

  const ensureSocket = (): ClientSocket => {
    if (socket) return socket;
    set({ conn: "connecting" });
    const s: ClientSocket = io(serverUrl(), {
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
      timeout: 8000,
    });
    socket = s;
    s.on("connect", () => {
      const wasReconnect = get().conn === "reconnecting";
      set({ conn: "connected" });
      // Depois de uma queda, volta para a sala com o mesmo token (mesma cor e posição).
      const code = get().code;
      if (wasReconnect && code) void get().joinRoom(code, rejoinName).catch((e: Error) => set({ lost: e.message }));
    });
    s.on("disconnect", (reason) => {
      if (reason === "io client disconnect") return;
      set({ conn: "reconnecting" });
    });
    s.on("connect_error", () => {
      set({ conn: get().code ? "reconnecting" : "failed" });
    });
    s.on("room:state", applyState);
    s.on("clock:update", (c) => set({ clock: c, clockAt: Date.now() }));
    s.on("game:illegal", ({ reason }) => {
      notice(reason);
      // Desfaz o lance otimista: volta ao último estado do servidor.
      const st = get().state;
      if (st) useGame.getState().syncOnline(st, { force: true });
    });
    s.on("chat:message", (m) => {
      set({ chat: [...get().chat, m].slice(-100) });
      if (m.from !== get().state?.you.color) set({ notifyId: get().notifyId + 1 });
    });
    s.on("error", ({ message }) => notice(message));
    // Latência: o servidor mede o tempo de ida e volta; basta confirmar.
    s.on("sys:ping", (ack) => {
      if (typeof ack === "function") ack();
    });
    useGame.getState().setOnlineSender((m) => {
      // Para o meu relógio na tela assim que jogo (o servidor confirma o tempo exato em seguida).
      const { clock, clockAt, state } = get();
      const me = state?.you.color;
      if (clock && me && clock.running === me) {
        const now = Date.now();
        set({ clock: { ...clock, [me]: Math.max(0, clock[me] - (now - clockAt)), running: null }, clockAt: now });
      }
      s.emit("game:move", { from: m.from, to: m.to, promotion: m.promotion as MovePayload["promotion"] });
    });
    return s;
  };

  /** Espera conectar (ou falhar) antes de emitir com ack. */
  const connected = (s: ClientSocket) =>
    new Promise<void>((resolve, reject) => {
      if (s.connected) return resolve();
      const ok = () => {
        s.off("connect_error", bad);
        resolve();
      };
      const bad = () => {
        s.off("connect", ok);
        reject(new Error(`Não foi possível conectar ao servidor (${serverUrl()}). Ele está rodando?`));
      };
      s.once("connect", ok);
      s.once("connect_error", bad);
    });

  const remember = (r: JoinResult, name?: string) => {
    if (r.token) saveToken(r.code, r.token);
    if (name) saveName(name);
    rejoinName = name;
    set({ code: r.code, joinedAs: r });
  };

  return {
    conn: "idle",
    code: null,
    joinedAs: null,
    state: null,
    clock: null,
    clockAt: 0,
    chat: [],
    notice: null,
    notifyId: 0,
    lost: null,

    createRoom: async (p) => {
      const s = ensureSocket();
      await connected(s);
      const r = await new Promise<JoinResult>((resolve, reject) =>
        s.timeout(8000).emit("room:create", p, (err, res) => {
          if (err) return reject(new Error("O servidor não respondeu."));
          if (!res.ok) return reject(new Error(res.error));
          resolve(res);
        }),
      );
      remember(r, p.name);
      return r;
    },

    joinRoom: async (code, name) => {
      const s = ensureSocket();
      await connected(s);
      const r = await new Promise<JoinResult>((resolve, reject) =>
        s.timeout(8000).emit("room:join", { code, name, token: tokenFor(code) }, (err, res) => {
          if (err) return reject(new Error("O servidor não respondeu."));
          if (!res.ok) return reject(new Error(res.error));
          resolve(res);
        }),
      );
      remember(r, name);
      return r;
    },

    leave: () => {
      socket?.disconnect();
      socket = null;
      rejoinName = undefined;
      useGame.getState().setOnlineSender(null);
      set({ conn: "idle", code: null, joinedAs: null, state: null, clock: null, chat: [], notice: null, lost: null });
    },

    move: (m) => socket?.emit("game:move", m),
    resign: () => socket?.emit("game:resign"),
    offerDraw: () => socket?.emit("game:draw-offer"),
    respondDraw: (accept) => socket?.emit("game:draw-response", { accept }),
    offerRematch: () => socket?.emit("game:rematch-offer"),
    respondRematch: (accept) => socket?.emit("game:rematch-response", { accept }),
    claim: (kind) => socket?.emit("game:claim", { kind }),
    abort: () => socket?.emit("game:abort"),
    offerTakeback: () => socket?.emit("game:takeback-offer"),
    respondTakeback: (accept) => socket?.emit("game:takeback-response", { accept }),
    addTime: () => socket?.emit("game:add-time"),
    sendChat: (text) => {
      const t = text.trim();
      if (t) socket?.emit("chat:send", { text: t });
    },
    clearNotice: () => set({ notice: null }),
  };
});
