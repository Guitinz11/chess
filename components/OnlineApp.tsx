"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Color, Game } from "@/lib/chess";
import { materialInfo } from "@/lib/material";
import { useGameSounds } from "@/hooks/useGameSounds";
import { useKeyboardNav } from "@/hooks/useKeyboardNav";
import { useReviewOverlay } from "@/hooks/useReviewOverlay";
import { useSound } from "@/hooks/useSound";
import { ADD_TIME_MS, MAX_NAME_LENGTH, ROOM_CODE_RE, TimeControl, timeControlTag } from "@/shared/protocol";
import { REASON_TEXT, useGame } from "@/store/game";
import { saveOnlineGame } from "@/lib/onlineHistory";
import { savedName, tokenFor, useOnline } from "@/store/online";
import { useReview } from "@/store/review";
import { useSettings } from "@/store/settings";
import { Board } from "./Board";
import { Chat } from "./Chat";
import { Clock } from "./Clock";
import { EvalBar } from "./EvalBar";
import { GameOverModal } from "./GameOverModal";
import { Button, Modal } from "./Modal";
import { MovePanel } from "./MovePanel";
import { PlayerBar } from "./PlayerBar";
import { ReviewPanel } from "./ReviewPanel";
import { SettingsModal } from "./SettingsModal";

const colorName = (c: Color) => (c === "w" ? "Brancas" : "Pretas");
const opposite = (c: Color): Color => (c === "w" ? "b" : "w");

