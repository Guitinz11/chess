/** Chave de posição para o livro de aberturas: peças, lado a jogar e roque (3 primeiros campos da FEN). */
export function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 3).join(" ");
}

export interface OpeningBook {
  book: Set<string>;
  named: Map<string, { eco: string; name: string }>;
}

interface OpeningsJson {
  book: string[];
  named: Record<string, [string, string]>;
}

export function parseOpenings(json: OpeningsJson): OpeningBook {
  return {
    book: new Set(json.book),
    named: new Map(Object.entries(json.named).map(([k, [eco, name]]) => [k, { eco, name }])),
  };
}

let cache: Promise<OpeningBook> | null = null;

/** Carrega /openings.json (arquivo local servido pelo próprio app). */
export function loadOpenings(): Promise<OpeningBook> {
  cache ??= fetch("/openings.json")
    .then((r) => {
      if (!r.ok) throw new Error(`openings.json: HTTP ${r.status}`);
      return r.json() as Promise<OpeningsJson>;
    })
    .then(parseOpenings)
    .catch((e) => {
      cache = null;
      throw e;
    });
  return cache;
}
