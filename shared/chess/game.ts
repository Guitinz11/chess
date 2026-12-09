/**
 * Motor de xadrez puro (sem React/DOM).
 *
 * Representação interna: tabuleiro 0x88 (índice = linha * 16 + coluna, linha 0 = linha "1").
 * Peça = tipo | cor, com tipo em 1..6 e cor 0 (brancas) ou 8 (pretas).
 * Lances legais: gera pseudo-legais, executa, descarta os que deixam o rei atacado, desfaz.
 */
import {
  Color,
  DEFAULT_FEN,
  DrawReason,
  GameResult,
  Move,
  MoveInput,
  Piece,
  PieceType,
  PromotionType,
} from "./types";

// ---------------------------------------------------------------------------
// Constantes internas

const PAWN = 1;
const KNIGHT = 2;
const BISHOP = 3;
const ROOK = 4;
const QUEEN = 5;
const KING = 6;

const WHITE = 0;
const BLACK = 8;

const TYPE_CHARS = ["", "p", "n", "b", "r", "q", "k"] as const;
const CHAR_TO_TYPE: Record<string, number> = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };

const KNIGHT_OFFSETS = [33, 31, 18, 14, -33, -31, -18, -14];
const KING_OFFSETS = [1, -1, 16, -16, 17, 15, -17, -15];
const BISHOP_DIRS = [17, 15, -17, -15];
const ROOK_DIRS = [1, -1, 16, -16];

// Bits de direitos de roque.
const WK = 1;
const WQ = 2;
const BK = 4;
const BQ = 8;

// Bits de flags do lance interno.
const F_CAPTURE = 1;
const F_DOUBLE = 2;
const F_EP = 4;
const F_CASTLE_K = 8;
const F_CASTLE_Q = 16;
const F_PROMO = 32;

const A1 = 0;
const B1 = 1;
const C1 = 2;
const D1 = 3;
const E1 = 4;
const F1 = 5;
const G1 = 6;
const H1 = 7;
const A8 = 112;
const B8 = 113;
const C8 = 114;
const D8 = 115;
const E8 = 116;
const F8 = 117;
const G8 = 118;
const H8 = 119;

// Máscara aplicada aos direitos de roque quando um lance sai de / chega a uma casa.
// Cobre rei movido, torre movida e torre capturada na casa original.
const CASTLE_MASK = new Int8Array(128).fill(15);
CASTLE_MASK[E1] = 15 & ~(WK | WQ);
CASTLE_MASK[A1] = 15 & ~WQ;
CASTLE_MASK[H1] = 15 & ~WK;
CASTLE_MASK[E8] = 15 & ~(BK | BQ);
CASTLE_MASK[A8] = 15 & ~BQ;
CASTLE_MASK[H8] = 15 & ~BK;

interface IMove {
  from: number;
  to: number;
  piece: number;
  captured: number;
  promotion: number; // tipo (sem cor) ou 0
  flags: number;
}

interface UndoState {
  move: IMove;
  castling: number;
  ep: number;
  half: number;
  full: number;
}

// ---------------------------------------------------------------------------
// Utilitários de casas

const offboard = (sq: number) => (sq & 0x88) !== 0;
const fileOf = (sq: number) => sq & 7;
const rankOf = (sq: number) => sq >> 4;

export function squareName(sq: number): string {
  return "abcdefgh"[fileOf(sq)] + (rankOf(sq) + 1);
}

export function parseSquare(name: string): number {
  if (typeof name !== "string" || name.length !== 2) return -1;
  const f = name.charCodeAt(0) - 97;
  const r = name.charCodeAt(1) - 49;
  if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
  return r * 16 + f;
}

export function isLightSquare(name: string): boolean {
  const sq = parseSquare(name);
  return (fileOf(sq) + rankOf(sq)) % 2 === 1;
}

