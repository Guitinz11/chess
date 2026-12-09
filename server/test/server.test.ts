import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { io as connect, Socket } from "socket.io-client";
import { Game } from "../../shared/chess";
import type {
  ClientToServerEvents,
  JoinResult,
  OnlineResult,
  RoomState,
  ServerToClientEvents,
} from "../../shared/protocol";
import { ROOM_CODE_RE } from "../../shared/protocol";
import { ChessServer, createChessServer } from "../src/server";
import { hasMatingMaterial, Room } from "../src/room";
import { parseMove, parseRoomCode, parseTimeControl, sanitizeChat, sanitizeName } from "../src/validation";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: ChessServer;
let url: string;
const clients: Client[] = [];

async function start(opts = {}) {
  server = createChessServer({ abandonMs: 300, ...opts });
  const port = await server.listen(0, "127.0.0.1");
  url = `http://127.0.0.1:${port}`;
}

function client(): Promise<Client> {
  const c: Client = connect(url, { forceNew: true, transports: ["websocket"], reconnection: false });
  clients.push(c);
  return new Promise((resolve, reject) => {
    c.once("connect", () => resolve(c));
    c.once("connect_error", reject);
  });
}

/** Espera o próximo evento que satisfaça o filtro. */
function next<E extends keyof ServerToClientEvents>(
  c: Client,
  event: E,
  filter: (...args: Parameters<ServerToClientEvents[E]>) => boolean = () => true,
  timeout = 3000,
): Promise<Parameters<ServerToClientEvents[E]>[0]> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout esperando ${String(event)}`)), timeout);
    const handler = (...args: Parameters<ServerToClientEvents[E]>) => {
      if (!filter(...args)) return;
      clearTimeout(t);
      (c.off as (e: string, h: unknown) => void)(event as string, handler);
      resolve(args[0]);
    };
    (c.on as (e: string, h: unknown) => void)(event as string, handler);
  });
}

/** Espera um estado que satisfaça o filtro; considera o último já recebido (se o cliente é rastreado). */
const stateWhere = (c: Client, pred: (s: RoomState) => boolean): Promise<RoomState> => {
  const last = lastStates.get(c);
  if (last && pred(last)) return Promise.resolve(last);
  return next(c, "room:state", pred) as Promise<RoomState>;
};

function create(c: Client, name = "Ana", timeControl: { initial: number; increment: number } | null = null, color: "w" | "b" | "random" = "w") {
  return new Promise<JoinResult>((resolve, reject) =>
    c.emit("room:create", { name, color, timeControl }, (r) => (r.ok ? resolve(r) : reject(new Error(r.error)))),
  );
}

function join(c: Client, code: string, name = "Bia", token?: string) {
  return new Promise<JoinResult>((resolve, reject) =>
    c.emit("room:join", { code, name, token }, (r) => (r.ok ? resolve(r) : reject(new Error(r.error)))),
  );
}

/** Cria uma sala com dois jogadores: a = brancas, b = pretas. */
async function pair(tc: { initial: number; increment: number } | null = null) {
  const a = await client();
  const b = await client();
  const ra = await create(a, "Ana", tc);
  const playing = stateWhere(a, (s) => s.status === "playing");
  const rb = await join(b, ra.code, "Bia");
  const state = await playing;
  return { a, b, ra, rb, code: ra.code, state };
}

/** Cópia local da partida do teste, para converter SAN em {from, to}. */
let mirror = new Game();

/** Joga um lance (SAN) e espera o servidor confirmar. */
async function play(c: Client, observer: Client, san: string) {
  const m = mirror.move(san);
  if (!m) throw new Error("lance inválido no teste: " + san);
  const moved = next(observer, "game:moved", (p) => p.move.san === m.san);
  c.emit("game:move", { from: m.from, to: m.to, promotion: m.promotion });
  return moved;
}

let lastStates = new Map<Client, RoomState>();
function track(c: Client) {
  c.on("room:state", (s) => lastStates.set(c, s));
}
async function currentState(c: Client): Promise<RoomState> {
  const s = lastStates.get(c);
  if (s) return s;
  return stateWhere(c, () => true);
}

beforeEach(async () => {
  lastStates = new Map();
  mirror = new Game();
  await start();
});

afterEach(async () => {
  for (const c of clients.splice(0)) c.disconnect();
  await server.close();
});

describe("salas", () => {
  it("cria sala com código de 6 caracteres sem O/0/I/1 e quem cria joga de brancas", async () => {
    const a = await client();
    const r = await create(a);
    expect(r.code).toMatch(ROOM_CODE_RE);
    expect(r.code).not.toMatch(/[O0I1]/);
    expect(r.color).toBe("w");
    expect(r.token).toMatch(/^[A-Za-z0-9_-]{16,}$/);
  });

  it("segundo jogador entra de pretas e a partida começa", async () => {
    const a = await client();
    const b = await client();
    const ra = await create(a, "Ana");
    const sA = stateWhere(a, (s) => s.status === "playing");
    const rb = await join(b, ra.code, "Bia");
    expect(rb.color).toBe("b");
    const s = await sA;
    expect(s.players.w?.name).toBe("Ana");
    expect(s.players.b?.name).toBe("Bia");
    expect(s.you).toEqual({ role: "player", color: "w" });
  });

  it("quem cria pode escolher pretas", async () => {
    const a = await client();
    const b = await client();
    const ra = await create(a, "Ana", null, "b");
    expect(ra.color).toBe("b");
    expect((await join(b, ra.code)).color).toBe("w");
  });

  it("código inválido ou inexistente é recusado", async () => {
    const a = await client();
    await expect(join(a, "abc")).rejects.toThrow(/inválido/);
    await expect(join(a, "ZZZZZZ")).rejects.toThrow(/não encontrada/);
  });

  it("terceiro a entrar vira espectador e não pode jogar", async () => {
    const { a, code } = await pair();
    track(a);
    const c = await client();
    const rc = await join(c, code, "Caio");
    expect(rc.role).toBe("spectator");
    expect(rc.token).toBeNull();
    const illegal = next(c, "game:illegal");
    c.emit("game:move", { from: "e2", to: "e4" });
    expect((await illegal).reason).toMatch(/Espectadores/);
  });
});

describe("lances", () => {
  it("jogam uma abertura e os dois recebem os lances", async () => {
    const { a, b } = await pair();
    track(a);
    track(b);
    await play(a, b, "e4");
    await play(b, a, "e5");
    await play(a, b, "Nf3");
    const s = await stateWhere(b, (s) => s.moves.length === 3);
    expect(s.moves.map((m) => m.san)).toEqual(["e4", "e5", "Nf3"]);
    expect(s.fen).toBe("rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2");
  });

  it("lance ilegal é rejeitado", async () => {
    const { a } = await pair();
    const illegal = next(a, "game:illegal");
    a.emit("game:move", { from: "e2", to: "e5" });
    const r = await illegal;
    expect(r.reason).toMatch(/ilegal/);
    expect(r.fen).toBe(new Game().fen());
  });

  it("lance mal formado é rejeitado", async () => {
    const { a } = await pair();
    const illegal = next(a, "game:illegal");
    a.emit("game:move", { from: "z9", to: "e4" } as never);
    expect((await illegal).reason).toMatch(/mal formado/);
  });

  it("lance fora de turno é rejeitado", async () => {
    const { b } = await pair();
    const illegal = next(b, "game:illegal");
    b.emit("game:move", { from: "e7", to: "e5" });
    expect((await illegal).reason).toMatch(/vez/);
  });

  it("jogador não move peças do adversário", async () => {
    const { a, b } = await pair();
    track(a);
    track(b);
    // Vez das brancas: brancas tentam mover um peão preto.
    const illegal = next(a, "game:illegal");
    a.emit("game:move", { from: "e7", to: "e5" });
    expect((await illegal).reason).toMatch(/suas peças/);
    // Vez das pretas: pretas tentam mover peça branca.
    await play(a, b, "e4");
    const illegal2 = next(b, "game:illegal");
    b.emit("game:move", { from: "d2", to: "d4" });
    expect((await illegal2).reason).toMatch(/suas peças/);
  });

  it("partida completa até o xeque-mate (mate do pastor)", async () => {
    const { a, b } = await pair();
    track(a);
    track(b);
    const over = next(b, "game:over");
    for (const [i, san] of ["e4", "e5", "Bc4", "Nc6", "Qh5", "Nf6", "Qxf7#"].entries()) {
      await (i % 2 === 0 ? play(a, b, san) : play(b, a, san));
    }
    expect(await over).toEqual({ result: "1-0", reason: "checkmate", winner: "w" });
    const s = await stateWhere(a, (s) => s.status === "over");
    expect(s.result?.reason).toBe("checkmate");
    // Depois do fim, ninguém joga.
    const illegal = next(b, "game:illegal");
    b.emit("game:move", { from: "a7", to: "a6" });
    expect((await illegal).reason).toMatch(/não está em andamento/);
  });
});

describe("desistência, empate e revanche", () => {
  it("desistência", async () => {
    const { a, b } = await pair();
    const over = next(a, "game:over");
    b.emit("game:resign");
    expect(await over).toEqual({ result: "1-0", reason: "resign", winner: "w" });
  });

  it("empate por acordo e limite de oferta", async () => {
    const { a, b } = await pair();
    track(a);
    track(b);
    const offered = next(b, "game:draw-offer");
    a.emit("game:draw-offer");
    expect((await offered).from).toBe("w");
    // Recusa e tenta de novo logo em seguida: bloqueado (1 oferta a cada 5 lances).
    const declined = stateWhere(a, (s) => s.drawOffer === null && !s.canOfferDraw);
    b.emit("game:draw-response", { accept: false });
    await declined;
    const err = next(a, "error");
    a.emit("game:draw-offer");
    expect((await err).message).toMatch(/5 lances/);
    // As pretas oferecem e as brancas aceitam.
    const offered2 = next(a, "game:draw-offer");
    b.emit("game:draw-offer");
    await offered2;
    const over = next(b, "game:over");
    a.emit("game:draw-response", { accept: true });
    expect(await over).toEqual({ result: "1/2-1/2", reason: "agreement", winner: null });
  });

  it("revanche troca as cores", async () => {
    const { a, b } = await pair();
    const over = next(a, "game:over");
    a.emit("game:resign");
    await over;
    const offer = next(b, "game:rematch-offer");
    a.emit("game:rematch-offer");
    expect((await offer).from).toBe("w");
    const sA = stateWhere(a, (s) => s.gameNumber === 2);
    b.emit("game:rematch-response", { accept: true });
    const s = await sA;
    expect(s.status).toBe("playing");
    expect(s.you.color).toBe("b");
    expect(s.players.w?.name).toBe("Bia");
    expect(s.moves).toHaveLength(0);
  });
});

describe("reconexão e abandono", () => {
  it("reconecta com o token na mesma cor e posição", async () => {
    const { a, b, ra, code } = await pair();
    track(a);
    track(b);
    await play(a, b, "e4");
    await play(b, a, "e5");
    const offline = next(b, "player:connection", (p) => p.color === "w" && !p.connected);
    a.disconnect();
    await offline;
    const a2 = await client();
    track(a2);
    const online = next(b, "player:connection", (p) => p.color === "w" && p.connected);
    const r = await join(a2, code, "qualquer", ra.token!);
    expect(r.color).toBe("w");
    await online;
    const s = await stateWhere(a2, (s) => s.moves.length === 2);
    expect(s.you.color).toBe("w");
    expect(s.players.w?.name).toBe("Ana");
    // Continua jogando normalmente.
    await play(a2, b, "Nf3");
  });

  it("após o prazo, o adversário pode reivindicar vitória (sem decisão automática)", async () => {
    const { a, b } = await pair();
    track(b);
    a.disconnect();
    const canClaim = await stateWhere(b, (s) => s.canClaim);
    expect(canClaim.status).toBe("playing"); // não encerrou sozinho
    const over = next(b, "game:over");
    b.emit("game:claim", { kind: "win" });
    expect(await over).toEqual({ result: "0-1", reason: "abandon", winner: "b" });
  });

  it("não pode reivindicar com o adversário conectado", async () => {
    const { b } = await pair();
    const err = next(b, "error");
    b.emit("game:claim", { kind: "win" });
    expect((await err).message).toMatch(/ausente/);
  });
});

describe("relógio", () => {
  it("quem estoura o tempo perde", async () => {
    const { a, b } = await pair({ initial: 1, increment: 0 });
    track(a);
    track(b);
    await play(a, b, "e4"); // o relógio das pretas começa a correr
    const over = await next(a, "game:over", () => true, 3000);
    expect(over).toEqual({ result: "1-0", reason: "timeout", winner: "w" });
    const s = await stateWhere(b, (s) => s.status === "over");
    expect(s.clock?.b).toBe(0);
  });

  it("estado do relógio com incremento", async () => {
    const { a, b } = await pair({ initial: 60, increment: 2 });
    track(a);
    track(b);
    await play(a, b, "e4");
    const moved = await play(b, a, "e5");
    expect(moved.clock!.running).toBe("w");
    // Pretas jogaram rápido e ganharam 2 s de incremento.
    expect(moved.clock!.b).toBeGreaterThan(60_000);
    expect(moved.clock!.w).toBe(60_000); // 1º lance das brancas não gasta tempo
  });

  it("tempo esgotado com adversário sem material para mate é empate", () => {
    let now = 0;
    const room = new Room("ABCDEF", "ip", { initial: 1, increment: 0 }, { abandonMs: 1000, now: () => now });
    room.sit("w", "Ana", "s1");
    room.sit("b", "Bia", "s2");
    // Brancas (rei e peão) estouram o tempo; pretas só têm o rei: empate.
    room.game = new Game("4k3/8/8/8/8/8/4P3/4K3 b - - 0 1");
    expect(room.move("b", { from: "e8", to: "d7" }).ok).toBe(true); // relógio das brancas começa
    now = 5000;
    expect(room.checkFlag()).toBe(true);
    expect(room.result).toEqual({ result: "1/2-1/2", reason: "timeout-insufficient", winner: null });
    room.dispose();
  });
});

describe("chat", () => {
  it("entrega texto puro limitado a 300 caracteres", async () => {
    const { a, b } = await pair();
    const msg = next(b, "chat:message", (m) => m.from === "w");
    a.emit("chat:send", { text: "<b>oi</b>\u0007 " + "x".repeat(400) });
    const m = await msg;
    expect(m.text.length).toBe(300);
    expect(m.text.startsWith("<b>oi</b>")).toBe(true); // o cliente renderiza como texto, nunca HTML
    expect(m.name).toBe("Ana");
  });

  it("limita a taxa de mensagens", async () => {
    const { a } = await pair();
    const err = next(a, "error", (e) => /Espere/.test(e.message));
    for (let i = 0; i < 8; i++) a.emit("chat:send", { text: `msg ${i}` });
    await err;
  });
});

describe("limites", () => {
  it("limita salas por IP", async () => {
    await server.close();
    await start({ maxRoomsPerIp: 2 });
    const a = await client();
    const b = await client();
    const c = await client();
    await create(a);
    await create(b);
    await expect(create(c)).rejects.toThrow(/Limite de salas/);
  });

  it("limita a taxa geral de eventos", async () => {
    await server.close();
    await start({ eventBurst: 3, eventsPerSecond: 0.1 });
    const { a } = await pair();
    const err = next(a, "error", (e) => /Muitas ações/.test(e.message));
    for (let i = 0; i < 6; i++) a.emit("game:resign");
    await err;
  });

  it("remove salas inativas", async () => {
    await server.close();
    await start({ roomTtlMs: 50 });
    const a = await client();
    const r = await create(a);
    expect(server.rooms.has(r.code)).toBe(true);
    await new Promise((res) => setTimeout(res, 80));
    server.cleanup();
    expect(server.rooms.has(r.code)).toBe(false);
  });
});

describe("validação", () => {
  it("nome", () => {
    expect(sanitizeName("  Ana   Maria  ")).toBe("Ana Maria");
    expect(sanitizeName("x".repeat(50))).toHaveLength(20);
    expect(sanitizeName("<script>")).toBe("script");
    expect(sanitizeName(42)).toBe("Jogador");
    expect(sanitizeName("\u0000‮")).toBe("Jogador");
  });
  it("lance", () => {
    expect(parseMove({ from: "e2", to: "e4" })).toEqual({ from: "e2", to: "e4" });
    expect(parseMove({ from: "e7", to: "e8", promotion: "q" })).toEqual({ from: "e7", to: "e8", promotion: "q" });
    expect(parseMove({ from: "e7", to: "e8", promotion: "k" })).toBeNull();
    expect(parseMove({ from: "e9", to: "e4" })).toBeNull();
    expect(parseMove("e2e4")).toBeNull();
  });
  it("código de sala, tempo e chat", () => {
    expect(parseRoomCode(" abc234 ")).toBe("ABC234");
    expect(parseRoomCode("ABC10O")).toBeNull();
    expect(parseTimeControl({ initial: 300, increment: 0 })).toEqual({ initial: 300, increment: 0 });
    expect(parseTimeControl({ initial: -1, increment: 0 })).toBeUndefined();
    expect(parseTimeControl(null)).toBeNull();
    expect(sanitizeChat("   ")).toBeNull();
  });
  it("material para mate", () => {
    expect(hasMatingMaterial(new Game("4k3/8/8/8/8/8/8/4KB2 w - - 0 1"), "w")).toBe(false);
    expect(hasMatingMaterial(new Game("4k3/8/8/8/8/8/8/3NKB2 w - - 0 1"), "w")).toBe(true);
    expect(hasMatingMaterial(new Game("4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"), "w")).toBe(true);
  });
});

describe("abortar, dar tempo e atraso de rede", () => {
  it("jogador aborta antes dos primeiros lances (sem resultado)", async () => {
    const { a, b, state } = await pair();
    expect(state.canAbort).toBe(true);
    const over = next(b, "game:over");
    a.emit("game:abort");
    expect(await over).toEqual({ result: "*", reason: "aborted", winner: null });
  });

  it("não aborta depois que os dois jogaram", async () => {
    const { a, b } = await pair();
    track(a);
    track(b);
    await play(a, b, "e4");
    await play(b, a, "e5");
    expect((await stateWhere(a, (s) => s.moves.length === 2)).canAbort).toBe(false);
    const err = next(a, "error");
    a.emit("game:abort");
    expect((await err).message).toMatch(/abortar/);
  });

  it("com relógio, aborta sozinho se o 1º lance não vier no prazo", async () => {
    await server.close();
    await start({ abortMs: 200 });
    const { b, state } = await pair({ initial: 60, increment: 0 });
    expect(state.abortIn).toBeGreaterThan(0);
    const over = await next(b, "game:over", () => true, 2000);
    expect(over.reason).toBe("aborted");
  });

  it("dar +15 s ao adversário", async () => {
    const { a, b } = await pair({ initial: 60, increment: 0 });
    track(a);
    track(b);
    await play(a, b, "e4");
    a.emit("game:add-time");
    const s = await stateWhere(b, (s) => (s.clock?.b ?? 0) > 70_000);
    expect(s.clock!.b).toBeGreaterThan(74_000);
    expect(s.clock!.w).toBe(60_000);
    expect(s.chat[s.chat.length - 1].text).toMatch(/\+15 s/);
  });

  it("sem relógio não dá para dar tempo", async () => {
    const { a } = await pair();
    const err = next(a, "error");
    a.emit("game:add-time");
    expect((await err).message).toMatch(/relógio/);
  });

  it("compensa o atraso de rede até o limite", () => {
    let now = 0;
    const room = new Room("ABCDEF", "ip", { initial: 60, increment: 0 }, { abandonMs: 1000, now: () => now });
    room.sit("w", "Ana", "s1");
    room.sit("b", "Bia", "s2");
    expect(room.move("w", { from: "e2", to: "e4" }).ok).toBe(true);
    now = 2000; // pretas pensaram 2 s, com 300 ms de atraso de rede
    expect(room.move("b", { from: "e7", to: "e5" }, 300).ok).toBe(true);
    expect(room.remaining.b).toBe(60_000 - 2000 + 300);
    now = 3000; // brancas: atraso alegado enorme, limitado a 500 ms
    expect(room.move("w", { from: "g1", to: "f3" }, 99_999).ok).toBe(true);
    expect(room.remaining.w).toBe(60_000 - 1000 + 500);
    room.dispose();
  });
});

describe("IP do cliente atrás de proxy", () => {
  const ipOf = async (headers: Record<string, string>) => {
    const c: Client = connect(url, { forceNew: true, transports: ["websocket"], reconnection: false, extraHeaders: headers });
    clients.push(c);
    await new Promise<void>((r) => c.once("connect", () => r()));
    const r = await create(c);
    return server.rooms.get(r.code)!.creatorIp;
  };

  it("X-Forwarded-For: usa o IP acrescentado pelo proxy, não o forjado", async () => {
    await server.close();
    await start({ trustProxy: 1 });
    expect(await ipOf({ "x-forwarded-for": "1.1.1.1, 9.9.9.9" })).toBe("9.9.9.9");
  });

  it("cabeçalho sobrescrito pelo proxy tem prioridade", async () => {
    await server.close();
    await start({ trustProxy: 1, clientIpHeader: "cf-connecting-ip" });
    expect(await ipOf({ "x-forwarded-for": "1.1.1.1", "cf-connecting-ip": "8.8.8.8" })).toBe("8.8.8.8");
  });

  it("sem configuração, ignora os cabeçalhos", async () => {
    expect(await ipOf({ "x-forwarded-for": "1.1.1.1", "cf-connecting-ip": "8.8.8.8" })).not.toMatch(/^(1\.1\.1\.1|8\.8\.8\.8)$/);
  });
});

describe("voltar lance", () => {
  it("volta 1 meio-lance quando o adversário ainda não jogou", async () => {
    const { a, b } = await pair();
    track(a);
    track(b);
    await play(a, b, "e4");
    await play(b, a, "e5");
    await play(a, b, "Nf3");
    const offer = next(b, "game:takeback-offer");
    a.emit("game:takeback-offer");
    expect((await offer).from).toBe("w");
    // Com um pedido pendente, ninguém pede outro.
    expect((await stateWhere(b, (s) => s.takebackOffer === "w")).canTakeback).toBe(false);
    b.emit("game:takeback-response", { accept: true });
    const s = await stateWhere(a, (s) => s.moves.length === 2);
    expect(s.fen.split(" ")[1]).toBe("w");
    expect(s.takebackOffer).toBeNull();
    expect(s.chat.at(-1)?.text).toMatch(/voltar o lance/);
    // Joga outro lance no lugar e pode pedir de novo.
    mirror.undo();
    await play(a, b, "Nc3");
    expect((await stateWhere(a, (s) => s.moves.length === 3)).canTakeback).toBe(true);
  });

  it("volta 2 meio-lances quando o adversário já respondeu", async () => {
    const { a, b } = await pair({ initial: 60, increment: 0 });
    track(a);
    track(b);
    await play(a, b, "e4");
    await play(b, a, "e5");
    await play(a, b, "Nf3");
    await play(b, a, "Nc6");
    a.emit("game:takeback-offer");
    await stateWhere(b, (s) => s.takebackOffer === "w");
    b.emit("game:takeback-response", { accept: true });
    const s = await stateWhere(a, (s) => s.moves.length === 2);
    expect(s.fen.split(" ")[1]).toBe("w");
    expect(s.clock?.running).toBe("w"); // relógio de quem pediu volta a correr
  });

  it("recusado: não pode pedir de novo na mesma posição", async () => {
    const { a, b } = await pair();
    track(a);
    track(b);
    await play(a, b, "e4");
    a.emit("game:takeback-offer");
    await stateWhere(b, (s) => s.takebackOffer === "w");
    // A também precisa ter visto o pedido; senão o estado antigo dele (sem pedido) satisfaz a espera abaixo.
    await stateWhere(a, (s) => s.takebackOffer === "w");
    b.emit("game:takeback-response", { accept: false });
    const s = await stateWhere(a, (s) => s.takebackOffer === null && s.moves.length === 1);
    expect(s.canTakeback).toBe(false);
    const err = next(a, "error");
    a.emit("game:takeback-offer");
    expect((await err).message).toMatch(/voltar lance/);
  });

  it("não pede antes de jogar e um lance cancela o pedido", async () => {
    const { a, b, state } = await pair();
    expect(state.canTakeback).toBe(false);
    track(a);
    track(b);
    await play(a, b, "e4");
    a.emit("game:takeback-offer");
    await stateWhere(b, (s) => s.takebackOffer === "w");
    await play(b, a, "e5"); // responder com um lance recusa o pedido
    expect((await stateWhere(a, (s) => s.moves.length === 2)).takebackOffer).toBeNull();
  });
});