export function tcLabel(tc: TimeControl | null): string {
  if (!tc) return "sem relógio";
  const min = tc.initial / 60;
  return `${Number.isInteger(min) ? min : min.toFixed(1)} min + ${tc.increment} s`;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

function downloadPgn(text: string, date: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/x-chess-pgn" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `partida-online-${date.replace(/\./g, "-")}.pgn`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Contagem até a partida ser abortada por falta do 1º lance. */
function AbortCountdown({ ms, at }: { ms: number; at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((ms - (now - at)) / 1000));
  return <>{left}</>;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-lg bg-[#262421] p-6 shadow-xl">{children}</div>
    </main>
  );
}

function InviteBox({ code }: { code: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const link = typeof window !== "undefined" ? `${location.origin}/sala/${code}` : "";
  const doCopy = async (what: string, text: string) => {
    setCopied((await copy(text)) ? what : "erro");
    setTimeout(() => setCopied(null), 1600);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs font-bold uppercase tracking-wide text-[#9e9d9b]">Código da sala</div>
      <div className="flex items-center gap-2">
        <span className="flex-1 rounded bg-[#1b1a18] px-3 py-2 text-center font-mono text-2xl font-bold tracking-[0.3em] text-white" data-testid="room-code">
          {code}
        </span>
        <Button onClick={() => doCopy("código", code)}>{copied === "código" ? "Copiado!" : "Copiar"}</Button>
      </div>
      <div className="flex items-center gap-2">
        <input readOnly value={link} aria-label="Link de convite" className="min-w-0 flex-1 rounded bg-[#1b1a18] px-2 py-2 text-xs text-[#c3c2c1]" onFocus={(e) => e.target.select()} />
        <Button variant="primary" onClick={() => doCopy("link", link)}>
          {copied === "link" ? "Copiado!" : "Copiar link"}
        </Button>
      </div>
      {copied === "erro" && <div className="text-xs text-[#ff7a6b]">Não foi possível copiar.</div>}
    </div>
  );
}

export function OnlineApp({ code: rawCode }: { code: string }) {
  const code = rawCode.toUpperCase();
  const valid = ROOM_CODE_RE.test(code);
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState<"ask-name" | "joining" | "joined" | "error">("joining");
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dialog, setDialog] = useState<null | "settings" | "resign">(null);
  const [flip, setFlip] = useState(false);

  const conn = useOnline((s) => s.conn);
  const room = useOnline((s) => s.state);
  const notice = useOnline((s) => s.notice);
  const notifyId = useOnline((s) => s.notifyId);
  const lost = useOnline((s) => s.lost);
  const online = useOnline.getState();
  const clockAt = useOnline((s) => s.clockAt);

  const game = useGame((s) => s.game);
  const history = useGame((s) => s.history);
  const viewPly = useGame((s) => s.viewPly);
  const names = useGame((s) => s.names);
  const outcome = useGame((s) => s.outcome);
  const showGameOver = useGame((s) => s.showGameOver);
  const meta = useGame((s) => s.meta);
  const mode = useGame((s) => s.mode);
  const pieceSet = useSettings((s) => s.pieceSet);
  const sounds = useSettings((s) => s.sounds);
  const play = useSound(sounds);
  const lowTime = useCallback(() => play("lowtime"), [play]);

  useKeyboardNav();
  useGameSounds();
  const { reviewOpen, reviewReady, openReview, badge, extraArrows, evaluation, sandbox } = useReviewOverlay(mounted && mode === "online");

  // Sons de aviso (oferta de empate/revanche, mensagem, adversário entrou).
  const lastNotify = useRef(notifyId);
  useEffect(() => {
    if (notifyId !== lastNotify.current) play("notify");
    lastNotify.current = notifyId;
  }, [notifyId, play]);

  // Avisos curtos somem sozinhos.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => useOnline.getState().clearNotice(), 2500);
    return () => clearTimeout(t);
  }, [notice]);

  const join = async (n?: string) => {
    setPhase("joining");
    try {
      await useOnline.getState().joinRoom(code, n);
      setPhase("joined");
    } catch (e) {
      setError((e as Error).message);
      setPhase("error");
    }
  };

  // Entrada: com token salvo (criador ou reconexão) entra direto; sem token, pede o nome.
  useEffect(() => {
    setMounted(true);
    if (!valid) return;
    useReview.getState().closePanel();
    const st = useOnline.getState();
    if (st.code === code && st.joinedAs) {
      setPhase("joined");
      return;
    }
    if (tokenFor(code)) void join();
    else {
      setName(savedName());
      setPhase("ask-name");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, valid]);

  // Sair da página: desconecta (o adversário vê "offline").
  useEffect(() => () => useOnline.getState().leave(), []);

  // Partida terminada: guarda no histórico deste navegador (só jogadores).
  const savedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!room || !outcome || mode !== "online" || room.you.role !== "player" || !room.you.color) return;
    const id = `${room.code}-${room.gameNumber}`;
    if (savedRef.current === id) return;
    savedRef.current = id;
    const g = useGame.getState();
    saveOnlineGame({
      id,
      date: room.date,
      white: g.names.w,
      black: g.names.b,
      result: outcome.result,
      reason: REASON_TEXT[outcome.reason],
      myColor: room.you.color,
      timeControl: room.timeControl ? timeControlTag(room.timeControl) : null,
      moves: g.history.length,
      pgn: g.exportPgn(),
      savedAt: Date.now(),
    });
  }, [room, outcome, mode]);

  // Aviso no título da aba quando é a sua vez e a aba está em segundo plano.
  const myTurnNow = !!room && room.status === "playing" && room.you.color === game.turn();
  useEffect(() => {
    const base = "Xadrez — Sala online";
    const update = () => {
      document.title = myTurnNow && document.hidden ? "♟ Sua vez! — Xadrez" : base;
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      document.title = base;
    };
  }, [myTurnNow]);
  // Sua vez com a aba escondida: toca o aviso também.
  useEffect(() => {
    if (myTurnNow && typeof document !== "undefined" && document.hidden && history.length > 0) play("notify");
  }, [myTurnNow, history.length, play]);

  const viewFen = viewPly === 0 ? game.startFen() : history[viewPly - 1]?.after ?? game.fen();
  const material = useMemo(() => materialInfo(new Game(viewFen).board(), new Game(game.startFen()).board()), [viewFen, game]);

  if (!mounted) return <div className="flex min-h-screen items-center justify-center text-[#9e9d9b]">Carregando…</div>;

  if (!valid) {
    return (
      <Shell>
        <h1 className="mb-2 text-xl font-bold">Código inválido</h1>
        <p className="mb-4 text-sm text-[#c3c2c1]">Códigos de sala têm 6 letras e números (sem O, 0, I e 1).</p>
        <Link href="/" className="text-[#81b64c] hover:underline">
          ← Voltar ao início
        </Link>
      </Shell>
    );
  }

  if (phase === "ask-name") {
    return (
      <Shell>
        <h1 className="mb-1 text-xl font-bold">Entrar na sala {code}</h1>
        <p className="mb-4 text-sm text-[#9e9d9b]">Você joga com a cor oposta à de quem criou a sala. Se ela já estiver cheia, entra como espectador.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void join(name.trim() || "Jogador");
          }}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-[#c3c2c1]">Seu nome</span>
            <input
              autoFocus
              value={name}
              maxLength={MAX_NAME_LENGTH}
              onChange={(e) => setName(e.target.value)}
              className="rounded bg-[#3c3a37] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-[#81b64c]"
            />
          </label>
          <Button type="submit" variant="primary" className="py-3 text-base">
            Entrar
          </Button>
          <Link href="/" className="text-center text-sm text-[#9e9d9b] hover:underline">
            Cancelar
          </Link>
        </form>
      </Shell>
    );
  }

  if (phase === "error") {
    return (
      <Shell>
        <h1 className="mb-2 text-xl font-bold">Não foi possível entrar</h1>
        <p className="mb-4 text-sm text-[#c3c2c1]" data-testid="join-error">
          {error}
        </p>
        <div className="flex gap-2">
          <Button onClick={() => (tokenFor(code) ? void join() : setPhase("ask-name"))}>Tentar de novo</Button>
          <Link href="/" className="flex items-center px-3 text-sm text-[#81b64c] hover:underline">
            Voltar ao início
          </Link>
        </div>
      </Shell>
    );
  }

  if (!room || mode !== "online") {
    return <div className="flex min-h-screen items-center justify-center text-[#9e9d9b]">Conectando à sala {code}…</div>;
  }

  const me = room.you.color;
  const spectator = room.you.role === "spectator";
  const opp = me ? opposite(me) : null;

  // Sala de espera.
  if (room.status === "waiting") {
    return (
      <Shell>
        <div className="flex flex-col gap-4">
          <div>
            <h1 className="text-xl font-bold">Sala criada</h1>
            <p className="mt-1 text-sm text-[#9e9d9b]">
              Você joga de <b className="text-white">{me ? colorName(me).toLowerCase() : "—"}</b>
              {" · "}
              {tcLabel(room.timeControl)}
            </p>
          </div>
          <InviteBox code={room.code} />
          <div className="flex items-center gap-3 rounded bg-[#1b1a18] px-4 py-3 text-[#c3c2c1]" data-testid="waiting">
            <span className="h-3 w-3 animate-pulse rounded-full bg-[#f0c868]" />
            Aguardando adversário...
          </div>
          {conn === "reconnecting" && <div className="text-sm text-[#f0c868]">Reconectando...</div>}
          <Link href="/" className="text-center text-sm text-[#9e9d9b] hover:underline">
            Sair da sala
          </Link>
        </div>
      </Shell>
    );
  }

  const base: Color = me ?? "w";
  const orientation: Color = flip ? opposite(base) : base;
  const top = opposite(orientation);
  const bottom = orientation;
  const turn = game.turn();
  const playing = room.status === "playing";
  const oppInfo = opp ? room.players[opp] : null;
  const myDrawOffer = !!me && room.drawOffer === me;
  const incomingDraw = !!opp && room.drawOffer === opp && playing;
  const incomingRematch = !!opp && room.rematchOffer === opp && room.status === "over";
  const myRematch = !!me && room.rematchOffer === me;
  const myTakeback = !!me && room.takebackOffer === me;
  const incomingTakeback = !!opp && room.takebackOffer === opp && playing;

  const bar = (c: Color) => (
    <PlayerBar
      color={c}
      name={names[c]}
      captured={material.captured[c]}
      advantage={c === "w" ? material.diff : -material.diff}
      active={playing && turn === c}
      pieceSet={pieceSet}
      online={room.players[c]?.connected ?? false}
      clock={room.timeControl ? <Clock color={c} onLow={c === me ? lowTime : undefined} /> : undefined}
    />
  );

  const actions = (
    <div className="grid grid-cols-2 gap-2 rounded-md bg-[#21201d] p-2 sm:grid-cols-3">
      {!spectator && playing && (
        <>
          {room.canAbort ? (
            <Button onClick={() => online.abort()} title="Encerrar sem resultado (antes dos primeiros lances)">
              ✕ Abortar
            </Button>
          ) : (
            <Button onClick={() => setDialog("resign")}>⚑ Desistir</Button>
          )}
          <Button
            onClick={() => online.offerTakeback()}
            disabled={!room.canTakeback}
            title={myTakeback ? "Pedido enviado" : "Pedir ao adversário para voltar o seu último lance"}
          >
            {myTakeback ? "↶ Pedido…" : "↶ Voltar lance"}
          </Button>
          {room.timeControl && (
            <Button onClick={() => online.addTime()} title={`Dar ${ADD_TIME_MS / 1000} segundos ao adversário`}>
              +{ADD_TIME_MS / 1000} s
            </Button>
          )}
          <Button
            onClick={() => online.offerDraw()}
            disabled={!room.canOfferDraw}
            title={myDrawOffer ? "Oferta enviada" : room.canOfferDraw ? "Oferecer empate" : "Uma oferta a cada 5 lances"}
          >
            {myDrawOffer ? "½ Oferecido" : "½ Empate"}
          </Button>
        </>
      )}
      {!spectator && room.status === "over" && (
        <Button variant="primary" onClick={() => online.offerRematch()} disabled={myRematch}>
          {myRematch ? "Revanche pedida…" : "↻ Revanche"}
        </Button>
      )}
      <Button onClick={() => setFlip(!flip)} title="Inverter tabuleiro">
        ⇅ Inverter
      </Button>
      <Button onClick={() => setDialog("settings")}>⚙ Ajustes</Button>
      <Link
        href="/"
        className="flex items-center justify-center rounded-md bg-[#3c3a37] px-3 py-2 text-sm font-semibold text-[#c3c2c1] hover:bg-[#4a4845] hover:text-white"
      >
        ⎋ Sair
      </Link>
    </div>
  );

  return (
    <main className="mx-auto flex min-h-screen max-w-[1280px] flex-col gap-4 p-2 sm:p-4 lg:flex-row lg:items-start lg:justify-center">
      <section className="board-col mx-auto flex w-full flex-col lg:mx-0">
        {conn === "reconnecting" && (
          <div className="mb-2 flex items-center gap-2 rounded bg-[#5c4a1e] px-3 py-2 text-sm font-semibold text-[#f0c868]" role="status" data-testid="reconnecting">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-[#f0c868]" /> Reconectando...
          </div>
        )}
        {lost && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded bg-[#5c2a26] px-3 py-2 text-sm text-[#ffb3a8]" role="alert" data-testid="room-lost">
            <span className="flex-1">{lost} A partida não pode continuar.</span>
            <Link href="/" className="font-semibold text-white underline">
              Voltar ao início
            </Link>
          </div>
        )}
        {spectator && (
          <div className="mb-2 rounded bg-[#1e3a5c] px-3 py-2 text-sm text-[#a9c8ee]" data-testid="spectator">
            Você está assistindo como espectador.
          </div>
        )}
        {playing && oppInfo && !oppInfo.connected && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded bg-[#3a2a26] px-3 py-2 text-sm text-[#ffb3a8]" data-testid="opponent-offline">
            <span className="flex-1">
              {oppInfo.name} desconectou.{" "}
              {room.canClaim ? "Você pode encerrar a partida:" : "Aguardando o retorno (você poderá encerrar após 60 s)."}
            </span>
            {room.canClaim && (
              <>
                <Button variant="primary" onClick={() => online.claim("win")}>
                  Reivindicar vitória
                </Button>
                <Button onClick={() => online.claim("draw")}>Declarar empate</Button>
              </>
            )}
          </div>
        )}
        {bar(top)}
        <div className="flex gap-1.5">
          {reviewReady && <EvalBar evaluation={evaluation} orientation={orientation} />}
          <div className="min-w-0 flex-1">
            <Board orientation={orientation} sandbox={sandbox} extraArrows={extraArrows} badge={badge} />
          </div>
        </div>
        {bar(bottom)}
      </section>

      <aside className="panel-col flex w-full flex-col gap-2 rounded-lg bg-[#262421] p-2 lg:w-[380px] lg:shrink-0">
        {reviewOpen ? (
          <ReviewPanel />
        ) : (
          <>
            <div className="flex items-center justify-between rounded-md bg-[#21201d] px-4 py-2 text-xs text-[#9e9d9b]">
              <span>
                Sala <b className="font-mono text-white">{room.code}</b>
                {room.timeControl ? ` · ${timeControlTag(room.timeControl)}` : " · sem relógio"}
              </span>
              <span>{room.spectators > 0 ? `${room.spectators} assistindo` : ""}</span>
            </div>
            {playing && room.abortIn !== null && (
              <div className="rounded-md bg-[#3c3a37] px-3 py-2 text-xs text-[#f0c868]" data-testid="abort-countdown">
                {turn === me ? "Faça seu 1º lance" : "Aguardando o 1º lance do adversário"}: a partida é abortada em{" "}
                <AbortCountdown key={clockAt} ms={room.abortIn} at={clockAt} /> s.
              </div>
            )}
            {incomingDraw && (
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-[#3c3a37] px-3 py-2 text-sm" data-testid="draw-offer">
                <span className="flex-1">{oppInfo?.name} oferece empate.</span>
                <Button variant="primary" onClick={() => online.respondDraw(true)}>
                  Aceitar
                </Button>
                <Button onClick={() => online.respondDraw(false)}>Recusar</Button>
              </div>
            )}
            {incomingTakeback && (
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-[#3c3a37] px-3 py-2 text-sm" data-testid="takeback-offer">
                <span className="flex-1">{oppInfo?.name} pede para voltar o último lance.</span>
                <Button variant="primary" onClick={() => online.respondTakeback(true)}>
                  Aceitar
                </Button>
                <Button onClick={() => online.respondTakeback(false)}>Recusar</Button>
              </div>
            )}
            {incomingRematch && (
              <div className="flex flex-wrap items-center gap-2 rounded-md bg-[#3c3a37] px-3 py-2 text-sm" data-testid="rematch-offer">
                <span className="flex-1">{oppInfo?.name} quer revanche (cores trocadas).</span>
                <Button variant="primary" onClick={() => online.respondRematch(true)}>
                  Aceitar
                </Button>
                <Button onClick={() => online.respondRematch(false)}>Recusar</Button>
              </div>
            )}
            <div className="flex min-h-0 flex-col" style={{ maxHeight: "none" }}>
              <MovePanel
                onOpenReview={openReview}
                reviewLocked={playing}
                onOpenSettings={() => setDialog("settings")}
                onFlip={() => setFlip(!flip)}
                actions={actions}
              />
            </div>
            <Chat />
          </>
        )}
      </aside>

      {dialog === "settings" && <SettingsModal onClose={() => setDialog(null)} />}
      {dialog === "resign" && (
        <Modal title="Desistir" onClose={() => setDialog(null)} width="max-w-sm">
          <p className="mb-4 text-sm text-[#c3c2c1]">Tem certeza de que quer desistir? {oppInfo?.name ?? "O adversário"} vence a partida.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setDialog(null)}>Cancelar</Button>
            <Button
              variant="primary"
              onClick={() => {
                online.resign();
                setDialog(null);
              }}
            >
              Desistir
            </Button>
          </div>
        </Modal>
      )}
      {showGameOver && outcome && (
        <GameOverModal
          onNewGame={spectator ? undefined : () => {
            useGame.getState().closeGameOver();
            online.offerRematch();
          }}
          newGameLabel={incomingRematch ? "Aceitar revanche" : "Pedir revanche"}
          onExport={() => downloadPgn(useGame.getState().exportPgn(), meta.date)}
          onReview={openReview}
        />
      )}
      {notice && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-[200] -translate-x-1/2 rounded-md bg-[#c33a2c] px-4 py-2 text-sm font-semibold text-white shadow-lg" role="status" data-testid="notice">
          {notice.text}
        </div>
      )}
    </main>
  );
}