function todayPgnDate(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}.${mm}.${dd}`;
}

// ---------------------------------------------------------------------------

export class Game {
  private b = new Int8Array(128);
  private side = WHITE;
  private castling = 0;
  private ep = -1;
  private half = 0;
  private full = 1;
  private kings = [-1, -1];

  private stack: UndoState[] = [];
  private moves: Move[] = [];
  private repetition = new Map<string, number>();
  private keys: string[] = [];
  private initialFen: string = DEFAULT_FEN;
  private legalCache: IMove[] | null = null;

  constructor(fen: string = DEFAULT_FEN) {
    this.load(fen);
  }

  // -------------------------------------------------------------------------
  // FEN

  /** Carrega uma posição FEN. Lança erro se a FEN for inválida. */
  load(fen: string): void {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4 || parts.length > 6) throw new Error("FEN inválida: número de campos");
    const [placement, turn, castling, ep, half = "0", full = "1"] = parts;

    const b = new Int8Array(128);
    const kings = [-1, -1];
    const rows = placement.split("/");
    if (rows.length !== 8) throw new Error("FEN inválida: são necessárias 8 linhas");
    for (let i = 0; i < 8; i++) {
      const rank = 7 - i;
      let file = 0;
      for (const ch of rows[i]) {
        if (ch >= "1" && ch <= "8") {
          file += Number(ch);
        } else {
          const type = CHAR_TO_TYPE[ch.toLowerCase()];
          if (!type || file > 7) throw new Error(`FEN inválida: caractere "${ch}"`);
          const color = ch === ch.toLowerCase() ? BLACK : WHITE;
          const sq = rank * 16 + file;
          b[sq] = type | color;
          if (type === KING) {
            if (kings[color >> 3] !== -1) throw new Error("FEN inválida: mais de um rei da mesma cor");
            kings[color >> 3] = sq;
          }
          if (type === PAWN && (rank === 0 || rank === 7)) throw new Error("FEN inválida: peão na primeira/última linha");
          file++;
        }
      }
      if (file !== 8) throw new Error(`FEN inválida: linha ${8 - i} não tem 8 casas`);
    }
    if (kings[0] === -1 || kings[1] === -1) throw new Error("FEN inválida: falta um rei");
    if (turn !== "w" && turn !== "b") throw new Error("FEN inválida: lado a jogar");
    if (!/^(-|K?Q?k?q?)$/.test(castling) || castling === "") throw new Error("FEN inválida: roque");

    let rights = 0;
    if (castling.includes("K") && b[E1] === KING && b[H1] === ROOK) rights |= WK;
    if (castling.includes("Q") && b[E1] === KING && b[A1] === ROOK) rights |= WQ;
    if (castling.includes("k") && b[E8] === (KING | BLACK) && b[H8] === (ROOK | BLACK)) rights |= BK;
    if (castling.includes("q") && b[E8] === (KING | BLACK) && b[A8] === (ROOK | BLACK)) rights |= BQ;

    let epSq = -1;
    if (ep !== "-") {
      epSq = parseSquare(ep);
      const expectedRank = turn === "w" ? 5 : 2;
      if (epSq === -1 || rankOf(epSq) !== expectedRank) throw new Error("FEN inválida: casa de en passant");
    }
    const h = Number(half);
    const f = Number(full);
    if (!Number.isInteger(h) || h < 0 || !Number.isInteger(f) || f < 1) throw new Error("FEN inválida: contadores");

    this.b = b;
    this.kings = kings;
    this.side = turn === "w" ? WHITE : BLACK;
    this.castling = rights;
    this.ep = epSq;
    this.half = h;
    this.full = f;

    // O lado que NÃO joga não pode estar em xeque.
    if (this.attacked(this.kings[(this.side ^ BLACK) >> 3], this.side)) {
      throw new Error("FEN inválida: o lado que não joga está em xeque");
    }

    this.stack = [];
    this.moves = [];
    this.repetition = new Map();
    this.keys = [];
    this.legalCache = null;
    this.initialFen = this.fen();
    this.pushKey();
  }

  fen(): string {
    return `${this.placement()} ${this.side === WHITE ? "w" : "b"} ${this.castlingString()} ${
      this.ep === -1 ? "-" : squareName(this.ep)
    } ${this.half} ${this.full}`;
  }

  /** FEN da posição em que a partida começou. */
  startFen(): string {
    return this.initialFen;
  }

  private placement(): string {
    let out = "";
    for (let rank = 7; rank >= 0; rank--) {
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const p = this.b[rank * 16 + file];
        if (!p) {
          empty++;
          continue;
        }
        if (empty) {
          out += empty;
          empty = 0;
        }
        const c = TYPE_CHARS[p & 7];
        out += p & BLACK ? c : c.toUpperCase();
      }
      if (empty) out += empty;
      if (rank > 0) out += "/";
    }
    return out;
  }

  private castlingString(): string {
    let s = "";
    if (this.castling & WK) s += "K";
    if (this.castling & WQ) s += "Q";
    if (this.castling & BK) s += "k";
    if (this.castling & BQ) s += "q";
    return s || "-";
  }

  // -------------------------------------------------------------------------
  // Consultas simples

  turn(): Color {
    return this.side === WHITE ? "w" : "b";
  }

  /** Matriz 8x8; linha 0 = linha "8" do tabuleiro, coluna 0 = coluna "a". */
  board(): (Piece | null)[][] {
    const out: (Piece | null)[][] = [];
    for (let rank = 7; rank >= 0; rank--) {
      const row: (Piece | null)[] = [];
      for (let file = 0; file < 8; file++) row.push(this.pieceAt(rank * 16 + file));
      out.push(row);
    }
    return out;
  }

  get(square: string): Piece | null {
    const sq = parseSquare(square);
    return sq === -1 ? null : this.pieceAt(sq);
  }

  /** Casa do rei da cor indicada. */
  kingSquare(color: Color): string {
    return squareName(this.kings[color === "w" ? 0 : 1]);
  }

  history(): Move[] {
    return this.moves.slice();
  }

  private pieceAt(sq: number): Piece | null {
    const p = this.b[sq];
    if (!p) return null;
    return { type: TYPE_CHARS[p & 7] as PieceType, color: p & BLACK ? "b" : "w" };
  }

  // -------------------------------------------------------------------------
  // Ataques

  /** A casa `sq` é atacada por alguma peça da cor `by` (0 ou 8)? */
  private attacked(sq: number, by: number): boolean {
    const b = this.b;
    // Peões: brancos atacam para cima (+15/+17), pretos para baixo.
    if (by === WHITE) {
      let t = sq - 15;
      if (!offboard(t) && b[t] === PAWN) return true;
      t = sq - 17;
      if (!offboard(t) && b[t] === PAWN) return true;
    } else {
      let t = sq + 15;
      if (!offboard(t) && b[t] === (PAWN | BLACK)) return true;
      t = sq + 17;
      if (!offboard(t) && b[t] === (PAWN | BLACK)) return true;
    }
    const knight = KNIGHT | by;
    for (const o of KNIGHT_OFFSETS) {
      const t = sq + o;
      if (!offboard(t) && b[t] === knight) return true;
    }
    const king = KING | by;
    for (const o of KING_OFFSETS) {
      const t = sq + o;
      if (!offboard(t) && b[t] === king) return true;
    }
    const bishop = BISHOP | by;
    const rook = ROOK | by;
    const queen = QUEEN | by;
    for (const d of BISHOP_DIRS) {
      let t = sq + d;
      while (!offboard(t)) {
        const p = b[t];
        if (p) {
          if (p === bishop || p === queen) return true;
          break;
        }
        t += d;
      }
    }
    for (const d of ROOK_DIRS) {
      let t = sq + d;
      while (!offboard(t)) {
        const p = b[t];
        if (p) {
          if (p === rook || p === queen) return true;
          break;
        }
        t += d;
      }
    }
    return false;
  }

  /**
   * Tipos das peças da cor `by` que atacam a casa (sem raio-x).
   * Usado pela revisão para detectar sacrifícios.
   */
  attackersOf(square: string, by: Color): PieceType[] {
    const sq = parseSquare(square);
    if (sq === -1) return [];
    const color = by === "w" ? WHITE : BLACK;
    const b = this.b;
    const out: PieceType[] = [];
    const pawn = PAWN | color;
    for (const o of color === WHITE ? [-15, -17] : [15, 17]) {
      const t = sq + o;
      if (!offboard(t) && b[t] === pawn) out.push("p");
    }
    for (const o of KNIGHT_OFFSETS) {
      const t = sq + o;
      if (!offboard(t) && b[t] === (KNIGHT | color)) out.push("n");
    }
    for (const o of KING_OFFSETS) {
      const t = sq + o;
      if (!offboard(t) && b[t] === (KING | color)) out.push("k");
    }
    const slide = (dirs: number[], kinds: number[]) => {
      for (const d of dirs) {
        let t = sq + d;
        while (!offboard(t)) {
          const p = b[t];
          if (p) {
            if ((p & BLACK) === color && kinds.includes(p & 7)) out.push(TYPE_CHARS[p & 7] as PieceType);
            break;
          }
          t += d;
        }
      }
    };
    slide(BISHOP_DIRS, [BISHOP, QUEEN]);
    slide(ROOK_DIRS, [ROOK, QUEEN]);
    return out;
  }

  // -------------------------------------------------------------------------
  // Geração de lances

  private generatePseudo(): IMove[] {
    const out: IMove[] = [];
    const b = this.b;
    const us = this.side;
    const them = us ^ BLACK;

    const add = (from: number, to: number, piece: number, captured: number, flags: number) => {
      out.push({ from, to, piece, captured, promotion: 0, flags });
    };

    for (let sq = 0; sq < 128; sq++) {
      if (offboard(sq)) {
        sq += 7;
        continue;
      }
      const p = b[sq];
      if (!p || (p & BLACK) !== us) continue;
      const type = p & 7;

      if (type === PAWN) {
        const dir = us === WHITE ? 16 : -16;
        const startRank = us === WHITE ? 1 : 6;
        const lastRank = us === WHITE ? 7 : 0;
        const addPawn = (to: number, captured: number, flags: number) => {
          if (rankOf(to) === lastRank) {
            for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) {
              out.push({ from: sq, to, piece: p, captured, promotion: promo, flags: flags | F_PROMO });
            }
          } else {
            add(sq, to, p, captured, flags);
          }
        };
        const one = sq + dir;
        if (!offboard(one) && !b[one]) {
          addPawn(one, 0, 0);
          const two = one + dir;
          if (rankOf(sq) === startRank && !b[two]) add(sq, two, p, 0, F_DOUBLE);
        }
        for (const c of [dir - 1, dir + 1]) {
          const t = sq + c;
          if (offboard(t)) continue;
          const target = b[t];
          if (target && (target & BLACK) === them) {
            addPawn(t, target, F_CAPTURE);
          } else if (t === this.ep) {
            add(sq, t, p, PAWN | them, F_CAPTURE | F_EP);
          }
        }
        continue;
      }

      if (type === KNIGHT || type === KING) {
        const offsets = type === KNIGHT ? KNIGHT_OFFSETS : KING_OFFSETS;
        for (const o of offsets) {
          const t = sq + o;
          if (offboard(t)) continue;
          const target = b[t];
          if (!target) add(sq, t, p, 0, 0);
          else if ((target & BLACK) === them) add(sq, t, p, target, F_CAPTURE);
        }
        if (type === KING) this.generateCastling(sq, out);
        continue;
      }

      const dirs = type === BISHOP ? BISHOP_DIRS : type === ROOK ? ROOK_DIRS : KING_OFFSETS;
      for (const d of dirs) {
        let t = sq + d;
        while (!offboard(t)) {
          const target = b[t];
          if (!target) {
            add(sq, t, p, 0, 0);
          } else {
            if ((target & BLACK) === them) add(sq, t, p, target, F_CAPTURE);
            break;
          }
          t += d;
        }
      }
    }
    return out;
  }

  private generateCastling(sq: number, out: IMove[]): void {
    const b = this.b;
    const us = this.side;
    const them = us ^ BLACK;
    const king = KING | us;
    const rook = ROOK | us;
    if (us === WHITE) {
      if (sq !== E1) return;
      if (this.castling & WK && b[H1] === rook && !b[F1] && !b[G1] &&
          !this.attacked(E1, them) && !this.attacked(F1, them) && !this.attacked(G1, them)) {
        out.push({ from: E1, to: G1, piece: king, captured: 0, promotion: 0, flags: F_CASTLE_K });
      }
      // Casa b1 precisa estar vazia, mas pode estar atacada.
      if (this.castling & WQ && b[A1] === rook && !b[D1] && !b[C1] && !b[B1] &&
          !this.attacked(E1, them) && !this.attacked(D1, them) && !this.attacked(C1, them)) {
        out.push({ from: E1, to: C1, piece: king, captured: 0, promotion: 0, flags: F_CASTLE_Q });
      }
    } else {
      if (sq !== E8) return;
      if (this.castling & BK && b[H8] === rook && !b[F8] && !b[G8] &&
          !this.attacked(E8, them) && !this.attacked(F8, them) && !this.attacked(G8, them)) {
        out.push({ from: E8, to: G8, piece: king, captured: 0, promotion: 0, flags: F_CASTLE_K });
      }
      if (this.castling & BQ && b[A8] === rook && !b[D8] && !b[C8] && !b[B8] &&
          !this.attacked(E8, them) && !this.attacked(D8, them) && !this.attacked(C8, them)) {
        out.push({ from: E8, to: C8, piece: king, captured: 0, promotion: 0, flags: F_CASTLE_Q });
      }
    }
  }

  private generateLegal(): IMove[] {
    const us = this.side;
    const them = us ^ BLACK;
    const legal: IMove[] = [];
    for (const m of this.generatePseudo()) {
      this.make(m);
      if (!this.attacked(this.kings[us >> 3], them)) legal.push(m);
      this.unmake();
    }
    return legal;
  }

  private legal(): IMove[] {
    if (!this.legalCache) this.legalCache = this.generateLegal();
    return this.legalCache;
  }

  // -------------------------------------------------------------------------
  // Executar / desfazer (interno)

  private make(m: IMove): void {
    const b = this.b;
    const us = this.side;
    this.stack.push({ move: m, castling: this.castling, ep: this.ep, half: this.half, full: this.full });

    b[m.to] = m.promotion ? m.promotion | us : m.piece;
    b[m.from] = 0;
    if (m.flags & F_EP) {
      // O peão capturado está atrás da casa de destino.
      b[us === WHITE ? m.to - 16 : m.to + 16] = 0;
    } else if (m.flags & F_CASTLE_K) {
      b[m.to - 1] = b[m.to + 1];
      b[m.to + 1] = 0;
    } else if (m.flags & F_CASTLE_Q) {
      b[m.to + 1] = b[m.to - 2];
      b[m.to - 2] = 0;
    }
    if ((m.piece & 7) === KING) this.kings[us >> 3] = m.to;

    this.castling &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
    this.ep = m.flags & F_DOUBLE ? (m.from + m.to) >> 1 : -1;
    this.half = (m.piece & 7) === PAWN || m.captured ? 0 : this.half + 1;
    if (us === BLACK) this.full++;
    this.side = us ^ BLACK;
  }

  private unmake(): IMove {
    const u = this.stack.pop()!;
    const m = u.move;
    const b = this.b;
    this.side ^= BLACK;
    const us = this.side;

    b[m.from] = m.piece;
    if (m.flags & F_EP) {
      b[m.to] = 0;
      b[us === WHITE ? m.to - 16 : m.to + 16] = m.captured;
    } else {
      b[m.to] = m.captured;
    }
    if (m.flags & F_CASTLE_K) {
      b[m.to + 1] = b[m.to - 1];
      b[m.to - 1] = 0;
    } else if (m.flags & F_CASTLE_Q) {
      b[m.to - 2] = b[m.to + 1];
      b[m.to + 1] = 0;
    }
    if ((m.piece & 7) === KING) this.kings[us >> 3] = m.from;

    this.castling = u.castling;
    this.ep = u.ep;
    this.half = u.half;
    this.full = u.full;
    return m;
  }

  // -------------------------------------------------------------------------
  // Perft

  /** Conta as posições folha até a profundidade dada. */
  perft(depth: number): number {
    if (depth === 0) return 1;
    const moves = this.generateLegal();
    if (depth === 1) return moves.length;
    let nodes = 0;
    for (const m of moves) {
      this.make(m);
      nodes += this.perft(depth - 1);
      this.unmake();
    }
    return nodes;
  }

  /** Perft por lance raiz (para depuração). Chaves no formato "e2e4" / "e7e8q". */
  divide(depth: number): Record<string, number> {
    const out: Record<string, number> = {};
    for (const m of this.generateLegal()) {
      this.make(m);
      out[squareName(m.from) + squareName(m.to) + (m.promotion ? TYPE_CHARS[m.promotion] : "")] =
        depth > 1 ? this.perft(depth - 1) : 1;
      this.unmake();
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // SAN

  private san(m: IMove, legal: IMove[]): string {
    let s: string;
    if (m.flags & F_CASTLE_K) {
      s = "O-O";
    } else if (m.flags & F_CASTLE_Q) {
      s = "O-O-O";
    } else {
      const type = m.piece & 7;
      const capture = m.captured !== 0;
      if (type === PAWN) {
        s = (capture ? "abcdefgh"[fileOf(m.from)] + "x" : "") + squareName(m.to);
        if (m.promotion) s += "=" + TYPE_CHARS[m.promotion].toUpperCase();
      } else {
        s = TYPE_CHARS[type].toUpperCase();
        // Desambiguação apenas entre lances LEGAIS.
        const rivals = legal.filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
        if (rivals.length) {
          const sameFile = rivals.some((o) => fileOf(o.from) === fileOf(m.from));
          const sameRank = rivals.some((o) => rankOf(o.from) === rankOf(m.from));
          if (!sameFile) s += "abcdefgh"[fileOf(m.from)];
          else if (!sameRank) s += rankOf(m.from) + 1;
          else s += squareName(m.from);
        }
        if (capture) s += "x";
        s += squareName(m.to);
      }
    }
    this.make(m);
    const savedCache = this.legalCache;
    this.legalCache = null;
    if (this.attacked(this.kings[this.side >> 3], this.side ^ BLACK)) {
      s += this.generateLegal().length ? "+" : "#";
    }
    this.unmake();
    this.legalCache = savedCache;
    return s;
  }

  private toPublic(m: IMove, legal: IMove[], before: string): Omit<Move, "after"> {
    const flags: Move["flags"] = {};
    if (m.flags & F_CASTLE_K) flags.castleK = true;
    if (m.flags & F_CASTLE_Q) flags.castleQ = true;
    if (m.flags & F_EP) flags.enPassant = true;
    if (m.flags & F_DOUBLE) flags.doublePush = true;
    const mv: Omit<Move, "after"> = {
      from: squareName(m.from),
      to: squareName(m.to),
      color: m.piece & BLACK ? "b" : "w",
      piece: TYPE_CHARS[m.piece & 7] as PieceType,
      flags,
      san: this.san(m, legal),
      before,
    };
    if (m.captured) mv.captured = TYPE_CHARS[m.captured & 7] as PieceType;
    if (m.promotion) mv.promotion = TYPE_CHARS[m.promotion] as PromotionType;
    return mv;
  }

  // -------------------------------------------------------------------------
  // API pública de lances

  /** Lances legais (todos ou só os da peça na casa indicada), com SAN. */
  legalMoves(square?: string): Move[] {
    const legal = this.legal();
    let list = legal;
    if (square !== undefined) {
      const sq = parseSquare(square);
      list = legal.filter((m) => m.from === sq);
    }
    const before = this.fen();
    return list.map((m) => {
      const pub = this.toPublic(m, legal, before) as Move;
      pub.after = "";
      return pub;
    });
  }

  /**
   * Executa um lance. Aceita {from, to, promotion} ou uma string SAN ("Nf3", "exd8=Q", "O-O")
   * ou coordenada ("e2e4", "e7e8q"). Retorna null se o lance for ilegal.
   * Lances de promoção exigem a peça de promoção.
   */
  move(input: MoveInput | string): Move | null {
    const legal = this.legal();
    let found: IMove | undefined;
    if (typeof input === "string") {
      found = this.findBySan(input, legal);
    } else {
      const from = parseSquare(input.from);
      const to = parseSquare(input.to);
      const promo = input.promotion ? CHAR_TO_TYPE[input.promotion.toLowerCase()] ?? -1 : 0;
      found = legal.find((m) => m.from === from && m.to === to && m.promotion === promo);
    }
    if (!found) return null;

    const before = this.fen();
    const pub = this.toPublic(found, legal, before) as Move;
    this.make(found);
    this.legalCache = null;
    pub.after = this.fen();
    this.moves.push(pub);
    this.pushKey();
    return pub;
  }

  private findBySan(text: string, legal: IMove[]): IMove | undefined {
    const clean = (s: string) =>
      s
        .replace(/e\.p\./gi, "")
        .replace(/[+#!?]+$/g, "")
        .replace(/0/g, "O")
        .trim();
    const target = clean(text);
    const coord = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(target);
    if (coord) {
      const from = parseSquare(coord[1].toLowerCase());
      const to = parseSquare(coord[2].toLowerCase());
      const promo = coord[3] ? CHAR_TO_TYPE[coord[3].toLowerCase()] : 0;
      const m = legal.find((x) => x.from === from && x.to === to && x.promotion === promo);
      if (m) return m;
    }
    for (const m of legal) {
      if (clean(this.san(m, legal)) === target) return m;
    }
    // Tolerância: promoção sem "=" (ex.: e8Q).
    const withEq = target.replace(/^([a-h](?:x[a-h])?[18])([QRBN])$/, "$1=$2");
    if (withEq !== target) {
      for (const m of legal) if (clean(this.san(m, legal)) === withEq) return m;
    }
    return undefined;
  }

  /** Desfaz o último lance. Retorna o lance desfeito ou null. */
  undo(): Move | null {
    if (!this.stack.length) return null;
    this.popKey();
    this.unmake();
    this.legalCache = null;
    return this.moves.pop() ?? null;
  }

  // -------------------------------------------------------------------------
  // Repetição

  /** Chave de repetição: peças, lado, roque e en passant SÓ se houver captura en passant legal. */
  private positionKey(): string {
    let ep = "-";
    if (this.ep !== -1 && this.legal().some((m) => m.flags & F_EP)) ep = squareName(this.ep);
    return `${this.placement()} ${this.side === WHITE ? "w" : "b"} ${this.castlingString()} ${ep}`;
  }

  private pushKey(): void {
    const key = this.positionKey();
    this.keys.push(key);
    this.repetition.set(key, (this.repetition.get(key) ?? 0) + 1);
  }

  private popKey(): void {
    const key = this.keys.pop()!;
    const n = (this.repetition.get(key) ?? 1) - 1;
    if (n <= 0) this.repetition.delete(key);
    else this.repetition.set(key, n);
  }

  // -------------------------------------------------------------------------
  // Estado da partida

  inCheck(): boolean {
    return this.attacked(this.kings[this.side >> 3], this.side ^ BLACK);
  }

  isCheckmate(): boolean {
    return this.inCheck() && this.legal().length === 0;
  }

  isStalemate(): boolean {
    return !this.inCheck() && this.legal().length === 0;
  }

  isInsufficientMaterial(): boolean {
    const minors: { type: number; sq: number }[] = [];
    for (let sq = 0; sq < 128; sq++) {
      if (offboard(sq)) {
        sq += 7;
        continue;
      }
      const p = this.b[sq];
      if (!p || (p & 7) === KING) continue;
      const type = p & 7;
      if (type !== BISHOP && type !== KNIGHT) return false;
      minors.push({ type, sq });
    }
    // Rei vs Rei.
    if (minors.length === 0) return true;
    // Rei + Bispo vs Rei, Rei + Cavalo vs Rei.
    if (minors.length === 1) return true;
    // Só bispos, todos em casas da mesma cor (inclui Rei + Bispo vs Rei + Bispo de mesma cor).
    if (minors.every((m) => m.type === BISHOP)) {
      const color = (fileOf(minors[0].sq) + rankOf(minors[0].sq)) % 2;
      return minors.every((m) => (fileOf(m.sq) + rankOf(m.sq)) % 2 === color);
    }
    return false;
  }

  isThreefoldRepetition(): boolean {
    const key = this.keys[this.keys.length - 1];
    return (this.repetition.get(key) ?? 0) >= 3;
  }

  /** Contagem de vezes que a posição atual já ocorreu. */
  repetitionCount(): number {
    return this.repetition.get(this.keys[this.keys.length - 1]) ?? 0;
  }

  halfmoveClock(): number {
    return this.half;
  }

  drawReason(): DrawReason | null {
    if (this.legal().length === 0) return this.inCheck() ? null : "stalemate";
    if (this.isInsufficientMaterial()) return "insufficient";
    if (this.half >= 100) return "fifty";
    if (this.isThreefoldRepetition()) return "repetition";
    return null;
  }

  isDraw(): boolean {
    return this.drawReason() !== null;
  }

  isGameOver(): boolean {
    return this.isCheckmate() || this.isDraw();
  }

  result(): GameResult {
    if (this.isCheckmate()) return this.side === WHITE ? "0-1" : "1-0";
    if (this.isDraw()) return "1/2-1/2";
    return "*";
  }

  // -------------------------------------------------------------------------
  // PGN

  /**
   * Exporta a partida em PGN. Tags obrigatórias na ordem Event, Site, Date, Round, White, Black, Result.
   * Passe Result para registrar desistência ou empate por acordo.
   */
  pgn(headers: Record<string, string> = {}): string {
    const required = ["Event", "Site", "Date", "Round", "White", "Black", "Result"];
    const defaults: Record<string, string> = {
      Event: "Casual Game",
      Site: "Local",
      Date: todayPgnDate(),
      Round: "-",
      White: "Player1",
      Black: "Player2",
      Result: this.result(),
    };
    const tags: [string, string][] = required.map((k) => [k, headers[k] ?? defaults[k]]);
    for (const [k, v] of Object.entries(headers)) {
      if (!required.includes(k) && k !== "SetUp" && k !== "FEN") tags.push([k, v]);
    }
    if (this.initialFen !== DEFAULT_FEN) {
      tags.push(["SetUp", "1"]);
      tags.push(["FEN", this.initialFen]);
    }
    const escape = (v: string) => v.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const head = tags.map(([k, v]) => `[${k} "${escape(v)}"]`).join("\n");

    const result = tags.find(([k]) => k === "Result")![1];
    const tokens: string[] = [];
    const startFields = this.initialFen.split(" ");
    let number = Number(startFields[5]) || 1;
    let white = startFields[1] === "w";
    this.moves.forEach((m, i) => {
      if (white) tokens.push(`${number}. ${m.san}`);
      else if (i === 0) tokens.push(`${number}... ${m.san}`);
      else tokens.push(m.san);
      if (!white) number++;
      white = !white;
    });
    tokens.push(result);

    // Quebra em no máximo 80 colunas, sem partir lances ("1. e4" fica junto).
    const lines: string[] = [];
    let line = "";
    for (const tok of tokens) {
      if (!line) line = tok;
      else if (line.length + 1 + tok.length <= 80) line += " " + tok;
      else {
        lines.push(line);
        line = tok;
      }
    }
    if (line) lines.push(line);
    return `${head}\n\n${lines.join("\n")}\n`;
  }
}

// ---------------------------------------------------------------------------
// Importação de PGN

export interface ParsedPgn {
  headers: Record<string, string>;
  game: Game;
}

/** Lê um PGN (uma partida). Lança erro com o lance problemático se houver lance ilegal. */
export function parsePgn(text: string): ParsedPgn {
  const headers: Record<string, string> = {};
  const tagRe = /\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(text))) {
    headers[match[1]] = match[2].replace(/\\(.)/g, "$1");
  }
  let body = text.replace(tagRe, " ");
  body = body.replace(/\{[^}]*\}/g, " "); // comentários { }
  body = body.replace(/;[^\n]*/g, " "); // comentários ;
  // Variações ( ) possivelmente aninhadas.
  let prev = "";
  while (prev !== body) {
    prev = body;
    body = body.replace(/\([^()]*\)/g, " ");
  }
  body = body.replace(/\$\d+/g, " "); // NAGs

  const game = new Game(headers.FEN && headers.SetUp !== "0" ? headers.FEN : DEFAULT_FEN);
  const tokens = body.split(/\s+/).filter(Boolean);
  for (let raw of tokens) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(raw)) break;
    raw = raw.replace(/^\d+\.(\.\.)?/, "");
    if (!raw || /^\.+$/.test(raw)) continue;
    if (!game.move(raw)) throw new Error(`Lance ilegal ou inválido no PGN: "${raw}"`);
  }
  return { headers, game };
}
