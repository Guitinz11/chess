/**
 * Wrapper UCI para o Stockfish WASM rodando num Web Worker.
 * - init(): "uci" -> "uciok", "isready" -> "readyok"
 * - analyse(): "position fen ..." + "go depth N [movetime T] [searchmoves ...]", lê "info ... score" e "bestmove"
 * - fila: uma análise por vez; cancelamento via AbortSignal (envia "stop").
 * Os parsers (parseInfo, parseBestMove) são puros e testáveis.
 */

export interface EngineScore {
  /** "cp" = centipeões, "mate" = lances até o mate. Relativo ao LADO A JOGAR. */
  type: "cp" | "mate";
  value: number;
}

export interface InfoLine {
  depth?: number;
  multipv?: number;
  score?: EngineScore;
  /** Avaliação parcial (fail-high/low), não deve ser usada como resultado final. */
  bound?: "lower" | "upper";
  pv?: string[];
}

export function parseInfo(line: string): InfoLine | null {
  if (!line.startsWith("info ")) return null;
  const t = line.trim().split(/\s+/);
  const out: InfoLine = {};
  for (let i = 1; i < t.length; i++) {
    switch (t[i]) {
      case "depth":
        out.depth = Number(t[++i]);
        break;
      case "multipv":
        out.multipv = Number(t[++i]);
        break;
      case "score": {
        const type = t[++i];
        const value = Number(t[++i]);
        if ((type === "cp" || type === "mate") && Number.isFinite(value)) out.score = { type, value };
        if (t[i + 1] === "lowerbound" || t[i + 1] === "upperbound") {
          out.bound = t[++i] === "lowerbound" ? "lower" : "upper";
        }
        break;
      }
      case "pv":
        out.pv = t.slice(i + 1);
        i = t.length;
        break;
    }
  }
  return out;
}

export function parseBestMove(line: string): { best: string | null; ponder: string | null } | null {
  const m = /^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/.exec(line.trim());
  if (!m) return null;
  return { best: m[1] === "(none)" || m[1] === "0000" ? null : m[1], ponder: m[2] ?? null };
}

export interface AnalyseOptions {
  depth: number;
  movetime?: number;
  /** Restringe a busca a estes lances (UCI). */
  searchMoves?: string[];
  signal?: AbortSignal;
}

export interface AnalysisResult {
  best: string | null;
  /** Relativo ao lado a jogar. null se o engine não deu avaliação (ex.: posição sem lances). */
  score: EngineScore | null;
  depth: number;
  pv: string[];
}

export class AbortError extends Error {
  constructor() {
    super("Análise cancelada");
    this.name = "AbortError";
  }
}

export const STOCKFISH_URL = "/stockfish/stockfish-19-lite-single.js";

type Listener = (line: string) => void;

export class UciEngine {
  private worker: Worker | null = null;
  private listeners = new Set<Listener>();
  private queue: Promise<unknown> = Promise.resolve();
  private ready: Promise<void> | null = null;

  constructor(private url: string = STOCKFISH_URL) {}

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  /** Espera uma linha que satisfaça `match`. */
  private waitFor(match: (line: string) => boolean, timeoutMs = 30000): Promise<string> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(fn);
        reject(new Error("Stockfish não respondeu"));
      }, timeoutMs);
      const fn: Listener = (line) => {
        if (match(line)) {
          clearTimeout(timer);
          this.listeners.delete(fn);
          resolve(line);
        }
      };
      this.listeners.add(fn);
    });
  }

  init(): Promise<void> {
    this.ready ??= (async () => {
      if (typeof Worker === "undefined") throw new Error("Web Workers não disponíveis");
      const w = new Worker(this.url);
      this.worker = w;
      w.onmessage = (ev: MessageEvent) => {
        const data = typeof ev.data === "string" ? ev.data : String(ev.data ?? "");
        for (const line of data.split("\n")) for (const fn of [...this.listeners]) fn(line);
      };
      const failed = new Promise<never>((_, reject) => {
        w.onerror = (e) => reject(new Error(`Falha ao carregar o Stockfish: ${e.message || "erro no worker"}`));
      });
      const handshake = (async () => {
        const ok = this.waitFor((l) => l.startsWith("uciok"), 60000);
        this.send("uci");
        await ok;
        await this.isReady();
      })();
      await Promise.race([handshake, failed]);
    })().catch((e) => {
      this.terminate();
      throw e;
    });
    return this.ready;
  }

  async isReady(): Promise<void> {
    const ok = this.waitFor((l) => l.startsWith("readyok"));
    this.send("isready");
    await ok;
  }

  setOption(name: string, value: string | number) {
    this.send(`setoption name ${name} value ${value}`);
  }

  newGame() {
    this.send("ucinewgame");
  }

  /** Analisa uma posição. As chamadas entram numa fila e rodam uma por vez. */
  analyse(fen: string, opts: AnalyseOptions): Promise<AnalysisResult> {
    const run = async (): Promise<AnalysisResult> => {
      if (opts.signal?.aborted) throw new AbortError();
      await this.init();
      let last: InfoLine | null = null;
      let lastDepth = 0;
      const onInfo: Listener = (line) => {
        const info = parseInfo(line);
        if (!info || !info.score || info.bound) return;
        if (info.multipv !== undefined && info.multipv !== 1) return;
        last = info;
        lastDepth = info.depth ?? lastDepth;
      };
      this.listeners.add(onInfo);
      const done = this.waitFor((l) => l.startsWith("bestmove"), (opts.movetime ?? 60000) + 30000);
      let aborted = false;
      const onAbort = () => {
        aborted = true;
        this.send("stop");
      };
      opts.signal?.addEventListener("abort", onAbort);
      try {
        this.send(`position fen ${fen}`);
        let go = `go depth ${opts.depth}`;
        if (opts.movetime) go += ` movetime ${opts.movetime}`;
        if (opts.searchMoves?.length) go += ` searchmoves ${opts.searchMoves.join(" ")}`;
        this.send(go);
        const line = await done;
        if (aborted) throw new AbortError();
        const bm = parseBestMove(line);
        const info = last as InfoLine | null;
        return {
          best: bm?.best ?? null,
          score: info?.score ?? null,
          depth: lastDepth,
          pv: info?.pv ?? (bm?.best ? [bm.best] : []),
        };
      } finally {
        this.listeners.delete(onInfo);
        opts.signal?.removeEventListener("abort", onAbort);
      }
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  terminate() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = null;
    this.listeners.clear();
  }
}
